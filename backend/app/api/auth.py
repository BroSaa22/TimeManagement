import hashlib
import logging
import os
import uuid
from datetime import datetime, timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Request, Response, UploadFile
from sqlalchemy import func, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models.llm import LLMUsage
from ..models.tracker import Goal, Habit, HabitLog, Plan, Tag, Task, TimeEntry
from ..models.user import EmailVerification, Session as DBSession, User
from ..rate_limit import limiter
from ..schemas.auth import (
    ChangePasswordRequest, DeleteAccountRequest, ForgotPasswordRequest,
    LoginRequest, RegisterRequest, ResendVerificationRequest, ResetPasswordRequest,
    UserResponse, UserUpdate, VerifyEmailRequest,
)
from ..services.auth import (
    create_session_token, generate_verification_code, hash_code, hash_password,
    verify_code, verify_password,
)
from ..services.email import get_email_sender
from ..utils.deps import get_current_user, get_token_session

router = APIRouter(prefix="/auth", tags=["auth"])
logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_FILE_SIZE = 2 * 1024 * 1024
AVATARS_DIR = Path(__file__).resolve().parents[2] / "static" / "avatars"
CODE_TTL = 15 * 60
RESEND_DELAY = 60
ACCESS_TTL = 15 * 60
REFRESH_TTL = 7 * 24 * 60 * 60
INVALID_CODE = "Код неверный или истёк. Запросите новый код."
RESET_SENT = "Если адрес зарегистрирован, код отправлен."


def find_user(db: Session, email: str) -> User | None:
    users = db.query(User).filter(func.lower(User.email) == email.lower())
    return users.order_by((User.email == email).desc(), User.created_at).first()


def verification_cookie(purpose: str) -> str:
    return f"chronos_{purpose}_challenge"


def remove_avatar(url: str) -> None:
    try:
        (AVATARS_DIR / Path(url).name).unlink(missing_ok=True)
    except OSError:
        logger.warning("Could not remove an old avatar file.")


def set_private_cookie(response: Response, key: str, value: str, ttl: int) -> None:
    response.set_cookie(
        key, value, max_age=ttl, httponly=True, secure=settings.secure_cookies, samesite="lax",
    )


async def issue_code(
    db: Session, user: User, purpose: str, response: Response,
    *, registration: RegisterRequest | None = None,
) -> dict:
    # Reserve the send under SQLite's write lock before contacting the mail relay.
    db.query(User).filter(User.id == user.id).update({User.id: User.id}, synchronize_session=False)
    now = datetime.utcnow()
    recent = db.query(EmailVerification).filter(
        EmailVerification.user_id == user.id,
        EmailVerification.purpose == purpose,
        EmailVerification.created_at > now - timedelta(hours=1),
    ).order_by(EmailVerification.created_at.desc()).limit(5).all()
    if recent and now - recent[0].created_at < timedelta(seconds=RESEND_DELAY):
        raise HTTPException(429, "Подождите минуту перед повторной отправкой.")
    if len(recent) >= 5:
        raise HTTPException(429, "Лимит отправки исчерпан. Попробуйте позже.")

    code = generate_verification_code()
    verification_id = str(uuid.uuid4())
    user_id, email = user.id, user.email
    db.add(EmailVerification(
        id=verification_id, user_id=user_id, email=email, purpose=purpose,
        code_hash=hash_code(code), created_at=now, expires_at=now,
    ))
    db.commit()

    try:
        await get_email_sender().send_verification_code(email, code, purpose)
    except Exception as exc:
        logger.warning("Email delivery failed for %s (%s)", purpose, type(exc).__name__)
        raise HTTPException(503, "Не удалось отправить письмо. Попробуйте позже.") from exc

    activated = db.query(EmailVerification).filter(
        EmailVerification.id == verification_id, EmailVerification.used_at.is_(None),
    ).update({EmailVerification.expires_at: datetime.utcnow() + timedelta(seconds=CODE_TTL)})
    if not activated:
        raise HTTPException(409, "Запросите новый код.")

    if registration is not None:
        updated = db.query(User).filter(User.id == user_id, User.email_verified.is_(False)).update({
            User.name: registration.name.strip(),
            User.password_hash: hash_password(registration.password),
        }, synchronize_session=False)
        if not updated:
            raise HTTPException(409, "Аккаунт уже подтверждён. Войдите в него.")

    newer_code = db.query(EmailVerification.id).filter(
        EmailVerification.user_id == user_id,
        EmailVerification.purpose == purpose,
        EmailVerification.created_at > now,
        EmailVerification.expires_at > EmailVerification.created_at,
    ).first()
    if newer_code:
        raise HTTPException(409, "Уже отправлен более новый код.")
    db.query(EmailVerification).filter(
        EmailVerification.user_id == user_id,
        EmailVerification.purpose == purpose,
        EmailVerification.created_at < now,
        EmailVerification.used_at.is_(None),
    ).update({EmailVerification.used_at: now}, synchronize_session=False)
    db.commit()

    if purpose != "password_reset":
        set_private_cookie(response, verification_cookie(purpose), verification_id, 2 * CODE_TTL)
    return {"message": "Код отправлен", "purpose": purpose, "retry_after": RESEND_DELAY}


