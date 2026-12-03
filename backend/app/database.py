from collections.abc import AsyncGenerator
import os
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool

from app.config import settings


class Base(DeclarativeBase):
    pass


_engine_kwargs: dict = {"echo": False, "future": True}
if os.getenv("VERCEL") or settings.database_url.startswith("postgresql+asyncpg://"):
    _engine_kwargs["poolclass"] = NullPool
    if settings.database_url.startswith("postgresql+asyncpg://"):
        _engine_kwargs["pool_pre_ping"] = True

engine = create_async_engine(settings.database_url, **_engine_kwargs)
AsyncSessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        # Safe lightweight upgrades for pre-existing local SQLite databases
        if settings.database_url.startswith("sqlite"):
            cols = (await conn.execute(text("PRAGMA table_info(stores)"))).fetchall()
            col_names = {c[1] for c in cols}
            if "image_url" not in col_names:
                await conn.execute(
                    text("ALTER TABLE stores ADD COLUMN image_url TEXT DEFAULT '/stores/store_sharma.png'")
                )
            await conn.execute(
                text("UPDATE products SET image_url = REPLACE(image_url, '.svg', '.png') WHERE image_url LIKE '/products/%.svg'")
            )


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session
