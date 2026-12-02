# Feature: Seller Workspace (Store Verification & 3-Tab Interface)

## Overview

A streamlined mobile-first web workspace for kirana store owners inside the unified Kirana-Mart app (accessed after phone OTP login → Role Picker → `Seller`). Before entering the dashboard, the seller completes a **Head-Office Address Validation step** (dummy selectable flow for MVP) that issues a **verifiable Store Number and Store ID**.

Once verified, the seller workspace consists of **strictly 3 tabs**:
1. **Insights & Transactions** — Constantly updated store movement metrics, today's & past transactions, money transferred, remaining inventory, cost of inventory currently held, sold quantities/revenue, and private profit margins.
2. **Inventory** — A clean **2-column image card grid** displaying remaining stock, cost/price, and private profit margin per item, with a **bottom-right Floating Action Button (FAB)** that opens a **well-spaced overlay pop-up** to add new items (name, picture, pricing/cost, and **internal-only profit margin** never shown to customers). Every upload/update triggers a WebSocket broadcast to refresh the customer feed.
3. **Orders & Dispatch** *(MVP Tab 3)* — Live incoming customer orders routed to this store, pack/ready/dispatch controls, and the verified Store Number / Store ID card.

---

## User Stories

1. **As a verified seller**, I want to validate my store address via Kirana-Mart Head Office (dummy selectable step in MVP) and receive a verifiable Store Number and Store ID before accessing my dashboard.

2. **As a seller (Tab 1)**, I want a continuously updating data-aggregation view showing **today's transactions**, **past transactions**, **total money transferred**, **remaining inventory**, **cost of inventory held**, **items sold**, and **profit margins**, so I know my exact store position.

3. **As a seller (Tab 2)**, I want to view my inventory in a **2-column visual card grid** showing each item's picture, stock left, cost, and profit margin, and tap a **bottom-right FAB** to open a **well-spaced overlay pop-up** to add new items with custom name, picture, price, and **private internal profit margin** (never shown to buyers).

4. **As a seller (Tab 2 → Socket Sync)**, whenever I save or update inventory, I want the server's WebSocket to immediately refresh the customer feed.

5. **As a seller (Tab 3)**, I want to see incoming customer orders for my store and mark them packed/dispatched so stock and transactions update automatically.

---

## Screen & Tab Specifications

### 0. Store Validation Gate (Head-Office Verification)

```
┌─────────────────────────────────────────────────────┐
│  🏪 Validate Your Kirana Store                      │
│  Verified Phone: +91 98765 43210 ✅                 │
├─────────────────────────────────────────────────────┤
│  Quick-Select Dummy Verified Store (MVP):           │
│  • Sharma General Store · Indiranagar (KM-VER-014)  │
│  • Lakshmi Supermart · Koramangala    (KM-VER-021)  │
│                                                     │
│  — OR Submit New Store Address for HO Check —       │
│  Store Name: [________________________]             │
│  Address:    [________________________]             │
│  [ Verify with Kirana-Mart Head Office ]            │
│                                                     │
│  ✅ Issued Store No: KM-VER-2026-014 · ID: STR-014  │
└─────────────────────────────────────────────────────┘
```

### 1. Tab 1: Insights & Transactions (Data-Aggregating Tab)

```
┌─────────────────────────────────────────────────────┐
│  🏪 Sharma General Store   ID: STR-014 · KM-VER-014 │
├─────────────────────────────────────────────────────┤
│  ┌──────────────┐ ┌──────────────┐                  │
│  │ Money        │ │ Cost of Held │                  │
│  │ Transferred  │ │ Inventory    │                  │
│  │ ₹42,850      │ │ ₹18,420      │                  │
│  └──────────────┘ └──────────────┘                  │
│  ┌──────────────┐ ┌──────────────┐                  │
│  │ Remaining    │ │ Sold (Units  │                  │
│  │ Inventory    │ │ & Revenue)   │                  │
│  │ 284 units    │ │ 96 · ₹14,620 │                  │
│  └──────────────┘ └──────────────┘                  │
│  🔒 Avg Profit Margin: 21.4% (₹3,128 realized)      │
├─────────────────────────────────────────────────────┤
│  Transactions: [ Today (5) ] [ Past (18) ]          │
│  • #ORD-904 · 3 items · ₹412 · Margin +₹82 · Today  │
│  • #ORD-903 · 2 items · ₹195 · Margin +₹41 · Today  │
└─────────────────────────────────────────────────────┘
│ [ 📊 Insights ]   [ 📦 Inventory ]   [ 🧾 Orders ]  │
└─────────────────────────────────────────────────────┘
```

### 2. Tab 2: Inventory (2-Column Grid + Bottom-Right FAB Overlay)

