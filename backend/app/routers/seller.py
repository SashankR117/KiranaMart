from collections import defaultdict
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth_utils import get_current_user
from app.database import get_db
from app.models import Order, OrderItem, Product, Store, StoreInventory, StoreTransaction, User
from app.schemas import (
    SellerCreateInventoryRequest,
    SellerInsightsResponse,
    SellerInventoryItemOut,
    SellerOrderItemOut,
    SellerOrderOut,
    SellerTransactionOut,
    SellerUpdateInventoryRequest,
    StoreSummary,
    UpdateOrderStatusRequest,
)
from app.search_engine import search_engine
from app.ws_manager import ws_manager

router = APIRouter(prefix="/api/seller", tags=["seller"])


async def _resolve_verified_store(db: AsyncSession, store_id: str | None) -> Store:
    if store_id:
        store = (await db.execute(select(Store).where(Store.id == store_id))).scalar_one_or_none()
    else:
        store = (
            await db.execute(
                select(Store)
                .where(Store.verification_status == "verified")
                .order_by(Store.created_at.asc())
                .limit(1)
            )
        ).scalar_one_or_none()

    if not store:
        raise HTTPException(status_code=404, detail="Verified store not found. Complete Head-Office verification first.")
    return store


def _store_summary(store: Store) -> StoreSummary:
    return StoreSummary(
        id=store.id,
        name=store.name,
        address=store.address,
        locality=store.locality,
        lat=store.lat,
        lng=store.lng,
        verifiable_store_number=store.verifiable_store_number,
        verifiable_store_id=store.verifiable_store_id,
        verification_status=store.verification_status,
        image_url=store.image_url or "/stores/store_sharma.png",
        rating=store.rating,
    )


def _compute_cost_and_margin(
    price: float,
    cost_price: float | None,
    profit_margin_pct: float | None,
) -> tuple[float, float]:
    """Ensures consistent private cost_price and profit_margin_pct."""
    if cost_price is not None and profit_margin_pct is not None:
        return round(cost_price, 2), round(profit_margin_pct, 1)
    if cost_price is not None:
        margin = round(((price - cost_price) / price) * 100, 1) if price > 0 else 0.0
        return round(cost_price, 2), max(0.0, margin)
    if profit_margin_pct is not None:
        derived_cost = round(price * (1.0 - (profit_margin_pct / 100.0)), 2)
        return max(0.0, derived_cost), round(profit_margin_pct, 1)
    # Default 18% margin if seller skipped both
    derived_cost = round(price * 0.82, 2)
    return derived_cost, 18.0


