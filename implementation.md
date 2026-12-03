# Kirana Mart — Implementation Guide

> End-to-end build plan for a fully functional MVP.

---

## 1. Project Structure (Optimized MVP + Scale Path)

> **MVP Note:** To run immediately on any workstation without Docker/PostGIS/Redis overhead, the MVP pairs a **Python FastAPI + SQLite + BM25/FTS5 Search + Native WebSocket** backend with a **unified React + Vite + TypeScript + Tailwind** frontend (housing both the Customer Blinkit/Zepto flow and the Seller 3-tab flow behind a post-login Role Picker).

```
Kirana-Mart/
├── api/
│   └── index.py                       # Vercel Python ASGI entrypoint exporting backend app
├── vercel.json                        # Single-project Vercel build & routes (/api/* + frontend/dist)
├── requirements.txt                   # Root Python deps for Vercel @vercel/python
├── backend/
│   ├── app/
│   │   ├── main.py                    # FastAPI app + CORS + cold-start init + WebSocket endpoints
│   │   ├── config.py                  # Settings + Postgres/SQLite URL normalization
│   │   ├── database.py                # Async SQLite / Postgres SQLAlchemy setup (NullPool on Vercel)
│   │   ├── models.py                  # Users, Stores, Products, Inventory, Orders, Transactions, SyncEvents
│   │   ├── schemas.py                 # Pydantic schemas (strictly separates seller private vs customer public payloads)
│   │   ├── search_engine.py           # Elasticsearch-compatible BM25 + fuzzy search & cross-worker freshness sync
│   │   ├── ws_manager.py              # Hybrid WS broadcaster + SyncEvent writer
│   │   ├── seed.py                    # Idempotent seed data (race-safe for serverless)
│   │   └── routers/
│   │       ├── auth.py                # Phone OTP + Role Picker + Head-Office Store Validation
│   │       ├── customer.py            # Categorized feed, radius ETA reshuffling, ES-style search, cart checkout
│   │       ├── seller.py              # 3-tab APIs: Tab 1 Insights/Txns, Tab 2 2-col Inventory + FAB add, Tab 3 Orders
│   │       └── events.py              # HTTP delta sync endpoints (/api/events/*) for Vercel fallback
│   ├── tests/
│   │   └── test_api.py                # Automated pytest suite covering auth, radius reshuffling, privacy & WS sync
│   └── requirements.txt
│
├── frontend/                          # Unified Web PWA (React 19 + Vite + Tailwind CSS — untouched)
│   ├── src/
│   │   ├── api/                       # Typed REST & WebSocket client hooks
│   │   ├── components/
│   │   │   ├── LoginScreen.tsx        # Verified phone OTP login
│   │   │   ├── RoleSelector.tsx       # First post-login screen: Customer ("User") vs Seller
│   │   │   ├── customer/              # Blinkit/Zepto categorized browse, radius picker, ES search, sponsored tail, cart
│   │   │   └── seller/                # HO verification step + 3-Tab Dashboard (Insights, 2-Col Inventory+FAB Modal, Orders)
│   │   ├── App.tsx
│   │   └── main.tsx
│   └── package.json
│
├── mobile/                            # Separate Phone & Tablet App (React Native + Expo SDK 58)
│   ├── src/
│   │   ├── api/client.ts              # Auto-detects Web / Android 10.0.2.2 / LAN URL + WebSockets
│   │   ├── components/ProductArtwork.tsx
│   │   ├── screens/
│   │   │   ├── LoginScreen.tsx
│   │   │   ├── RoleSelectorScreen.tsx # Adaptive stacked (phone) / 2-column (tablet) role cards
│   │   │   ├── CustomerScreen.tsx     # Adaptive 2–4 col grid, radius selector, categories, sponsored tail
│   │   │   ├── StoreVerificationScreen.tsx
│   │   │   └── SellerScreen.tsx       # Strictly 3 tabs, 2-col inventory grid + FAB overlay modal
│   │   ├── theme.ts                   # Responsive phone & tablet breakpoints (useWindowDimensions)
│   │   └── types.ts
│   ├── App.tsx
│   └── package.json
│
├── docs/                              # Condensed specs, cross-check report & Stitch mockups
│   ├── cross-check-report.md
│   ├── mvp-flow-spec.md
│   └── mockups/
├── features/                          # Detailed feature specs (01–08)
├── architecture.md                    # System architecture & data schemas
└── implementation.md                  # This guide
```