```
┌─────────────────────────────────────────────────────┐
│  📦 Store Inventory (14 items)                      │
├─────────────────────────────────────────────────────┤
│  ┌─────────────────────┐  ┌─────────────────────┐   │
│  │ [  Product Image  ] │  │ [  Product Image  ] │   │
│  │ Amul Taza Milk 1L   │  │ Aashirvaad Atta 5kg │   │
│  │ Stock Left: 24      │  │ Stock Left: 8       │   │
│  │ Cost: ₹52 · Sell ₹64│  │ Cost: ₹220 · Sell₹265│  │
│  │ 🔒 Margin: 18.8%    │  │ 🔒 Margin: 17.0%    │   │
│  │   [-]  24  [+]      │  │   [-]   8  [+]      │   │
│  └─────────────────────┘  └─────────────────────┘   │
│                                            ( + )FAB │
└─────────────────────────────────────────────────────┘

Overlay Pop-up when FAB (+) is tapped:
┌─────────────────────────────────────────┐
│  ➕ Add New Inventory Item          [✕] │
│                                         │
│  Item Name                              │
│  [ Organic Toor Dal 1kg               ] │
│                                         │
│  Picture (URL or Quick Preset)          │
│  [ 🖼️ Preview ] [ 🍅 ][ 🥛 ][ 🍚 ][ 🍪 ]│
│                                         │
│  Selling Price (₹)    Seller Cost (₹)   │
│  [ 165            ]   [ 132           ] │
│                                         │
│  🔒 Internal Profit Margin (Private)    │
│  [ 20.0% ]  (Never shown to customers)  │
│                                         │
│  Quantity Left         Category         │
│  [ 30    ]             [ Staples ▼ ]    │
│                                         │
│          [ Save & Sync Live Feed ]      │
└─────────────────────────────────────────┘
```

### 3. Tab 3: Orders & Dispatch

```
┌─────────────────────────────────────────────────────┐
│  🧾 Incoming & Active Orders                        │
│  Verified Store: STR-014 · Head Office Approved ✅  │
├─────────────────────────────────────────────────────┤
│  Order #ORD-904 · Just now · ₹412                   │
│  • Amul Milk 1L × 2   • Atta 5kg × 1                │
│  Status: Confirmed → [ Mark Packed ] [ Dispatch ]   │
└─────────────────────────────────────────────────────┘
```

---

## Technical Stack

| Component | Technology |
|-----------|-----------|
| **Framework** | React 19 + Vite + TypeScript |
| **UI Library** | Tailwind CSS (mobile-first PWA inside unified app) |
| **Real-time** | FastAPI WebSockets (`/ws/seller/{store_id}` & `/ws/feed` trigger) |
| **Privacy** | `cost_price` and `profit_margin_pct` excluded from all public customer DTOs |

---

## API Endpoints (Seller-Specific)

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/stores/verify-address` | Validate address with Head Office (MVP dummy selectable flow) → Store Number & Store ID |
| `GET` | `/seller/insights?store_id=` | Tab 1: Today + past transactions, transferred money, held inventory cost, sold stats, private profit margins |
| `GET` | `/seller/inventory?store_id=` | Tab 2: 2-col inventory cards including private cost & profit margin |
| `POST` | `/seller/inventory` | Tab 2 FAB modal: create custom product + private margin + broadcast `/ws/feed` |
| `PATCH` | `/seller/inventory/{item_id}` | Update stock/price/margin + broadcast `/ws/feed` |
| `GET` | `/seller/orders?store_id=` | Tab 3: Incoming & historical orders for this store |
| `PATCH` | `/seller/orders/{order_id}/status` | Progress order status (`confirmed` → `packed` → `dispatched` → `delivered`) |

---

## Acceptance Criteria

- [ ] Seller validates store address via Head Office dummy step and receives verifiable Store Number & Store ID
- [ ] Seller interface renders **strictly 3 tabs**: Insights & Transactions, Inventory, Orders & Dispatch
- [ ] Tab 1 displays today + past transactions, total money transferred, remaining inventory, cost of inventory held, sold units/revenue, and private profit margins
- [ ] Tab 2 displays a 2-column image card grid showing inventory left, cost, and private profit margin
- [ ] Bottom-right FAB opens a well-spaced overlay modal to add item name, picture, price/cost, and **private internal profit margin**
- [ ] Profit margin & cost are NEVER exposed on customer screens or public APIs
- [ ] Saving or updating inventory triggers a WebSocket broadcast that refreshes the customer feed live

---

## MVP Scope

| In Scope | Out of Scope (Phase 2) |
|----------|----------------------|
| Dummy selectable Head-Office store validation | Automated GST/KYC document verification |
| Strictly 3-tab Seller UI (Insights, Inventory, Orders) | Multi-staff role permissions |
| 2-column grid + FAB overlay custom item creation | Barcode scanner & CSV bulk import |
| Private cost & profit margin analytics | Automated tax/GST invoice export |
| Live WebSocket broadcast on inventory updates | Bank NEFT real-time settlement |