def consume_code(
    db: Session, user: User, purpose: str, code: str, challenge: str | None = None,
) -> None:
    now = datetime.utcnow()
    available = db.query(EmailVerification).filter(
        EmailVerification.user_id == user.id, EmailVerification.purpose == purpose,
        EmailVerification.used_at.is_(None), EmailVerification.expires_at > now,
        EmailVerification.attempts < 5,
    )
    if challenge:
        available = available.filter(EmailVerification.id == challenge)
    verification = available.order_by(EmailVerification.created_at.desc()).first()
    if verification is None:
        raise HTTPException(400, INVALID_CODE)
    matches = verify_code(code, verification.code_hash)
    updates = {EmailVerification.attempts: EmailVerification.attempts + 1}
    if matches:
        updates[EmailVerification.used_at] = now
    updated = available.filter(EmailVerification.id == verification.id).update(
        updates, synchronize_session=False,
    )
    if not matches or not updated:
        db.commit()
        raise HTTPException(400, INVALID_CODE)


def open_session(db: Session, user: User, response: Response) -> dict:
    session_id = str(uuid.uuid4())
    refresh_token = create_session_token(user.id, session_id, "refresh", REFRESH_TTL)
    db.add(DBSession(
        id=session_id, user_id=user.id,
        refresh_token_hash=hashlib.sha256(refresh_token.encode()).hexdigest(),
        expires_at=datetime.utcnow() + timedelta(seconds=REFRESH_TTL),
    ))
    db.commit()
    set_private_cookie(response, "refresh_token", refresh_token, REFRESH_TTL)
    access_token = create_session_token(user.id, session_id, "access", ACCESS_TTL)
    set_private_cookie(response, "access_token", access_token, ACCESS_TTL)
    return {"user": UserResponse.model_validate(user)}