---

## 2. Environment Setup (Zero-Docker Local MVP)

### Prerequisites
- Python 3.11+
- Node.js 20+ (with npm)

### Quick Start (MVP)

```bash
# 1. Start Backend (FastAPI + SQLite + WebSockets)
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# 2. Start Unified Web Frontend (Customer + Seller PWA)
cd frontend
npm install
npm run dev

# 3. Start Separate Phone & Tablet Mobile App (Expo / iOS / Android / Tablet Web)
cd mobile
npm install
npx expo start          # Scan QR with Expo Go on iPhone/iPad/Android phone/tablet
# or: npx expo start --web --port 8081
```

*(Production Docker Compose stack with PostgreSQL + PostGIS, Redis, Elasticsearch, and OSRM remains documented below for Phase 2 scaling.)*

### Production Local Stack (Optional Phase 2 docker-compose.yml)

```yaml
version: "3.9"

services:
  db:
    image: postgis/postgis:16-3.4
    environment:
      POSTGRES_DB: kirana_mart
      POSTGRES_USER: kirana
      POSTGRES_PASSWORD: kirana_dev_password
    ports:
      - "5432:5432"
    volumes:
      - pgdata:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"

  osrm:
    image: osrm/osrm-backend:latest
    ports:
      - "5000:5000"
    volumes:
      - ./osrm-data:/data
    command: osrm-routed --algorithm mld /data/india-latest.osrm

  api:
    build: ./backend
    ports:
      - "8000:8000"
    environment:
      DATABASE_URL: postgresql+asyncpg://kirana:kirana_dev_password@db:5432/kirana_mart
      REDIS_URL: redis://redis:6379/0
      OSRM_URL: http://osrm:5000
      RAZORPAY_KEY_ID: ${RAZORPAY_KEY_ID}
      RAZORPAY_KEY_SECRET: ${RAZORPAY_KEY_SECRET}
      FIREBASE_CREDENTIALS: ${FIREBASE_CREDENTIALS}
      JWT_SECRET: ${JWT_SECRET}
    depends_on:
      - db
      - redis

volumes:
  pgdata:
```

### Backend Setup

```bash
# Create virtual environment
cd backend
python -m venv venv
source venv/bin/activate  # or venv\Scripts\activate on Windows

# Install dependencies
pip install -r requirements.txt

# Run migrations
alembic upgrade head

# Seed sample data
python -m app.seeds.seed_data

# Start the server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### requirements.txt

```
fastapi==0.115.0
uvicorn[standard]==0.30.0
sqlalchemy[asyncio]==2.0.35
asyncpg==0.29.0
geoalchemy2==0.15.0
alembic==1.13.0
pydantic==2.9.0
pydantic-settings==2.5.0
redis[hiredis]==5.1.0
httpx==0.27.0
ortools==9.10.4067
firebase-admin==6.5.0
razorpay==1.4.2
python-jose[cryptography]==3.3.0
passlib==1.7.4
celery[redis]==5.4.0
Pillow==10.4.0
python-multipart==0.0.9
```

---

## 3. Implementation Phases

### Phase 1: Foundation (Week 1-2)

**Goal:** Database, auth, basic CRUD — the app can register users and stores.

#### 3.1 Database Models & Migrations

```python
# app/models/store.py
from sqlalchemy import Column, String, Boolean, Float, ForeignKey, JSON
from sqlalchemy.dialects.postgresql import UUID
from geoalchemy2 import Geography
import uuid