@router.get("/insights", response_model=SellerInsightsResponse)
async def get_seller_insights(
    store_id: str | None = Query(default=None),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SellerInsightsResponse:
    """Tab 1: Data-aggregating insights + Today & Past transactions + private seller margins."""
    store = await _resolve_verified_store(db, store_id)
    now_date = datetime.now(timezone.utc).date()

    inv_rows = (
        await db.execute(select(StoreInventory).where(StoreInventory.store_id == store.id))
    ).scalars().all()

    remaining_units = sum(i.quantity for i in inv_rows)
    low_stock_count = sum(1 for i in inv_rows if i.quantity <= i.low_stock_threshold)
    cost_held = round(sum(i.quantity * i.cost_price for i in inv_rows), 2)
    retail_value = round(sum(i.quantity * i.price for i in inv_rows), 2)

    tx_rows = (
        await db.execute(
            select(StoreTransaction)
            .where(StoreTransaction.store_id == store.id)
            .order_by(StoreTransaction.created_at.desc())
        )
    ).scalars().all()

    today_txns: list[SellerTransactionOut] = []
    past_txns: list[SellerTransactionOut] = []

    money_transferred = 0.0
    pending_settlement = 0.0
    units_sold_total = 0
    units_sold_today = 0
    gross_sales_total = 0.0
    gross_sales_today = 0.0
    realized_profit_total = 0.0
    realized_profit_today = 0.0

    for tx in tx_rows:
        created_utc = tx.created_at.replace(tzinfo=timezone.utc) if tx.created_at.tzinfo is None else tx.created_at
        is_today = created_utc.date() == now_date

        if tx.settlement_status == "transferred":
            money_transferred += tx.net_payout
        else:
            pending_settlement += tx.net_payout

        units_sold_total += tx.item_count
        gross_sales_total += tx.gross_amount
        realized_profit_total += tx.realized_profit

        if is_today:
            units_sold_today += tx.item_count
            gross_sales_today += tx.gross_amount
            realized_profit_today += tx.realized_profit

        dto = SellerTransactionOut(
            id=tx.id,
            order_id=tx.order_id,
            order_code=tx.order_code,
            items_summary=tx.items_summary,
            item_count=tx.item_count,
            gross_amount=round(tx.gross_amount, 2),
            commission_amount=round(tx.commission_amount, 2),
            net_payout=round(tx.net_payout, 2),
            realized_profit=round(tx.realized_profit, 2),
            settlement_status=tx.settlement_status,
            is_today=is_today,
            created_at=created_utc,
        )
        if is_today:
            today_txns.append(dto)
        else:
            past_txns.append(dto)

    if gross_sales_total > 0:
        avg_margin_pct = round((realized_profit_total / gross_sales_total) * 100, 1)
    elif inv_rows:
        avg_margin_pct = round(sum(i.profit_margin_pct for i in inv_rows) / len(inv_rows), 1)
    else:
        avg_margin_pct = 0.0

    return SellerInsightsResponse(
        store=_store_summary(store),
        total_money_transferred=round(money_transferred, 2),
        pending_settlement=round(pending_settlement, 2),
        remaining_inventory_units=remaining_units,
        low_stock_count=low_stock_count,
        inventory_cost_held=cost_held,
        inventory_retail_value=retail_value,
        units_sold_total=units_sold_total,
        units_sold_today=units_sold_today,
        gross_sales_total=round(gross_sales_total, 2),
        gross_sales_today=round(gross_sales_today, 2),
        realized_profit_total=round(realized_profit_total, 2),
        realized_profit_today=round(realized_profit_today, 2),
        avg_profit_margin_pct=avg_margin_pct,
        today_transactions=today_txns,
        past_transactions=past_txns,
    )


@router.get("/inventory", response_model=list[SellerInventoryItemOut])
async def get_seller_inventory(
    store_id: str | None = Query(default=None),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SellerInventoryItemOut]:
    """Tab 2: Returns seller's 2-column inventory cards including private cost & profit margin."""
    store = await _resolve_verified_store(db, store_id)
    stmt = (
        select(StoreInventory, Product)
        .join(Product, StoreInventory.product_id == Product.id)
        .where(StoreInventory.store_id == store.id)
        .order_by(StoreInventory.updated_at.desc())
    )
    rows = (await db.execute(stmt)).all()
    return [
        SellerInventoryItemOut(
            inventory_id=inv.id,
            product_id=prod.id,
            name=prod.name,
            category=prod.category,
            brand=prod.brand,
            unit=prod.unit,
            image_url=prod.image_url or "/products/dal.png",
            mrp=round(prod.mrp or inv.price, 2),
            price=round(inv.price, 2),
            cost_price=round(inv.cost_price, 2),
            profit_margin_pct=round(inv.profit_margin_pct, 1),
            profit_per_unit=round(inv.price - inv.cost_price, 2),
            quantity=inv.quantity,
            low_stock_threshold=inv.low_stock_threshold,
            is_available=inv.is_available,
            is_low_stock=inv.quantity <= inv.low_stock_threshold,
            is_sponsored=prod.is_sponsored,
        )
        for inv, prod in rows
    ]


@router.post("/inventory", response_model=SellerInventoryItemOut)
async def add_seller_inventory_item(
    payload: SellerCreateInventoryRequest,
    store_id: str | None = Query(default=None),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SellerInventoryItemOut:
    """Tab 2 FAB Modal: Creates item with private profit margin, re-indexes search, and triggers WebSocket customer feed refresh."""
    store = await _resolve_verified_store(db, store_id)
    cost_price, margin_pct = _compute_cost_and_margin(
        payload.price, payload.cost_price, payload.profit_margin_pct
    )

    product = Product(
        name=payload.name.strip(),
        category=payload.category.strip(),
        brand=payload.brand.strip() or store.name,
        unit=payload.unit.strip(),
        image_url=payload.image_url.strip() or "/products/dal.png",
        mrp=round(payload.price * 1.1, 2),
        is_sponsored=payload.is_sponsored,
        sponsor_badge="PROMOTED" if payload.is_sponsored else None,
        created_by_store_id=store.id,
    )
    db.add(product)
    await db.flush()

    inv = StoreInventory(
        store_id=store.id,
        product_id=product.id,
        price=round(payload.price, 2),
        cost_price=cost_price,
        profit_margin_pct=margin_pct,
        quantity=payload.quantity,
        low_stock_threshold=payload.low_stock_threshold,
        is_available=payload.quantity > 0,
    )
    db.add(inv)
    await db.commit()
    await db.refresh(inv)
    await db.refresh(product)

    await ws_manager.broadcast_feed_refresh(
        event="item_added",
        store_id=store.id,
        product_id=product.id,
        product_name=product.name,
        category=product.category,
        db=db,
    )
    await ws_manager.broadcast_seller_refresh(
        store_id=store.id,
        event="inventory_updated",
        detail=f"Added {product.name}",
        db=db,
    )
    await search_engine.rebuild_index(db)

    return SellerInventoryItemOut(
        inventory_id=inv.id,
        product_id=product.id,
        name=product.name,
        category=product.category,
        brand=product.brand,
        unit=product.unit,
        image_url=product.image_url,
        mrp=round(product.mrp, 2),
        price=round(inv.price, 2),
        cost_price=round(inv.cost_price, 2),
        profit_margin_pct=round(inv.profit_margin_pct, 1),
        profit_per_unit=round(inv.price - inv.cost_price, 2),
        quantity=inv.quantity,
        low_stock_threshold=inv.low_stock_threshold,
        is_available=inv.is_available,
        is_low_stock=inv.quantity <= inv.low_stock_threshold,
        is_sponsored=product.is_sponsored,
    )


@router.patch("/inventory/{inventory_id}", response_model=SellerInventoryItemOut)
async def update_seller_inventory_item(
    inventory_id: str,
    payload: SellerUpdateInventoryRequest,
    store_id: str | None = Query(default=None),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SellerInventoryItemOut:
    """Tab 2 quick stock/price/margin update — triggers live WebSocket refresh on customer feed."""
    store = await _resolve_verified_store(db, store_id)
    row = (
        await db.execute(
            select(StoreInventory, Product)
            .join(Product, StoreInventory.product_id == Product.id)
            .where(StoreInventory.id == inventory_id, StoreInventory.store_id == store.id)
        )
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Inventory item not found for this store")

    inv, prod = row

    if payload.quantity is not None:
        inv.quantity = payload.quantity
    elif payload.quantity_delta is not None:
        inv.quantity = max(0, inv.quantity + payload.quantity_delta)

    if payload.price is not None:
        inv.price = round(payload.price, 2)

    if payload.cost_price is not None or payload.profit_margin_pct is not None or payload.price is not None:
        new_cost, new_margin = _compute_cost_and_margin(
            inv.price,
            payload.cost_price if payload.cost_price is not None else inv.cost_price,
            payload.profit_margin_pct,
        )
        inv.cost_price = new_cost
        inv.profit_margin_pct = new_margin

    if payload.is_available is not None:
        inv.is_available = payload.is_available
    else:
        inv.is_available = inv.quantity > 0

    await db.commit()
    await db.refresh(inv)

    await ws_manager.broadcast_feed_refresh(
        event="item_updated",
        store_id=store.id,
        product_id=prod.id,
        product_name=prod.name,
        category=prod.category,
        db=db,
    )
    await ws_manager.broadcast_seller_refresh(
        store_id=store.id,
        event="inventory_updated",
        detail=f"Updated {prod.name} (qty {inv.quantity})",
        db=db,
    )
    await search_engine.rebuild_index(db)

    return SellerInventoryItemOut(
        inventory_id=inv.id,
        product_id=prod.id,
        name=prod.name,
        category=prod.category,
        brand=prod.brand,
        unit=prod.unit,
        image_url=prod.image_url or "/products/dal.png",
        mrp=round(prod.mrp or inv.price, 2),
        price=round(inv.price, 2),
        cost_price=round(inv.cost_price, 2),
        profit_margin_pct=round(inv.profit_margin_pct, 1),
        profit_per_unit=round(inv.price - inv.cost_price, 2),
        quantity=inv.quantity,
        low_stock_threshold=inv.low_stock_threshold,
        is_available=inv.is_available,
        is_low_stock=inv.quantity <= inv.low_stock_threshold,
        is_sponsored=prod.is_sponsored,
    )


@router.get("/orders", response_model=list[SellerOrderOut])
async def get_seller_orders(
    store_id: str | None = Query(default=None),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SellerOrderOut]:
    """Tab 3: Incoming & dispatched orders assigned to this verified store."""
    store = await _resolve_verified_store(db, store_id)
    stmt = (
        select(OrderItem, Order)
        .join(Order, OrderItem.order_id == Order.id)
        .where(OrderItem.store_id == store.id)
        .order_by(Order.created_at.desc())
    )
    rows = (await db.execute(stmt)).all()

    grouped: dict[str, dict] = defaultdict(lambda: {"order": None, "items": []})
    for oi, order in rows:
        grouped[order.id]["order"] = order
        grouped[order.id]["items"].append(oi)

    result: list[SellerOrderOut] = []
    for entry in grouped.values():
        order: Order = entry["order"]
        items: list[OrderItem] = entry["items"]
        result.append(
            SellerOrderOut(
                order_id=order.id,
                order_code=order.order_code,
                customer_phone=order.customer_phone,
                delivery_address=order.delivery_address,
                status=order.status,
                eta_minutes=order.eta_minutes,
                store_gross_total=round(sum(i.line_total for i in items), 2),
                store_profit_total=round(sum(i.profit_snapshot for i in items), 2),
                items=[
                    SellerOrderItemOut(
                        product_name=i.product_name,
                        quantity=i.quantity,
                        unit_price=round(i.unit_price, 2),
                        line_total=round(i.line_total, 2),
                        profit_snapshot=round(i.profit_snapshot, 2),
                    )
                    for i in items
                ],
                created_at=order.created_at,
            )
        )
    return result


@router.patch("/orders/{order_id}/status", response_model=dict)
async def update_seller_order_status(
    order_id: str,
    payload: UpdateOrderStatusRequest,
    store_id: str | None = Query(default=None),
    _: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    store = await _resolve_verified_store(db, store_id)
    order = (await db.execute(select(Order).where(Order.id == order_id))).scalar_one_or_none()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    order.status = payload.status
    if payload.status == "delivered":
        tx = (
            await db.execute(
                select(StoreTransaction).where(
                    StoreTransaction.order_id == order.id,
                    StoreTransaction.store_id == store.id,
                )
            )
        ).scalar_one_or_none()
        if tx:
            tx.settlement_status = "transferred"

    await db.commit()
    await ws_manager.broadcast_seller_refresh(
        store_id=store.id,
        event="order_status_updated",
        detail=f"Order #{order.order_code} → {order.status}",
        db=db,
    )
    return {"order_id": order.id, "order_code": order.order_code, "status": order.status}
