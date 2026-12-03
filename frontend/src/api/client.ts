import type {
  AuthVerifyResponse,
  CustomerFeedResponse,
  SellerInsights,
  SellerInventoryItem,
  SellerOrder,
  StoreSummary,
} from "../types";

const API_BASE = (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Request failed");
  }
  return res.json();
}

export const api = {
  sendOtp: (phone: string) =>
    request<{ status: string; dev_otp_hint: string; message: string }>(
      "/api/auth/send-otp",
      { method: "POST", body: JSON.stringify({ phone }) }
    ),

  verifyOtp: (phone: string, otp: string, name?: string) =>
    request<AuthVerifyResponse>("/api/auth/verify-otp", {
      method: "POST",
      body: JSON.stringify({ phone, otp, name }),
    }),

  verifyStoreAddress: (
    payload: { store_id?: string; store_name?: string; address?: string },
    token: string
  ) =>
    request<{ store: StoreSummary; head_office_message: string }>(
      "/api/stores/verify-address",
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  getCustomerFeed: (params: {
    radius: number;
    category?: string | null;
    q?: string;
    lat?: number;
    lng?: number;
  }) => {
    const search = new URLSearchParams();
    search.set("radius", String(params.radius));
    if (params.category) search.set("category", params.category);
    if (params.q) search.set("q", params.q);
    if (params.lat) search.set("lat", String(params.lat));
    if (params.lng) search.set("lng", String(params.lng));
    return request<CustomerFeedResponse>(`/api/customer/feed?${search.toString()}`);
  },

  placeOrder: (
    payload: {
      items: { product_id: string; quantity: number }[];
      search_radius_km: number;
      delivery_address?: string;
    },
    token: string
  ) =>
    request<{
      order_id: string;
      order_code: string;
      status: string;
      eta_minutes: number;
      subtotal: number;
      delivery_fee: number;
      platform_fee: number;
      total: number;
      assigned_stores: string[];
    }>("/api/orders", { method: "POST", body: JSON.stringify(payload) }, token),

  getSellerInsights: (storeId: string, token: string) =>
    request<SellerInsights>(`/api/seller/insights?store_id=${storeId}`, {}, token),

  getSellerInventory: (storeId: string, token: string) =>
    request<SellerInventoryItem[]>(`/api/seller/inventory?store_id=${storeId}`, {}, token),

  addSellerInventory: (
    storeId: string,
    payload: {
      name: string;
      category: string;
      brand?: string;
      unit: string;
      image_url: string;
      price: number;
      cost_price?: number;
      profit_margin_pct?: number;
      quantity: number;
      is_sponsored?: boolean;
    },
    token: string
  ) =>
    request<SellerInventoryItem>(
      `/api/seller/inventory?store_id=${storeId}`,
      { method: "POST", body: JSON.stringify(payload) },
      token
    ),

  updateSellerInventory: (
    storeId: string,
    inventoryId: string,
    payload: {
      quantity?: number;
      quantity_delta?: number;
      price?: number;
      cost_price?: number;
      profit_margin_pct?: number;
      is_available?: boolean;
    },
    token: string
  ) =>
    request<SellerInventoryItem>(
      `/api/seller/inventory/${inventoryId}?store_id=${storeId}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token
    ),

  getSellerOrders: (storeId: string, token: string) =>
    request<SellerOrder[]>(`/api/seller/orders?store_id=${storeId}`, {}, token),

  updateSellerOrderStatus: (
    storeId: string,
    orderId: string,
    status: "confirmed" | "packed" | "dispatched" | "delivered",
    token: string
  ) =>
    request<{ order_id: string; order_code: string; status: string }>(
      `/api/seller/orders/${orderId}/status?store_id=${storeId}`,
      { method: "PATCH", body: JSON.stringify({ status }) },
      token
    ),

  getFeedEvents: (sinceId: number) =>
    request<{
      latest_id: number;
      events: {
        id: number;
        type: string;
        event: string;
        product_name?: string | null;
      }[];
    }>(`/api/events/feed?since_id=${sinceId}`),

  getSellerEvents: (storeId: string, sinceId: number, token: string) =>
    request<{
      latest_id: number;
      events: {
        id: number;
        type: string;
        event: string;
        detail?: string;
      }[];
    }>(`/api/events/seller/${storeId}?since_id=${sinceId}`, {}, token),
};

export function createWsUrl(path: string): string {
  if (API_BASE) {
    return `${API_BASE.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:")}${path}`;
  }
  const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
  return `${proto}//${window.location.host}${path}`;
}

export function isLocalRuntimeHost(): boolean {
  const target = API_BASE || window.location.hostname;
  return (
    target.includes("localhost") ||
    target.includes("127.0.0.1") ||
    target.includes("192.168.") ||
    target.includes("10.0.")
  );
}
