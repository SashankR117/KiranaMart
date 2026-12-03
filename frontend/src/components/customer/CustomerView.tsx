import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  MapPin,
  Minus,
  Plus,
  Radio,
  Search,
  ShoppingBag,
  Sparkles,
  Store,
  X,
  Zap,
} from "lucide-react";
import { api, createWsUrl, isLocalRuntimeHost } from "../../api/client";
import type { CustomerFeedResponse, CustomerProduct } from "../../types";

interface CustomerViewProps {
  token: string;
  onSwitchRole: () => void;
}

const RADII = [3, 5, 10, 15] as const;

export function CustomerView({ token, onSwitchRole }: CustomerViewProps) {
  const [radius, setRadius] = useState<number>(10);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [feed, setFeed] = useState<CustomerFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [liveToast, setLiveToast] = useState<string | null>(null);

  // Cart maps product_id -> { product, qty }
  const [cart, setCart] = useState<Record<string, { product: CustomerProduct; qty: number }>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [orderConfirmation, setOrderConfirmation] = useState<{
    order_code: string;
    eta_minutes: number;
    total: number;
    assigned_stores: string[];
  } | null>(null);

  // Debounce Elasticsearch-like search input
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput.trim()), 200);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchFeed = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getCustomerFeed({
        radius,
        category: selectedCategory,
        q: debouncedQuery,
      });
      setFeed(data);
    } finally {
      setLoading(false);
    }
  }, [radius, selectedCategory, debouncedQuery]);

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  // Keep latest fetchFeed ref for WebSocket callback
  const fetchFeedRef = useRef(fetchFeed);
  fetchFeedRef.current = fetchFeed;

  // Hybrid realtime sync: WebSocket on local/ASGI servers, seamless HTTP delta sync on Vercel serverless
  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let alive = true;
    let sinceId = 0;

    const handleRefreshEvent = (productName?: string | null) => {
      fetchFeedRef.current();
      const label = productName
        ? `Live feed updated: "${productName}" synced from nearby store`
        : "Live feed refreshed with latest store stock";
      setLiveToast(label);
      setTimeout(() => setLiveToast(null), 4000);
    };

    const startHttpSync = async () => {
      if (pollTimer || !alive) return;
      try {
        const init = await api.getFeedEvents(0);
        sinceId = init.latest_id;
        if (alive) setWsConnected(true);
      } catch {
        // retry on interval
      }
      pollTimer = setInterval(async () => {
        if (!alive) return;
        try {
          const res = await api.getFeedEvents(sinceId);
          sinceId = res.latest_id;
          if (alive) setWsConnected(true);
          if (res.events.length > 0) {
            const latest = res.events[res.events.length - 1];
            handleRefreshEvent(latest.product_name);
          }
        } catch {
          if (alive) setWsConnected(false);
        }
      }, 3000);
    };

    if (!isLocalRuntimeHost()) {
      startHttpSync();
      return () => {
        alive = false;
        if (pollTimer) clearInterval(pollTimer);
      };
    }

    let wsFailCount = 0;
    const connectWs = () => {
      if (!alive) return;
      ws = new WebSocket(createWsUrl("/ws/feed"));
      ws.onopen = () => {
        wsFailCount = 0;
        setWsConnected(true);
      };
      ws.onclose = () => {
        wsFailCount += 1;
        if (!alive) return;
        if (wsFailCount >= 2) {
          startHttpSync();
        } else {
          setWsConnected(false);
          reconnectTimer = setTimeout(connectWs, 2000);
        }
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "inventory_refresh") {
            handleRefreshEvent(msg.product_name);
          }
        } catch {
          // ignore malformed messages
        }
      };
    };

    connectWs();
    return () => {
      alive = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
      ws?.close();
    };
  }, []);

  const addToCart = (product: CustomerProduct) => {
    setCart((prev) => {
      const existing = prev[product.product_id];
      const nextQty = existing ? Math.min(product.total_stock, existing.qty + 1) : 1;
      return { ...prev, [product.product_id]: { product, qty: nextQty } };
    });
  };

  const decrementCart = (productId: string) => {
    setCart((prev) => {
      const existing = prev[productId];
      if (!existing) return prev;
      if (existing.qty <= 1) {
        const clone = { ...prev };
        delete clone[productId];
        return clone;
      }
      return { ...prev, [productId]: { ...existing, qty: existing.qty - 1 } };
    });
  };

  const cartSummary = useMemo(() => {
    const entries = Object.values(cart);
    const count = entries.reduce((acc, e) => acc + e.qty, 0);
    const subtotal = entries.reduce((acc, e) => acc + e.product.best_price * e.qty, 0);
    const deliveryFee = subtotal >= 299 || subtotal === 0 ? 0 : 20;
    const platformFee = Math.round(subtotal * 0.02 * 100) / 100;
    const total = Math.round((subtotal + deliveryFee + platformFee) * 100) / 100;
    return { entries, count, subtotal, deliveryFee, platformFee, total };
  }, [cart]);

  const handleCheckout = async () => {
    if (!cartSummary.entries.length) return;
    setCheckoutBusy(true);
    try {
      const res = await api.placeOrder(
        {
          items: cartSummary.entries.map((e) => ({
            product_id: e.product.product_id,
            quantity: e.qty,
          })),
          search_radius_km: radius,
        },
        token
      );
      setOrderConfirmation(res);
      setCart({});
      setCartOpen(false);
      fetchFeed();
    } catch (err) {
      setLiveToast(err instanceof Error ? err.message : "Order failed");
    } finally {
      setCheckoutBusy(false);
    }
  };

  const showCategoryLanding = !selectedCategory && !debouncedQuery;

  return (
    <div className="min-h-screen bg-[#FAF8FF] pb-28">
      {/* Sticky Blinkit/Zepto Top Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-5xl mx-auto px-4 pt-3 pb-3 space-y-3">
          {/* Top Row: Brand, Location, Switch Role & Live ETA */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {selectedCategory ? (
                <button
                  onClick={() => setSelectedCategory(null)}
                  className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-800 shrink-0 cursor-pointer"
                  aria-label="Back to categories"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
              ) : (
                <div className="w-9 h-9 rounded-xl bg-[#0C831F] text-white flex items-center justify-center shrink-0 shadow-sm">
                  <Store className="w-5 h-5" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#0C831F] shrink-0" />
                  <span className="font-display font-extrabold text-sm sm:text-base text-slate-900 truncate">
                    {selectedCategory ? selectedCategory : "Indiranagar, Bengaluru"}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
                <p className="text-[11px] text-slate-500 font-medium truncate">
                  {feed
                    ? `${feed.nearby_store_count} verified kiranas within ${radius} km`
                    : "Locating nearby kirana stores..."}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {feed && (
                <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#064E3B] text-white text-xs font-bold">
                  <Zap className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>{feed.eta_window}</span>
                </div>
              )}
              <button
                onClick={onSwitchRole}
                className="px-3 py-1.5 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Switch Role
              </button>
            </div>
          </div>

          {/* Radius Selector + Live ETA + Socket Status */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mr-1">
                Radius:
              </span>
              {RADII.map((r) => {
                const active = radius === r;
                return (
                  <button
                    key={r}
                    onClick={() => setRadius(r)}
                    className={`px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                      active
                        ? "bg-[#0C831F] text-white shadow-sm"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    {r} km
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              {feed && (
                <span className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-[#064E3B] text-[11px] font-bold">
                  <Zap className="w-3 h-3 text-[#F59E0B]" /> {feed.eta_window}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                  wsConnected
                    ? "bg-emerald-50 text-[#0C831F]"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                <Radio className="w-3 h-3" />
                {wsConnected ? "Live Sync On" : "Reconnecting..."}
              </span>
            </div>
          </div>

          {/* Elasticsearch-Style Instant Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search atta, milk, dal, snacks (fuzzy & instant across nearby stores)..."
              className="w-full rounded-full border border-slate-200 bg-[#F8FAFC] pl-11 pr-10 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#0C831F] focus:bg-white focus:outline-none"
            />
            {searchInput && (
              <button
                onClick={() => setSearchInput("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-200 hover:bg-slate-300 flex items-center justify-center text-slate-600 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Real-time WebSocket Toast */}
      {liveToast && (
        <div className="max-w-5xl mx-auto px-4 mt-3">
          <div className="rounded-2xl bg-[#064E3B] text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-between shadow-md">
            <span className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#F59E0B]" />
              {liveToast}
            </span>
            <button onClick={() => setLiveToast(null)} className="text-white/70 hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Order Confirmation Banner */}
      {orderConfirmation && (
        <div className="max-w-5xl mx-auto px-4 mt-3">
          <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#0C831F] mt-0.5 shrink-0" />
              <div>
                <div className="font-display font-bold text-sm text-slate-900">
                  Order #{orderConfirmation.order_code} Confirmed · Arriving in ~
                  {orderConfirmation.eta_minutes} mins
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Fulfilled by {orderConfirmation.assigned_stores.join(", ")} · Total ₹
                  {orderConfirmation.total}
                </p>
              </div>
            </div>
            <button
              onClick={() => setOrderConfirmation(null)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      <main className="max-w-5xl mx-auto px-4 pt-4 space-y-6">
        {/* Backend Reshuffle Banner with Grocery Basket Visual */}
        {feed && (
          <div className="rounded-2xl bg-gradient-to-r from-[#0C831F] via-[#0F9926] to-[#064E3B] text-white p-4 sm:p-5 flex items-center justify-between gap-3 shadow-sm">
            <div className="min-w-0">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F59E0B] text-slate-950 text-[10px] font-extrabold uppercase tracking-wider mb-1.5">
                ⚡ Aggregated Kirana Network
              </div>
              <h2 className="font-display text-lg sm:text-xl font-extrabold">
                Delivery in {feed.eta_window} across {feed.nearby_store_count} local stores
              </h2>
              <p className="text-xs text-emerald-100 mt-0.5">{feed.reshuffle_seed_note}</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <img
                src="/products/promo_basket.png"
                alt="Fresh groceries"
                className="hidden sm:block w-16 h-16 rounded-2xl bg-white/95 p-1 object-contain shadow-sm"
              />
              <div className="bg-white/15 backdrop-blur rounded-2xl px-3.5 py-2 text-right">
                <div className="text-[10px] uppercase tracking-wider text-emerald-100 font-bold">
                  Active Radius
                </div>
                <div className="font-display text-lg font-extrabold">{radius} km</div>
              </div>
            </div>
          </div>
        )}

        {/* Blinkit-style Category Grid (Home) OR Category Pill Strip (Drilldown) */}
        {feed && showCategoryLanding ? (
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                Shop by Category
              </h3>
              <span className="text-xs font-semibold text-slate-500">
                Tap a category to view items
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {feed.categories.map((cat) => (
                <button
                  key={cat.slug}
                  onClick={() => setSelectedCategory(cat.name)}
                  className="group bg-white rounded-2xl border border-slate-200 hover:border-[#0C831F] p-3 text-left transition shadow-xs flex flex-col items-center cursor-pointer"
                >
                  <div className="w-full aspect-square max-w-[96px] rounded-2xl bg-[#F8FAFC] flex items-center justify-center p-2 mb-2 group-hover:scale-105 transition">
                    <img
                      src={cat.preview_image}
                      alt={cat.name}
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="font-display font-bold text-xs sm:text-sm text-slate-900 text-center leading-snug">
                    {cat.name}
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 mt-0.5">
                    {cat.item_count} items · ⚡{cat.min_eta_minutes}m
                  </div>
                </button>
              ))}
            </div>
          </section>
        ) : (
          feed && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              <button
                onClick={() => setSelectedCategory(null)}
                className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer ${
                  !selectedCategory
                    ? "bg-[#0C831F] text-white"
                    : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                All Categories
              </button>
              {feed.categories.map((cat) => (
                <button
                  key={cat.slug}
                  onClick={() => setSelectedCategory(cat.name)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer ${
                    selectedCategory === cat.name
                      ? "bg-[#0C831F] text-white"
                      : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {cat.name} ({cat.item_count})
                </button>
              ))}
            </div>
          )
        )}

        {/* Main Item Grid (Reshuffled Inventory) */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
              {debouncedQuery
                ? `Search results for "${debouncedQuery}"`
                : selectedCategory
                ? `${selectedCategory} Nearby`
                : "Top In-Stock Nearby (Reshuffled by Radius)"}
            </h3>
            {feed && (
              <span className="text-xs font-semibold text-[#0C831F]">
                {feed.items.length} products
              </span>
            )}
          </div>

          {loading && !feed ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-56 rounded-2xl bg-white border border-slate-200 animate-pulse" />
              ))}
            </div>
          ) : feed && feed.items.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center">
              <p className="font-display font-bold text-slate-800">
                No matching items found within {radius} km
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Try increasing your search radius to 10 km or 15 km, or clearing your search filter.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {feed?.items.map((item) => (
                <ProductCard
                  key={item.product_id}
                  item={item}
                  qtyInCart={cart[item.product_id]?.qty || 0}
                  onAdd={() => addToCart(item)}
                  onDec={() => decrementCart(item.product_id)}
                />
              ))}
            </div>
          )}
        </section>

        {/* Bottom Sponsored & Promoted Section (Explicit User Requirement) */}
        {feed && feed.sponsored_items.length > 0 && (
          <section className="pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                    Sponsored &amp; Promoted Near You
                  </h3>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold tracking-wider">
                    AD
                  </span>
                </div>
                <p className="text-xs text-slate-500">
                  Featured brand promotions available across stores within {radius} km
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {feed.sponsored_items.map((item) => (
                <ProductCard
                  key={`sp-${item.product_id}`}
                  item={item}
                  qtyInCart={cart[item.product_id]?.qty || 0}
                  onAdd={() => addToCart(item)}
                  onDec={() => decrementCart(item.product_id)}
                  sponsoredHighlight
                />
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Sticky Floating Cart Bar */}
      {cartSummary.count > 0 && (
        <div className="fixed bottom-4 inset-x-0 z-40 px-4 pointer-events-none">
          <div className="max-w-xl mx-auto pointer-events-auto">
            <button
              onClick={() => setCartOpen(true)}
              className="w-full rounded-2xl bg-[#0C831F] hover:bg-[#096A19] text-white px-4 py-3.5 shadow-[0_10px_28px_-4px_rgba(12,131,31,0.45)] flex items-center justify-between transition cursor-pointer"
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <div className="text-left">
                  <div className="font-display font-extrabold text-sm">
                    {cartSummary.count} {cartSummary.count === 1 ? "item" : "items"} · ₹
                    {cartSummary.subtotal.toFixed(0)}
                  </div>
                  <div className="text-[11px] text-emerald-100 font-medium">
                    {cartSummary.deliveryFee === 0
                      ? "FREE Delivery unlocked!"
                      : `Add ₹${Math.max(0, 299 - cartSummary.subtotal).toFixed(0)} more for FREE delivery`}
                  </div>
                </div>
              </div>
              <span className="px-3.5 py-1.5 rounded-full bg-white text-[#0C831F] font-display font-extrabold text-xs">
                View Cart →
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Checkout Drawer Modal */}
      {cartOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full max-w-lg bg-white rounded-t-3xl sm:rounded-3xl p-6 max-h-[90vh] overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  Your Kirana-Mart Cart
                </h3>
                <p className="text-xs text-slate-500">
                  Fulfilled from verified stores within {radius} km · ETA {feed?.eta_window}
                </p>
              </div>
              <button
                onClick={() => setCartOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-100">
              {cartSummary.entries.map(({ product, qty }) => (
                <div key={product.product_id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={product.image_url}
                      alt={product.name}
                      className="w-12 h-12 rounded-xl bg-slate-50 object-contain shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 truncate">
                        {product.name}
                      </div>
                      <div className="text-xs text-slate-500">
                        {product.unit} · ₹{product.best_price} · {product.fastest_store_name}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <div className="inline-flex items-center rounded-full bg-[#0C831F] text-white px-2 py-1 gap-2.5 text-xs font-bold">
                      <button
                        onClick={() => decrementCart(product.product_id)}
                        className="cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span>{qty}</span>
                      <button onClick={() => addToCart(product)} className="cursor-pointer">
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>Item Subtotal</span>
                <span className="font-semibold text-slate-900">₹{cartSummary.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Delivery Fee ({radius} km network)</span>
                <span className="font-semibold text-slate-900">
                  {cartSummary.deliveryFee === 0 ? "FREE" : `₹${cartSummary.deliveryFee.toFixed(2)}`}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Platform Convenience Fee (2%)</span>
                <span className="font-semibold text-slate-900">
                  ₹{cartSummary.platformFee.toFixed(2)}
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200 flex justify-between font-display font-extrabold text-sm text-slate-900">
                <span>Total Payable</span>
                <span>₹{cartSummary.total.toFixed(2)}</span>
              </div>
            </div>

            <button
              onClick={handleCheckout}
              disabled={checkoutBusy}
              className="w-full rounded-full bg-[#0C831F] hover:bg-[#096A19] disabled:opacity-60 text-white font-display font-bold text-sm py-3.5 px-5 shadow-lg cursor-pointer"
            >
              {checkoutBusy ? "Confirming with nearby stores..." : `Place Order · ₹${cartSummary.total.toFixed(2)}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ProductCard({
  item,
  qtyInCart,
  onAdd,
  onDec,
  sponsoredHighlight = false,
}: {
  item: CustomerProduct;
  qtyInCart: number;
  onAdd: () => void;
  onDec: () => void;
  sponsoredHighlight?: boolean;
}) {
  return (
    <div
      className={`bg-white rounded-2xl border p-3 flex flex-col justify-between transition ${
        sponsoredHighlight
          ? "border-amber-300 bg-gradient-to-b from-amber-50/40 to-white"
          : "border-slate-200 hover:border-slate-300"
      }`}
    >
      <div>
        <div className="relative rounded-xl bg-[#F8FAFC] p-3 mb-2.5 flex items-center justify-center h-28">
          {(item.is_sponsored || item.discount_pct > 0) && (
            <span
              className={`absolute top-2 left-2 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                item.is_sponsored
                  ? "bg-[#F59E0B] text-slate-950"
                  : "bg-[#0C831F] text-white"
              }`}
            >
              {item.sponsor_badge || `${item.discount_pct}% OFF`}
            </span>
          )}
          <img src={item.image_url} alt={item.name} className="h-20 w-20 object-contain" />
        </div>

        <div className="flex items-center gap-1 text-[11px] font-semibold text-[#0C831F] mb-1">
          <Zap className="w-3 h-3 text-[#F59E0B]" />
          <span>
            {item.eta_minutes} mins · {item.store_count}{" "}
            {item.store_count === 1 ? "store" : "stores"}
          </span>
        </div>

        <div className="text-[11px] font-medium text-slate-500">{item.unit}</div>
        <h4 className="font-display font-bold text-xs sm:text-sm text-slate-900 line-clamp-2 leading-snug mt-0.5 min-h-[2.3rem]">
          {item.name}
        </h4>
      </div>

      <div className="pt-3 mt-2 border-t border-slate-100 flex items-center justify-between gap-2">
        <div>
          <div className="font-display font-extrabold text-sm sm:text-base text-slate-900">
            ₹{item.best_price}
          </div>
          {item.mrp > item.best_price && (
            <div className="text-[11px] text-slate-400 line-through">₹{item.mrp}</div>
          )}
        </div>

        {qtyInCart > 0 ? (
          <div className="inline-flex items-center rounded-full bg-[#0C831F] text-white px-2.5 py-1.5 gap-2.5 text-xs font-bold shadow-sm">
            <button onClick={onDec} className="cursor-pointer" aria-label="Decrease">
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span>{qtyInCart}</span>
            <button onClick={onAdd} className="cursor-pointer" aria-label="Increase">
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={onAdd}
            className="rounded-full border-[1.5px] border-[#0C831F] bg-white hover:bg-emerald-50 text-[#0C831F] font-display font-extrabold text-xs px-3.5 py-1.5 transition cursor-pointer"
          >
            + ADD
          </button>
        )}
      </div>
    </div>
  );
}
