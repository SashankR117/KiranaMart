# Kirana-Mart — Documentation Cross-Check & Alignment Report

> Audit of original architecture & feature specifications against the founder's product vision and MVP requirements.

---

## Summary

The original documentation (`architecture.md`, `implementation.md`, `features/01–08.md`) outlined a broad Phase-2/enterprise multi-app setup (separate React Native apps + web admin, fixed 3 km radius, master-catalog-only inventory, 5-page store dashboard, and polling/cache-based inventory sync).

Cross-checking against the target **Kirana-Mart MVP** flow revealed **7 core gaps** that have now been reconciled across all documentation and implemented in the MVP codebase.

---

## Gap Matrix: Original Docs vs. Product Vision

| # | Area | Original Docs | Actual Product Vision (Replicated Now) | Status |
|---|------|---------------|----------------------------------------|--------|
| 1 | **Post-Login Entry** | Separate Customer, Rider, and Store Web apps with separate auth entrypoints. | **Single unified entry flow**: verified phone OTP login opens a **Role Picker** (`Customer / User` vs `Seller`). | Reconciled |
| 2 | **Customer Browse & UX** | Generic home feed with "Quick Reorder" + "Popular Near You"; fixed 3 km search (`5 km` fallback). | **Blinkit & Zepto-inspired UI**: categorized home grid (tap category → item list), instant Elasticsearch-style search across aggregated nearby inventory, **bottom Sponsored/Promoted section**. | Reconciled |
| 3 | **Dynamic Radius & ETA** | Static `radius = 3.0 km` default; no user radius control or ETA recalculation per radius. | User selects search radius (**3 km, 5 km, 10 km, 15 km**; default **10 km**). Changing radius triggers backend **inventory reshuffling** and **recalculates delivery ETA**. | Reconciled |
| 4 | **Seller Verification** | Self-serve `POST /stores/register` immediately activated store without head-office check. | After phone OTP login, seller must **validate store by address** → verified by **Kirana-Mart Head Office** → issued a **verifiable Store Number & Store ID** (dummy selectable verification flow for MVP). | Reconciled |
| 5 | **Seller Dashboard Structure** | 5 pages (`Dashboard`, `Inventory`, `Orders`, `Payouts`, `Settings`), dense table rows, master-catalog-only (custom item creation explicitly out of scope). | **Strictly 3 Tabs**:<br>1. **Insights & Transactions** (today + past transactions, money transferred, remaining inventory, cost of held inventory, sold metrics, internal profit margins).<br>2. **Inventory** (2-column image card grid showing stock left, cost, profit margin; bottom-right **FAB** opening a well-spaced overlay pop-up to add new custom items with name, picture, cost/price, and **private internal profit margin**).<br>3. **Orders & Dispatch** (recommended 3rd tab: incoming orders, item confirmation, dispatch status, Store ID badge). | Reconciled |
| 6 | **Internal Profit Privacy** | No `cost_price` or `profit_margin` modeled in `STORE_INVENTORY`. | `cost_price` and `profit_margin_pct` stored per store item and **strictly restricted to Seller endpoints** — never serialized on customer APIs or WebSocket payloads. | Reconciled |
| 7 | **Real-Time Inventory Feed Sync** | Redis write-through + 15-minute full DB sync; WebSockets only for rider GPS tracking. | **Event-driven WebSocket broadcast** (`/ws/feed`, `/ws/seller/{store_id}`): whenever seller uploads/updates inventory, backend indexes the update and broadcasts an instant feed refresh event to active customer views. | Reconciled |

---

## Decisions Made for the MVP

### 1. Choice for Seller Tab 3: **Orders & Dispatch**
The third seller tab was left open for recommendation. **Orders & Dispatch** was selected because:
- It directly powers **Tab 1 (Insights & Transactions)** and **Tab 2 (Inventory)** — when a customer checks out, the order lands in Tab 3, decrements remaining inventory, records the transaction, and lets the seller mark items `Confirmed → Packed → Dispatched`.
- It also surfaces the seller's **Head-Office Verified Store ID & Store Number** status banner without cluttering Tabs 1 or 2.

### 2. Most Efficient MVP Stack
To optimize iteration speed, single-command local execution, and unified User + Seller testing:
- **Frontend**: Unified **React + Vite + TypeScript + Tailwind CSS** mobile-first PWA (responsive phone frame + full-screen view) housing Login → Role Chooser → Customer Experience & Seller 3-Tab Workspace.
- **Backend**: **Python FastAPI** + **SQLite (async via SQLAlchemy 2 + aiosqlite)** + **Haversine geospatial radius engine** + **BM25 / FTS5 Elasticsearch-compatible search index** + **Native FastAPI WebSockets** (zero Docker/Postgres/Redis infrastructure required to boot the MVP, while keeping clean interface parity with the production PostgreSQL+PostGIS / Elasticsearch / Redis architecture).
