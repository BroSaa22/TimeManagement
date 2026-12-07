from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session
from ..database import get_db
from ..models.user import Session as DBSession, User
from ..services.auth import verify_token

def get_token_session(request: Request, db: Session, token_type: str) -> DBSession | None:
    token = request.cookies.get(f"{token_type}_token")
    if not token:
        return None
    claims = verify_token(token, token_type)
    if claims is None:
        return None
    user_id, session_id = claims
    session = db.query(DBSession).join(User).filter(
        DBSession.id == session_id, DBSession.user_id == user_id,
        DBSession.expires_at > datetime.utcnow(), User.email_verified.is_(True),
    ).first()
    if session and token_type == "refresh":
        digest = hashlib.sha256(token.encode()).hexdigest()
        if not secrets.compare_digest(session.refresh_token_hash, digest):
            return None
    return session


async def get_current_user(request: Request, db: Session = Depends(get_db)) -> User:
    session = get_token_session(request, db, "access")
    if session is None:
        raise HTTPException(401, "Войдите в аккаунт.")
    return session.user
import hashlib
import secrets
from datetime import datetime

