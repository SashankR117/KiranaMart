from datetime import datetime, timezone
import uuid
from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def new_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    phone: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120), default="Kirana User")
    phone_verified: Mapped[bool] = mapped_column(Boolean, default=True)
    last_role: Mapped[str] = mapped_column(String(20), default="customer")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Store(Base):
    __tablename__ = "stores"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    owner_phone: Mapped[str] = mapped_column(String(20), index=True)
    name: Mapped[str] = mapped_column(String(200))
    address: Mapped[str] = mapped_column(String(500))
    locality: Mapped[str] = mapped_column(String(120), default="Bengaluru")
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    verifiable_store_number: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    verifiable_store_id: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    verification_status: Mapped[str] = mapped_column(String(20), default="verified")
    image_url: Mapped[str] = mapped_column(Text, default="/stores/store_sharma.png")
    rating: Mapped[float] = mapped_column(Float, default=4.7)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    inventory_items: Mapped[list["StoreInventory"]] = relationship(
        back_populates="store", cascade="all, delete-orphan"
    )


class Product(Base):
    __tablename__ = "products"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    name: Mapped[str] = mapped_column(String(255), index=True)
    category: Mapped[str] = mapped_column(String(100), index=True)
    brand: Mapped[str] = mapped_column(String(100), default="Local Kirana")
    unit: Mapped[str] = mapped_column(String(40), default="1 unit")
    image_url: Mapped[str] = mapped_column(Text, default="")
    mrp: Mapped[float] = mapped_column(Float, default=0.0)
    is_sponsored: Mapped[bool] = mapped_column(Boolean, default=False)
    sponsor_badge: Mapped[str | None] = mapped_column(String(80), nullable=True)
    created_by_store_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class StoreInventory(Base):
    __tablename__ = "store_inventory"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    store_id: Mapped[str] = mapped_column(ForeignKey("stores.id"), index=True)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"), index=True)
    price: Mapped[float] = mapped_column(Float)  # Public customer selling price
    # PRIVATE seller fields — NEVER serialized to public/customer endpoints or WS feeds
    cost_price: Mapped[float] = mapped_column(Float)
    profit_margin_pct: Mapped[float] = mapped_column(Float)
    quantity: Mapped[int] = mapped_column(Integer, default=0)
    low_stock_threshold: Mapped[int] = mapped_column(Integer, default=5)
    is_available: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    store: Mapped["Store"] = relationship(back_populates="inventory_items")
    product: Mapped["Product"] = relationship()


class Order(Base):
    __tablename__ = "orders"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_code: Mapped[str] = mapped_column(String(30), unique=True, index=True)
    customer_phone: Mapped[str] = mapped_column(String(20), index=True)
    delivery_address: Mapped[str] = mapped_column(String(300))
    delivery_lat: Mapped[float] = mapped_column(Float)
    delivery_lng: Mapped[float] = mapped_column(Float)
    search_radius_km: Mapped[float] = mapped_column(Float, default=10.0)
    status: Mapped[str] = mapped_column(String(30), default="confirmed")
    subtotal: Mapped[float] = mapped_column(Float)
    delivery_fee: Mapped[float] = mapped_column(Float)
    platform_fee: Mapped[float] = mapped_column(Float)
    total: Mapped[float] = mapped_column(Float)
    eta_minutes: Mapped[int] = mapped_column(Integer, default=22)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    items: Mapped[list["OrderItem"]] = relationship(back_populates="order", cascade="all, delete-orphan")


class OrderItem(Base):
    __tablename__ = "order_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"), index=True)
    store_id: Mapped[str] = mapped_column(ForeignKey("stores.id"), index=True)
    product_id: Mapped[str] = mapped_column(ForeignKey("products.id"))
    product_name: Mapped[str] = mapped_column(String(255))
    quantity: Mapped[int] = mapped_column(Integer)
    unit_price: Mapped[float] = mapped_column(Float)
    # PRIVATE seller snapshots
    cost_price_snapshot: Mapped[float] = mapped_column(Float)
    profit_snapshot: Mapped[float] = mapped_column(Float)
    line_total: Mapped[float] = mapped_column(Float)

    order: Mapped["Order"] = relationship(back_populates="items")


class StoreTransaction(Base):
    __tablename__ = "store_transactions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    store_id: Mapped[str] = mapped_column(ForeignKey("stores.id"), index=True)
    order_id: Mapped[str] = mapped_column(ForeignKey("orders.id"), index=True)
    order_code: Mapped[str] = mapped_column(String(30))
    items_summary: Mapped[str] = mapped_column(String(500))
    item_count: Mapped[int] = mapped_column(Integer)
    gross_amount: Mapped[float] = mapped_column(Float)
    commission_amount: Mapped[float] = mapped_column(Float)
    net_payout: Mapped[float] = mapped_column(Float)
    realized_profit: Mapped[float] = mapped_column(Float)  # PRIVATE seller profit
    settlement_status: Mapped[str] = mapped_column(String(30), default="transferred")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SyncEvent(Base):
    """Persisted realtime event log enabling WS locally and delta polling/SSE on serverless."""

    __tablename__ = "sync_events"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    channel: Mapped[str] = mapped_column(String(64), index=True)  # "feed" or "seller:{store_id}"
    event: Mapped[str] = mapped_column(String(40))
    store_id: Mapped[str] = mapped_column(String(120), default="")
    product_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    product_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    category: Mapped[str | None] = mapped_column(String(100), nullable=True)
    detail: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

