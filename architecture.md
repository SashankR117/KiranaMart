# Kirana Mart — System Architecture

## 1. Vision

Kirana Mart is a hyperlocal delivery platform that digitizes existing kirana stores and general stores into a distributed fulfillment network — eliminating the need for dark stores. Orders are intelligently routed across nearby stores using a **Weighted Set Cover + TSP optimization engine**, and fulfilled by a shared rider fleet.

In the unified entry model, a single verified phone login opens directly into a **Role Selector** (`Customer / User` vs `Seller`), letting shoppers browse nearby aggregated kirana inventory within a configurable **3–15 km radius** (Blinkit/Zepto-style categorized browsing + Elasticsearch-powered search + bottom sponsored items) and letting store owners validate their shop with Kirana-Mart Head Office and manage insights, 2-column visual inventory (with private cost/profit margins), and orders in real time over WebSockets.

---

## 2. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                        CLIENT LAYER                                 │
│                                                                     │
│   ┌──────────────────────────────────────────┐   ┌───────────────┐ │
│   │ Unified Web / Mobile PWA (React + Vite)  │   │  Rider App    │ │
│   │ • Phone OTP Login → Role Chooser         │   │ (Phase 2 / RN)│ │
│   │ • Customer Mode (Blinkit/Zepto UX)       │   └───────┬───────┘ │
│   │ • Seller Mode (HO Verify + 3-Tab Panel)  │           │         │
│   └────────────────────┬─────────────────────┘           │         │
└────────────────────────┼─────────────────────────────────┼─────────┘
                         │ REST + WebSockets               │
                         ▼                                 ▼
┌─────────────────────────────────────────────────────────────────────┐
│                      API GATEWAY (Nginx / Traefik)                  │
│                   Rate Limiting · Auth · Load Balancing              │
└──────────────────────────────┬──────────────────────────────────────┘
                               │
           ┌───────────────────┼───────────────────┬──────────────────┐
           ▼                   ▼                   ▼                  ▼
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐ ┌──────────────┐
│   Auth Service   │ │  Search & Feed   │ │  Order & Seller  │ │ Fulfillment  │
│   (FastAPI)      │ │  (ES / BM25)     │ │  (FastAPI + WS)  │ │ Engine       │
│                  │ │                  │ │                  │ │              │
│ • Phone OTP/JWT  │ │ • Aggregated     │ │ • HO Store ID    │ │ • Geo Radius │
│ • Role switch    │ │   store catalog  │ │ • Private Margin │ │   (3-15 km)  │
│ • Store verify   │ │ • Radius shuffle │ │ • WS /ws/feed    │ │ • Set Cover  │
│                  │ │ • Sponsored rank │ │ • Transactions   │ │ • Dynamic ETA│
└────────┬─────────┘ └────────┬─────────┘ └────────┬─────────┘ └──────┬───────┘
         │                    │                    │                  │
         ▼                    ▼                    ▼                  ▼
┌─────────────────────────────────────────────────────────────────────┐
│                        DATA & REALTIME LAYER                        │
│                                                                     │
│   ┌───────────────────────┐  ┌───────────────┐  ┌────────────────┐ │
│   │ MVP: SQLite + FTS5    │  │ Realtime WS   │  │ Prod Upgrade:  │ │
│   │ Prod: Postgres+PostGIS│  │ Event Bus     │  │ Elasticsearch  │ │
│   │                       │  │ (Redis PubSub │  │ + Razorpay     │ │
│   │ • Stores + Verif IDs  │  │  / Async WS)  │  │ + Firebase     │ │
│   │ • Inventory + Margins │  │               │  │ + OSRM         │ │
│   │ • Orders + Ledger     │  │               │  │                │ │
│   └───────────────────────┘  └───────────────┘  └────────────────┘ │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 3. Tech Stack

