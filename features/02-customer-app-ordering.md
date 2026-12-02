# Feature: Customer App & Ordering

## Overview

The customer-facing experience inside the unified Kirana-Mart app (entered right after phone login → Role Picker → `Customer / User`). Modeled after **Blinkit & Zepto**, it runs an **Elasticsearch-style ranked search & aggregation** over real kirana inventory within a user-selectable radius (**3 km / 5 km / 10 km / 15 km**; default **10 km**). Changing the radius reshuffles nearby inventory from the backend and dynamically updates estimated delivery time. Categories lead into item lists, sponsored/promoted items appear at the bottom end, and a live WebSocket connection refreshes the feed automatically whenever sellers update inventory.

---

## User Stories

1. **As a customer**, after phone login, I want to pick the **User (Customer)** role on the entry screen so I immediately enter the shopping interface.

2. **As a customer**, I want to choose my **search radius (3 km, 5 km, 10 km, or 15 km)** from nearby kirana stores and see the backend reshuffle available inventory and adjust the delivery ETA accordingly.

3. **As a customer**, I want a **Blinkit-style categorized home screen** where tapping any category opens the list of available items aggregated across nearby stores.

4. **As a customer**, I want fast **Elasticsearch-style search** (instant matching, typo tolerance, relevance ranking) across aggregated local inventory.

5. **As a customer**, I want to discover relevant **Sponsored / Promoted** products and store offers at the bottom of the feed.

6. **As a customer**, I want my feed to **refresh automatically over WebSockets** whenever a nearby seller uploads or updates inventory.

7. **As a customer**, I want to add items to my cart and place an order so nearby verified stores fulfill it.

---

## Screen-by-Screen Specification

### 1. Post-Login Role Chooser → Customer Home Screen (Blinkit / Zepto Style)

```
┌─────────────────────────────────────────┐
│ 📍 Indiranagar, BLR   [Radius: 10km ▼]  │
│ ⚡ Delivery in ~22–28 mins · 8 stores    │
├─────────────────────────────────────────┤
│ 🔍 Search atta, milk, dal, snacks...    │
├─────────────────────────────────────────┤
│  Shop by Category (tap to open items)   │
│  [🥬 Vegetables]    [🥛 Dairy & Bread]  │
│  [🍚 Atta & Dal]    [🍪 Snacks]         │
│  [🥤 Beverages]     [🧴 Personal Care]  │
│  [🧹 Household]     [🍳 Breakfast]      │
├─────────────────────────────────────────┤
│  ✨ Sponsored & Promoted Near You       │
│  [Promoted Item]    [Promoted Item]     │
├─────────────────────────────────────────┤
│  [🛒 2 items · ₹185 · View Cart →]      │
└─────────────────────────────────────────┘
```

**Data & Behavior:**
- **Radius Selector (`3km` / `5km` / `10km` / `15km`)**: Triggers `GET /api/customer/feed?radius={r}`, which filters verified stores within `r` km, reshuffles aggregated inventory by relevance/distance/stock, and updates the ETA banner (`12–16 min` @ 3 km, `16–22 min` @ 5 km, `22–28 min` @ 10 km, `28–38 min` @ 15 km).
- **Categorized Drill-Down**: Clicking any category opens the Category Items view listing available products, best nearby price, store count (`3 stores nearby`), and `+ Add` stepper.
- **Sponsored Tail**: Bottom section surfaces `is_sponsored = true` inventory items within the active radius.
- **Live WebSocket Refresh**: Listens to `/ws/feed`; any seller inventory add/update triggers automatic re-fetch with a live indicator.

### 2. Category Items & Elasticsearch Search Screen

```
┌─────────────────────────────────────────┐
│ ← 🥛 Dairy & Bread · Radius: 10 km      │
│ 🔍 Filter or search across 14 items...  │
├─────────────────────────────────────────┤
│ ┌──────────────────┐ ┌────────────────┐ │
│ │ 🖼️ Amul Milk 1L  │ │ 🖼️ Paneer 200g │ │
│ │ ₹64 · 4 stores   │ │ ₹92 · 2 stores │ │
│ │ ⏱️ 22 mins [+Add] │ │ ⏱️ 24 mins [+] │ │
│ └──────────────────┘ └────────────────┘ │
├─────────────────────────────────────────┤
│  ✨ Sponsored / Promoted                │
│  [Organic A2 Ghee] [Artisan Sourdough]  │
└─────────────────────────────────────────┘
```

**Data:** Elasticsearch-compatible BM25 + fuzzy search across aggregated nearby inventory. Never exposes seller `cost_price` or `profit_margin_pct`.

### 3. Cart Screen