@router.post("/register")
@limiter.limit("15/hour")
async def register(data: RegisterRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    if len(data.name.strip()) < 2:
        raise HTTPException(422, "Введите имя длиной от двух символов.")
    user = find_user(db, data.email)
    if user is not None and user.email_verified:
        raise HTTPException(409, "Этот адрес уже зарегистрирован.")
    if user is None:
        user = User(email=data.email.lower(), name=data.name.strip(), password_hash=hash_password(data.password))
        db.add(user)
        try:
            db.flush()
        except IntegrityError as exc:
            db.rollback()
            raise HTTPException(409, "Запрос регистрации уже обработан. Повторите попытку позже.") from exc
    return await issue_code(db, user, "registration", response, registration=data)


@router.post("/login")
@limiter.limit("30/15 minutes")
async def login(data: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    user = find_user(db, data.email)
    if user is None or not verify_password(data.password, user.password_hash):
        raise HTTPException(401, "Неверный email или пароль.")
    purpose = "login" if user.email_verified else "registration"
    challenge = request.cookies.get(verification_cookie(purpose))
    if challenge:
        pending = db.query(EmailVerification).filter(
            EmailVerification.id == challenge, EmailVerification.user_id == user.id,
            EmailVerification.purpose == purpose, EmailVerification.used_at.is_(None),
            EmailVerification.attempts < 5,
            EmailVerification.expires_at > datetime.utcnow(),
        ).first()
        if pending:
            return {"message": "Код уже отправлен", "purpose": purpose,
                    "retry_after": max(0, RESEND_DELAY - int((datetime.utcnow() - pending.created_at).total_seconds()))}
    return await issue_code(db, user, purpose, response)


@router.post("/resend-verification")
@limiter.limit("25/hour")
async def resend_verification(
    data: ResendVerificationRequest, request: Request, response: Response,
    db: Session = Depends(get_db),
):
    challenge = request.cookies.get(verification_cookie(data.purpose))
    user = find_user(db, data.email)
    if challenge and user is not None and user.email_verified == (data.purpose == "login"):
        previous = db.query(EmailVerification).filter(
            EmailVerification.id == challenge, EmailVerification.user_id == user.id,
            EmailVerification.purpose == data.purpose, EmailVerification.used_at.is_(None),
        ).first()
        if previous:
            return await issue_code(db, user, data.purpose, response)
    raise HTTPException(400, "Запросите код заново со страницы входа или регистрации.")


@router.post("/verify-email")
@limiter.limit("45/15 minutes")
async def verify_email(
    data: VerifyEmailRequest, request: Request, response: Response, db: Session = Depends(get_db),
):
    challenge = request.cookies.get(verification_cookie(data.purpose))
    if not challenge:
        raise HTTPException(400, INVALID_CODE)
    # Reserve SQLite's writer slot before reading the code and updating its attempts.
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    user = find_user(db, data.email)
    if user is None or user.email_verified != (data.purpose == "login"):
        raise HTTPException(400, INVALID_CODE)
    consume_code(db, user, data.purpose, data.code, challenge)
    if data.purpose == "registration":
        user.email_verified = True
    result = open_session(db, user, response)
    response.delete_cookie(verification_cookie(data.purpose))
    return result


@router.post("/refresh")
async def refresh(request: Request, response: Response, db: Session = Depends(get_db)):
    session = get_token_session(request, db, "refresh")
    if session is None:
        raise HTTPException(401, "Сессия истекла.")
    token = create_session_token(session.user_id, session.id, "access", ACCESS_TTL)
    set_private_cookie(response, "access_token", token, ACCESS_TTL)
    return {"message": "Сессия обновлена"}


@router.post("/logout")
async def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    session = get_token_session(request, db, "refresh") or get_token_session(request, db, "access")
    if session is not None:
        db.delete(session)
        db.commit()
    for cookie in ("access_token", "refresh_token", "chronos_registration_challenge", "chronos_login_challenge"):
        response.delete_cookie(cookie)
    return {"message": "Вы вышли из аккаунта"}


@router.post("/forgot-password")
@limiter.limit("20/hour")
async def forgot_password(
    data: ForgotPasswordRequest, request: Request, response: Response, db: Session = Depends(get_db),
):
    user = find_user(db, data.email)
    if user is not None:
        try:
            await issue_code(db, user, "password_reset", response)
        except HTTPException as exc:
            if exc.status_code == 503:
                raise
            db.rollback()
    return {"message": RESET_SENT, "retry_after": RESEND_DELAY}


@router.post("/reset-password")
@limiter.limit("40/hour")
async def reset_password(data: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    db.connection().exec_driver_sql("BEGIN IMMEDIATE")
    user = find_user(db, data.email)
    if user is None:
        raise HTTPException(400, INVALID_CODE)
    consume_code(db, user, "password_reset", data.code)
    user.password_hash = hash_password(data.new_password)
    db.query(DBSession).filter(DBSession.user_id == user.id).delete()
    db.query(EmailVerification).filter(
        EmailVerification.user_id == user.id, EmailVerification.used_at.is_(None),
    ).update({EmailVerification.used_at: datetime.utcnow()}, synchronize_session=False)
    db.commit()
    return {"message": "Пароль изменён"}


@router.get("/me")
async def read_me(user: User = Depends(get_current_user)):
    return {"user": UserResponse.model_validate(user)}


@router.patch("/me")
async def update_me(
    data: UserUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if data.name is not None:
        name = data.name.strip()
        if not 2 <= len(name) <= 100:
            raise HTTPException(422, "Имя должно содержать от 2 до 100 символов.")
        user.name = name
    if data.timezone is not None:
        user.timezone = data.timezone
    db.commit()
    db.refresh(user)
    return {"user": UserResponse.model_validate(user)}


@router.post("/change-password")
async def change_password(
    data: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(400, "Неверный текущий пароль")
    user.password_hash = hash_password(data.new_password)
    db.query(DBSession).filter(DBSession.user_id == user.id).delete()
    db.commit()
    return {"message": "Пароль изменён"}


@router.delete("/me")
async def delete_me(
    data: DeleteAccountRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    if not verify_password(data.password, user.password_hash):
        raise HTTPException(400, "Неверный пароль")
    user_id = user.id
    avatar_url = user.avatar_url

    # 1) habit_logs (via habit_ids)
    habit_ids = [h.id for h in db.query(Habit.id).filter(Habit.user_id == user_id).all()]
    if habit_ids:
        db.query(HabitLog).filter(HabitLog.habit_id.in_(habit_ids)).delete(synchronize_session=False)

    # 2) habits
    db.query(Habit).filter(Habit.user_id == user_id).delete(synchronize_session=False)

    # 3) time_entries
    db.query(TimeEntry).filter(TimeEntry.user_id == user_id).delete(synchronize_session=False)

    # 4) tasks
    db.query(Task).filter(Task.user_id == user_id).delete(synchronize_session=False)

    # 5) plan_ids via join SELECT (no delete here)
    plan_ids = [p.id for p in db.query(Plan.id).join(Goal).filter(Goal.user_id == user_id).all()]

    # 6) plans
    if plan_ids:
        db.query(Plan).filter(Plan.id.in_(plan_ids)).delete(synchronize_session=False)

    # 7) goals
    db.query(Goal).filter(Goal.user_id == user_id).delete(synchronize_session=False)

    # 8) tags, insights, usage, sessions and codes
    db.query(Tag).filter(Tag.user_id == user_id).delete(synchronize_session=False)
    db.execute(text("DELETE FROM llm_insights WHERE user_id = :user_id"), {"user_id": user_id})
    db.query(LLMUsage).filter(LLMUsage.user_id == user_id).delete(synchronize_session=False)
    db.query(DBSession).filter(DBSession.user_id == user_id).delete(synchronize_session=False)
    db.query(EmailVerification).filter(EmailVerification.user_id == user_id).delete(synchronize_session=False)

    # 9) users
    db.query(User).filter(User.id == user_id).delete(synchronize_session=False)

    db.commit()
    if avatar_url:
        remove_avatar(avatar_url)
    return {"message": "Аккаунт удалён"}


@router.post("/avatar")
async def upload_avatar(
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(400, f"Unsupported format. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}")

    contents = await file.read(MAX_FILE_SIZE + 1)
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(400, "File too large (max 2 MB)")

    AVATARS_DIR.mkdir(parents=True, exist_ok=True)

    old_avatar = user.avatar_url
    filename = f"{user.id}-{uuid.uuid4().hex}{ext}"
    file_path = AVATARS_DIR / filename
    file_path.write_bytes(contents)

    user.avatar_url = f"/static/avatars/{filename}"
    try:
        db.commit()
    except Exception:
        file_path.unlink(missing_ok=True)
        raise
    if old_avatar:
        remove_avatar(old_avatar)

    return {"avatar_url": user.avatar_url}


@router.delete("/avatar")
async def delete_avatar(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if user.avatar_url:
        old_avatar = user.avatar_url
        user.avatar_url = None
        db.commit()
        remove_avatar(old_avatar)

    return {"message": "Avatar removed"}
