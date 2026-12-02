# Feature: Smart Fulfillment Engine

## Overview

The core algorithmic engine of Kirana Mart — the system that takes a customer's order, determines the optimal combination of nearby stores to fulfill it, computes the fastest rider route, and assigns a rider. This is the primary technical differentiator and IP of the platform.

---

## Problem Statement

Given:
- A customer order with N items at a known location
- M nearby kirana stores, each with a subset of those N items in stock
- K available riders at known GPS locations

Find:
1. **Minimum stores** that collectively have all N items (preferring fewer stops)
2. **Optimal route** from rider → stores → customer (shortest time)
3. **Best rider** to assign (nearest to first pickup)

---

## Algorithm Details

### Stage 1: Candidate Discovery (Geospatial Query)

```
Input:  customer_location (lat, lng), search_radius (configurable: 3, 5, 10, 15 km; default 10km), order_items[]
Output: candidate_stores[] with their available_items, distance, and dynamic radius-adjusted ETA

SQL (PostGIS) / MVP Haversine Engine:
  SELECT s.*, si.product_id, si.price, si.quantity
  FROM stores s
  JOIN store_inventory si ON s.id = si.store_id
  WHERE ST_DWithin(s.location, ST_MakePoint(lng, lat)::geography, :radius_meters)
    AND si.product_id IN (:order_product_ids)
    AND si.is_available = TRUE
    AND si.quantity > 0
    AND s.is_active = TRUE
    AND s.verification_status = 'verified'
  ORDER BY ST_Distance(s.location, ST_MakePoint(lng, lat)::geography);
```

When the customer adjusts `search_radius_km` (up to `15 km`), the backend dynamically **reshuffles** candidate rankings (weighting distance, inventory depth, and price) and updates estimated delivery time (`~12–16 mins` @ 3 km, `~16–22 mins` @ 5 km, `~22–28 mins` @ 10 km, `~28–38 mins` @ 15 km).

**Performance:** With a spatial GiST index on `stores.location`, this query runs in <10ms even with 10,000+ stores.

### Stage 2: Weighted Set Cover (Store Selection)

**Algorithm:** Greedy Weighted Set Cover

```
FUNCTION weighted_set_cover(order_items, candidate_stores):
    uncovered ← set(order_items)
    selected ← []
    
    WHILE uncovered is not empty AND |selected| < MAX_STORES:
        best_store ← null
        best_score ← -∞
        
        FOR each store in candidate_stores (not yet selected):
            coverable ← store.available_items ∩ uncovered
            IF coverable is empty: CONTINUE
            
            // Score = coverage efficiency (items per km distance)
            score ← |coverable| / (store.distance_to_customer + ε)
            
            // 10x bonus if this single store covers everything remaining
            IF coverable == uncovered:
                score ← score × 10
            
            IF score > best_score:
                best_store ← store
                best_score ← score
                best_covered ← coverable
        
        IF best_store is null: BREAK  // No store can cover remaining items
        
        selected.append((best_store, best_covered))
        uncovered ← uncovered - best_covered
    
    RETURN selected, uncovered
```

**Complexity:** O(M × N) where M = candidate stores, N = order items. For typical values (M=20, N=5), this is essentially constant time.

**Approximation guarantee:** The greedy algorithm guarantees a solution within O(ln N) of optimal. For N ≤ 10 items, the greedy solution is almost always optimal.

### Stage 3: Route Optimization (TSP)

For the selected stores (typically 1-3), find the fastest route:

```
Route: rider_location → store_1 → store_2 → ... → customer_location
```

**Approach:**
- **1 store:** Trivial — only one possible route.
- **2 stores:** Try both orderings, pick the faster one (2 permutations).
- **3 stores:** Try all orderings (6 permutations), pick the fastest.

Each permutation is scored using **OSRM road-network travel time** (not straight-line distance):

```
FOR each permutation of store visit order:
    waypoints ← [rider_loc, store_perm[0], store_perm[1], ..., customer_loc]
    route ← OSRM.route(waypoints)  // Returns real driving time + distance
    IF route.duration < best_duration:
        best ← route
```

**Why not use OR-Tools for TSP?** With ≤3 intermediate stops, brute-force permutation (max 6) is simpler and equally fast. OR-Tools TSP solver is overkill here but would be needed if we ever allow 4+ store pickups.

### Stage 4: Rider Assignment

```
// Find nearest online riders to the first pickup store
riders ← Redis.GEOSEARCH("rider_locations", 
                          center=first_store.location, 
                          radius=2km, 
                          sort=ASC, 
                          count=5)

FOR each rider in riders:
    IF rider.status == "online":
        RETURN rider   // Nearest available rider
```