from app.database import Base

class Store(Base):
    __tablename__ = "stores"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    owner_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    name = Column(String(255), nullable=False)
    address = Column(String(500), nullable=False)
    location = Column(Geography(geometry_type="POINT", srid=4326), nullable=False)
    is_active = Column(Boolean, default=True)
    rating = Column(Float, default=0.0)
    operating_hours = Column(JSON, default=dict)
    commission_rate = Column(Float, default=0.10)  # 10% default
```

```python
# app/models/inventory.py
class StoreInventory(Base):
    __tablename__ = "store_inventory"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    store_id = Column(UUID(as_uuid=True), ForeignKey("stores.id"), nullable=False)
    product_id = Column(UUID(as_uuid=True), ForeignKey("products.id"), nullable=False)
    price = Column(Numeric(10, 2), nullable=False)
    quantity = Column(Integer, default=0)
    low_stock_threshold = Column(Integer, default=5)
    is_available = Column(Boolean, default=True)

    __table_args__ = (
        UniqueConstraint("store_id", "product_id", name="uq_store_product"),
        Index("idx_store_inventory_geo", "store_id"),  # for join with stores.location
    )
```

#### 3.2 Auth Flow (Firebase Phone OTP + JWT)

```python
# app/routers/auth.py
from fastapi import APIRouter, Depends, HTTPException
from firebase_admin import auth as firebase_auth
from app.services.auth_service import create_jwt_token, get_or_create_user

router = APIRouter(prefix="/auth", tags=["auth"])

@router.post("/verify-token")
async def verify_firebase_token(firebase_token: str, db=Depends(get_db)):
    """
    Client sends Firebase ID token after phone OTP verification.
    Backend verifies it and issues a JWT for subsequent API calls.
    """
    try:
        decoded = firebase_auth.verify_id_token(firebase_token)
        phone = decoded["phone_number"]
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid Firebase token")

    user = await get_or_create_user(db, phone=phone)
    jwt_token = create_jwt_token(user_id=str(user.id), role=user.role)
    return {"access_token": jwt_token, "user": user}
```

#### 3.3 Geospatial Store Queries

```python
# app/services/inventory_service.py
from geoalchemy2.functions import ST_DWithin, ST_Distance, ST_MakePoint
from sqlalchemy import select, func

async def find_stores_with_product(
    db, product_id: str, lat: float, lng: float, radius_km: float = 3.0
):
    """Find all stores within radius_km that have a product in stock."""
    customer_point = func.ST_SetSRID(ST_MakePoint(lng, lat), 4326)
    radius_meters = radius_km * 1000

    query = (
        select(Store, StoreInventory)
        .join(StoreInventory, Store.id == StoreInventory.store_id)
        .where(
            StoreInventory.product_id == product_id,
            StoreInventory.is_available == True,
            StoreInventory.quantity > 0,
            ST_DWithin(Store.location, customer_point, radius_meters),
        )
        .order_by(ST_Distance(Store.location, customer_point))
    )
    result = await db.execute(query)
    return result.all()
```

---

### Phase 2: Fulfillment Engine (Week 3-4)

**Goal:** The core algorithm — given an order, compute the optimal store combination and route.

#### 3.4 Weighted Set Cover Algorithm

```python
# app/engine/set_cover.py
from dataclasses import dataclass

@dataclass
class StoreCandidate:
    store_id: str
    store_name: str
    location: tuple[float, float]  # (lat, lng)
    available_items: set[str]       # set of product_ids in stock
    distance_to_customer: float     # km

