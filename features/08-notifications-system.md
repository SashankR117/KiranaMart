# Feature: Notifications System

> **MVP Scope Note:** In the initial MVP, real-time notifications are delivered in-app over FastAPI WebSockets (`/ws/feed` for live inventory updates on the Customer side, and `/ws/seller/{store_id}` for incoming orders & transaction refreshes on the Seller side). FCM push notifications and hourly Celery stock alerts activate in Phase 2.

## Overview

Push notifications and in-app alerts across all three user types (customer, store owner, rider) — keeping everyone informed about order progress, stock alerts, and earnings. Built on Firebase Cloud Messaging (FCM) with WebSocket for in-app real-time updates.

---

## Notification Matrix

| Event | Customer | Store Owner | Rider |
|-------|----------|-------------|-------|
| **Order placed** | ✅ "Order confirmed! Rider assigned." | ✅ "New order #KM-2848 — 3 items. Confirm availability." | ✅ "New delivery! 2 stops, ₹45 earnings. Accept?" |
| **Rider at store** | ✅ "Rider is picking up your items" | ✅ "Rider arriving for order #KM-2848" | — |
| **Items picked** | ✅ "Items picked! Rider is on the way" | — | — |
| **Item unavailable** | ✅ "1 item unavailable. ₹30 refunded." | — | ✅ "Item reassigned to Store B" |
| **Out for delivery** | ✅ "Your order is on the way! ETA 8 min" | — | — |
| **Delivered** | ✅ "Order delivered! Rate your experience" | ✅ "Order #KM-2848 delivered. ₹369 earned." | ✅ "Delivery complete! ₹45 earned." |
| **Low stock** | — | ✅ "Amul Milk is low (2 left). Restock?" | — |
| **Payout processed** | — | ✅ "₹25,605 payout processed to your bank" | ✅ "₹3,200 weekly payout processed" |
| **Order cancelled** | ✅ "Order cancelled. Full refund initiated." | ✅ "Order #KM-2848 cancelled." | ✅ "Delivery cancelled. Return items." |
| **No rider response** | ✅ "Finding another rider... slight delay" | — | — |

---

## Technical Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Notification Sources                      │
│                                                             │
│  Order Service ──┐                                          │
│  Fulfillment ────┤                                          │
│  Inventory ──────┼──▶ Notification Service ──┬──▶ FCM Push  │
│  Payment ────────┤       (Celery Worker)     ├──▶ WebSocket │
│  Payout ─────────┘                           └──▶ In-App    │
└─────────────────────────────────────────────────────────────┘
```

### Notification Service

```python
# app/services/notification_service.py
from firebase_admin import messaging
from app.utils.redis_client import redis
from enum import Enum

class NotificationType(str, Enum):
    ORDER_CONFIRMED = "order_confirmed"
    RIDER_ASSIGNED = "rider_assigned"
    PICKING_UP = "picking_up"
    ITEMS_PICKED = "items_picked"
    ITEM_UNAVAILABLE = "item_unavailable"
    OUT_FOR_DELIVERY = "out_for_delivery"
    DELIVERED = "delivered"
    ORDER_CANCELLED = "order_cancelled"
    LOW_STOCK = "low_stock"
    PAYOUT_PROCESSED = "payout_processed"
    NEW_ORDER_STORE = "new_order_store"
    NEW_DELIVERY_RIDER = "new_delivery_rider"

# Notification templates
TEMPLATES = {
    NotificationType.ORDER_CONFIRMED: {
        "title": "Order Confirmed! 🎉",
        "body": "Your order #{order_id} is confirmed. Rider {rider_name} is on the way to pick up your items.",
    },
    NotificationType.OUT_FOR_DELIVERY: {
        "title": "On the way! 🛵",
        "body": "Your order is out for delivery. ETA: {eta} minutes.",
    },
    NotificationType.DELIVERED: {
        "title": "Order Delivered! ✅",
        "body": "Your order #{order_id} has been delivered. Enjoy!",
    },
    NotificationType.NEW_ORDER_STORE: {
        "title": "New Order! 📦",
        "body": "{item_count} items to prepare for order #{order_id}. Rider arriving in ~{eta} min.",
    },
    NotificationType.NEW_DELIVERY_RIDER: {
        "title": "New Delivery! 🚀",
        "body": "{num_stores} stop(s), {item_count} items. Estimated earnings: ₹{earnings}. Accept?",
    },
    NotificationType.LOW_STOCK: {
        "title": "Low Stock Alert ⚠️",
        "body": "{product_name} is running low ({quantity} left). Restock soon!",
    },
    NotificationType.ITEM_UNAVAILABLE: {
        "title": "Item Update",
        "body": "{product_name} is unavailable. ₹{refund_amount} has been refunded to your account.",
    },
    NotificationType.PAYOUT_PROCESSED: {
        "title": "Payout Processed 💰",
        "body": "₹{amount} has been transferred to your bank account.",
    },
}


