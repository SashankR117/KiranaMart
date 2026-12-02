# Feature: Rider Assignment & Route Management

> **MVP Scope Note:** In the initial MVP, rider GPS tracking is simulated through the Seller's **Tab 3 (Orders & Dispatch)** workflow (`Confirmed → Packed → Dispatched → Delivered`), while the dedicated Rider mobile app and 10-second Redis GEO tracking below represent the Phase 2 fleet expansion.

## Overview

Managing the rider fleet — from onboarding riders, tracking their real-time GPS locations, assigning them to orders via the fulfillment engine, to providing turn-by-turn navigation with per-store pickup lists. Riders are the execution layer of Kirana Mart.

---

## User Stories

### Rider

1. **As a rider**, I want to go online/offline with a toggle, so I only receive orders when I'm available.

2. **As a rider**, I want to receive order notifications with store names, item count, and estimated earnings, so I can decide to accept or skip.

3. **As a rider**, I want to see a step-by-step pickup list per store (which items to pick at which store), so I don't miss anything.

4. **As a rider**, I want turn-by-turn navigation to each pickup store and then to the customer, so I can find the fastest route.

5. **As a rider**, I want to mark items as "picked" or "unavailable" at each store, so the system can handle substitutions or partial deliveries.

6. **As a rider**, I want to see my daily/weekly earnings, delivery count, and incentive progress, so I can track my income.

### System

7. **As the platform**, I want riders' GPS locations updated every 10 seconds, so the fulfillment engine can assign the nearest available rider.

8. **As the platform**, I want to auto-reassign orders if a rider doesn't respond within 60 seconds, so customers aren't kept waiting.

---

## Technical Specification

### Rider GPS Tracking

Riders' locations are stored in **Redis GEO** for real-time spatial queries and published via **Redis Pub/Sub** for live customer tracking.

```python
# Rider app sends GPS every 10 seconds
# POST /rider/location

@router.post("/rider/location")
async def update_rider_location(
    location: LocationUpdate,
    current_rider=Depends(get_current_rider),
    redis=Depends(get_redis)
):
    rider_id = str(current_rider.id)

    # Update position in GEO set (for assignment queries)
    await redis.geoadd(
        "rider_locations",
        (location.lng, location.lat, rider_id)
    )

    # Update metadata
    await redis.hset(f"rider:{rider_id}", mapping={
        "lat": location.lat,
        "lng": location.lng,
        "status": current_rider.status,
        "updated_at": datetime.utcnow().isoformat()
    })

    # If rider is on a delivery, publish location for live tracking
    active_order = await redis.get(f"rider:{rider_id}:active_order")
    if active_order:
        await redis.publish(
            f"rider_location:{active_order.decode()}",
            json.dumps({
                "lat": location.lat,
                "lng": location.lng,
                "eta_minutes": await estimate_eta(redis, rider_id, active_order)
            })
        )

    return {"status": "ok"}
```

### Order Assignment Flow

```
┌──────────┐     ┌──────────────┐     ┌──────────┐     ┌──────────┐
│ Order     │────▶│ Fulfillment  │────▶│ Rider    │────▶│ Rider    │
│ Placed    │     │ Engine picks │     │ gets push│     │ accepts/ │
│           │     │ nearest rider│     │ notif    │     │ times out│
└──────────┘     └──────────────┘     └──────────┘     └────┬─────┘
                                                            │
                                               ┌────────────┴──────────┐
                                               ▼                       ▼
                                        ┌────────────┐         ┌────────────┐
                                        │ Accepted:  │         │ No response│
                                        │ Start      │         │ in 60s:    │
                                        │ navigation │         │ Reassign   │
                                        └────────────┘         │ to next    │
                                                               │ rider      │
                                                               └────────────┘
```

### Rider Delivery Flow (State Machine)

```
ASSIGNED → HEADING_TO_STORE_1 → AT_STORE_1 → PICKED_STORE_1 
         → HEADING_TO_STORE_2 → AT_STORE_2 → PICKED_STORE_2
         → HEADING_TO_CUSTOMER → AT_CUSTOMER → DELIVERED
```

At each store, the rider sees:

```
┌─────────────────────────────────┐
│ 📦 Pickup at: Sharma Store     │
│ 📍 123 MG Road, Sector 62      │
│    [🗺️ Navigate]               │
├─────────────────────────────────┤
│ ☐ Amul Taza Milk 1L    × 2    │
│ ☐ Parle-G Biscuit       × 1    │
│ ☐ Aashirvaad Atta 5kg  × 1    │
├─────────────────────────────────┤
│ [ ✅ All Items Picked ]         │
│ [ ⚠️ Item Unavailable ]         │
└─────────────────────────────────┘
```

### Item Unavailability Handling

```python
@router.post("/rider/delivery/{order_id}/item-unavailable")
async def mark_item_unavailable(
    order_id: str,
    item: ItemUnavailableRequest,
    current_rider=Depends(get_current_rider),
    db=Depends(get_db),
    redis=Depends(get_redis)
):
    """
    Rider marks an item as unavailable at the assigned store.
    System attempts to reassign to another nearby store, or notifies
    the customer to remove the item.
    """
    # Try to find another store that has this item
    alternative = await find_alternative_store(
        db, item.product_id, 
        current_lat=current_rider.lat,
        current_lng=current_rider.lng
    )

    if alternative:
        # Reassign item to alternative store, recalculate route
        await reassign_item_to_store(db, order_id, item.product_id, alternative)
        new_route = await recalculate_route(...)
        return {"action": "reassigned", "new_store": alternative, "new_route": new_route}
    else:
        # Notify customer — item truly unavailable
        await notify_customer_item_unavailable(order_id, item.product_id)
        await adjust_order_total(db, order_id, item.product_id)
        return {"action": "removed", "message": "Item removed, customer notified, total adjusted"}
```

### Earnings Calculation

```python
# Per delivery payout
def calculate_rider_earnings(route_distance_km: float, num_stores: int) -> dict:
    base_pay = 20.0              # ₹20 base per delivery
    per_km = 8.0                 # ₹8 per km
    extra_stop_bonus = 10.0      # ₹10 per additional store beyond the first
    
    distance_pay = route_distance_km * per_km
    stop_bonus = max(0, (num_stores - 1)) * extra_stop_bonus
    
    total = base_pay + distance_pay + stop_bonus
    
    return {
        "base_pay": base_pay,
        "distance_pay": round(distance_pay, 2),
        "stop_bonus": stop_bonus,
        "total_earnings": round(total, 2)
    }
```

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `PATCH` | `/rider/status` | Go online/offline |
| `POST` | `/rider/location` | Update GPS location |
| `GET` | `/rider/active-delivery` | Get current delivery details + route |
| `POST` | `/rider/delivery/{order_id}/accept` | Accept a delivery assignment |
| `POST` | `/rider/delivery/{order_id}/at-store/{store_id}` | Mark arrival at store |
| `POST` | `/rider/delivery/{order_id}/picked/{store_id}` | Mark all items picked at store |
| `POST` | `/rider/delivery/{order_id}/item-unavailable` | Report item unavailable |
| `POST` | `/rider/delivery/{order_id}/delivered` | Mark order as delivered |
| `GET` | `/rider/earnings?period=today` | Get earnings summary |
| `GET` | `/rider/deliveries?page=1` | Delivery history |

---

## Acceptance Criteria

- [ ] Rider GPS updates every 10 seconds and is queryable via Redis GEOSEARCH
- [ ] Nearest online rider is assigned within 5 seconds of order confirmation
- [ ] Auto-reassignment triggers if rider doesn't respond in 60 seconds
- [ ] Rider sees per-store pickup list with item names and quantities
- [ ] Turn-by-turn navigation opens via Google Maps / Apple Maps intent
- [ ] "Item unavailable" triggers reassignment or customer notification
- [ ] Rider earnings calculated correctly (base + per km + stop bonus)
- [ ] Customer sees live rider location on map during delivery

---

## MVP Scope

| In Scope | Out of Scope (Phase 2) |
|----------|----------------------|
| Manual accept/reject orders | Auto-accept for high-rating riders |
| GPS tracking every 10s | Battery-optimized background tracking |
| Google Maps navigation intent | In-app turn-by-turn navigation |
| Basic earnings dashboard | Incentive programs, surge pricing |
| Single active delivery | Batching multiple orders per rider |