def weighted_set_cover(
    order_items: set[str],
    candidates: list[StoreCandidate],
    max_stores: int = 3
) -> list[tuple[StoreCandidate, set[str]]]:
    """
    Greedy Weighted Set Cover:
    Select minimum stores to cover all order items,
    preferring stores that cover more items per km of distance.

    Returns: List of (store, assigned_items) tuples
    """
    uncovered = set(order_items)
    selected: list[tuple[StoreCandidate, set[str]]] = []
    used_stores: set[str] = set()

    while uncovered and len(selected) < max_stores:
        best_store = None
        best_score = -1
        best_covered = set()

        for candidate in candidates:
            if candidate.store_id in used_stores:
                continue

            # Items this store can cover that haven't been covered yet
            coverable = candidate.available_items & uncovered
            if not coverable:
                continue

            # Score: items covered / distance (higher is better)
            # Add small epsilon to avoid division by zero
            score = len(coverable) / (candidate.distance_to_customer + 0.01)

            # Bonus: strongly prefer single-store fulfillment
            if coverable == uncovered:
                score *= 10  # Heavy bonus for full coverage

            if score > best_score:
                best_score = score
                best_store = candidate
                best_covered = coverable

        if best_store is None:
            break  # No store can cover remaining items

        selected.append((best_store, best_covered))
        used_stores.add(best_store.store_id)
        uncovered -= best_covered

    if uncovered:
        # Some items can't be fulfilled — flag for partial order handling
        return selected, uncovered
    
    return selected, set()
```

#### 3.5 Route Optimizer (TSP for ≤3 stops)

```python
# app/engine/route_optimizer.py
from itertools import permutations
import httpx

async def optimize_route(
    rider_location: tuple[float, float],
    store_locations: list[tuple[str, tuple[float, float]]],  # (store_id, (lat,lng))
    customer_location: tuple[float, float],
    osrm_url: str = "http://localhost:5000"
) -> dict:
    """
    For ≤3 stores, try all permutations and pick the fastest route.
    Uses OSRM for real road-network travel times.
    """
    if len(store_locations) == 1:
        # Only one store — route is trivial
        store_id, store_loc = store_locations[0]
        route = await get_osrm_route(
            osrm_url,
            [rider_location, store_loc, customer_location]
        )
        return {
            "store_order": [store_id],
            "total_time_seconds": route["duration"],
            "total_distance_meters": route["distance"],
            "geometry": route["geometry"]
        }

    # Try all permutations of store visit order
    best_route = None
    best_time = float("inf")
    best_order = None

    for perm in permutations(store_locations):
        waypoints = [rider_location]
        waypoints += [loc for _, loc in perm]
        waypoints.append(customer_location)

        route = await get_osrm_route(osrm_url, waypoints)
        if route["duration"] < best_time:
            best_time = route["duration"]
            best_route = route
            best_order = [store_id for store_id, _ in perm]

    return {
        "store_order": best_order,
        "total_time_seconds": best_time,
        "total_distance_meters": best_route["distance"],
        "geometry": best_route["geometry"],
        "legs": best_route["legs"]
    }


async def get_osrm_route(osrm_url: str, waypoints: list[tuple[float, float]]) -> dict:
    """Call OSRM routing API for a sequence of waypoints."""
    coords = ";".join(f"{lng},{lat}" for lat, lng in waypoints)
    url = f"{osrm_url}/route/v1/driving/{coords}?overview=full&steps=true"

    async with httpx.AsyncClient() as client:
        resp = await client.get(url)
        data = resp.json()

    if data["code"] != "Ok":
        raise Exception(f"OSRM routing failed: {data.get('message')}")

    route = data["routes"][0]
    return {
        "duration": route["duration"],      # seconds
        "distance": route["distance"],      # meters
        "geometry": route["geometry"],       # encoded polyline
        "legs": [
            {"duration": leg["duration"], "distance": leg["distance"]}
            for leg in route["legs"]
        ]
    }
```

#### 3.6 Rider Assignment

```python
# app/engine/rider_assigner.py
import redis.asyncio as redis

