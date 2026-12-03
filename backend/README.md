# KiranaMart Backend (FastAPI + WebSockets)

Async REST & WebSocket backend powering both the unified Web PWA (`frontend/`) and the separate Phone/Tablet app (`mobile/`).

## Features
- **Local & Vercel Serverless Compatible:** Runs on local SQLite (`./kirana_mart.db`) by default, automatically uses `/tmp/kirana_mart.db` when `VERCEL=1` with no DB configured, or normalizes `DATABASE_URL` / `POSTGRES_URL` (`postgres://` → `postgresql+asyncpg://`) for Neon / Vercel Postgres / Supabase.
- **Cold-Start & Multi-Worker Safe:** Idempotent `ensure_initialized()` middleware and `SyncEvent`-backed `search_engine.ensure_fresh()` ensure every serverless instance automatically seeds and stays synchronized.
- **Elasticsearch-Style Search & Radius Reshuffling (`app/search_engine.py`):** BM25 + prefix + typo-tolerant fuzzy scoring combined with Haversine distance filtering (`3 / 5 / 10 / 15 km`) and dynamic delivery ETA recalculation.
- **Strict Margin Privacy (`app/schemas.py`):** `cost_price` and `profit_margin_pct` are persisted for seller analytics and **never** serialized in customer endpoints (`/api/customer/feed`, `/api/products/search`), `/api/events/feed`, or `/ws/feed`.
- **Hybrid Real-Time Channels (`app/ws_manager.py`, `app/routers/events.py`):**
  - **Local:** `WS /ws/feed` & `WS /ws/seller/{store_id}`
  - **Vercel Serverless Fallback:** `GET /api/events/feed?since_id=` & `GET /api/events/seller/{store_id}?since_id=`

## Setup & Run

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Run Tests

```bash
python -m pytest -v
```
