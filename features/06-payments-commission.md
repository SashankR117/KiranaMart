# Feature: Payments & Commission System

> **MVP Scope Note:** In the initial MVP, checkout simulates UPI/Card settlement directly into the store ledger so **Seller Tab 1 (Insights & Transactions)** immediately reflects Today's & Past Transactions, Total Money Transferred, Cost of Held Inventory, and Private Profit Margins (`selling_price - cost_price`). Live Razorpay escrow & weekly Route transfers plug into this same ledger in Phase 2.

## Overview

End-to-end payment flow — customer pays via Razorpay (UPI/Card/Wallet), the platform collects the full amount, deducts its commission and delivery fee, and settles the remaining to each store that fulfilled part of the order. The rider is paid separately.

---

## User Stories

### Customer

1. **As a customer**, I want to pay via UPI, debit/credit card, or wallet, so I can use my preferred payment method.
2. **As a customer**, I want to see a clear price breakdown before paying, so I know exactly what I'm charged for.
3. **As a customer**, I want an automatic refund if my order is cancelled or items are unavailable, so I'm not charged for undelivered items.

### Store Owner

4. **As a store owner**, I want to see my earnings from each order (item total minus commission), so I can track my revenue.
5. **As a store owner**, I want payouts settled to my bank account weekly, so I receive my money reliably.

### Rider

6. **As a rider**, I want to see my per-delivery earnings and daily total, so I can track my income.

---

## Money Flow

```
Customer pays ₹412
        │
        ▼
┌──────────────────────────────────────────────────────┐
│                  Razorpay Escrow                      │
│                     ₹412                              │
└──────────────────────┬───────────────────────────────┘
                       │
          ┌────────────┼────────────────┐
          ▼            ▼                ▼
   ┌────────────┐ ┌────────────┐ ┌────────────────────┐
   │ Store A    │ │ Store B    │ │ Kirana Mart        │
   │            │ │            │ │ Platform           │
   │ Items: ₹265│ │ Items: ₹114│ │                    │
   │ Comm: -₹27 │ │ Comm: -₹11│ │ Commissions:  ₹38  │
   │ Payout:₹238│ │ Payout:₹103│ │ Delivery fee: ₹25  │
   │            │ │            │ │ Platform fee:  ₹8  │
   └────────────┘ └────────────┘ │ Razorpay fee: -₹8  │
                                 │                    │
                                 │ Net revenue:  ₹63  │
                                 │                    │
                                 │ Rider payout: -₹45 │
                                 │ Profit:       ₹18  │
                                 └────────────────────┘
```

---

## Technical Specification

### Payment Flow (Razorpay Integration)

```
Step 1: Create Razorpay Order (Server-side)
Step 2: Open Razorpay Checkout (Client-side)
Step 3: Payment Capture via Webhook (Server-side)
Step 4: Order Confirmed, Fulfillment Begins
```

#### Step 1: Create Razorpay Order

```python
# app/services/payment_service.py
import razorpay

razorpay_client = razorpay.Client(auth=(RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET))

async def create_payment_order(order_id: str, amount: float) -> dict:
    """Create a Razorpay order for checkout."""
    razorpay_order = razorpay_client.order.create({
        "amount": int(amount * 100),  # Razorpay expects paise
        "currency": "INR",
        "receipt": f"km_{order_id[:8]}",
        "notes": {
            "order_id": order_id,
            "platform": "kirana_mart"
        }
    })
    return razorpay_order
```

#### Step 2: Client-Side Checkout

```typescript
// mobile/apps/customer/services/payment.ts
import RazorpayCheckout from 'react-native-razorpay';

async function initiatePayment(razorpayOrderId: string, amount: number, user: User) {
  const options = {
    key: RAZORPAY_KEY_ID,
    amount: amount * 100,
    currency: 'INR',
    name: 'Kirana Mart',
    description: 'Order Payment',
    order_id: razorpayOrderId,
    prefill: {
      contact: user.phone,
      name: user.name,
    },
    theme: { color: '#4CAF50' },
  };

  try {
    const result = await RazorpayCheckout.open(options);
    // result contains razorpay_payment_id, razorpay_order_id, razorpay_signature
    await verifyPayment(result);
  } catch (error) {
    // Payment failed or cancelled
    handlePaymentError(error);
  }
}
```

#### Step 3: Webhook Verification

```python
# app/routers/payments.py

@router.post("/payments/webhook")
async def razorpay_webhook(request: Request, db=Depends(get_db)):
    body = await request.body()
    signature = request.headers.get("X-Razorpay-Signature")

    # Verify webhook signature (critical for security)
    expected = hmac.new(
        RAZORPAY_WEBHOOK_SECRET.encode(),
        body,
        hashlib.sha256
    ).hexdigest()

    if not hmac.compare_digest(expected, signature):
        raise HTTPException(status_code=400, detail="Invalid webhook signature")

    event = json.loads(body)

    match event["event"]:
        case "payment.captured":
            payment = event["payload"]["payment"]["entity"]
            order_id = payment["notes"]["order_id"]
            
            await db.execute(
                update(Payment)
                .where(Payment.order_id == order_id)
                .values(
                    razorpay_payment_id=payment["id"],
                    status="captured",
                    method=payment["method"],
                    captured_at=datetime.utcnow()
                )
            )
            await update_order_status(db, order_id, "confirmed")
            await trigger_fulfillment(order_id)  # Start delivery!
            
        case "payment.failed":
            payment = event["payload"]["payment"]["entity"]
            order_id = payment["notes"]["order_id"]
            await update_order_status(db, order_id, "payment_failed")
            await notify_customer_payment_failed(order_id)

        case "refund.processed":
            await handle_refund_processed(event)

    return {"status": "ok"}
```