async def assign_nearest_rider(
    redis_client: redis.Redis,
    first_store_location: tuple[float, float],
    radius_km: float = 2.0
) -> dict | None:
    """
    Find the nearest online rider to the first pickup store.
    Rider locations are stored in Redis GEO set, updated every 10 seconds.
    """
    lat, lng = first_store_location

    # GEOSEARCH: find riders within radius, sorted by distance
    results = await redis_client.geosearch(
        "rider_locations",
        longitude=lng,
        latitude=lat,
        radius=radius_km,
        unit="km",
        sort="ASC",
        count=5,
        withcoord=True,
        withdist=True
    )

    for rider_id, distance, (r_lng, r_lat) in results:
        # Check if rider is actually available (not on another delivery)
        status = await redis_client.hget(f"rider:{rider_id}", "status")
        if status == b"online":
            return {
                "rider_id": rider_id.decode(),
                "distance_km": distance,
                "location": (r_lat, r_lng)
            }

    return None  # No available rider nearby
```

#### 3.7 Fulfillment Orchestrator

```python
# app/engine/fulfillment.py
from app.engine.set_cover import weighted_set_cover, StoreCandidate
from app.engine.route_optimizer import optimize_route
from app.engine.rider_assigner import assign_nearest_rider

async def compute_fulfillment_plan(
    db, redis_client, order_items: list[dict],
    customer_lat: float, customer_lng: float,
    search_radius_km: float = 3.0
) -> dict:
    """
    Master orchestrator: takes an order, returns a complete fulfillment plan
    with store assignments, optimized route, and assigned rider.
    """
    product_ids = {item["product_id"] for item in order_items}

    # Step 1: Find candidate stores with inventory
    candidates = await find_candidate_stores(
        db, product_ids, customer_lat, customer_lng, search_radius_km
    )

    if not candidates:
        raise NoStoresAvailableError("No stores nearby carry these items")

    # Step 2: Run Weighted Set Cover
    selected_stores, unfulfilled = weighted_set_cover(product_ids, candidates)

    if unfulfilled:
        raise PartialFulfillmentError(
            f"Cannot fulfill items: {unfulfilled}",
            fulfilled_stores=selected_stores,
            unfulfilled_items=unfulfilled
        )

    # Step 3: Optimize pickup route
    store_locations = [
        (store.store_id, store.location) for store, _ in selected_stores
    ]
    route = await optimize_route(
        rider_location=None,  # Will be set after rider assignment
        store_locations=store_locations,
        customer_location=(customer_lat, customer_lng)
    )

    # Step 4: Assign rider
    first_store = selected_stores[0][0]  # First store in route order
    rider = await assign_nearest_rider(
        redis_client, first_store.location
    )

    if not rider:
        raise NoRiderAvailableError("No riders available nearby")

    # Recompute route with actual rider location
    route = await optimize_route(
        rider_location=rider["location"],
        store_locations=store_locations,
        customer_location=(customer_lat, customer_lng)
    )

    # Step 5: Build fulfillment plan
    return {
        "stores": [
            {
                "store_id": store.store_id,
                "store_name": store.store_name,
                "items": list(items),
                "pickup_sequence": idx + 1
            }
            for idx, (store, items) in enumerate(selected_stores)
        ],
        "route": route,
        "rider": rider,
        "estimated_delivery_minutes": round(route["total_time_seconds"] / 60) + 4 * len(selected_stores)
        # Add ~4 min per store for pickup time
    }
```

---

### Phase 3: Order Flow & Payments (Week 5-6)

**Goal:** End-to-end order placement → payment → fulfillment → delivery.

#### 3.8 Order State Machine

```python
# app/models/order.py
from enum import Enum

class OrderStatus(str, Enum):
    PLACED = "placed"           # Customer submitted order
    CONFIRMED = "confirmed"     # Fulfillment plan computed, rider assigned
    PICKING = "picking"         # Rider at store, picking up items
    PICKED = "picked"           # All items picked up
    DELIVERING = "delivering"   # Rider en route to customer
    DELIVERED = "delivered"     # Customer received order
    CANCELLED = "cancelled"     # Order cancelled

