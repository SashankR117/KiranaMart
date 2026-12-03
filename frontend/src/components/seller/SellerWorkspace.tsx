import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  IndianRupee,
  Lock,
  Minus,
  Package,
  Plus,
  Radio,
  RefreshCw,
  ShieldCheck,
  Upload,
  X,
  Zap,
} from "lucide-react";
import { api, createWsUrl, isLocalRuntimeHost } from "../../api/client";
import type {
  SellerInsights,
  SellerInventoryItem,
  SellerOrder,
  SellerTransaction,
  StoreSummary,
} from "../../types";

interface SellerWorkspaceProps {
  token: string;
  store: StoreSummary;
  onSwitchRole: () => void;
  onChangeStore: () => void;
}

type SellerTab = "insights" | "inventory" | "orders";

const PICTURE_PRESETS = [
  { label: "Toor Dal", url: "/products/dal.png", category: "Atta, Rice & Dal" },
  { label: "Milk Pack", url: "/products/milk.png", category: "Dairy & Bread" },
  { label: "MP Atta", url: "/products/atta.png", category: "Atta, Rice & Dal" },
  { label: "Bananas", url: "/products/bananas.png", category: "Vegetables & Fruits" },
  { label: "Snacks", url: "/products/bhujia.png", category: "Snacks & Munchies" },
  { label: "Cold Brew", url: "/products/coldbrew.png", category: "Cold Drinks & Juices" },
  { label: "Granola", url: "/products/granola.png", category: "Breakfast & Instant" },
  { label: "Handwash", url: "/products/handwash.png", category: "Personal Care" },
  { label: "A2 Ghee", url: "/products/ghee.png", category: "Dairy & Bread" },
  { label: "Brown Eggs", url: "/products/eggs.png", category: "Breakfast & Instant" },
];

const CATEGORIES = [
  "Vegetables & Fruits",
  "Dairy & Bread",
  "Atta, Rice & Dal",
  "Snacks & Munchies",
  "Cold Drinks & Juices",
  "Breakfast & Instant",
  "Personal Care",
  "Household & Cleaning",
];

