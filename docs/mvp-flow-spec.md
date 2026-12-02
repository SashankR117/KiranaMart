# Kirana-Mart — Condensed MVP Product & Technical Spec

> Single source of truth for the Kirana-Mart unified MVP (Customer + Seller + Real-Time Backend).

---

## 1. End-to-End User Journeys

```
┌───────────────────────────┐
│  1. Phone OTP Login       │  Verify phone (+91...) → issue session JWT
└─────────────┬─────────────┘
              │
              ▼
┌───────────────────────────┐
│  2. Role Selector Screen  │  Choose: [ 🛒 Shop as Customer ]  or  [ 🏪 Sell on Kirana-Mart ]
└──────┬──────────────┬─────┘
       │              │
       ▼              ▼
┌──────────────┐   ┌──────────────────────────────────────────────────────┐
│ CUSTOMER UI  │   │ SELLER ONBOARDING GATE                               │
│ (Blinkit /   │   │ • Validate store address via Kirana-Mart Head Office │
│  Zepto style)│   │ • Select dummy verified store or submit address      │
└──────┬───────┘   │ • Receive verifiable Store Number & Store ID         │
       │           └──────────────────────────┬───────────────────────────┘
       │                                      ▼
       │           ┌──────────────────────────────────────────────────────┐
       │           │ SELLER WORKSPACE (Strictly 3 Tabs)                   │
       │           │  1. Insights & Transactions (Live KPIs + Ledger)     │
       │           │  2. Inventory (2-Col Image Grid + FAB Overlay Modal) │
       │           │  3. Orders & Dispatch (Incoming orders + Store ID)   │
       │           └──────────────────────────┬───────────────────────────┘
       │                                      │
       │      WebSocket Feed Refresh          │  Inventory Added / Updated
       │◄─────────────────────────────────────┘  (Triggers ES Index + WS)
```

---

## 2. Customer ("User") Flow Specification

1. **Top Bar & Radius Control**:
   - Shows delivery address / coordinates and a **Search Radius selector** (`3 km`, `5 km`, `10 km`, `15 km`; default `10 km`).
   - Selecting a new radius triggers a backend re-query (`GET /api/customer/feed?radius=...`) that:
     - Aggregates inventory across all verified stores within `radius` km (Haversine in MVP, PostGIS `ST_DWithin` in prod).
     - **Reshuffles ranking** by weighted relevance, distance, stock depth, and price.
     - **Recalculates delivery ETA** dynamically (`base_prep_min + distance_factor * radius_bucket`, e.g., `12–16 mins` @ 3 km, `16–22 mins` @ 5 km, `22–30 mins` @ 10 km, `28–38 mins` @ 15 km).
2. **Elasticsearch-Style Search**:
   - Instant top search bar querying the search index (tokenized prefix + fuzzy match + category boost + inventory weighting) across aggregated local store inventory.
3. **Blinkit / Zepto Categorized Browse**:
   - Primary browse screen shows clean **category tiles** (`Fresh Vegetables & Fruits`, `Dairy & Bread`, `Atta, Rice & Dal`, `Snacks & Munchies`, `Beverages`, `Personal Care`, `Household & Cleaning`, `Instant & Breakfast`).
   - Clicking any category opens the filtered item list showing best nearby price, store count (`Available in N stores`), unit weight, delivery ETA badge, and `+ Add` quantity stepper.
4. **Bottom Sponsored / Promoted Section**:
   - Dedicated section at the bottom of the customer browse/home feed displaying relevant **Sponsored / Promoted** items & featured neighborhood store deals.
5. **Real-Time Socket Refresh**:
   - Subscribed to `/ws/feed`. Whenever any store within radius adds or updates inventory, the UI automatically refreshes categories/items/search results and shows a subtle live-sync pill (`Catalog updated live`).

---

## 3. Seller ("Store Owner") Flow Specification

1. **Phone-Verified Store Validation Gate**:
   - Seller confirms store name + physical address.
   - Dummy Head Office validation step: either pick from pre-seeded head-office verified stores or submit address for instant simulated verification → generates verifiable **Store Number** (e.g., `KM-VER-2026-014`) and **Store ID** (e.g., `STR-BLR-014`).
2. **Tab 1 — Insights & Transactions (Data-Aggregating Tab)**:
   - Live-updating summary cards:
     - **Total Money Transferred / Settled** (`₹`)
     - **Remaining Inventory** (total units across SKUs)
     - **Cost of Inventory Held** (`∑ quantity × cost_price`)
     - **Sold Volume & Revenue** (units sold + gross sales `₹`)
     - **Profit Margins** (realized net profit `₹` and avg margin `%` — **private seller-only**)
   - **Today's Transactions** vs **Past Transactions** toggle/list showing timestamp, order ID, items, payout, and status.
3. **Tab 2 — Inventory (2-Column Grid + Bottom-Right FAB)**:
   - **Two-column card grid** of all store items:
     - Product image
     - Item name & category tag
     - **Inventory left** (units + low-stock indicator + quick `- / +` stepper)
     - **Cost price** & selling price
     - **Profit margin %** badge (**Private — never visible to customers**)
   - **Floating Action Button (FAB)** pinned at bottom-right (`+ Add Item`).
   - Clicking FAB opens a **well-spaced overlay modal** over the grid:
     - Item Name
     - Category
     - Picture selector (preset gallery + custom image URL / upload preview)
     - Cost Price (`₹`), Selling Price (`₹`), and **Internal Profit Margin (`%` / `₹`)** (auto-linked or manually entered; flagged *"Internal only — never shown to buyers"*)
     - Stock Quantity & Unit (`500g`, `1 kg`, `1 L`, `pack`, etc.)
     - **Save Item** → persists to DB, updates search index, triggers **WebSocket broadcast** to refresh customer feeds immediately.
4. **Tab 3 — Orders & Dispatch**:
   - Incoming customer orders containing items routed to this store.
   - One-tap actions: `Confirm & Pack` → `Ready for Pickup` → `Dispatched` (updates Tab 1 live transactions and Tab 2 stock).
   - Compact verified Store ID / Head-Office verification certificate card at top.

---

## 4. Real-Time Socket Architecture

```
Seller saves/updates item (POST/PATCH /api/seller/inventory)
   │
   ├─► 1. Persist to DB (store_inventory + products)
   ├─► 2. Re-index item in Search Engine (BM25/ES index)
   └─► 3. Broadcast WebSocket event via ConnectionManager:
           • /ws/feed → {"type": "inventory_refresh", "store_id": ..., "product_id": ..., "reason": ...}
           • /ws/seller/{store_id} → {"type": "insights_refresh", ...}
```

- **Privacy Guarantee**: WebSocket payloads on `/ws/feed` NEVER include `cost_price`, `profit_margin`, or seller financial metrics.