# Valid transitions
TRANSITIONS = {
    OrderStatus.PLACED: [OrderStatus.CONFIRMED, OrderStatus.CANCELLED],
    OrderStatus.CONFIRMED: [OrderStatus.PICKING, OrderStatus.CANCELLED],
    OrderStatus.PICKING: [OrderStatus.PICKED, OrderStatus.CANCELLED],
    OrderStatus.PICKED: [OrderStatus.DELIVERING],
    OrderStatus.DELIVERING: [OrderStatus.DELIVERED],
}
```

#### 3.9 Order Placement Endpoint

```python
# app/routers/orders.py
@router.post("/orders", response_model=OrderResponse)
async def place_order(
    order_in: OrderCreate,
    current_user=Depends(get_current_customer),
    db=Depends(get_db),
    redis=Depends(get_redis)
):
    # 1. Validate cart items exist
    # 2. Compute fulfillment plan
    plan = await compute_fulfillment_plan(
        db, redis,
        order_items=order_in.items,
        customer_lat=order_in.delivery_lat,
        customer_lng=order_in.delivery_lng
    )

    # 3. Calculate pricing
    subtotal = sum(item.quantity * item.unit_price for item in order_in.items)
    delivery_fee = calculate_delivery_fee(plan["route"]["total_distance_meters"])
    platform_fee = round(subtotal * 0.02, 2)  # 2% platform fee

    # 4. Create Razorpay order
    razorpay_order = razorpay_client.order.create({
        "amount": int((subtotal + delivery_fee + platform_fee) * 100),  # paise
        "currency": "INR",
        "receipt": f"order_{uuid.uuid4().hex[:8]}"
    })

    # 5. Create order in DB
    order = await create_order(
        db,
        customer_id=current_user.id,
        items=order_in.items,
        fulfillment_plan=plan,
        subtotal=subtotal,
        delivery_fee=delivery_fee,
        platform_fee=platform_fee,
        razorpay_order_id=razorpay_order["id"]
    )

    # 6. Reserve inventory (decrement quantity in Redis + DB)
    await reserve_inventory(db, redis, plan)

    # 7. Notify rider + stores
    await notify_rider(plan["rider"]["rider_id"], order.id)
    for store_plan in plan["stores"]:
        await notify_store(store_plan["store_id"], order.id)

    return order
```

#### 3.10 Payment Webhook

```python
# app/routers/payments.py
@router.post("/payments/webhook")
async def razorpay_webhook(request: Request, db=Depends(get_db)):
    body = await request.body()
    signature = request.headers.get("X-Razorpay-Signature")

    # Verify webhook signature
    if not razorpay_client.utility.verify_webhook_signature(
        body.decode(), signature, WEBHOOK_SECRET
    ):
        raise HTTPException(status_code=400, detail="Invalid signature")

    event = await request.json()

    if event["event"] == "payment.captured":
        payment_id = event["payload"]["payment"]["entity"]["id"]
        order_id = event["payload"]["payment"]["entity"]["notes"]["order_id"]
        await mark_payment_captured(db, order_id, payment_id)
        await update_order_status(db, order_id, OrderStatus.CONFIRMED)
```

---

### Phase 4: Mobile Apps (Week 7-9)

**Goal:** Customer and Rider apps with core flows.

#### 3.11 Customer App — Key Screens

| Screen | Features |
|--------|----------|
| **Home** | Location picker, category browse, search bar, featured products |
| **Search** | Full-text product search with filters (category, price range) |
| **Product Detail** | Price (cheapest nearby), available stores, add to cart |
| **Cart** | Item list, quantity edit, delivery address, price breakdown |
| **Checkout** | Razorpay payment sheet (UPI/Card/Wallet) |
| **Order Tracking** | Live map with rider location, order status timeline, ETA |
| **Order History** | Past orders, reorder, rate store/rider |

#### 3.12 Rider App — Key Screens

| Screen | Features |
|--------|----------|
| **Home** | Online/offline toggle, earnings summary, incoming order alerts |
| **Delivery** | Pickup list per store, turn-by-turn navigation, item checklist |
| **Navigation** | Integrated maps (Google Maps intent or in-app) |
| **Earnings** | Daily/weekly earnings, delivery count, incentives |

#### 3.13 Real-time Rider Tracking

```typescript
// mobile/shared/hooks/useRiderTracking.ts
import { useEffect, useState } from 'react';

