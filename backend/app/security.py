import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import get_settings
from .db import get_db
from .models import User

bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode(), salt.encode(), 260000
    ).hex()
    return f"{salt}:{digest}"


def verify_password(password: str, stored: str) -> bool:
    salt, digest = stored.split(":")
    return hmac.compare_digest(
        hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 260000).hex(),
        digest,
    )


def create_token(user: User) -> str:
    return jwt.encode(
        {"sub": user.id, "exp": datetime.now(timezone.utc) + timedelta(hours=12)},
        get_settings().secret_key,
        algorithm="HS256",
    )


async def current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
    db: AsyncSession = Depends(get_db, scope="function"),
) -> User:
    if not credentials:
        raise HTTPException(401, "Sign in to your workspace")
    try:
        payload = jwt.decode(
            credentials.credentials, get_settings().secret_key, algorithms=["HS256"]
        )
        user = await db.scalar(select(User).where(User.id == payload["sub"]))
    except (jwt.InvalidTokenError, KeyError):
        raise HTTPException(401, "Your session has expired. Please sign in again.")
    if not user:
        raise HTTPException(401, "Account not found")
    return user


def can_write(user: User):
    if user.role not in {"owner", "manager", "member"}:
        raise HTTPException(403, "Your role has read-only access")


def can_review(user: User):
    if user.role not in {"owner", "manager"}:
        raise HTTPException(
            403, "Only workspace owners and managers can review changes"
        )