async def send_notification(
    user_id: str,
    notification_type: NotificationType,
    data: dict,
    save_to_db: bool = True
):
    """
    Send a notification via:
    1. FCM Push (always, if device token exists)
    2. WebSocket (if user is online)
    3. Save to DB (for in-app notification history)
    """
    template = TEMPLATES[notification_type]
    title = template["title"].format(**data)
    body = template["body"].format(**data)

    # 1. FCM Push
    device_token = await get_user_device_token(user_id)
    if device_token:
        message = messaging.Message(
            notification=messaging.Notification(
                title=title,
                body=body
            ),
            data={
                "type": notification_type.value,
                "order_id": data.get("order_id", ""),
                "click_action": get_click_action(notification_type)
            },
            token=device_token
        )
        try:
            messaging.send(message)
        except messaging.UnregisteredError:
            await clear_device_token(user_id)

    # 2. WebSocket (for users currently in the app)
    await redis.publish(
        f"notifications:{user_id}",
        json.dumps({
            "type": notification_type.value,
            "title": title,
            "body": body,
            "data": data,
            "timestamp": datetime.utcnow().isoformat()
        })
    )

    # 3. Save to DB for notification history
    if save_to_db:
        await save_notification(user_id, notification_type, title, body, data)


def get_click_action(notification_type: NotificationType) -> str:
    """Deep link target when notification is tapped."""
    match notification_type:
        case NotificationType.ORDER_CONFIRMED | NotificationType.OUT_FOR_DELIVERY:
            return "ORDER_TRACKING"
        case NotificationType.DELIVERED:
            return "ORDER_DETAIL"
        case NotificationType.NEW_ORDER_STORE:
            return "STORE_ORDER_DETAIL"
        case NotificationType.NEW_DELIVERY_RIDER:
            return "RIDER_DELIVERY"
        case NotificationType.LOW_STOCK:
            return "STORE_INVENTORY"
        case NotificationType.PAYOUT_PROCESSED:
            return "EARNINGS"
        case _:
            return "HOME"
```

### Device Token Registration

```python
# app/routers/notifications.py

@router.post("/notifications/register-device")
async def register_device_token(
    token_data: DeviceTokenCreate,
    current_user=Depends(get_current_user),
    db=Depends(get_db)
):
    """
    Called when the app starts or when FCM token refreshes.
    Stores the device token for push notifications.
    """
    await upsert_device_token(
        db,
        user_id=current_user.id,
        device_token=token_data.token,
        platform=token_data.platform,  # "ios" | "android"
    )
    return {"status": "registered"}
```

### In-App Notification Center

```python
@router.get("/notifications")
async def get_notifications(
    current_user=Depends(get_current_user),
    page: int = 1,
    limit: int = 20,
    db=Depends(get_db)
):
    """Get notification history for in-app notification center."""
    notifications = await db.execute(
        select(Notification)
        .where(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    )
    return notifications.scalars().all()


@router.patch("/notifications/{id}/read")
async def mark_notification_read(
    id: str,
    current_user=Depends(get_current_user),
    db=Depends(get_db)
):
    await db.execute(
        update(Notification)
        .where(Notification.id == id, Notification.user_id == current_user.id)
        .values(read=True)
    )
    return {"status": "ok"}
```

---

## Low Stock Alert System

```python
# app/tasks/stock_alerts.py (Celery periodic task)

@celery_app.task
def check_low_stock():
    """
    Run every hour: check all store inventory for items
    below their low_stock_threshold and send alerts.
    """
    low_stock_items = db.query(StoreInventory).filter(
        StoreInventory.is_available == True,
        StoreInventory.quantity <= StoreInventory.low_stock_threshold,
        StoreInventory.quantity > 0  # Don't alert for already-out-of-stock
    ).all()

    # Deduplicate: one alert per store per hour
    alerted = set()
    for item in low_stock_items:
        key = f"{item.store_id}:{item.product_id}"
        if key in alerted:
            continue
        alerted.add(key)

        send_notification(
            user_id=item.store.owner_id,
            notification_type=NotificationType.LOW_STOCK,
            data={
                "product_name": item.product.name,
                "quantity": item.quantity,
                "threshold": item.low_stock_threshold
            }
        )
```

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/notifications/register-device` | Register FCM device token |
| `GET` | `/notifications` | Get notification history (paginated) |
| `PATCH` | `/notifications/{id}/read` | Mark a notification as read |
| `PATCH` | `/notifications/read-all` | Mark all notifications as read |
| `GET` | `/notifications/unread-count` | Get count of unread notifications |

---

## Acceptance Criteria

- [ ] Push notifications delivered within 3 seconds of event trigger
- [ ] Notification tapped → opens correct screen (deep linking)
- [ ] In-app notification center shows full history with read/unread state
- [ ] WebSocket notifications update UI in real-time when app is open
- [ ] Low stock alerts fire hourly for items below threshold
- [ ] Store owner receives order notification with item list and confirm action
- [ ] Rider receives delivery offer with earnings estimate and accept button
- [ ] Customer receives status updates at each order stage
- [ ] Device token auto-refreshes without user action
- [ ] Notifications work on both iOS and Android

---

## MVP Scope

| In Scope | Out of Scope (Phase 2) |
|----------|----------------------|
| FCM push notifications | SMS fallback for offline users |
| WebSocket in-app updates | Email digest of daily activity |
| Notification history | Notification preferences / mute |
| Low stock alerts (hourly) | Predictive stock alerts (ML-based) |
| Deep linking to relevant screen | Rich notifications with images |
| Basic templates | Localized templates (Hindi, regional) |
