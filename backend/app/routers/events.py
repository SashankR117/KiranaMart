from fastapi import APIRouter, Depends, Query
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_utils import get_current_user
from app.database import get_db
from app.models import SyncEvent, User

router = APIRouter(prefix="/api/events", tags=["realtime-events"])


@router.get("/feed")
async def get_feed_events(
    since_id: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """HTTP delta sync fallback for serverless hosts (Vercel) where WebSockets are unavailable."""
    latest_id = (
        await db.execute(select(func.max(SyncEvent.id)).where(SyncEvent.channel == "feed"))
    ).scalar() or 0

    if since_id == 0:
        return {"latest_id": latest_id, "events": []}

    rows = (
        await db.execute(
            select(SyncEvent)
            .where(SyncEvent.channel == "feed", SyncEvent.id > since_id)
            .order_by(SyncEvent.id.asc())
            .limit(20)
        )
    ).scalars().all()

    return {
        "latest_id": latest_id,
        "events": [
            {
                "id": r.id,
                "type": "inventory_refresh",
                "event": r.event,
                "store_id": r.store_id,
                "product_id": r.product_id,
                "product_name": r.product_name,
                "category": r.category,
                "timestamp": r.created_at.isoformat(),
            }
            for r in rows
        ],
    }


@router.get("/seller/{store_id}")
async def get_seller_events(
    store_id: str,
    since_id: int = Query(default=0, ge=0),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    channel = f"seller:{store_id}"
    latest_id = (
        await db.execute(select(func.max(SyncEvent.id)).where(SyncEvent.channel == channel))
    ).scalar() or 0

    if since_id == 0:
        return {"latest_id": latest_id, "events": []}

    rows = (
        await db.execute(
            select(SyncEvent)
            .where(SyncEvent.channel == channel, SyncEvent.id > since_id)
            .order_by(SyncEvent.id.asc())
            .limit(20)
        )
    ).scalars().all()

    return {
        "latest_id": latest_id,
        "events": [
            {
                "id": r.id,
                "type": "seller_refresh",
                "event": r.event,
                "store_id": r.store_id,
                "detail": r.detail,
                "timestamp": r.created_at.isoformat(),
            }
            for r in rows
        ],
    }
