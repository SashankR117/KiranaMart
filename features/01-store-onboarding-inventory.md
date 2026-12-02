# Feature: Store Onboarding & Inventory Management

## Overview

The foundation of Kirana Mart — onboarding existing kirana stores onto the platform and giving them tools to manage their product inventory digitally. Without accurate, real-time inventory data, the fulfillment engine cannot function.

---

## User Stories

### Store Owner

1. **As a store owner**, after logging in with my verified phone number, I want to validate my store by address through Kirana-Mart Head Office and receive a **verifiable Store Number and Store ID** (selectable/simulated dummy flow in MVP), so I am authorized to sell.

2. **As a store owner**, I want to view my store's inventory in a **clean two-column image card grid** showing each item's picture, remaining stock count, cost/price, and my private profit margin.

3. **As a store owner**, I want to tap a **bottom-right Floating Action Button (FAB)** to open a **well-spaced overlay modal** where I can add a new custom product (name, picture, pricing/cost, quantity, and my **internal-only profit margin** that is never exposed to customers).

4. **As a store owner**, I want to update stock quantities with a simple +/- button tap, so my inventory and customer feed stay in sync in real time over WebSockets.

5. **As a store owner**, I want to receive low-stock alerts when items fall below a threshold, so I can restock before going out of stock on the app.

6. **As a store owner**, I want to temporarily mark items as "unavailable" without deleting them, so I can pause items I've run out of without losing my pricing setup.

---

## Technical Specification

### Database Tables

```sql
-- Master product catalog (platform-managed)
CREATE TABLE products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    category VARCHAR(100) NOT NULL,
    subcategory VARCHAR(100),
    brand VARCHAR(100),
    sku VARCHAR(100),
    unit VARCHAR(20) NOT NULL,            -- 'kg', 'litre', 'piece', 'pack', '500g'
    image_url TEXT,
    barcode VARCHAR(50),
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now(),
    
    -- Full-text search index
    search_vector TSVECTOR GENERATED ALWAYS AS (
        to_tsvector('english', name || ' ' || COALESCE(brand, '') || ' ' || category)
    ) STORED
);

CREATE INDEX idx_products_search ON products USING GIN(search_vector);
CREATE INDEX idx_products_category ON products(category);
CREATE INDEX idx_products_barcode ON products(barcode);

-- Per-store inventory (each store sets their own price, PRIVATE cost & profit margin, & quantity)
CREATE TABLE store_inventory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    store_id UUID NOT NULL REFERENCES stores(id),
    product_id UUID NOT NULL REFERENCES products(id),
    price NUMERIC(10,2) NOT NULL,            -- Public customer-facing selling price
    cost_price NUMERIC(10,2) NOT NULL,       -- PRIVATE seller-only cost
    profit_margin_pct NUMERIC(5,2) NOT NULL, -- PRIVATE seller-only margin (never exposed to customers)
    quantity INTEGER NOT NULL DEFAULT 0,
    low_stock_threshold INTEGER DEFAULT 5,
    is_available BOOLEAN DEFAULT TRUE,
    last_updated TIMESTAMPTZ DEFAULT now(),
    
    UNIQUE(store_id, product_id)
);

CREATE INDEX idx_inventory_store ON store_inventory(store_id);
CREATE INDEX idx_inventory_product ON store_inventory(product_id);
CREATE INDEX idx_inventory_available ON store_inventory(store_id, is_available) WHERE is_available = TRUE;
```

### API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/stores/register` | Register a new store (name, address, location, photo) |
| `GET` | `/stores/me` | Get my store profile |
| `PUT` | `/stores/me` | Update store info (hours, address, photo) |
| `GET` | `/stores/me/inventory` | List my inventory (paginated, filterable) |
| `POST` | `/stores/me/inventory` | Add a product to my inventory (product_id, price, qty) |
| `PUT` | `/stores/me/inventory/{product_id}` | Update price/quantity for a product |
| `PATCH` | `/stores/me/inventory/{product_id}/stock` | Quick stock adjustment (+/- N) |
| `DELETE` | `/stores/me/inventory/{product_id}` | Remove product from my inventory |
| `POST` | `/stores/me/inventory/bulk` | Bulk upload via CSV |
| `GET` | `/products/search?q=` | Search master catalog to find products to add |

### Real-Time Inventory Sync & Socket Broadcast

```
┌──────────────────┐         ┌─────────────┐         ┌──────────────────────┐
│  Seller 2-Col    │────────▶│  FastAPI     │────────▶│  DB + Search Index   │
│  Inventory + FAB │         │  Backend     │         │  (Private Margin OK) │
└──────────────────┘         └──────┬───────┘         └──────────────────────┘
                                    │
                             WebSocket Broadcast (/ws/feed)
                                    │ (public fields only — NO margin/cost!)
                                    ▼
                             ┌──────────────┐
                             │ Customer Feed│ (auto-refreshes nearby items)
                             └──────────────┘
```

**Write path:** Seller adds/updates stock via FAB modal or +/- stepper → API writes to DB (including private `cost_price` and `profit_margin_pct`) → updates Search Index → immediately broadcasts `/ws/feed` socket event so open Customer views refresh live.

**Privacy Rule:** `cost_price` and `profit_margin_pct` are strictly filtered out of all `/customer/*`, `/products/*`, and `/ws/feed` payloads.

---

## Acceptance Criteria

- [ ] Store owner logs in via verified phone OTP and validates store address with Head Office to get a verifiable Store Number & Store ID (selectable dummy step in MVP)
- [ ] Inventory displays as a **2-column image card grid** showing stock left, cost/price, and private profit margin
- [ ] Bottom-right **Floating Action Button (FAB)** opens a well-spaced overlay modal to create custom products with picture, pricing, and private profit margin
- [ ] Private profit margin and cost price are NEVER returned in customer-facing APIs or WebSocket events
- [ ] Adding or updating inventory immediately emits a WebSocket `/ws/feed` event that refreshes nearby customer feeds
- [ ] Low-stock indicator highlights items when quantity ≤ threshold
- [ ] Marking a product "unavailable" immediately removes it from customer search

---

## MVP Scope

| In Scope | Out of Scope (Phase 2) |
|----------|----------------------|
| Dummy Head-Office store address validation → Store Number & ID | Automated GST/FSSAI document OCR |
| 2-column image card inventory + FAB overlay add modal | POS integration (auto-sync from billing software) |
| Seller custom product creation (name, picture, price, private margin) | Barcode scanner for quick add |
| Instant WebSocket broadcast to refresh customer feed | Automated ML restock suggestions |
| Quick +/- stock updates & availability toggle | CSV bulk upload (Phase 2) |