### Commission & Payout Calculation

```python
# app/services/payment_service.py

async def calculate_order_payouts(db, order_id: str) -> list[dict]:
    """
    After delivery, calculate what each store gets paid.
    Called when order status → "delivered".
    """
    order = await get_order_with_items(db, order_id)
    payouts = []

    # Group items by store
    store_items = defaultdict(list)
    for item in order.items:
        store_items[item.assigned_store_id].append(item)

    for store_id, items in store_items.items():
        store = await get_store(db, store_id)
        
        item_total = sum(item.unit_price * item.quantity for item in items)
        commission = round(item_total * store.commission_rate, 2)  # e.g., 10%
        payout_amount = item_total - commission

        payout = StorePayoutCreate(
            store_id=store_id,
            order_id=order_id,
            item_total=item_total,
            commission=commission,
            payout_amount=payout_amount,
            status="pending"
        )
        payouts.append(payout)

    # Save all payouts
    await bulk_create_payouts(db, payouts)
    return payouts
```

### Pricing Breakdown

```python
def calculate_order_pricing(
    item_prices: list[dict],  # [{product_id, quantity, unit_price}]
    route_distance_km: float,
    num_stores: int
) -> dict:
    subtotal = sum(i["quantity"] * i["unit_price"] for i in item_prices)
    
    # Delivery fee: ₹15 base + ₹5 per km
    delivery_fee = max(15.0, 15.0 + (route_distance_km - 1) * 5.0)
    delivery_fee = round(delivery_fee, 2)
    
    # Platform fee: 2% of subtotal (min ₹2, max ₹25)
    platform_fee = max(2.0, min(25.0, round(subtotal * 0.02, 2)))
    
    total = subtotal + delivery_fee + platform_fee
    
    return {
        "subtotal": subtotal,
        "delivery_fee": delivery_fee,
        "platform_fee": platform_fee,
        "total": round(total, 2),
        "breakdown": {
            "items": item_prices,
            "delivery_fee_formula": f"₹15 base + ₹5/km × {route_distance_km:.1f}km",
            "platform_fee_formula": f"2% of ₹{subtotal}"
        }
    }
```

### Refund Handling

```python
async def process_refund(db, order_id: str, items_to_refund: list[str]):
    """
    Refund customer for unavailable items or cancelled orders.
    """
    order = await get_order(db, order_id)
    
    refund_amount = sum(
        item.unit_price * item.quantity
        for item in order.items
        if item.product_id in items_to_refund
    )
    
    if refund_amount <= 0:
        return
    
    # Partial refund via Razorpay
    razorpay_client.payment.refund(
        order.payment.razorpay_payment_id,
        {
            "amount": int(refund_amount * 100),  # paise
            "notes": {
                "order_id": order_id,
                "reason": "items_unavailable",
                "items": items_to_refund
            }
        }
    )
    
    # Update order total
    order.total -= refund_amount
    await db.commit()
```

---

## Weekly Payout Settlement (Background Job)

```python
# app/tasks/payouts.py (Celery task)

@celery_app.task
def settle_weekly_payouts():
    """
    Run every Monday: aggregate pending payouts per store
    and initiate bank transfers via Razorpay Route.
    """
    pending = db.query(StorePayout).filter(
        StorePayout.status == "pending",
        StorePayout.created_at < last_monday()
    ).all()

    # Group by store
    by_store = defaultdict(list)
    for payout in pending:
        by_store[payout.store_id].append(payout)

    for store_id, payouts in by_store.items():
        total = sum(p.payout_amount for p in payouts)
        store = get_store(store_id)

        # Transfer via Razorpay Route (or manual NEFT)
        transfer = razorpay_client.transfer.create({
            "account": store.razorpay_linked_account_id,
            "amount": int(total * 100),
            "currency": "INR"
        })

        # Mark payouts as processed
        for payout in payouts:
            payout.status = "processed"
            payout.transfer_id = transfer["id"]
        
        db.commit()
```

---

## Acceptance Criteria

- [ ] Customer can pay via UPI, Card, and Wallet through Razorpay checkout
- [ ] Payment webhook correctly verifies signature and updates order status
- [ ] Price breakdown shows subtotal, delivery fee, and platform fee separately
- [ ] Store payouts calculated correctly (item total minus commission percentage)
- [ ] Partial refund issued automatically when items are marked unavailable
- [ ] Full refund issued on order cancellation (before rider picks up)
- [ ] Weekly payout job aggregates and settles pending store payouts
- [ ] Rider earnings tracked per delivery (base + distance + stop bonus)

---

## MVP Scope

| In Scope | Out of Scope (Phase 2) |
|----------|----------------------|
| Razorpay online payments | Cash on Delivery |
| 10% default commission | Variable commission tiers per store |
| Manual bank transfer payouts | Razorpay Route automated payouts |
| Partial refunds | Coupon codes / promotional pricing |
| Basic pricing (delivery fee + platform fee) | Dynamic surge pricing |
