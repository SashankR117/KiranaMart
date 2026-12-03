from collections import defaultdict
from datetime import datetime, timezone
from fastapi import WebSocket
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import SyncEvent


class ConnectionManager:
    """Manages WebSocket channels locally AND persists SyncEvents for serverless HTTP delta sync."""

    def __init__(self) -> None:
        self.feed_clients: set[WebSocket] = set()
        self.seller_clients: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect_feed(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.feed_clients.add(websocket)

    def disconnect_feed(self, websocket: WebSocket) -> None:
        self.feed_clients.discard(websocket)

    async def connect_seller(self, store_id: str, websocket: WebSocket) -> None:
        await websocket.accept()
        self.seller_clients[store_id].add(websocket)

    def disconnect_seller(self, store_id: str, websocket: WebSocket) -> None:
        self.seller_clients[store_id].discard(websocket)
        if not self.seller_clients[store_id]:
            self.seller_clients.pop(store_id, None)

    async def broadcast_feed_refresh(
        self,
        event: str,
        store_id: str,
        product_id: str | None = None,
        product_name: str | None = None,
        category: str | None = None,
        db: AsyncSession | None = None,
    ) -> None:
        """Records public SyncEvent (never includes seller cost/margin) and broadcasts to WS clients."""
        event_id: int | None = None
        if db is not None:
            row = SyncEvent(
                channel="feed",
                event=event,
                store_id=store_id,
                product_id=product_id,
                product_name=product_name,
                category=category,
                detail="",
            )
            db.add(row)
            await db.commit()
            await db.refresh(row)
            event_id = row.id

        payload = {
            "id": event_id,
            "type": "inventory_refresh",
            "event": event,
            "store_id": store_id,
            "product_id": product_id,
            "product_name": product_name,
            "category": category,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        stale: list[WebSocket] = []
        for ws in list(self.feed_clients):
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect_feed(ws)

    async def broadcast_seller_refresh(
        self,
        store_id: str,
        event: str,
        detail: str = "",
        db: AsyncSession | None = None,
    ) -> None:
        event_id: int | None = None
        if db is not None:
            row = SyncEvent(
                channel=f"seller:{store_id}",
                event=event,
                store_id=store_id,
                detail=detail,
            )
            db.add(row)
            await db.commit()
            await db.refresh(row)
            event_id = row.id

        payload = {
            "id": event_id,
            "type": "seller_refresh",
            "event": event,
            "store_id": store_id,
            "detail": detail,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        stale: list[WebSocket] = []
        for ws in list(self.seller_clients.get(store_id, set())):
            try:
                await ws.send_json(payload)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect_seller(store_id, ws)


ws_manager = ConnectionManager()