export function SellerWorkspace({
  token,
  store,
  onSwitchRole,
  onChangeStore,
}: SellerWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<SellerTab>("insights");
  const [insights, setInsights] = useState<SellerInsights | null>(null);
  const [inventory, setInventory] = useState<SellerInventoryItem[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [txnWindow, setTxnWindow] = useState<"today" | "past">("today");
  const [wsLive, setWsLive] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Add Item FAB Overlay Modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [itemName, setItemName] = useState("");
  const [category, setCategory] = useState("Atta, Rice & Dal");
  const [unit, setUnit] = useState("1 kg");
  const [imageUrl, setImageUrl] = useState("/products/dal.png");
  const [sellPrice, setSellPrice] = useState("165");
  const [costPrice, setCostPrice] = useState("132");
  const [marginPct, setMarginPct] = useState("20.0");
  const [quantity, setQuantity] = useState("30");
  const [isSponsored, setIsSponsored] = useState(false);
  const [savingItem, setSavingItem] = useState(false);

  const loadAll = useCallback(async () => {
    const [ins, inv, ord] = await Promise.all([
      api.getSellerInsights(store.id, token),
      api.getSellerInventory(store.id, token),
      api.getSellerOrders(store.id, token),
    ]);
    setInsights(ins);
    setInventory(inv);
    setOrders(ord);
  }, [store.id, token]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadAllRef = useRef(loadAll);
  loadAllRef.current = loadAll;

  // Hybrid live sync for Seller Tab 1 & Tab 3 (WS locally, HTTP delta events on Vercel)
  useEffect(() => {
    let ws: WebSocket | null = null;
    let alive = true;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let sinceId = 0;

    const handleSellerEvent = (detail?: string) => {
      loadAllRef.current();
      if (detail) {
        setSyncMessage(detail);
        setTimeout(() => setSyncMessage(null), 4000);
      }
    };

    const startHttpSync = async () => {
      if (pollTimer || !alive) return;
      try {
        const init = await api.getSellerEvents(store.id, 0, token);
        sinceId = init.latest_id;
        if (alive) setWsLive(true);
      } catch {
        // retry on interval
      }
      pollTimer = setInterval(async () => {
        if (!alive) return;
        try {
          const res = await api.getSellerEvents(store.id, sinceId, token);
          sinceId = res.latest_id;
          if (alive) setWsLive(true);
          if (res.events.length > 0) {
            const latest = res.events[res.events.length - 1];
            handleSellerEvent(latest.detail);
          }
        } catch {
          if (alive) setWsLive(false);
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
      ws = new WebSocket(createWsUrl(`/ws/seller/${store.id}`));
      ws.onopen = () => {
        wsFailCount = 0;
        setWsLive(true);
      };
      ws.onclose = () => {
        wsFailCount += 1;
        if (!alive) return;
        if (wsFailCount >= 2) {
          startHttpSync();
        } else {
          setWsLive(false);
          retry = setTimeout(connectWs, 2000);
        }
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "seller_refresh") {
            handleSellerEvent(msg.detail);
          }
        } catch {
          // ignore
        }
      };
    };

    connectWs();
    return () => {
      alive = false;
      if (retry) clearTimeout(retry);
      if (pollTimer) clearInterval(pollTimer);
      ws?.close();
    };
  }, [store.id, token]);

  // Bidirectional internal profit margin math in Add Modal
  const handlePriceOrCostChange = (nextSell: string, nextCost: string) => {
    setSellPrice(nextSell);
    setCostPrice(nextCost);
    const p = parseFloat(nextSell);
    const c = parseFloat(nextCost);
    if (p > 0 && !Number.isNaN(c)) {
      const m = Math.max(0, ((p - c) / p) * 100);
      setMarginPct(m.toFixed(1));
    }
  };

  const handleMarginPctChange = (nextMargin: string) => {
    setMarginPct(nextMargin);
    const p = parseFloat(sellPrice);
    const m = parseFloat(nextMargin);
    if (p > 0 && !Number.isNaN(m) && m >= 0 && m <= 95) {
      const derivedCost = p * (1 - m / 100);
      setCostPrice(derivedCost.toFixed(2));
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") setImageUrl(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveNewItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingItem(true);
    try {
      await api.addSellerInventory(
        store.id,
        {
          name: itemName,
          category,
          unit,
          image_url: imageUrl,
          price: parseFloat(sellPrice),
          cost_price: parseFloat(costPrice),
          profit_margin_pct: parseFloat(marginPct),
          quantity: parseInt(quantity, 10) || 0,
          is_sponsored: isSponsored,
        },
        token
      );
      setAddModalOpen(false);
      setItemName("");
      setSyncMessage(`Saved & broadcast "${itemName}" to Customer Feed via WebSocket`);
      setTimeout(() => setSyncMessage(null), 4000);
      await loadAll();
    } finally {
      setSavingItem(false);
    }
  };

  const handleQuickStock = async (item: SellerInventoryItem, delta: number) => {
    await api.updateSellerInventory(
      store.id,
      item.inventory_id,
      { quantity_delta: delta },
      token
    );
    await loadAll();
  };

  const handleOrderStatus = async (
    orderId: string,
    status: "confirmed" | "packed" | "dispatched" | "delivered"
  ) => {
    await api.updateSellerOrderStatus(store.id, orderId, status, token);
    await loadAll();
  };

  const displayedTransactions: SellerTransaction[] =
    txnWindow === "today"
      ? insights?.today_transactions || []
      : insights?.past_transactions || [];

  const unitProfitPreview = Math.max(
    0,
    (parseFloat(sellPrice) || 0) - (parseFloat(costPrice) || 0)
  );

  return (
    <div className="min-h-screen bg-[#FAF8FF] pb-24">
      {/* Seller Header */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-4xl mx-auto px-4 py-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={store.image_url || "/stores/store_sharma.png"}
                alt={store.name}
                className="w-11 h-11 rounded-2xl object-cover border border-slate-200 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="font-display font-extrabold text-sm sm:text-base text-slate-900 truncate">
                    {store.name}
                  </h1>
                  <ShieldCheck className="w-4 h-4 text-[#0C831F] shrink-0" />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  <span className="text-[#064E3B] bg-emerald-50 px-2 py-0.5 rounded-md">
                    ID: {store.verifiable_store_id}
                  </span>
                  <span className="text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                    No: {store.verifiable_store_number}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={onChangeStore}
                className="hidden sm:inline-flex px-3 py-1.5 rounded-full border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
              >
                Change Store
              </button>
              <button
                onClick={onSwitchRole}
                className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-800 cursor-pointer"
              >
                Switch Role
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span
              className={`inline-flex items-center gap-1.5 font-bold ${
                wsLive ? "text-[#0C831F]" : "text-amber-600"
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              {wsLive ? "Live Socket Active · Auto-syncing Customer Feed" : "Connecting socket..."}
            </span>
            <button
              onClick={loadAll}
              className="inline-flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" /> Refresh
            </button>
          </div>
        </div>
      </header>

      {/* Real-time Seller Sync Notification */}
      {syncMessage && (
        <div className="max-w-4xl mx-auto px-4 mt-3">
          <div className="rounded-2xl bg-[#064E3B] text-white px-4 py-2.5 text-xs font-semibold flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-[#F59E0B]" />
              {syncMessage}
            </span>
            <button onClick={() => setSyncMessage(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Active Tab Content */}
      <main className="max-w-4xl mx-auto px-4 pt-4">
        {/* TAB 1: INSIGHTS & TRANSACTIONS */}
        {activeTab === "insights" && insights && (
          <div className="space-y-5">
            {/* KPI 2x2 Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
                  <span>Money Transferred</span>
                  <IndianRupee className="w-4 h-4 text-[#0C831F]" />
                </div>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  ₹{insights.total_money_transferred.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] font-medium text-emerald-700 mt-1">
                  Pending payout: ₹{insights.pending_settlement.toLocaleString("en-IN")}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
                  <span>Remaining Inventory</span>
                  <Package className="w-4 h-4 text-amber-600" />
                </div>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  {insights.remaining_inventory_units} units
                </div>
                <div className="text-[11px] font-medium text-amber-700 mt-1">
                  {insights.low_stock_count} low-stock alert(s)
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
                  <span>Inventory Cost Held</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-600">
                    at cost
                  </span>
                </div>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  ₹{insights.inventory_cost_held.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Retail value: ₹{insights.inventory_retail_value.toLocaleString("en-IN")}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200 p-4">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
                  <span>Sold Volume &amp; Sales</span>
                  <BarChart3 className="w-4 h-4 text-[#0C831F]" />
                </div>
                <div className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                  ₹{insights.gross_sales_total.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-slate-600 mt-1">
                  {insights.units_sold_total} total sold ({insights.units_sold_today} today)
                </div>
              </div>
            </div>

            {/* Private Profit Margin Highlight Card */}
            <div className="rounded-3xl bg-[#0F172A] text-white p-5 shadow-md">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400">
                  <Lock className="w-3.5 h-3.5" /> Private Profit Margin Insights
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-white/10 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Seller Eyes Only
                </span>
              </div>
              <div className="flex items-baseline gap-3">
                <span className="font-display text-3xl font-extrabold text-[#4ADE80]">
                  {insights.avg_profit_margin_pct}%
                </span>
                <span className="text-sm font-semibold text-slate-200">
                  ₹{insights.realized_profit_total.toLocaleString("en-IN")} realized profit (₹
                  {insights.realized_profit_today.toLocaleString("en-IN")} today)
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-1.5">
                Calculated from your private wholesale cost &amp; margin settings — never exposed on
                the Customer storefront.
              </p>
            </div>

            {/* Today vs Past Transactions Ledger */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display font-extrabold text-base text-slate-900">
                    Store Transactions
                  </h2>
                  <p className="text-xs text-slate-500">
                    Real-time order settlements &amp; historical movements
                  </p>
                </div>

                <div className="inline-flex rounded-full bg-slate-200/70 p-1">
                  <button
                    onClick={() => setTxnWindow("today")}
                    className={`px-3.5 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                      txnWindow === "today"
                        ? "bg-[#0C831F] text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Today ({insights.today_transactions.length})
                  </button>
                  <button
                    onClick={() => setTxnWindow("past")}
                    className={`px-3.5 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                      txnWindow === "past"
                        ? "bg-[#0C831F] text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Past ({insights.past_transactions.length})
                  </button>
                </div>
              </div>

              {displayedTransactions.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-xs text-slate-500">
                  No {txnWindow} transactions recorded yet.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {displayedTransactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display font-extrabold text-sm text-slate-900">
                            #{tx.order_code}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              tx.settlement_status === "transferred"
                                ? "bg-emerald-50 text-[#0C831F]"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            ● {tx.settlement_status}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(tx.created_at).toLocaleString([], {
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1 truncate">
                          {tx.item_count} items · {tx.items_summary}
                        </p>
                      </div>

                      <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0">
                        <div className="font-display font-extrabold text-sm text-slate-900">
                          ₹{tx.net_payout.toLocaleString("en-IN")}{" "}
                          <span className="text-[11px] font-medium text-slate-500">payout</span>
                        </div>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#064E3B] text-[11px] font-bold">
                          🔒 Profit: +₹{tx.realized_profit.toFixed(0)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* TAB 2: INVENTORY (Strictly 2-Column Grid + Bottom-Right FAB) */}
        {activeTab === "inventory" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-display font-extrabold text-lg text-slate-900">
                  Store Inventory ({inventory.length} items)
                </h2>
                <p className="text-xs text-slate-500">
                  Two-column visual grid · Tap + to add custom items &amp; sync customer feed
                </p>
              </div>
            </div>

            {/* Explicitly Two-Column Card Grid */}
            <div className="grid grid-cols-2 gap-3.5">
              {inventory.map((item) => (
                <div
                  key={item.inventory_id}
                  className="bg-white rounded-2xl border border-slate-200 p-3 sm:p-4 flex flex-col justify-between shadow-xs"
                >
                  <div>
                    <div className="relative rounded-xl bg-[#F8FAFC] p-3 mb-2.5 flex items-center justify-center h-28">
                      {item.is_low_stock && (
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                          <AlertTriangle className="w-3 h-3" /> Low Stock
                        </span>
                      )}
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="h-20 w-20 object-contain"
                      />
                    </div>

                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {item.category} · {item.unit}
                    </div>
                    <h3 className="font-display font-bold text-xs sm:text-sm text-slate-900 line-clamp-2 mt-0.5 min-h-[2.3rem]">
                      {item.name}
                    </h3>

                    <div className="mt-2 space-y-1 text-xs">
                      <div className="flex items-center justify-between text-slate-600">
                        <span>Cost: ₹{item.cost_price}</span>
                        <span className="font-bold text-slate-900">Sell: ₹{item.price}</span>
                      </div>
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-[#064E3B] text-[11px] font-bold">
                        <Lock className="w-3 h-3" />
                        Margin {item.profit_margin_pct}% (₹{item.profit_per_unit}/u)
                      </div>
                    </div>
                  </div>

                  <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700">
                      Left: {item.quantity}
                    </span>
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        onClick={() => handleQuickStock(item, -1)}
                        className="w-7 h-7 rounded-full border border-slate-200 hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
                        aria-label="Decrease stock"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleQuickStock(item, 1)}
                        className="w-7 h-7 rounded-full bg-[#0C831F] hover:bg-[#096A19] text-white flex items-center justify-center cursor-pointer"
                        aria-label="Increase stock"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Bottom-Right Floating Action Button (FAB) */}
            <button
              onClick={() => setAddModalOpen(true)}
              aria-label="Add new inventory item"
              className="fixed bottom-20 right-5 sm:right-8 z-40 w-14 h-14 rounded-full bg-[#0C831F] hover:bg-[#096A19] text-white shadow-[0_10px_28px_-4px_rgba(12,131,31,0.5)] flex items-center justify-center transition hover:scale-105 cursor-pointer"
            >
              <Plus className="w-7 h-7" />
            </button>
          </div>
        )}

        {/* TAB 3: ORDERS & DISPATCH (Recommended 3rd Tab) */}
        {activeTab === "orders" && (
          <div className="space-y-4">
            {/* Verified Store Certificate Strip */}
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 text-[#0C831F] shrink-0" />
                <div>
                  <div className="font-display font-bold text-sm text-[#064E3B]">
                    Head-Office Verified Store Active
                  </div>
                  <div className="text-xs text-emerald-800">
                    Store ID: {store.verifiable_store_id} · Verifiable No:{" "}
                    {store.verifiable_store_number}
                  </div>
                </div>
              </div>
              <span className="text-xs font-bold text-[#0C831F] shrink-0">
                ★ {store.rating.toFixed(1)}
              </span>
            </div>

            <h2 className="font-display font-extrabold text-lg text-slate-900">
              Incoming &amp; Active Orders ({orders.length})
            </h2>

            {orders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                No customer orders assigned to this store yet.
              </div>
            ) : (
              <div className="space-y-3">
                {orders.map((ord) => (
                  <div
                    key={ord.order_id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-display font-extrabold text-base text-slate-900">
                            #{ord.order_code}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold uppercase">
                            {ord.status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {ord.customer_phone} · {ord.delivery_address}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-display font-extrabold text-base text-slate-900">
                          ₹{ord.store_gross_total.toFixed(2)}
                        </div>
                        <div className="text-[11px] font-bold text-[#0C831F]">
                          🔒 Profit +₹{ord.store_profit_total.toFixed(0)}
                        </div>
                      </div>
                    </div>

                    <div className="rounded-xl bg-[#F8FAFC] p-3 space-y-1 text-xs text-slate-700">
                      {ord.items.map((it, idx) => (
                        <div key={idx} className="flex justify-between">
                          <span>
                            {it.product_name} × {it.quantity}
                          </span>
                          <span className="font-semibold">₹{it.line_total.toFixed(0)}</span>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {ord.status === "confirmed" && (
                        <button
                          onClick={() => handleOrderStatus(ord.order_id, "packed")}
                          className="rounded-full bg-[#0C831F] hover:bg-[#096A19] text-white text-xs font-bold px-4 py-2 cursor-pointer"
                        >
                          Mark Packed
                        </button>
                      )}
                      {ord.status === "packed" && (
                        <button
                          onClick={() => handleOrderStatus(ord.order_id, "dispatched")}
                          className="rounded-full bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-bold px-4 py-2 cursor-pointer"
                        >
                          Dispatch to Rider
                        </button>
                      )}
                      {ord.status === "dispatched" && (
                        <button
                          onClick={() => handleOrderStatus(ord.order_id, "delivered")}
                          className="rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold px-4 py-2 cursor-pointer"
                        >
                          Complete Delivery &amp; Settle
                        </button>
                      )}
                      {ord.status === "delivered" && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0C831F]">
                          <CheckCircle2 className="w-4 h-4" /> Delivered &amp; Settled
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Strictly 3 Bottom Tabs */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200">
        <div className="max-w-4xl mx-auto grid grid-cols-3 h-16">
          <button
            onClick={() => setActiveTab("insights")}
            className={`flex flex-col items-center justify-center gap-1 text-xs font-bold transition cursor-pointer ${
              activeTab === "insights" ? "text-[#0C831F]" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <BarChart3 className="w-5 h-5" />
            <span>Insights</span>
          </button>

          <button
            onClick={() => setActiveTab("inventory")}
            className={`flex flex-col items-center justify-center gap-1 text-xs font-bold transition cursor-pointer ${
              activeTab === "inventory" ? "text-[#0C831F]" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <Package className="w-5 h-5" />
            <span>Inventory</span>
          </button>

          <button
            onClick={() => setActiveTab("orders")}
            className={`flex flex-col items-center justify-center gap-1 text-xs font-bold transition cursor-pointer ${
              activeTab === "orders" ? "text-[#0C831F]" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <ClipboardList className="w-5 h-5" />
            <span>Orders</span>
          </button>
        </div>
      </nav>

      {/* Well-Spaced Overlay Modal for Adding New Inventory (from FAB) */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-white rounded-3xl p-6 sm:p-7 max-h-[90vh] overflow-y-auto shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-extrabold text-slate-900">
                  Add New Inventory Item
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Saves to your store and syncs live to nearby customer feeds
                </p>
              </div>
              <button
                onClick={() => setAddModalOpen(false)}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 flex items-center justify-center text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewItem} className="space-y-4">
              {/* Item Name */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Item Name
                </label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Organic Toor Dal 1kg"
                  className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium focus:border-[#0C831F] focus:bg-white focus:outline-none"
                />
              </div>

              {/* Picture Selector + Upload */}
              <div className="rounded-2xl border border-slate-200 bg-[#F8FAFC] p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-700">Product Picture</span>
                  <label className="inline-flex items-center gap-1 text-xs font-bold text-[#0C831F] cursor-pointer hover:underline">
                    <Upload className="w-3.5 h-3.5" /> Upload Image
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="flex items-center gap-3">
                  <img
                    src={imageUrl}
                    alt="Preview"
                    className="w-16 h-16 rounded-2xl bg-white border border-slate-200 object-contain shrink-0 p-1"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {PICTURE_PRESETS.map((preset) => (
                      <button
                        type="button"
                        key={preset.label}
                        onClick={() => {
                          setImageUrl(preset.url);
                          setCategory(preset.category);
                        }}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition cursor-pointer ${
                          imageUrl === preset.url
                            ? "bg-[#0C831F] text-white"
                            : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Category & Unit */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm font-medium focus:border-[#0C831F] focus:bg-white focus:outline-none"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Unit / Pack Size
                  </label>
                  <input
                    type="text"
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="1 kg / 500 ml"
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium focus:border-[#0C831F] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Cost & Selling Price */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Seller Cost (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={costPrice}
                    onChange={(e) => handlePriceOrCostChange(sellPrice, e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:border-[#0C831F] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Customer Sell Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={sellPrice}
                    onChange={(e) => handlePriceOrCostChange(e.target.value, costPrice)}
                    className="w-full rounded-2xl border border-emerald-200 bg-emerald-50/50 px-3.5 py-2.5 text-sm font-extrabold text-[#064E3B] focus:border-[#0C831F] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Internal-Only Profit Margin Box */}
              <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/60 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-extrabold text-[#064E3B]">
                    <Lock className="w-3.5 h-3.5" />
                    Internal Profit Margin (%)
                  </label>
                  <span className="px-2 py-0.5 rounded-full bg-white text-[10px] font-bold text-slate-600 border border-emerald-200">
                    Never shown to customers
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="95"
                    required
                    value={marginPct}
                    onChange={(e) => handleMarginPctChange(e.target.value)}
                    className="w-28 rounded-xl border border-emerald-300 bg-white px-3 py-2 font-display font-extrabold text-base text-[#0C831F] focus:outline-none"
                  />
                  <div className="text-xs text-slate-700 font-medium">
                    Net profit:{" "}
                    <span className="font-extrabold text-[#064E3B]">
                      ₹{unitProfitPreview.toFixed(2)}/unit
                    </span>
                  </div>
                </div>
              </div>

              {/* Stock Quantity & Sponsored Flag */}
              <div className="grid grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Initial Stock Quantity
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-bold focus:border-[#0C831F] focus:bg-white focus:outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 rounded-2xl border border-slate-200 px-3 py-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isSponsored}
                    onChange={(e) => setIsSponsored(e.target.checked)}
                    className="accent-[#0C831F] w-4 h-4"
                  />
                  Promote in Bottom Feed
                </label>
              </div>

              <button
                type="submit"
                disabled={savingItem}
                className="w-full rounded-full bg-[#0C831F] hover:bg-[#096A19] disabled:opacity-60 text-white font-display font-extrabold text-sm py-3.5 px-5 shadow-[0_6px_16px_-2px_rgba(12,131,31,0.35)] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Zap className="w-4 h-4 text-[#F59E0B]" />
                {savingItem ? "Saving & Syncing Feed..." : "Save & Sync Customer Feed"}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
