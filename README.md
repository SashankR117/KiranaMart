# KiranaMart

> **What Q-Commerce should be.**

KiranaMart is a hyperlocal quick-commerce platform that transforms existing neighborhood kirana stores into a real-time distributed fulfillment network — eliminating dark stores while delivering Blinkit/Zepto-grade speed and merchant visibility.

---

## Core Product Flows

### 1. Unified Login & Role Switcher
- Single phone OTP login (`Demo OTP: 1234`) opens directly into a **Role Selector** screen:
  - **Customer ("User")** — hyperlocal Blinkit/Zepto-style storefront
  - **Seller** — Head-Office verified merchant workspace

### 2. Customer ("User") Experience
- **Blinkit/Zepto Categorized Browse:** Category tile grid (`Shop by Category`) where tapping any category opens available items aggregated across nearby verified kiranas.
- **Configurable Search Radius (`3 / 5 / 10 / 15 km`):** Changing the radius dynamically reshuffles nearby store inventory from the backend and adjusts estimated delivery windows (`11–16 mins` @ 3 km up to `27–37 mins` @ 15 km).
- **Elasticsearch-Style Ranked & Fuzzy Search:** Instant typo-tolerant search across aggregated neighborhood stock.
- **Sponsored & Promoted Tail:** Dedicated sponsored/promoted items rail at the bottom of the feed.
- **Real-Time WebSocket Sync (`/ws/feed`):** Automatically refreshes the customer feed whenever any nearby seller adds or updates inventory.

### 3. Seller Experience
- **Head-Office Store Address Validation Gate:** Validates store name & address (dummy selectable MVP flow) and issues a verifiable **Store Number** (`KM-VER-2026-XXX`) and **Store ID** (`STR-BLR-XXX`).
- **Strictly 3-Tab Merchant Console:**
  1. **Insights & Transactions:** Live-updating store movements, today's & past transactions, total money transferred, remaining inventory, cost of inventory currently held, sold volume & sales, and **private internal profit margins**.
  2. **Inventory:** 2-column visual card grid showing item pictures, remaining stock, cost, selling price, and private profit margins, with a bottom-right **Floating Action Button (`+`)** opening a well-spaced overlay modal to add new items (name, picture, price/cost, and **internal-only profit margin** never shown to customers).
  3. **Orders & Dispatch:** Incoming customer orders routed to the verified store with `Pack → Dispatch → Deliver & Settle` actions and Store ID verification status.

---

## Repository Structure

| Path | Description | Docs |
|------|-------------|------|
| [`api/`](./api/index.py) & [`vercel.json`](./vercel.json) | Single-project Vercel serverless FastAPI + Vite deployment config | [Deploy Guide](#deploy-all-at-once-on-vercel) |
| [`backend/`](./backend/README.md) | FastAPI + SQLite/Postgres + BM25/fuzzy search + WebSockets & HTTP delta sync | [backend/README.md](./backend/README.md) |
| [`frontend/`](./frontend/README.md) | Unified Web / PWA client (React 19 + Vite + TypeScript + Tailwind CSS) | [frontend/README.md](./frontend/README.md) |
| [`mobile/`](./mobile/README.md) | Separate Phone & Tablet native app (React Native + Expo SDK 58) | [mobile/README.md](./mobile/README.md) |
| [`docs/`](./docs/mvp-flow-spec.md) | Cross-check report, condensed MVP flow spec, and Google Stitch mockups | [docs/mockups/](./docs/mockups/README.md) |
| [`features/`](./features/01-store-onboarding-inventory.md) | Detailed feature specifications (`01`–`08`) | [architecture.md](./architecture.md) |
| [`architecture.md`](./architecture.md) | System architecture, DB ER schema, and real-time socket sync flow | [implementation.md](./implementation.md) |

---

## Deploy All at Once on Vercel

The repository includes root [`vercel.json`](./vercel.json), [`api/index.py`](./api/index.py), and [`requirements.txt`](./requirements.txt) so both the Vite React frontend and the FastAPI backend deploy together in **one Vercel project**:

1. Import `SashankR117/KiranaMart` in **Vercel → Add New → Project** (leave Root Directory as `./`).
2. *(Recommended for persistent data across cold starts)* Attach a Postgres database (Neon / Supabase / Vercel Postgres) and set `DATABASE_URL` in Vercel Environment Variables (`postgres://...` is auto-normalized to `postgresql+asyncpg://...`). Without `DATABASE_URL`, Vercel automatically runs on `/tmp/kirana_mart.db` for instant zero-config demos.
3. Click **Deploy** — Vercel builds `frontend/dist` and routes `/api/*` + `/health` to `api/index.py`. Live catalog updates automatically switch from WebSockets (local) to `/api/events/*` delta sync on Vercel.

---

## Quick Start (Local Development)

### 1. Backend API & WebSockets (`http://127.0.0.1:8000`)
```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

### 2. Web Frontend (`http://127.0.0.1:5173`)
```bash
cd frontend
npm install
npm run dev
```

### 3. Separate Phone & Tablet App (`http://localhost:8081` or Expo Go)
```bash
cd mobile
npm install
npx expo start          # Scan QR with Expo Go on iOS/Android phone or tablet
# or: npx expo start --web --port 8081
```

---

## Automated Tests

```bash
# Backend API, WebSocket sync, radius reshuffling, and privacy isolation tests
cd backend && python -m pytest -v

# Web frontend TypeScript + Vite build check
cd frontend && npm run build

# Mobile/Tablet TypeScript + Expo bundle check
cd mobile && npx tsc --noEmit && npx expo export --platform web
```