| Layer | MVP Technology | Production Scale Technology | Why |
|-------|----------------|-----------------------------|-----|
| **Unified Customer & Seller UI** | React 19 + Vite + TypeScript + Tailwind CSS | React Native (Customer/Rider) + React Web | Single unified app with post-login Role Picker (`User` / `Seller`) for rapid MVP iteration |
| **API & Socket Backend** | Python FastAPI + Native WebSockets | FastAPI + Redis Pub/Sub WS Cluster | Async REST + instant WebSocket feed refresh on inventory upload/update |
| **Search & Ranking** | Custom BM25 + Fuzzy Search Indexer | Elasticsearch 8 | Instant ranked + fuzzy search across aggregated nearby store inventory & radius reshuffling |
| **Database & Geo** | SQLite (async) + Haversine Geo Engine | PostgreSQL 16 + PostGIS | Zero-infra local MVP startup; drops straight into PostGIS `ST_DWithin` in production |
| **Optimization** | Greedy Weighted Set Cover + Dynamic ETA | Google OR-Tools + OSRM | Optimal store selection across 3–15 km radii with dynamic delivery time recalculation |
| **Auth** | Verified Phone OTP Mock + JWT | Firebase Auth (Phone OTP) + JWT | Passwordless India-standard phone login followed by role & store validation |
| **Payments** | Simulated UPI/Card Settlement Ledger | Razorpay + Razorpay Route | Tracks money transferred, commissions, and store payouts end-to-end |

---

## 4. Database Schema (Core Tables)

```
erDiagram
    USERS {
        uuid id PK
        varchar phone UK
        varchar name
        enum role "customer | store_owner | rider | admin"
        geography location
        timestamp created_at
    }

    STORES {
        uuid id PK
        uuid owner_id FK
        varchar name
        varchar address
        varchar verifiable_store_number UK "Head-office verified number"
        varchar verifiable_store_id UK "Public Store ID e.g. STR-BLR-014"
        enum verification_status "pending | verified | rejected"
        geography location "PostGIS POINT / lat,lng"
        boolean is_active
        float rating
        jsonb operating_hours
        float commission_rate
        timestamp created_at
    }

    PRODUCTS {
        uuid id PK
        varchar name
        varchar category
        varchar brand
        varchar sku
        varchar unit "kg | litre | piece | pack"
        text image_url
        boolean is_sponsored "Promoted bottom-feed flag"
        boolean is_active
        timestamp created_at
    }

    STORE_INVENTORY {
        uuid id PK
        uuid store_id FK
        uuid product_id FK
        decimal price "Public selling price"
        decimal cost_price "PRIVATE seller-only cost"
        decimal profit_margin_pct "PRIVATE seller-only margin %"
        integer quantity
        integer low_stock_threshold
        boolean is_available
        timestamp last_updated
    }

    ORDERS {
        uuid id PK
        uuid customer_id FK
        uuid rider_id FK
        geography delivery_location
        varchar delivery_address
        enum status "placed | confirmed | picking | picked | delivering | delivered | cancelled"
        decimal subtotal
        decimal delivery_fee
        decimal platform_fee
        decimal total
        jsonb fulfillment_plan "stores + items + route"
        timestamp placed_at
        timestamp delivered_at
    }

    ORDER_ITEMS {
        uuid id PK
        uuid order_id FK
        uuid product_id FK
        uuid assigned_store_id FK
        integer quantity
        decimal unit_price
        decimal total_price
        enum pickup_status "pending | picked | unavailable"
    }

    RIDERS {
        uuid id PK
        uuid user_id FK
        enum status "online | on_delivery | offline"
        geography current_location
        varchar vehicle_type
        float rating
        decimal earnings_today
        timestamp location_updated_at
    }

    PAYMENTS {
        uuid id PK
        uuid order_id FK
        varchar razorpay_payment_id
        decimal amount
        enum status "pending | captured | refunded | failed"
        enum method "upi | card | wallet | cod"
        timestamp created_at
    }

    STORE_PAYOUTS {
        uuid id PK
        uuid store_id FK
        uuid order_id FK
        decimal item_total
        decimal commission
        decimal payout_amount
        enum status "pending | processed | failed"
        timestamp created_at
    }

    USERS ||--o{ STORES : owns
    USERS ||--o| RIDERS : "is a"
    USERS ||--o{ ORDERS : places
    STORES ||--o{ STORE_INVENTORY : stocks
    PRODUCTS ||--o{ STORE_INVENTORY : "listed in"
    ORDERS ||--o{ ORDER_ITEMS : contains
    ORDER_ITEMS }o--|| PRODUCTS : references
    ORDER_ITEMS }o--|| STORES : "picked from"
    ORDERS ||--o| RIDERS : "delivered by"
    ORDERS ||--|| PAYMENTS : "paid via"
    ORDERS ||--o{ STORE_PAYOUTS : "pays out to"
```

---

## 5. Core Data Flows

### 5.1 Order Placement & Fulfillment Flow