export function useRiderTracking(orderId: string) {
  const [riderLocation, setRiderLocation] = useState(null);
  const [eta, setEta] = useState(null);

  useEffect(() => {
    // Connect to WebSocket for live updates
    const ws = new WebSocket(`wss://api.kiranamart.in/ws/tracking/${orderId}`);

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      setRiderLocation({ lat: data.lat, lng: data.lng });
      setEta(data.eta_minutes);
    };

    return () => ws.close();
  }, [orderId]);

  return { riderLocation, eta };
}
```

```python
# Backend: WebSocket endpoint for live tracking
# app/routers/tracking.py
from fastapi import WebSocket

@router.websocket("/ws/tracking/{order_id}")
async def track_order(websocket: WebSocket, order_id: str):
    await websocket.accept()
    pubsub = redis_client.pubsub()
    await pubsub.subscribe(f"rider_location:{order_id}")

    try:
        async for message in pubsub.listen():
            if message["type"] == "message":
                await websocket.send_text(message["data"])
    except WebSocketDisconnect:
        await pubsub.unsubscribe(f"rider_location:{order_id}")
```

---

### Phase 5: Store Dashboard & Inventory (Week 10-11)

**Goal:** Store owners can manage their inventory and accept orders.

#### 3.14 Store Dashboard Pages

| Page | Features |
|------|----------|
| **Dashboard** | Today's orders, revenue, top products, stock alerts |
| **Inventory** | Product list with stock/price edit, bulk upload (CSV), low stock alerts |
| **Orders** | Incoming orders with accept/reject, item availability confirmation |
| **Payouts** | Earnings history, pending payouts, commission breakdown |
| **Settings** | Operating hours, store info, notification preferences |

#### 3.15 Inventory Bulk Upload

```python
# app/routers/inventory.py
@router.post("/stores/me/inventory/bulk")
async def bulk_upload_inventory(
    file: UploadFile,
    current_user=Depends(get_current_store_owner),
    db=Depends(get_db),
    redis=Depends(get_redis)
):
    """Upload CSV: product_name, brand, price, quantity, category"""
    import csv, io
    content = await file.read()
    reader = csv.DictReader(io.StringIO(content.decode()))

    results = {"created": 0, "updated": 0, "errors": []}

    for row in reader:
        try:
            product = await find_or_create_product(db, row)
            await upsert_inventory(
                db, redis,
                store_id=current_user.store_id,
                product_id=product.id,
                price=float(row["price"]),
                quantity=int(row["quantity"])
            )
            results["updated" if product.existed else "created"] += 1
        except Exception as e:
            results["errors"].append({"row": row, "error": str(e)})

    return results
```

---

### Phase 6: Polish & Launch (Week 12)

**Goal:** Testing, monitoring, seed data, and deploy.

| Task | Detail |
|------|--------|
| **Seed master product catalog** | Scrape/import ~2000 common kirana items (dal, rice, soap, etc.) with images |
| **Load testing** | Simulate 100 concurrent orders with Locust |
| **Monitoring** | Sentry for errors, basic Prometheus metrics on fulfillment times |
| **Deploy** | Docker containers on Railway or AWS ECS |
| **Onboard 10 pilot stores** | In-person onboarding, install store dashboard, initial inventory upload |
| **Beta launch** | Invite-only customer beta in a 5km radius |

---

## 4. Key Configuration (.env)

```env
# Database
DATABASE_URL=postgresql+asyncpg://kirana:password@localhost:5432/kirana_mart

