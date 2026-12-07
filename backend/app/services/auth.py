from datetime import datetime, timedelta
import secrets

import jwt
from passlib.hash import argon2

from ..config import settings

def hash_password(password: str) -> str:
    return argon2.hash(password)

def verify_password(password: str, hashed: str) -> bool:
    return argon2.verify(password, hashed)

def generate_verification_code() -> str:
    return ''.join([str(secrets.randbelow(10)) for _ in range(6)])

def hash_code(code: str) -> str:
    return argon2.hash(code)

def verify_code(code: str, hashed: str) -> bool:
    return argon2.verify(code, hashed)

def create_session_token(user_id: str, session_id: str, token_type: str, ttl: int) -> str:
    expire = datetime.utcnow() + timedelta(seconds=ttl)
    payload = {"sub": user_id, "sid": session_id, "exp": expire, "type": token_type}
    return jwt.encode(payload, settings.SECRET_KEY, algorithm="HS256")

def verify_token(token: str, token_type: str) -> tuple[str, str] | None:
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=["HS256"],
            options={"require": ["sub", "sid", "exp", "type"]},
        )
        user_id, session_id = payload.get("sub"), payload.get("sid")
        if payload.get("type") != token_type or not isinstance(user_id, str) or not isinstance(session_id, str):
            return None
        return user_id, session_id
    except jwt.InvalidTokenError:
        return None
