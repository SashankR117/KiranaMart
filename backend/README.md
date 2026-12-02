# KiranaMart Backend (FastAPI + WebSockets)

Async REST & WebSocket backend powering both the unified Web PWA (`frontend/`) and the separate Phone/Tablet app (`mobile/`).

## Features
- **Zero-Infra MVP Database:** Async SQLAlchemy 2.0 + SQLite (`aiosqlite`) seeded automatically on startup with concentric Bengaluru kirana stores (`1.2 km` to `12.6 km`), categorized products, sponsored items, and today/past ledger transactions.
- **Elasticsearch-Style Search & Radius Reshuffling (`app/search_engine.py`):** BM25 + prefix + typo-tolerant fuzzy scoring combined with Haversine distance filtering (`3 / 5 / 10 / 15 km`) and dynamic delivery ETA recalculation.
- **Strict Margin Privacy (`app/schemas.py`):** `cost_price` and `profit_margin_pct` are persisted for seller analytics and **never** serialized in customer endpoints (`/api/customer/feed`, `/api/products/search`) or `/ws/feed` WebSocket broadcasts.
- **Real-Time WebSocket Channels (`app/ws_manager.py`):**
  - `WS /ws/feed` — broadcasts inventory additions/updates to refresh customer feeds immediately.
  - `WS /ws/seller/{store_id}` — streams new orders and stock updates to Seller Tabs 1 & 3.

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