### Stage 5: ETA Estimation

```
ETA = route_driving_time 
    + (num_stores × avg_pickup_time)     // ~4 min per store
    + payment_processing_buffer           // ~1 min
    + traffic_multiplier                  // 1.0-1.5x based on time of day
```

---

## Edge Cases & Fallbacks

| Scenario | Handling |
|----------|---------|
| **No single store has all items** | Split across 2-3 stores (set cover handles this) |
| **No combination covers all items** | Return partial fulfillment error; customer can remove unavailable items |
| **No stores within 3km** | Expand radius to 5km; if still none, show "unavailable in your area" |
| **No riders available** | Queue the order; notify customer of delay; retry every 30 seconds |
| **Store confirms item out of stock after assignment** | Reassign that item to next nearest store; recalculate route; notify customer of minor delay |
| **Rider rejects/doesn't respond in 60s** | Reassign to next nearest rider |
| **All items at one store but it's far; partial at closer stores** | The 10x bonus for single-store ensures we prefer one-stop unless it's significantly farther |

---

## API Contract

### Request

```
POST /api/v1/fulfillment/plan
```

```json
{
  "order_items": [
    {"product_id": "uuid-1", "quantity": 2},
    {"product_id": "uuid-2", "quantity": 1},
    {"product_id": "uuid-3", "quantity": 1}
  ],
  "customer_location": {
    "lat": 28.6139,
    "lng": 77.2090
  },
  "search_radius_km": 3.0
}
```

### Response (Success)

```json
{
  "status": "fulfilled",
  "plan": {
    "stores": [
      {
        "store_id": "uuid-store-1",
        "store_name": "Sharma General Store",
        "location": {"lat": 28.615, "lng": 77.210},
        "items": [
          {"product_id": "uuid-1", "name": "Amul Milk 1L", "price": 30, "quantity": 2},
          {"product_id": "uuid-2", "name": "Parle-G", "price": 10, "quantity": 1}
        ],
        "pickup_sequence": 1,
        "distance_to_customer_km": 0.8
      },
      {
        "store_id": "uuid-store-2",
        "store_name": "Gupta Kirana",
        "location": {"lat": 28.612, "lng": 77.207},
        "items": [
          {"product_id": "uuid-3", "name": "Vim Bar", "price": 10, "quantity": 1}
        ],
        "pickup_sequence": 2,
        "distance_to_customer_km": 1.2
      }
    ],
    "route": {
      "total_distance_km": 3.8,
      "total_time_minutes": 14,
      "legs": [
        {"from": "rider", "to": "Sharma General Store", "time_min": 4, "distance_km": 1.1},
        {"from": "Sharma General Store", "to": "Gupta Kirana", "time_min": 3, "distance_km": 0.9},
        {"from": "Gupta Kirana", "to": "customer", "time_min": 5, "distance_km": 1.2}
      ],
      "polyline": "encoded_polyline_string"
    },
    "rider": {
      "rider_id": "uuid-rider-1",
      "name": "Ramesh K.",
      "phone": "+91-98765xxxxx",
      "current_location": {"lat": 28.618, "lng": 77.212}
    },
    "eta_minutes": 18,
    "pricing": {
      "subtotal": 80.00,
      "delivery_fee": 25.00,
      "platform_fee": 2.00,
      "total": 107.00
    }
  }
}
```

### Response (Partial Fulfillment)

```json
{
  "status": "partial",
  "fulfilled_items": ["uuid-1", "uuid-2"],
  "unfulfilled_items": [
    {
      "product_id": "uuid-3",
      "name": "Vim Bar",
      "reason": "Not available at any store within 3km"
    }
  ],
  "message": "1 item is currently unavailable. Would you like to proceed without it?"
}
```

---

## Performance Requirements

| Metric | Target |
|--------|--------|
| **End-to-end fulfillment plan computation** | < 500ms (p95) |
| **Geospatial store query** | < 10ms |
| **Set cover algorithm** | < 5ms |
| **OSRM route calculation** | < 200ms |
| **Rider assignment** | < 50ms |

---

## Acceptance Criteria

- [ ] Single-store fulfillment is always preferred when available (10x bonus)
- [ ] Multi-store fulfillment correctly covers all items with minimum stops
- [ ] Route is optimized using real road-network times (not straight-line)
- [ ] Nearest available rider is assigned within 2km of first pickup
- [ ] ETA includes pickup time per store (4 min buffer each)
- [ ] Partial fulfillment returns clear list of unfulfilled items with reasons
- [ ] Full plan computes in under 500ms (p95)
- [ ] Algorithm handles edge case: all items at distant single store vs. split across closer stores
