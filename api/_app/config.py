import os
from urllib.parse import parse_qs, urlencode, urlparse, urlunparse
from pydantic_settings import BaseSettings, SettingsConfigDict


def normalize_database_url(raw_url: str | None) -> str:
    """Normalizes Postgres URLs for SQLAlchemy asyncpg or picks safe SQLite path."""
    if not raw_url:
        if os.getenv("VERCEL") or not os.access(".", os.W_OK):
            return "sqlite+aiosqlite:////tmp/kirana_mart.db"
        return "sqlite+aiosqlite:///./kirana_mart.db"

    url = raw_url.strip()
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
    database_url: str = normalize_database_url(
        os.getenv("DATABASE_URL") or os.getenv("POSTGRES_URL")
    )
    jwt_secret: str = os.getenv("JWT_SECRET", "kirana-mart-mvp-dev-secret-key-2026")
    default_lat: float = 12.9716
    default_lng: float = 77.5946
    default_radius_km: float = 10.0
    allowed_radii_km: tuple[int, ...] = (3, 5, 10, 15)
    commission_rate: float = 0.08


settings = Settings()