# Redis
REDIS_URL=redis://localhost:6379/0

# Routing
OSRM_URL=http://localhost:5000
# OR: GOOGLE_MAPS_API_KEY=AIza...

# Firebase (Auth + Push)
FIREBASE_CREDENTIALS=./firebase-service-account.json

# Payments
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...

# JWT
JWT_SECRET=your-256-bit-secret
JWT_ALGORITHM=HS256
JWT_EXPIRY_HOURS=72

# App
SEARCH_RADIUS_KM=3.0
MAX_STORES_PER_ORDER=3
DEFAULT_COMMISSION_RATE=0.10
MIN_DELIVERY_FEE=15
PER_KM_DELIVERY_FEE=5
```

---

## 5. Testing Strategy

| Layer | Tool | What to test |
|-------|------|-------------|
| **Unit** | pytest | Set cover algorithm (edge cases: 0 stores, partial coverage, single store), route optimizer, pricing logic |
| **Integration** | pytest + testcontainers | PostGIS queries return correct stores, inventory reservation atomicity, order state transitions |
| **API** | pytest + httpx (FastAPI TestClient) | All endpoints with valid/invalid auth, edge cases, error responses |
| **Load** | Locust | 100 concurrent orders → fulfillment engine must respond in <500ms |
| **E2E** | Detox (React Native) | Customer flow: search → add to cart → checkout → track delivery |

### Critical Algorithm Tests

```python
# tests/test_set_cover.py

def test_single_store_covers_all():
    """When one store has everything, it should be selected alone."""
    candidates = [
        StoreCandidate("s1", "Store 1", (28.6, 77.2), {"a","b","c"}, 1.0),
        StoreCandidate("s2", "Store 2", (28.6, 77.2), {"a","b"}, 0.5),
    ]
    selected, unfulfilled = weighted_set_cover({"a","b","c"}, candidates)
    assert len(selected) == 1
    assert selected[0][0].store_id == "s1"
    assert unfulfilled == set()

def test_two_stores_needed():
    """When no single store covers all, pick minimum combination."""
    candidates = [
        StoreCandidate("s1", "Store 1", (28.6, 77.2), {"a","b"}, 0.5),
        StoreCandidate("s2", "Store 2", (28.6, 77.2), {"c","d"}, 0.7),
        StoreCandidate("s3", "Store 3", (28.6, 77.2), {"a"}, 0.3),
    ]
    selected, unfulfilled = weighted_set_cover({"a","b","c","d"}, candidates)
    assert len(selected) == 2
    assert unfulfilled == set()

def test_partial_fulfillment():
    """When items can't be fully covered, return unfulfilled set."""
    candidates = [
        StoreCandidate("s1", "Store 1", (28.6, 77.2), {"a","b"}, 1.0),
    ]
    selected, unfulfilled = weighted_set_cover({"a","b","c"}, candidates)
    assert unfulfilled == {"c"}

def test_prefers_closer_store():
    """Given equal coverage, prefer the closer store."""
    candidates = [
        StoreCandidate("s1", "Far Store", (28.6, 77.2), {"a","b","c"}, 3.0),
        StoreCandidate("s2", "Near Store", (28.6, 77.2), {"a","b","c"}, 0.5),
    ]
    selected, _ = weighted_set_cover({"a","b","c"}, candidates)
    assert selected[0][0].store_id == "s2"
```

---

## 6. Revenue Model

| Revenue Stream | Detail |
|---------------|--------|
| **Store Commission** | 8-12% on each item sold through the platform |
| **Delivery Fee** | ₹15 base + ₹5/km, charged to customer |
| **Platform Fee** | 2% convenience fee on order total |
| **Featured Listings** | Stores pay to appear higher in search results (Phase 2) |
| **Advertising** | Brand promotions and banner ads in customer app (Phase 3) |
