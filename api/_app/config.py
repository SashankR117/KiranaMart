import os
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse
from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def normalize_database_url(raw_url: str | None) -> str:
    """Normalizes Postgres URLs for SQLAlchemy asyncpg or picks safe SQLite path."""
    url = raw_url.strip() if isinstance(raw_url, str) else ""
    if not url:
        if os.getenv("VERCEL") or not os.access(".", os.W_OK):
            return "sqlite+aiosqlite:////tmp/kirana_mart.db"
        return "sqlite+aiosqlite:///./kirana_mart.db"

    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://") and "+asyncpg" not in url:
        url = "postgresql+asyncpg://" + url[len("postgresql://") :]

    # asyncpg rejects libpq/Prisma query params like `sslmode`, `channel_binding`, `pgbouncer`
    if url.startswith("postgresql+asyncpg://") and "?" in url:
        parsed = urlparse(url)
        qs = parse_qs(parsed.query)
        sslmode = qs.pop("sslmode", [None])[0]
        for unsupported in ("channel_binding", "pgbouncer", "supa", "connection_limit", "pool_timeout", "schema"):
            qs.pop(unsupported, None)
        if sslmode and "ssl" not in qs:
            qs["ssl"] = ["require" if sslmode in {"require", "verify-ca", "verify-full"} else sslmode]
        new_query = urlencode(qs, doseq=True)
        url = urlunparse(parsed._replace(query=new_query))

    return url


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_name: str = "Kirana-Mart MVP API"
    database_url: str = Field(default="", validate_default=True)
    jwt_secret: str = Field(default="kirana-mart-mvp-dev-secret-key-2026", validate_default=True)
    default_lat: float = 12.9716
    default_lng: float = 77.5946
    default_radius_km: float = 10.0
    allowed_radii_km: tuple[int, ...] = (3, 5, 10, 15)
    commission_rate: float = 0.08

    @field_validator("database_url", mode="before")
    @classmethod
    def _validate_database_url(cls, value: object) -> str:
        raw = value.strip() if isinstance(value, str) else ""
        if not raw:
            raw = (os.getenv("DATABASE_URL") or "").strip() or (os.getenv("POSTGRES_URL") or "").strip()
        return normalize_database_url(raw or None)

    @field_validator("jwt_secret", mode="before")
    @classmethod
    def _validate_jwt_secret(cls, value: object) -> str:
        raw = value.strip() if isinstance(value, str) else ""
        return raw or "kirana-mart-mvp-dev-secret-key-2026"


settings = Settings()
