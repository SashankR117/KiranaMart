# KiranaMart Unified Web App (React + Vite + Tailwind)

Mobile-first responsive web/PWA client housing both the **Customer ("User")** and **Seller** interfaces behind a single verified-phone login and Role Picker.

## Key Flows
- **Login & Role Picker:** Sign in with phone OTP (`1234`) and select **Shop as Customer** or **Manage as Seller**.
- **Customer Storefront:** Blinkit/Zepto-inspired category grid → item drill-down, radius selector (`3 / 5 / 10 / 15 km`), instant fuzzy search, bottom Sponsored & Promoted section, sticky cart drawer, and live `/ws/feed` auto-refresh.
- **Seller Console:** Dummy Head-Office store validation (`KM-VER-2026-XXX` / `STR-BLR-XXX`) + **3 Tabs** (`Insights`, `Inventory` 2-col card grid with bottom-right FAB overlay modal & private profit margins, and `Orders`).

## Setup & Run

Ensure the FastAPI backend is running on `http://127.0.0.1:8000`, then:

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173/` (Vite proxies `/api` and `/ws` directly to port `8000`).

## Build Check

```bash
npm run build
```
