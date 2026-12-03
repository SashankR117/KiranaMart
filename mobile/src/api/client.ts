import { Platform } from "react-native";
import type {
  AuthVerifyResponse,
  CustomerFeedResponse,
  SellerInsights,
  SellerInventoryItem,
  SellerOrder,
  StoreSummary,
} from "../types";

export function getDefaultApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (envUrl) return envUrl.replace(/\/+$/, "");

  if (Platform.OS === "android") {
    return "http://10.0.2.2:8000";
  }
  if (Platform.OS === "web" && typeof window !== "undefined") {
    const host = window.location.hostname || "127.0.0.1";
    if (host === "localhost" || host === "127.0.0.1") {
      return `http://${host}:8000`;
    }
    return window.location.origin;
  }
  return "http://127.0.0.1:8000";
}

async function request<T>(
  baseUrl: string,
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
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const res = await fetch(`${cleanBase}${path}`, { ...options, headers });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: res.statusText }));
    throw new Error(err.detail || "Request failed");
  }
  return res.json();
}

export function createApiClient(baseUrl: string) {
  return {
    sendOtp: (phone: string) =>
      request<{ status: string; dev_otp_hint: string; message: string }>(
        baseUrl,
        "/api/auth/send-otp",
        { method: "POST", body: JSON.stringify({ phone }) }
      ),

    verifyOtp: (phone: string, otp: string, name?: string) =>
      request<AuthVerifyResponse>(baseUrl, "/api/auth/verify-otp", {
        method: "POST",
        body: JSON.stringify({ phone, otp, name }),
      }),

    verifyStoreAddress: (
      payload: { store_id?: string; store_name?: string; address?: string },
      token: string
    ) =>
      request<{ store: StoreSummary; head_office_message: string }>(
        baseUrl,
        "/api/stores/verify-address",
        { method: "POST", body: JSON.stringify(payload) },
        token
      ),

    getCustomerFeed: (params: {
      radius: number;
      category?: string | null;
      q?: string;
    }) => {
      const sp = new URLSearchParams();
      sp.set("radius", String(params.radius));
      if (params.category) sp.set("category", params.category);
      if (params.q) sp.set("q", params.q);
      return request<CustomerFeedResponse>(baseUrl, `/api/customer/feed?${sp.toString()}`);
    },

    placeOrder: (
      payload: {
        items: { product_id: string; quantity: number }[];
        search_radius_km: number;
      },
      token: string
    ) =>
      request<{
        order_id: string;
        order_code: string;
        status: string;
        eta_minutes: number;
        total: number;
        assigned_stores: string[];
      }>(baseUrl, "/api/orders", { method: "POST", body: JSON.stringify(payload) }, token),

    getSellerInsights: (storeId: string, token: string) =>
      request<SellerInsights>(baseUrl, `/api/seller/insights?store_id=${storeId}`, {}, token),

    getSellerInventory: (storeId: string, token: string) =>
      request<SellerInventoryItem[]>(
        baseUrl,
        `/api/seller/inventory?store_id=${storeId}`,
        {},
        token
      ),

    addSellerInventory: (
      storeId: string,
      payload: {
        name: string;
        category: string;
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
        baseUrl,
        `/api/seller/inventory?store_id=${storeId}`,
        { method: "POST", body: JSON.stringify(payload) },
        token
      ),

    updateSellerInventory: (
      storeId: string,
      inventoryId: string,
      payload: { quantity_delta?: number; quantity?: number },
      token: string
    ) =>
      request<SellerInventoryItem>(
        baseUrl,
        `/api/seller/inventory/${inventoryId}?store_id=${storeId}`,
        { method: "PATCH", body: JSON.stringify(payload) },
        token
      ),

    getSellerOrders: (storeId: string, token: string) =>
      request<SellerOrder[]>(baseUrl, `/api/seller/orders?store_id=${storeId}`, {}, token),

    updateSellerOrderStatus: (
      storeId: string,
      orderId: string,
      status: "confirmed" | "packed" | "dispatched" | "delivered",
      token: string
    ) =>
      request<{ order_id: string; order_code: string; status: string }>(
        baseUrl,
        `/api/seller/orders/${orderId}/status?store_id=${storeId}`,
        { method: "PATCH", body: JSON.stringify({ status }) },
        token
      ),

    getFeedEvents: (sinceId: number) =>
      request<{
        latest_id: number;
        events: { id: number; type: string; event: string; product_name?: string | null }[];
      }>(baseUrl, `/api/events/feed?since_id=${sinceId}`),

    getSellerEvents: (storeId: string, sinceId: number, token: string) =>
      request<{
        latest_id: number;
        events: { id: number; type: string; event: string; detail?: string }[];
      }>(baseUrl, `/api/events/seller/${storeId}?since_id=${sinceId}`, {}, token),
  };
}

export function isLocalSocketTarget(baseUrl: string): boolean {
  return (
    baseUrl.includes("127.0.0.1") ||
    baseUrl.includes("localhost") ||
    baseUrl.includes("10.0.2.2") ||
    baseUrl.includes("192.168.")
  );
}

export function createWsUrl(baseUrl: string, path: string): string {
  const clean = baseUrl.replace(/\/+$/, "");
  const wsBase = clean.replace(/^http:/i, "ws:").replace(/^https:/i, "wss:");
  return `${wsBase}${path}`;
}
