export type RoleMode = "role-picker" | "customer" | "seller-verify" | "seller";

export interface UserProfile {
  id: string;
  phone: string;
  name: string;
  phone_verified: boolean;
}

export interface StoreSummary {
  id: string;
  name: string;
  address: string;
  locality: string;
  lat: number;
  lng: number;
  verifiable_store_number: string;
  verifiable_store_id: string;
  verification_status: string;
  image_url?: string;
  rating: number;
}

export interface AuthVerifyResponse {
  access_token: string;
  token_type: string;
  user: UserProfile;
  roles: string[];
  dummy_verified_stores: StoreSummary[];
}

export interface CustomerProduct {
  product_id: string;
  name: string;
  category: string;
  brand: string;
  unit: string;
  image_url: string;
  mrp: number;
  best_price: number;
  discount_pct: number;
  store_count: intOrNum;
  fastest_store_id: string;
  fastest_store_name: string;
  fastest_distance_km: number;
  eta_minutes: number;
  total_stock: number;
  is_sponsored: boolean;
  sponsor_badge?: string | null;
  relevance_score: number;
}

type intOrNum = number;

export interface CategorySummary {
  name: string;
  slug: string;
  item_count: number;
  min_eta_minutes: number;
  preview_image: string;
}

export interface CustomerFeedResponse {
  radius_km: number;
  eta_window: string;
  nearby_store_count: number;
  total_items: number;
  reshuffle_seed_note: string;
  categories: CategorySummary[];
  items: CustomerProduct[];
  sponsored_items: CustomerProduct[];
}

export interface SellerTransaction {
  id: string;
  order_id: string;
  order_code: string;
  items_summary: string;
  item_count: number;
  gross_amount: number;
  commission_amount: number;
  net_payout: number;
  realized_profit: number;
  settlement_status: string;
  is_today: boolean;
  created_at: string;
}

export interface SellerInsights {
  store: StoreSummary;
  total_money_transferred: number;
  pending_settlement: number;
  remaining_inventory_units: number;
  low_stock_count: number;
  inventory_cost_held: number;
  inventory_retail_value: number;
  units_sold_total: number;
  units_sold_today: number;
  gross_sales_total: number;
  gross_sales_today: number;
  realized_profit_total: number;
  realized_profit_today: number;
  avg_profit_margin_pct: number;
  today_transactions: SellerTransaction[];
  past_transactions: SellerTransaction[];
}

export interface SellerInventoryItem {
  inventory_id: string;
  product_id: string;
  name: string;
  category: string;
  brand: string;
  unit: string;
  image_url: string;
  mrp: number;
  price: number;
  cost_price: number;
  profit_margin_pct: number;
  profit_per_unit: number;
  quantity: number;
  low_stock_threshold: number;
  is_available: boolean;
  is_low_stock: boolean;
  is_sponsored: boolean;
}

export interface SellerOrderItem {
  product_name: string;
  quantity: number;
  unit_price: floatOrNum;
  line_total: number;
  profit_snapshot: number;
}

type floatOrNum = number;

export interface SellerOrder {
  order_id: string;
  order_code: string;
  customer_phone: string;
  delivery_address: string;
  status: "confirmed" | "packed" | "dispatched" | "delivered";
  eta_minutes: number;
  store_gross_total: number;
  store_profit_total: number;
  items: SellerOrderItem[];
  created_at: string;
}
