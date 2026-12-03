import asyncio
from contextlib import asynccontextmanager
import os
import weakref
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.database import AsyncSessionLocal, init_db
from app.routers import auth, customer, events, seller
from app.search_engine import search_engine
from app.seed import seed_initial_data
from app.ws_manager import ws_manager

_init_locks: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock] = weakref.WeakKeyDictionary()
_initialized = False


async def ensure_initialized() -> None:
    """Idempotent, loop-safe bootstrap for both local ASGI and Vercel serverless cold starts."""
    global _initialized
    if _initialized:
        return
    loop = asyncio.get_running_loop()
    lock = _init_locks.get(loop)
    if lock is None:
        lock = asyncio.Lock()
        _init_locks[loop] = lock
    async with lock:
        if _initialized:
            return
        await init_db()
        async with AsyncSessionLocal() as db:
            await seed_initial_data(db)
            await search_engine.rebuild_index(db)
        _initialized = True


@asynccontextmanager
async def lifespan(_: FastAPI):
    await ensure_initialized()
    yield


app = FastAPI(
    title="Kirana-Mart MVP API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def cold_start_init_middleware(request: Request, call_next):
    await ensure_initialized()
    return await call_next(request)


app.include_router(auth.router)
app.include_router(customer.router)
app.include_router(seller.router)
app.include_router(events.router)


@app.get("/health")
@app.get("/api/health")
async def health() -> dict:
    return {
        "status": "ok",
        "runtime": "vercel" if os.getenv("VERCEL") else "local",
        "indexed_documents": len(search_engine.docs),
    }


@app.websocket("/ws/feed")
async def websocket_customer_feed(websocket: WebSocket) -> None:
    await ensure_initialized()
    await ws_manager.connect_feed(websocket)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        ws_manager.disconnect_feed(websocket)


@app.websocket("/ws/seller/{store_id}")
async def websocket_seller(websocket: WebSocket, store_id: str) -> None:
    await ensure_initialized()
    await ws_manager.connect_seller(store_id, websocket)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        ws_manager.disconnect_seller(store_id, websocket)