```
┌─────────────────────────────────┐
│ ← My Cart (4 items)            │
├─────────────────────────────────┤
│ Aashirvaad Atta 5kg     ₹265   │
│              [-] 1 [+]         │
│ Amul Taza Milk 1L        ₹30   │
│              [-] 2 [+]         │
│ Vim Dishwash Bar          ₹10   │
│              [-] 3 [+]         │
│ Maggi 2-min Noodles       ₹14   │
│              [-] 1 [+]         │
├─────────────────────────────────┤
│ Subtotal                 ₹379   │
│ Delivery fee              ₹25   │
│ Platform fee               ₹8   │
│ ─────────────────────────────── │
│ Total                    ₹412   │
├─────────────────────────────────┤
│ 📍 Deliver to: Sector 62, Noida│
│    [Change Address]             │
├─────────────────────────────────┤
│      [ 💳 Pay ₹412 ]           │
└─────────────────────────────────┘
```

### 4. Order Tracking Screen

```
┌─────────────────────────────────┐
│ ← Order #KM-2847               │
├─────────────────────────────────┤
│                                 │
│    ┌───────────────────────┐    │
│    │                       │    │
│    │     🗺️ LIVE MAP       │    │
│    │                       │    │
│    │  🏪──🛵──────────📍   │    │
│    │                       │    │
│    └───────────────────────┘    │
│                                 │
│  ETA: 12 minutes                │
│  Rider: Ramesh · ☎️ Call        │
│                                 │
├─────────────────────────────────┤
│  ✅ Order placed      4:32 PM  │
│  ✅ Order confirmed   4:32 PM  │
│  ✅ Picking up items  4:35 PM  │
│  🔵 On the way        4:40 PM  │
│  ⬜ Delivered                   │
├─────────────────────────────────┤
│  Picking from:                  │
│  📦 Sharma Store (3 items)     │
│  📦 Gupta Kirana (1 item)     │
└─────────────────────────────────┘
```

---

## Technical Specification

### Product Search & Dynamic Radius Feed API

```python
# GET /api/customer/feed?q=atta&lat=12.9716&lng=77.5946&radius=10&category=Dairy
# Returns categorized inventory aggregated from verified stores within `radius` km,
# reshuffled by distance + relevance + stock, dynamic delivery ETA, and bottom sponsored items.

@router.get("/api/customer/feed")
async def get_customer_feed(
    q: str = "",
    lat: float = Query(default=12.9716),
    lng: float = Query(default=77.5946),
    radius: float = Query(default=10.0),  # 3 | 5 | 10 | 15 km
    category: str | None = None,
):
    """
    1. Filter verified active stores within `radius` km (Haversine / PostGIS ST_DWithin).
    2. Run Elasticsearch-compatible BM25 + fuzzy match over aggregated inventory.
    3. Reshuffle results by relevance, distance, and stock availability.
    4. Compute radius-adjusted ETA window (e.g., 12-16 mins @ 3km, 22-28 mins @ 10km).
    5. Return categories, matching items (NO private seller cost/margin!), and sponsored tail.
    """
```

### Cart Validation (Pre-Checkout)

Before checkout, validate that the cart can actually be fulfilled:

```python
async def validate_cart(cart_items, customer_lat, customer_lng, db, redis):
    """
    Pre-flight check: can the fulfillment engine satisfy this cart?
    Returns availability status per item.
    """
    results = []
    for item in cart_items:
        stores = await find_stores_with_product(
            db, item.product_id, customer_lat, customer_lng
        )
        if not stores:
            results.append({
                "product_id": item.product_id,
                "status": "unavailable",
                "message": "Not available from any nearby store"
            })
        elif all(s.quantity < item.quantity for s in stores):
            results.append({
                "product_id": item.product_id,
                "status": "insufficient_quantity",
                "max_available": max(s.quantity for s in stores)
            })
        else:
            best_price = min(s.price for s in stores)
            results.append({
                "product_id": item.product_id,
                "status": "available",
                "best_price": best_price
            })
    return results
```

---

## Acceptance Criteria

- [ ] Customer selects "User (Customer)" role directly after phone OTP login
- [ ] Customer can toggle search radius (3 / 5 / 10 / 15 km; default 10 km) and see backend-reshuffled inventory + updated delivery ETA
- [ ] Categorized Blinkit/Zepto-style home opens category item lists cleanly
- [ ] Elasticsearch-style search returns ranked & fuzzy-matched aggregated products within 300ms
- [ ] Bottom of feed renders relevant Sponsored / Promoted products
- [ ] WebSocket `/ws/feed` refreshes customer inventory automatically when any seller updates stock or adds a product
- [ ] Cart validation & checkout deducts store stock and records store transactions

---

## MVP Scope

| In Scope | Out of Scope (Phase 2) |
|----------|----------------------|
| Post-login Role Picker → Customer UI | Personalized ML recommendations |
| Dynamic radius selector (3–15 km) + ETA reshuffling | Multiple saved delivery addresses |
| Blinkit-style category grid → item list + search | Live Razorpay checkout (simulated UPI/Card in MVP) |
| Bottom Sponsored / Promoted products section | Subscription / recurring orders |
| Real-time WebSocket feed auto-refresh | In-app chat with rider |