```
Customer                   API                 Fulfillment Engine         Stores              Rider
   │                        │                        │                     │                   │
   │── Place Order ────────▶│                        │                     │                   │
   │                        │── Find nearby stores ─▶│                     │                   │
   │                        │   with inventory       │── Query PostGIS ───▶│                   │
   │                        │                        │◀── Store+inventory ─│                   │
   │                        │                        │                     │                   │
   │                        │                        │── Run Set Cover ────│                   │
   │                        │                        │── Solve TSP route ──│                   │
   │                        │                        │── Find nearest ─────│──────────────────▶│
   │                        │                        │   available rider   │                   │
   │                        │◀── Fulfillment Plan ──│                     │                   │
   │                        │                        │                     │                   │
   │◀── Order Confirmed ───│── Notify stores ──────▶│────────────────────▶│                   │
   │    (ETA, store info)   │── Assign rider ────────│──────────────────────────────────────▶│
   │                        │                        │                     │                   │
   │                        │                        │                     │── Pack items ─────│
   │                        │◀── Items ready ────────│─────────────────────│                   │
   │                        │── Rider picks up ──────│──────────────────────────────────────▶│
   │◀── Live tracking ─────│◀── GPS updates ────────│──────────────────────────────────────│
   │                        │                        │                     │                   │
   │── Confirm delivery ──▶│── Process payment ─────│                     │                   │
   │                        │── Calculate payouts ───│────────────────────▶│                   │
```

### 5.2 Real-Time Inventory Sync Flow (WebSocket Trigger)

```
Seller 3-Tab UI              FastAPI + ES Index         WebSocket Hub         Customer Feed UI
      │                              │                        │                      │
      │── Add / Update Item ────────▶│                        │                      │
      │   (name, pic, price,         │── Save DB + Private ──▶│                      │
      │    private cost & margin)    │   profit margin        │                      │
      │                              │── Update Search Index  │                      │
      │                              │── Emit WS Event ──────▶│── Broadcast /ws/feed▶│
      │                              │                        │  (public fields only)│
      │                              │                        │                      │── Auto-refresh
      │                              │                        │                      │   categories/items
      │                              │                        │                      │   within radius
      │◀── Refresh Insights (Tab 1) ─│◀── WS /ws/seller/{id} ─│                      │
```

---

## 6. API Design (REST + WebSockets)

### Core Endpoints

| Method | Endpoint | Description | Auth |
|--------|----------|-------------|------|
| `POST` | `/auth/send-otp` | Send OTP to phone number | Public |
| `POST` | `/auth/verify-otp` | Verify OTP, return JWT + role options | Public |
| `POST` | `/stores/verify-address` | Head-office store address validation → Store Number & Store ID | Seller |
| `GET` | `/customer/feed?lat=&lng=&radius=&category=&q=` | Aggregated categorized inventory, dynamic radius ETA, sponsored tail | Customer |
| `GET` | `/products/search?q=&category=&lat=&lng=&radius=` | Elasticsearch-style ranked search across nearby stores | Customer |
| `POST` | `/orders` | Place a new order (creates store transactions & decrements inventory) | Customer |
| `GET` | `/seller/insights` | Tab 1: today + past transactions, transferred money, inventory cost, sold, private margins | Seller |
| `GET` | `/seller/inventory` | Tab 2: 2-col inventory list with private cost & profit margin | Seller |
| `POST` | `/seller/inventory` | Tab 2 FAB modal: add custom/new item + broadcast WS feed refresh | Seller |
| `PATCH` | `/seller/inventory/{id}` | Quick update stock/price/margin + broadcast WS feed refresh | Seller |
| `GET` | `/seller/orders` | Tab 3: incoming orders & dispatch controls | Seller |
| `PATCH` | `/seller/orders/{id}/status` | Update order status (`confirmed` / `packed` / `dispatched`) | Seller |
| `WS` | `/ws/feed` | Live customer feed refresh stream on seller inventory changes | Public/Customer |
| `WS` | `/ws/seller/{store_id}` | Live Tab 1 insights & Tab 3 incoming order updates | Seller |

---

## 7. Fulfillment Engine Architecture (Detail)

The fulfillment engine is the core IP of Kirana Mart. It runs as a dedicated microservice.

### Input
```json
{
  "order_items": [
    {"product_id": "uuid-1", "quantity": 2},
    {"product_id": "uuid-2", "quantity": 1},
    {"product_id": "uuid-3", "quantity": 1},
    {"product_id": "uuid-4", "quantity": 3},
    {"product_id": "uuid-5", "quantity": 1}
  ],
  "customer_location": {"lat": 28.6139, "lng": 77.2090},
  "search_radius_km": 10
}
```

### Processing Pipeline

