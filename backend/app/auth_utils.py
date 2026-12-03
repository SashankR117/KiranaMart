import base64
import hashlib
import hmac
import json
import time
from fastapi import Depends, HTTPException, Header
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models import User


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def create_access_token(user_id: str, phone: str, ttl_seconds: int = 86400 * 7) -> str:
    header = _b64url_encode(json.dumps({"alg": "HS256", "typ": "JWT"}).encode())
    payload = _b64url_encode(
        json.dumps(
            {
                "sub": user_id,
                "phone": phone,
                "exp": int(time.time()) + ttl_seconds,
            }
        ).encode()
    )
    signing_input = f"{header}.{payload}".encode()
    sig = hmac.new(settings.jwt_secret.encode(), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64url_encode(sig)}"


def decode_access_token(token: str) -> dict:
    try:
        header, payload, sig = token.split(".")
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="Malformed token") from exc

    signing_input = f"{header}.{payload}".encode()
    expected_sig = hmac.new(settings.jwt_secret.encode(), signing_input, hashlib.sha256).digest()
    if not hmac.compare_digest(_b64url_decode(sig), expected_sig):
        raise HTTPException(status_code=401, detail="Invalid token signature")

    claims = json.loads(_b64url_decode(payload))
    if claims.get("exp", 0) < int(time.time()):
        raise HTTPException(status_code=401, detail="Token expired")
    return claims


async def get_current_user(
    authorization: str | None = Header(default=None),
    db: AsyncSession = Depends(get_db),
) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token")

    token = authorization.removeprefix("Bearer ").strip()
    claims = decode_access_token(token)
    user = (await db.execute(select(User).where(User.id == claims["sub"]))).scalar_one_or_none()
    if not user and claims.get("phone"):
        user = (await db.execute(select(User).where(User.phone == claims["phone"]))).scalar_one_or_none()
    if not user and claims.get("phone"):
        # Re-hydrate user if a valid signed JWT hits a fresh ephemeral serverless instance
        user = User(id=claims["sub"], phone=claims["phone"], name="Kirana User", phone_verified=True)
        db.add(user)
        await db.commit()
        await db.refresh(user)
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user
