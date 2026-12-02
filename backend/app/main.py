from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.database import AsyncSessionLocal, init_db
from app.routers import auth, customer, seller
from app.search_engine import search_engine
from app.seed import seed_initial_data
from app.ws_manager import ws_manager


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_db()
    async with AsyncSessionLocal() as db:
        await seed_initial_data(db)
        await search_engine.rebuild_index(db)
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

app.include_router(auth.router)
app.include_router(customer.router)
app.include_router(seller.router)


@app.get("/health")
async def health() -> dict:
    return {"status": "ok", "indexed_documents": len(search_engine.docs)}


@app.websocket("/ws/feed")
async def websocket_customer_feed(websocket: WebSocket) -> None:
    await ws_manager.connect_feed(websocket)
    try:
        while True:
            # Keep socket alive; respond to pings if client sends any
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        ws_manager.disconnect_feed(websocket)


@app.websocket("/ws/seller/{store_id}")
async def websocket_seller(websocket: WebSocket, store_id: str) -> None:
    await ws_manager.connect_seller(store_id, websocket)
    try:
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        ws_manager.disconnect_seller(store_id, websocket)