```
Step 1: GEOSPATIAL QUERY (Configurable 3 / 5 / 10 / 15 km Radius)
│   SELECT stores within selected radius (default 10km; up to 15km)
│   → Reshuffles candidate stores & adjusts delivery ETA dynamically
│
Step 2: INVENTORY MATCH
│   For each candidate store, intersect available products with order items
│   → Each store now has a "coverage set" (which items it can fulfill)
│   → Filter out stores with 0 coverage
│
Step 3: WEIGHTED SET COVER (Greedy)
│   Goal: Find minimum stores covering ALL items, weighted by distance
│   
│   while uncovered_items is not empty:
│       for each store:
│           score = items_covered / distance_to_customer
│       select store with highest score
│       mark its items as covered
│       add store to fulfillment_plan
│
│   → Returns: [{store_A: [item1,item2,item5]}, {store_B: [item3,item4]}]
│
Step 4: ROUTE OPTIMIZATION (TSP)
│   Given: rider_location → store_A → store_B → customer_location
│   Use OSRM/Google Maps to get real road distances
│   Try all permutations of store visit order (≤3 stores = ≤6 permutations)
│   Select the fastest route
│
│   → Returns: ordered route with turn-by-turn + ETA
│
Step 5: RIDER ASSIGNMENT
│   Query Redis for online riders within 2km of first pickup store
│   Sort by: distance to first store, current load, rating
│   Assign top rider → send push notification
│
│   → Returns: assigned rider + final ETA
```

### Output
```json
{
  "fulfillment_plan": {
    "stores": [
      {
        "store_id": "uuid-store-a",
        "store_name": "Sharma General Store",
        "items": ["uuid-1", "uuid-2", "uuid-5"],
        "pickup_sequence": 1
      },
      {
        "store_id": "uuid-store-b",
        "store_name": "Gupta Kirana",
        "items": ["uuid-3", "uuid-4"],
        "pickup_sequence": 2
      }
    ],
    "route": {
      "total_distance_km": 4.2,
      "total_time_minutes": 18,
      "legs": [
        {"from": "rider", "to": "store_a", "time_min": 5},
        {"from": "store_a", "to": "store_b", "time_min": 3},
        {"from": "store_b", "to": "customer", "time_min": 6}
      ]
    },
    "assigned_rider": {
      "rider_id": "uuid-rider-1",
      "name": "Ramesh",
      "phone": "+91-98xxx",
      "eta_minutes": 18
    }
  }
}
```

---

## 8. Deployment Architecture (MVP)

```
┌─────────────────────────────────────────────────┐
│                  Railway / AWS                    │
│                                                  │
│  ┌────────────┐  ┌────────────┐  ┌────────────┐ │
│  │  API        │  │ Fulfillment│  │  Worker    │ │
│  │  Service    │  │  Engine    │  │  (Celery)  │ │
│  │  (FastAPI)  │  │  (FastAPI) │  │            │ │
│  │  Port 8000  │  │  Port 8001 │  │  Payouts   │ │
│  │             │  │            │  │  Notifs    │ │
│  └──────┬──────┘  └──────┬─────┘  └─────┬──────┘ │
│         │                │              │        │
│         ▼                ▼              ▼        │
│  ┌─────────────────────────────────────────────┐ │
│  │          PostgreSQL + PostGIS               │ │
│  │          Redis                              │ │
│  └─────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────┘
```

For the MVP, run everything as **2-3 Docker containers** behind a single Nginx reverse proxy. Split into microservices only when scale demands it.

---

## 9. Security Considerations

| Area | Approach |
|------|----------|
| **Authentication** | Firebase Auth (phone OTP) → JWT tokens with role claims |
| **Authorization** | Role-based middleware: `customer`, `store_owner`, `rider`, `admin` |
| **API Security** | Rate limiting (Redis), input validation (Pydantic), CORS whitelist |
| **Payment Security** | Razorpay handles PCI compliance; webhook signature verification |
| **Data Privacy** | Customer addresses encrypted at rest; phone numbers hashed for search |
| **Rider GPS** | Location data retained only 24h after delivery; anonymized for analytics |

---

## 10. Scalability Path

| Phase | Users | Architecture |
|-------|-------|-------------|
| **MVP** | 1 city, ~50 stores | Monolith FastAPI, single PostgreSQL, single Redis |
| **Growth** | 3-5 cities, ~500 stores | Split fulfillment engine into own service, read replicas for DB |
| **Scale** | 10+ cities, 5000+ stores | Full microservices, PostgreSQL sharding by city, Kafka for events, Kubernetes |
