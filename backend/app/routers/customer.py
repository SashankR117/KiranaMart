from datetime import datetime, timezone
import random
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_utils import get_current_user
from app.config import settings
from app.database import get_db
from app.models import Order, OrderItem, Product, Store, StoreInventory, StoreTransaction, User
from app.schemas import CreateOrderRequest, CustomerFeedResponse, OrderCreatedResponse
from app.search_engine import compute_store_eta, haversine_km, search_engine
from app.ws_manager import ws_manager

router = APIRouter(prefix="/api", tags=["customer"])


@router.get("/customer/feed", response_model=CustomerFeedResponse)
async def get_customer_feed(
    lat: float = Query(default=settings.default_lat),
    lng: float = Query(default=settings.default_lng),
    radius: float = Query(default=settings.default_radius_km, ge=1.0, le=25.0),
    category: str | None = Query(default=None),
    q: str = Query(default=""),
    db: AsyncSession = Depends(get_db),
) -> CustomerFeedResponse:
    if not search_engine.docs:
        await search_engine.rebuild_index(db)
    return search_engine.query_feed(lat=lat, lng=lng, radius_km=radius, q=q, category=category)


@router.get("/products/search", response_model=CustomerFeedResponse)
async def search_products_alias(
    lat: float = Query(default=settings.default_lat),
    lng: float = Query(default=settings.default_lng),
    radius: float = Query(default=settings.default_radius_km, ge=1.0, le=25.0),
    category: str | None = Query(default=None),
    q: str = Query(default=""),
    db: AsyncSession = Depends(get_db),
) -> CustomerFeedResponse:
    if not search_engine.docs:
        await search_engine.rebuild_index(db)
    return search_engine.query_feed(lat=lat, lng=lng, radius_km=radius, q=q, category=category)


@router.post("/orders", response_model=OrderCreatedResponse)
async def place_order(
    payload: CreateOrderRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> OrderCreatedResponse:
    """Places order across optimal nearby verified kirana stores, updates stock, records store transactions, and notifies via WS."""
    subtotal = 0.0
    assigned_store_names: list[str] = []
    store_buckets: dict[str, dict] = {}
    max_eta = 12

    for req_item in payload.items:
        stmt = (
            select(StoreInventory, Product, Store)
            .join(Product, StoreInventory.product_id == Product.id)
            .join(Store, StoreInventory.store_id == Store.id)
            .where(
                StoreInventory.product_id == req_item.product_id,
                StoreInventory.is_available == True,
                StoreInventory.quantity >= req_item.quantity,
                Store.is_active == True,
                Store.verification_status == "verified",
            )
        )
        candidates = (await db.execute(stmt)).all()
        in_radius: list[tuple[StoreInventory, Product, Store, float, int]] = []
        for inv, prod, store in candidates:
            dist = haversine_km(payload.delivery_lat, payload.delivery_lng, store.lat, store.lng)
            if dist <= payload.search_radius_km:
                eta = compute_store_eta(dist, payload.search_radius_km)
                in_radius.append((inv, prod, store, dist, eta))

        if not in_radius:
            raise HTTPException(
                status_code=400,
                detail=f"Product {req_item.product_id} has insufficient stock within {payload.search_radius_km} km",
            )

        # Pick best price then nearest store
        best_inv, best_prod, best_store, _, best_eta = min(
            in_radius, key=lambda tup: (tup[0].price, tup[3])
        )
        max_eta = max(max_eta, best_eta)

        best_inv.quantity -= req_item.quantity
        if best_inv.quantity <= 0:
            best_inv.quantity = 0
            best_inv.is_available = False

        line_total = round(best_inv.price * req_item.quantity, 2)
        profit_snap = round((best_inv.price - best_inv.cost_price) * req_item.quantity, 2)
        subtotal += line_total

        if best_store.name not in assigned_store_names:
            assigned_store_names.append(best_store.name)

        bucket = store_buckets.setdefault(
            best_store.id,
            {"gross": 0.0, "profit": 0.0, "count": 0, "summary": [], "items": []},
        )
        bucket["gross"] += line_total
        bucket["profit"] += profit_snap
        bucket["count"] += req_item.quantity
        bucket["summary"].append(f"{best_prod.name} × {req_item.quantity}")
        bucket["items"].append(
            {
                "store_id": best_store.id,
                "product_id": best_prod.id,
                "product_name": best_prod.name,
                "quantity": req_item.quantity,
                "unit_price": best_inv.price,
                "cost_price_snapshot": best_inv.cost_price,
                "profit_snapshot": profit_snap,
                "line_total": line_total,
            }
        )

    delivery_fee = 0.0 if subtotal >= 299 else 20.0
    platform_fee = round(subtotal * 0.02, 2)
    total = round(subtotal + delivery_fee + platform_fee, 2)
    order_code = f"KM-{random.randint(9000, 9999)}"

    order = Order(
        order_code=order_code,
        customer_phone=current_user.phone,
        delivery_address=payload.delivery_address,
        delivery_lat=payload.delivery_lat,
        delivery_lng=payload.delivery_lng,
        search_radius_km=payload.search_radius_km,
        status="confirmed",
        subtotal=round(subtotal, 2),
        delivery_fee=delivery_fee,
        platform_fee=platform_fee,
        total=total,
        eta_minutes=max_eta,
        created_at=datetime.now(timezone.utc),
    )
    db.add(order)
    await db.flush()

    for store_id, bucket in store_buckets.items():
        for line in bucket["items"]:
            db.add(OrderItem(order_id=order.id, **line))

        gross = round(bucket["gross"], 2)
        commission = round(gross * settings.commission_rate, 2)
        net_payout = round(gross - commission, 2)
        db.add(
            StoreTransaction(
                store_id=store_id,
                order_id=order.id,
                order_code=order_code,
                items_summary=", ".join(bucket["summary"]),
                item_count=bucket["count"],
                gross_amount=gross,
                commission_amount=commission,
                net_payout=net_payout,
                realized_profit=round(bucket["profit"], 2),
                settlement_status="transferred",
                created_at=order.created_at,
            )
        )

    await db.commit()
    await search_engine.rebuild_index(db)

    await ws_manager.broadcast_feed_refresh(
        event="order_placed",
        store_id=",".join(store_buckets.keys()),
    )
    for store_id in store_buckets:
        await ws_manager.broadcast_seller_refresh(
            store_id=store_id,
            event="new_order",
            detail=f"New order #{order_code} received",
        )

    return OrderCreatedResponse(
        order_id=order.id,
        order_code=order_code,
        status=order.status,
        eta_minutes=order.eta_minutes,
        subtotal=order.subtotal,
        delivery_fee=order.delivery_fee,
        platform_fee=order.platform_fee,
        total=order.total,
        assigned_stores=assigned_store_names,
    )
