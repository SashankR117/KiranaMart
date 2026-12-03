import asyncio
from contextlib import asynccontextmanager
import os
import traceback
import weakref
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import settings
from .database import AsyncSessionLocal, init_db
from .routers import auth, customer, events, seller
from .search_engine import search_engine
from .seed import seed_initial_data
from .ws_manager import ws_manager

_init_locks: weakref.WeakKeyDictionary[asyncio.AbstractEventLoop, asyncio.Lock] = weakref.WeakKeyDictionary()
_initialized = False
_init_error: str | None = None
_init_traceback: str | None = None


async def ensure_initialized() -> None:
    """Idempotent, loop-safe bootstrap for both local ASGI and Vercel serverless cold starts."""
    global _initialized, _init_error, _init_traceback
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
        try:
            await init_db()
            async with AsyncSessionLocal() as db:
                await seed_initial_data(db)
                await search_engine.rebuild_index(db)
            _initialized = True
            _init_error = None
            _init_traceback = None
        except Exception as exc:
            _init_error = f"{type(exc).__name__}: {exc}"
            _init_traceback = "".join(traceback.format_exception(exc))
            print("KIRANA-MART INIT ERROR:", _init_traceback)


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
    try:
        await ensure_initialized()
        if not _initialized and request.url.path not in {"/health", "/api/health"}:
            return JSONResponse(
                status_code=500,
                content={
                    "detail": "Backend database initialization failed",
                    "error": _init_error,
                    "db_backend": settings.database_url.split("://", 1)[0],
                },
            )
        return await call_next(request)
    except Exception as exc:
        tb = "".join(traceback.format_exception(exc))
        print("KIRANA-MART REQUEST ERROR:", tb)
        return JSONResponse(
            status_code=500,
            content={"detail": f"Unhandled runtime error: {type(exc).__name__}: {exc}", "traceback": tb},
        )


app.include_router(auth.router)
app.include_router(customer.router)
app.include_router(seller.router)
app.include_router(events.router)


@app.get("/health")
@app.get("/api/health")
async def health():
    if not _initialized:
        return JSONResponse(
            status_code=500,
            content={
                "status": "error",
                "runtime": "vercel" if os.getenv("VERCEL") else "local",
                "db_backend": settings.database_url.split("://", 1)[0],
                "error": _init_error,
                "traceback": _init_traceback,
            },
        )
    return {
        "status": "ok",
        "runtime": "vercel" if os.getenv("VERCEL") else "local",
        "db_backend": settings.database_url.split("://", 1)[0],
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
