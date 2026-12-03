from datetime import datetime
from pydantic import BaseModel, Field


class SendOtpRequest(BaseModel):
    phone: str = Field(..., min_length=8, max_length=20)


class VerifyOtpRequest(BaseModel):
    phone: str = Field(..., min_length=8, max_length=20)
    otp: str = Field(default="1234", min_length=4, max_length=6)
    name: str | None = None


class UserOut(BaseModel):
    id: str
    phone: str
    name: str
    phone_verified: bool


class StoreSummary(BaseModel):
    id: str
    name: str
    address: str
    locality: str
    lat: float
    lng: float
    verifiable_store_number: str
    verifiable_store_id: str
    verification_status: str
    image_url: str = "/stores/store_sharma.png"
    rating: float


class VerifyOtpResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut
    roles: list[str] = ["customer", "seller"]
    dummy_verified_stores: list[StoreSummary]


class VerifyStoreAddressRequest(BaseModel):
    store_id: str | None = None
    store_name: str | None = None
    address: str | None = None
    locality: str | None = "Indiranagar, Bengaluru"


class VerifyStoreAddressResponse(BaseModel):
    store: StoreSummary
    head_office_message: str


# --- Customer Public DTOs (strictly NO cost_price or profit_margin_pct) ---

class CustomerProductOut(BaseModel):
    product_id: str
    name: str
    category: str
    brand: str
    unit: str
    image_url: str
    mrp: float
    best_price: float
    discount_pct: int
    store_count: int
    fastest_store_id: str
    fastest_store_name: str
    fastest_distance_km: float
    eta_minutes: int
    total_stock: int
    is_sponsored: bool
    sponsor_badge: str | None = None
    relevance_score: float


class CategorySummaryOut(BaseModel):
    name: str
    slug: str
    item_count: int
    min_eta_minutes: int
    preview_image: str


class CustomerFeedResponse(BaseModel):
    radius_km: float
    eta_window: str
    nearby_store_count: int
    total_items: int
    reshuffle_seed_note: str
    categories: list[CategorySummaryOut]
    items: list[CustomerProductOut]
    sponsored_items: list[CustomerProductOut]


class CartOrderItemIn(BaseModel):
    product_id: str
    quantity: int = Field(..., gt=0)


class CreateOrderRequest(BaseModel):
    items: list[CartOrderItemIn] = Field(..., min_length=1)
    delivery_address: str = "12th Main Rd, HAL 2nd Stage, Indiranagar, Bengaluru"
    delivery_lat: float = 12.9716
    delivery_lng: float = 77.5946
    search_radius_km: float = 10.0


class OrderCreatedResponse(BaseModel):
    order_id: str
    order_code: str
    status: str
    eta_minutes: int
    subtotal: float
    delivery_fee: float
    platform_fee: float
    total: float
    assigned_stores: list[str]


# --- Seller Private DTOs ---

class SellerTransactionOut(BaseModel):
    id: str
    order_id: str
    order_code: str
    items_summary: str
    item_count: int
    gross_amount: float
    commission_amount: float
    net_payout: float
    realized_profit: float
    settlement_status: str
    is_today: bool
    created_at: datetime


class SellerInsightsResponse(BaseModel):
    store: StoreSummary
    total_money_transferred: float
    pending_settlement: float
    remaining_inventory_units: int
    low_stock_count: int
    inventory_cost_held: float
    inventory_retail_value: float
    units_sold_total: int
    units_sold_today: int
    gross_sales_total: float
    gross_sales_today: float
    realized_profit_total: float
    realized_profit_today: float
    avg_profit_margin_pct: float
    today_transactions: list[SellerTransactionOut]
    past_transactions: list[SellerTransactionOut]


class SellerInventoryItemOut(BaseModel):
    inventory_id: str
    product_id: str
    name: str
    category: str
    brand: str
    unit: str
    image_url: str
    mrp: float
    price: float
    cost_price: float
    profit_margin_pct: float
    profit_per_unit: float
    quantity: int
    low_stock_threshold: int
    is_available: bool
    is_low_stock: bool
    is_sponsored: bool


class SellerCreateInventoryRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    category: str = Field(default="Atta, Rice & Dal")
    brand: str = Field(default="Store Special")
    unit: str = Field(default="1 kg")
    image_url: str = Field(default="")
    price: float = Field(..., gt=0)
    cost_price: float | None = Field(default=None, ge=0)
    profit_margin_pct: float | None = Field(default=None, ge=0, le=95)
    quantity: int = Field(..., ge=0)
    low_stock_threshold: int = Field(default=5, ge=1)
    is_sponsored: bool = False


class SellerUpdateInventoryRequest(BaseModel):
    quantity: int | None = Field(default=None, ge=0)
    quantity_delta: int | None = None
    price: float | None = Field(default=None, gt=0)
    cost_price: float | None = Field(default=None, ge=0)
    profit_margin_pct: float | None = Field(default=None, ge=0, le=95)
    is_available: bool | None = None


class SellerOrderItemOut(BaseModel):
    product_name: str
    quantity: int
    unit_price: float
    line_total: float
    profit_snapshot: float


class SellerOrderOut(BaseModel):
    order_id: str
    order_code: str
    customer_phone: str
    delivery_address: str
    status: str
    eta_minutes: int
    store_gross_total: float
    store_profit_total: float
    items: list[SellerOrderItemOut]
    created_at: datetime


class UpdateOrderStatusRequest(BaseModel):
    status: str = Field(..., pattern="^(confirmed|packed|dispatched|delivered)$")
