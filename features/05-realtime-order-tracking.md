# Feature: Real-Time Order Tracking & Live Inventory Feed Sync

## Overview

Real-time WebSocket infrastructure powering two core loops:
1. **Live Inventory Feed Sync (MVP Core)**: Whenever a verified seller uploads or updates inventory, the backend broadcasts an instant WebSocket event (`/ws/feed`) so customer browse/search feeds automatically refresh without reloading. Similarly, `/ws/seller/{store_id}` streams live transaction and order updates to the seller's Tab 1 & Tab 3.
2. **Live Order & Rider Tracking (Phase 2 / Delivery Map)**: A map showing the rider's real-time GPS position, pickup stores, delivery destination, and status timeline.

---

## User Stories

1. **As a customer**, I want to see my rider's live location on a map after my order is confirmed, so I know the delivery is in progress.

2. **As a customer**, I want to see the route the rider is taking (including which stores they're picking up from), so I understand why the rider is going in a particular direction.

3. **As a customer**, I want a dynamic ETA that updates as the rider moves, so I can plan when to be available.

4. **As a customer**, I want a status timeline (Placed → Confirmed → Picking → Delivering → Delivered), so I can see where my order is in the process.

5. **As a customer**, I want push notifications when my order status changes, so I don't have to keep the app open.

---

## Technical Architecture

### WebSocket-Based Live Tracking

```
┌──────────────┐    POST /rider/location     ┌──────────────┐
│  Rider App   │ ──────(every 10s)──────────▶│   FastAPI     │
│  (GPS)       │                              │   Backend     │
└──────────────┘                              └──────┬───────┘
                                                     │
                                              Redis PUBLISH
                                              rider_location:{order_id}
                                                     │
                                                     ▼
                                              ┌──────────────┐
                                              │    Redis      │
                                              │   Pub/Sub     │
                                              └──────┬───────┘
                                                     │
                                              SUBSCRIBE
                                              rider_location:{order_id}
                                                     │
                                                     ▼
                                              ┌──────────────┐    WebSocket
                                              │  WS Handler  │ ──────────────▶ Customer App
                                              │  (FastAPI)   │               (map updates)
                                              └──────────────┘
```

### WebSocket Server Implementation

```python
# app/routers/tracking.py
from fastapi import WebSocket, WebSocketDisconnect
import redis.asyncio as aioredis

@router.websocket("/ws/tracking/{order_id}")
async def track_order_ws(
    websocket: WebSocket,
    order_id: str,
    redis: aioredis.Redis = Depends(get_redis)
):
    # Verify order belongs to this customer (via JWT in query param)
    token = websocket.query_params.get("token")
    user = verify_jwt(token)
    order = await get_order(order_id)
    if order.customer_id != user.id:
        await websocket.close(code=4003)
        return

    await websocket.accept()

    # Subscribe to rider location updates for this order
    pubsub = redis.pubsub()
    await pubsub.subscribe(f"rider_location:{order_id}")

    # Also subscribe to order status changes
    await pubsub.subscribe(f"order_status:{order_id}")

    try:
        # Send initial state
        await websocket.send_json({
            "type": "initial_state",
            "order_status": order.status,
            "rider_location": await get_current_rider_location(redis, order.rider_id),
            "stores": order.fulfillment_plan["stores"],
            "customer_location": {
                "lat": order.delivery_lat,
                "lng": order.delivery_lng
            },
            "route_polyline": order.fulfillment_plan["route"]["polyline"],
            "eta_minutes": order.fulfillment_plan["eta_minutes"]
        })

        # Stream updates
        async for message in pubsub.listen():
            if message["type"] != "message":
                continue

            channel = message["channel"].decode()
            data = json.loads(message["data"])

            if "rider_location" in channel:
                await websocket.send_json({
                    "type": "rider_location",
                    "lat": data["lat"],
                    "lng": data["lng"],
                    "eta_minutes": data["eta_minutes"],
                    "timestamp": data["timestamp"]
                })
            elif "order_status" in channel:
                await websocket.send_json({
                    "type": "status_update",
                    "status": data["status"],
                    "message": data["message"],
                    "timestamp": data["timestamp"]
                })

    except WebSocketDisconnect:
        pass
    finally:
        await pubsub.unsubscribe()
```

### Client-Side Integration (React Native)

```typescript
// mobile/apps/customer/screens/OrderTrackingScreen.tsx
import React, { useEffect, useState } from 'react';
import { View, Text } from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import { decode } from '@mapbox/polyline';

interface TrackingState {
  riderLocation: { lat: number; lng: number } | null;
  orderStatus: string;
  eta: number | null;
  route: { latitude: number; longitude: number }[];
  stores: StorePickup[];
  customerLocation: { lat: number; lng: number };
}

export function OrderTrackingScreen({ orderId }: { orderId: string }) {
  const [state, setState] = useState<TrackingState>(/* initial */);

  useEffect(() => {
    const ws = new WebSocket(
      `wss://api.kiranamart.in/ws/tracking/${orderId}?token=${authToken}`
    );

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);

      switch (data.type) {
        case 'initial_state':
          setState({
            riderLocation: data.rider_location,
            orderStatus: data.order_status,
            eta: data.eta_minutes,
            route: decode(data.route_polyline).map(([lat, lng]) => ({ latitude: lat, longitude: lng })),
            stores: data.stores,
            customerLocation: data.customer_location,
          });
          break;

        case 'rider_location':
          setState(prev => ({
            ...prev,
            riderLocation: { lat: data.lat, lng: data.lng },
            eta: data.eta_minutes,
          }));
          break;

        case 'status_update':
          setState(prev => ({
            ...prev,
            orderStatus: data.status,
          }));
          break;
      }
    };

    return () => ws.close();
  }, [orderId]);

  return (
    <View style={{ flex: 1 }}>
      <MapView style={{ flex: 1 }}>
        {/* Rider marker */}
        {state.riderLocation && (
          <Marker
            coordinate={{ latitude: state.riderLocation.lat, longitude: state.riderLocation.lng }}
            title="Your Rider"
            image={require('../assets/rider-icon.png')}
          />
        )}

        {/* Store markers */}
        {state.stores.map(store => (
          <Marker
            key={store.store_id}
            coordinate={{ latitude: store.lat, longitude: store.lng }}
            title={store.store_name}
            pinColor="orange"
          />
        ))}

        {/* Customer marker */}
        <Marker
          coordinate={{ latitude: state.customerLocation.lat, longitude: state.customerLocation.lng }}
          title="Delivery Location"
          pinColor="green"
        />

        {/* Route polyline */}
        <Polyline coordinates={state.route} strokeColor="#4A90D9" strokeWidth={4} />
      </MapView>

      {/* ETA Bar */}
      <View style={styles.etaBar}>
        <Text style={styles.etaText}>
          {state.eta ? `Arriving in ${state.eta} min` : 'Calculating...'}
        </Text>
      </View>

      {/* Status Timeline */}
      <StatusTimeline currentStatus={state.orderStatus} />
    </View>
  );
}
```

### Dynamic ETA Recalculation

```python
async def estimate_eta(redis, rider_id: str, order_id: str) -> int:
    """
    Recalculate ETA based on rider's current position 
    and remaining route legs.
    """
    rider_loc = await get_rider_location(redis, rider_id)
    order = await get_order_from_cache(redis, order_id)
    
    remaining_stops = get_remaining_stops(order)
    
    if not remaining_stops:
        # Rider is heading directly to customer
        time = await get_road_time(rider_loc, order.customer_location)
        return round(time / 60)
    
    # Calculate time through remaining stops
    total_time = 0
    current = rider_loc
    
    for stop in remaining_stops:
        travel = await get_road_time(current, stop.location)
        pickup = 240  # 4 min per store pickup
        total_time += travel + pickup
        current = stop.location
    
    # Final leg: last store → customer
    final_leg = await get_road_time(current, order.customer_location)
    total_time += final_leg
    
    return round(total_time / 60)
```

---

## Acceptance Criteria

- [ ] WebSocket connection established within 2 seconds of opening tracking screen
- [ ] Rider marker updates on map every 10 seconds (smooth animation between points)
- [ ] ETA recalculates dynamically as rider moves, within ±2 min accuracy
- [ ] Route polyline is drawn on map showing rider → stores → customer path
- [ ] Store markers show which stores the rider will visit
- [ ] Status timeline updates in real-time (Placed → Confirmed → Picking → Delivering → Delivered)
- [ ] Push notification sent on each status transition
- [ ] WebSocket auto-reconnects on network drops with exponential backoff
- [ ] Tracking screen works on both iOS and Android

---

## MVP Scope

| In Scope | Out of Scope (Phase 2) |
|----------|----------------------|
| Live map with rider marker | Smooth marker animation (interpolation) |
| Route polyline display | Dynamic route recalculation on deviation |
| WebSocket-based updates | Fallback polling for poor connections |
| Status timeline | Delivery photo proof |
| Push notifs on status change | SMS fallback for no-internet |
| Dynamic ETA | Historical ETA accuracy analytics |
