import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { createApiClient, createWsUrl, isLocalSocketTarget } from "../api/client";
import { ProductArtwork } from "../components/ProductArtwork";
import { COLORS, useResponsiveLayout } from "../theme";
import type {
  SellerInsights,
  SellerInventoryItem,
  SellerOrder,
  SellerTransaction,
  StoreSummary,
} from "../types";

interface SellerScreenProps {
  apiBaseUrl: string;
  token: string;
  store: StoreSummary;
  onSwitchRole: () => void;
  onChangeStore: () => void;
}

type SellerTab = "insights" | "inventory" | "orders";

const PICTURE_PRESETS = [
  { label: "Toor Dal", url: "/products/dal.png", category: "Atta, Rice & Dal" },
  { label: "Milk", url: "/products/milk.png", category: "Dairy & Bread" },
  { label: "MP Atta", url: "/products/atta.png", category: "Atta, Rice & Dal" },
  { label: "Bananas", url: "/products/bananas.png", category: "Vegetables & Fruits" },
  { label: "Snacks", url: "/products/bhujia.png", category: "Snacks & Munchies" },
  { label: "Cold Brew", url: "/products/coldbrew.png", category: "Cold Drinks & Juices" },
  { label: "Granola", url: "/products/granola.png", category: "Breakfast & Instant" },
  { label: "Handwash", url: "/products/handwash.png", category: "Personal Care" },
  { label: "A2 Ghee", url: "/products/ghee.png", category: "Dairy & Bread" },
  { label: "Eggs", url: "/products/eggs.png", category: "Breakfast & Instant" },
];

export function SellerScreen({
  apiBaseUrl,
  token,
  store,
  onSwitchRole,
  onChangeStore,
}: SellerScreenProps) {
  const { horizontalPad, kpiColumns, maxContainerWidth, width } = useResponsiveLayout();
  const client = useMemo(() => createApiClient(apiBaseUrl), [apiBaseUrl]);

  const [activeTab, setActiveTab] = useState<SellerTab>("insights");
  const [insights, setInsights] = useState<SellerInsights | null>(null);
  const [inventory, setInventory] = useState<SellerInventoryItem[]>([]);
  const [orders, setOrders] = useState<SellerOrder[]>([]);
  const [txnWindow, setTxnWindow] = useState<"today" | "past">("today");
  const [wsLive, setWsLive] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  // Add New Inventory Overlay Modal State
  const [addOpen, setAddOpen] = useState(false);
  const [itemName, setItemName] = useState("");
  const [category, setCategory] = useState("Atta, Rice & Dal");
  const [unit, setUnit] = useState("1 kg");
  const [imageUrl, setImageUrl] = useState("/products/dal.png");
  const [sellPrice, setSellPrice] = useState("165");
  const [costPrice, setCostPrice] = useState("132");
  const [marginPct, setMarginPct] = useState("20.0");
  const [quantity, setQuantity] = useState("30");
  const [isSponsored, setIsSponsored] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    const [ins, inv, ord] = await Promise.all([
      client.getSellerInsights(store.id, token),
      client.getSellerInventory(store.id, token),
      client.getSellerOrders(store.id, token),
    ]);
    setInsights(ins);
    setInventory(inv);
    setOrders(ord);
  }, [client, store.id, token]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadRef = useRef(loadAll);
  loadRef.current = loadAll;

  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let alive = true;
    let sinceId = 0;

    const handleSeller = (detail?: string) => {
      loadRef.current();
      if (detail) {
        setSyncMsg(detail);
        setTimeout(() => setSyncMsg(null), 4000);
      }
    };

    const startHttpSync = async () => {
      if (pollTimer || !alive) return;
      try {
        const init = await client.getSellerEvents(store.id, 0, token);
        sinceId = init.latest_id;
        if (alive) setWsLive(true);
      } catch {
        // retry
      }
      pollTimer = setInterval(async () => {
        if (!alive) return;
        try {
          const res = await client.getSellerEvents(store.id, sinceId, token);
          sinceId = res.latest_id;
          if (alive) setWsLive(true);
          if (res.events.length > 0) {
            handleSeller(res.events[res.events.length - 1].detail);
          }
        } catch {
          if (alive) setWsLive(false);
        }
      }, 3000);
    };

    if (!isLocalSocketTarget(apiBaseUrl)) {
      startHttpSync();
      return () => {
        alive = false;
        if (pollTimer) clearInterval(pollTimer);
      };
    }

    let wsFails = 0;
    const connect = () => {
      if (!alive) return;
      ws = new WebSocket(createWsUrl(apiBaseUrl, `/ws/seller/${store.id}`));
      ws.onopen = () => {
        wsFails = 0;
        setWsLive(true);
      };
      ws.onclose = () => {
        wsFails += 1;
        if (!alive) return;
        if (wsFails >= 2) {
          startHttpSync();
        } else {
          setWsLive(false);
          timer = setTimeout(connect, 2000);
        }
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "seller_refresh") {
            handleSeller(msg.detail);
          }
        } catch {
          // ignore
        }
      };
    };

    connect();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
      if (pollTimer) clearInterval(pollTimer);
      ws?.close();
    };
  }, [apiBaseUrl, client, store.id, token]);

  const handlePriceOrCost = (nextSell: string, nextCost: string) => {
    setSellPrice(nextSell);
    setCostPrice(nextCost);
    const p = parseFloat(nextSell);
    const c = parseFloat(nextCost);
    if (p > 0 && !Number.isNaN(c)) {
      setMarginPct(Math.max(0, ((p - c) / p) * 100).toFixed(1));
    }
  };

  const handleMargin = (nextMargin: string) => {
    setMarginPct(nextMargin);
    const p = parseFloat(sellPrice);
    const m = parseFloat(nextMargin);
    if (p > 0 && !Number.isNaN(m) && m >= 0 && m <= 95) {
      setCostPrice((p * (1 - m / 100)).toFixed(2));
    }
  };

  const handleSaveItem = async () => {
    if (!itemName.trim()) return;
    setSaving(true);
    try {
      await client.addSellerInventory(
        store.id,
        {
          name: itemName,
          category,
          unit,
          image_url: imageUrl,
          price: parseFloat(sellPrice) || 1,
          cost_price: parseFloat(costPrice) || 0,
          profit_margin_pct: parseFloat(marginPct) || 0,
          quantity: parseInt(quantity, 10) || 0,
          is_sponsored: isSponsored,
        },
        token
      );
      setAddOpen(false);
      setItemName("");
      setSyncMsg(`Saved & broadcast "${itemName}" to Customer Feed`);
      setTimeout(() => setSyncMsg(null), 4000);
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStock = async (item: SellerInventoryItem, delta: number) => {
    await client.updateSellerInventory(store.id, item.inventory_id, { quantity_delta: delta }, token);
    await loadAll();
  };

  const handleOrderStatus = async (
    orderId: string,
    status: "confirmed" | "packed" | "dispatched" | "delivered"
  ) => {
    await client.updateSellerOrderStatus(store.id, orderId, status, token);
    await loadAll();
  };

  const contentWidth = Math.min(width, maxContainerWidth) - horizontalPad * 2;
  const gap = 12;
  const kpiWidth = Math.floor((contentWidth - gap * (kpiColumns - 1)) / kpiColumns);
  // Strictly 2-column grid for Inventory tab as specified
  const invCardWidth = Math.floor((contentWidth - gap) / 2);

  const txns: SellerTransaction[] =
    txnWindow === "today"
      ? insights?.today_transactions || []
      : insights?.past_transactions || [];

  const unitProfit = Math.max(0, (parseFloat(sellPrice) || 0) - (parseFloat(costPrice) || 0));

  return (
    <View style={styles.root}>
      {/* Seller Header */}
      <View style={styles.header}>
        <View style={[styles.headerInner, { maxWidth: maxContainerWidth, paddingHorizontal: horizontalPad }]}>
          <View style={styles.topRow}>
            <View style={styles.storeLeft}>
              <ProductArtwork
                imageUrl={store.image_url || "/stores/store_sharma.png"}
                name={store.name}
                category="store"
                size={42}
                borderRadius={12}
              />
              <View style={{ flex: 1 }}>
                <View style={styles.storeTitleRow}>
                  <Text style={styles.storeName} numberOfLines={1}>
                    {store.name}
                  </Text>
                  <Ionicons name="shield-checkmark" size={16} color={COLORS.primary} />
                </View>
                <View style={styles.storeIdsRow}>
                  <View style={styles.idPill}>
                    <Text style={styles.idPillText}>ID: {store.verifiable_store_id}</Text>
                  </View>
                  <View style={styles.noPill}>
                    <Text style={styles.noPillText}>No: {store.verifiable_store_number}</Text>
                  </View>
                </View>
              </View>
            </View>

            <View style={styles.headerBtns}>
              <TouchableOpacity onPress={onChangeStore} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>Store</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={onSwitchRole} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>Switch</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.socketRow}>
            <View style={styles.socketLeft}>
              <Ionicons
                name="radio"
                size={13}
                color={wsLive ? COLORS.primary : "#D97706"}
              />
              <Text style={[styles.socketText, !wsLive && { color: "#B45309" }]}>
                {wsLive ? "Live Socket Active · Syncs Customer Feed" : "Connecting..."}
              </Text>
            </View>
            <TouchableOpacity onPress={loadAll} style={styles.refreshBtn}>
              <Ionicons name="refresh" size={13} color={COLORS.slate600} />
              <Text style={styles.refreshText}>Refresh</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Main Tab Body */}
      <ScrollView
        contentContainerStyle={[
          styles.body,
          { maxWidth: maxContainerWidth, paddingHorizontal: horizontalPad },
        ]}
      >
        {syncMsg && (
          <View style={styles.toast}>
            <Ionicons name="flash" size={15} color={COLORS.saffron} />
            <Text style={styles.toastText}>{syncMsg}</Text>
          </View>
        )}

        {/* TAB 1: INSIGHTS & TRANSACTIONS */}
        {activeTab === "insights" && insights && (
          <View style={{ gap: 16 }}>
            <View style={[styles.gridWrap, { gap }]}>
              <View style={[styles.kpiCard, { width: kpiWidth }]}>
                <Text style={styles.kpiLabel}>Money Transferred</Text>
                <Text style={styles.kpiVal}>
                  ₹{insights.total_money_transferred.toLocaleString("en-IN")}
                </Text>
                <Text style={styles.kpiGreen}>
                  Pending: ₹{insights.pending_settlement.toLocaleString("en-IN")}
                </Text>
              </View>

              <View style={[styles.kpiCard, { width: kpiWidth }]}>
                <Text style={styles.kpiLabel}>Remaining Inventory</Text>
                <Text style={styles.kpiVal}>{insights.remaining_inventory_units} units</Text>
                <Text style={styles.kpiAmber}>{insights.low_stock_count} low-stock alert(s)</Text>
              </View>

              <View style={[styles.kpiCard, { width: kpiWidth }]}>
                <Text style={styles.kpiLabel}>Inventory Cost Held</Text>
                <Text style={styles.kpiVal}>
                  ₹{insights.inventory_cost_held.toLocaleString("en-IN")}
                </Text>
                <Text style={styles.kpiMuted}>
                  Retail: ₹{insights.inventory_retail_value.toLocaleString("en-IN")}
                </Text>
              </View>

              <View style={[styles.kpiCard, { width: kpiWidth }]}>
                <Text style={styles.kpiLabel}>Sold Volume &amp; Sales</Text>
                <Text style={styles.kpiVal}>
                  ₹{insights.gross_sales_total.toLocaleString("en-IN")}
                </Text>
                <Text style={styles.kpiMuted}>
                  {insights.units_sold_total} sold ({insights.units_sold_today} today)
                </Text>
              </View>
            </View>

            {/* Private Profit Margin Insight Card */}
            <View style={styles.marginHero}>
              <View style={styles.marginHead}>
                <View style={styles.marginTitleRow}>
                  <Ionicons name="lock-closed" size={14} color="#4ADE80" />
                  <Text style={styles.marginLabel}>Private Profit Margin Insights</Text>
                </View>
                <View style={styles.eyesOnlyPill}>
                  <Text style={styles.eyesOnlyText}>SELLER EYES ONLY</Text>
                </View>
              </View>
              <View style={styles.marginNums}>
                <Text style={styles.marginPct}>{insights.avg_profit_margin_pct}%</Text>
                <Text style={styles.marginProfit}>
                  ₹{insights.realized_profit_total.toLocaleString("en-IN")} realized (₹
                  {insights.realized_profit_today.toLocaleString("en-IN")} today)
                </Text>
              </View>
              <Text style={styles.marginNote}>
                Computed from private cost &amp; margin data — never shown to customers.
              </Text>
            </View>

            {/* Today vs Past Transactions */}
            <View style={styles.txnHeader}>
              <Text style={styles.sectionTitle}>Transactions</Text>
              <View style={styles.segControl}>
                <TouchableOpacity
                  onPress={() => setTxnWindow("today")}
                  style={[styles.segBtn, txnWindow === "today" && styles.segBtnActive]}
                >
                  <Text style={[styles.segText, txnWindow === "today" && styles.segTextActive]}>
                    Today ({insights.today_transactions.length})
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => setTxnWindow("past")}
                  style={[styles.segBtn, txnWindow === "past" && styles.segBtnActive]}
                >
                  <Text style={[styles.segText, txnWindow === "past" && styles.segTextActive]}>
                    Past ({insights.past_transactions.length})
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {txns.map((tx) => (
              <View key={tx.id} style={styles.txnCard}>
                <View style={{ flex: 1 }}>
                  <View style={styles.txnTop}>
                    <Text style={styles.txnCode}>#{tx.order_code}</Text>
                    <View style={styles.settledBadge}>
                      <Text style={styles.settledText}>● {tx.settlement_status.toUpperCase()}</Text>
                    </View>
                  </View>
                  <Text style={styles.txnItems} numberOfLines={1}>
                    {tx.item_count} items · {tx.items_summary}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={styles.txnPayout}>₹{tx.net_payout.toLocaleString("en-IN")}</Text>
                  <Text style={styles.txnProfit}>🔒 +₹{tx.realized_profit.toFixed(0)}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* TAB 2: INVENTORY (Strictly 2-Column Grid + Bottom-Right FAB) */}
        {activeTab === "inventory" && (
          <View style={{ gap: 12 }}>
            <Text style={styles.sectionTitle}>Store Inventory ({inventory.length} items)</Text>
            <View style={[styles.gridWrap, { gap }]}>
              {inventory.map((item) => (
                <View key={item.inventory_id} style={[styles.invCard, { width: invCardWidth }]}>
                  <View style={styles.invImgBox}>
                    {item.is_low_stock && (
                      <View style={styles.lowBadge}>
                        <Text style={styles.lowBadgeText}>LOW</Text>
                      </View>
                    )}
                    <ProductArtwork
                      imageUrl={item.image_url}
                      name={item.name}
                      category={item.category}
                      size={74}
                    />
                  </View>

                  <Text style={styles.invMeta} numberOfLines={1}>
                    {item.category} · {item.unit}
                  </Text>
                  <Text style={styles.invName} numberOfLines={2}>
                    {item.name}
                  </Text>

                  <View style={styles.invPriceRow}>
                    <Text style={styles.invCost}>Cost ₹{item.cost_price}</Text>
                    <Text style={styles.invSell}>Sell ₹{item.price}</Text>
                  </View>

                  <View style={styles.invMarginPill}>
                    <Ionicons name="lock-closed" size={11} color={COLORS.forest} />
                    <Text style={styles.invMarginText}>
                      Margin {item.profit_margin_pct}% (₹{item.profit_per_unit}/u)
                    </Text>
                  </View>

                  <View style={styles.invFoot}>
                    <Text style={styles.invLeft}>Left: {item.quantity}</Text>
                    <View style={styles.invBtns}>
                      <TouchableOpacity
                        onPress={() => handleQuickStock(item, -1)}
                        style={styles.qtyBtnMinus}
                      >
                        <Ionicons name="remove" size={15} color={COLORS.slate700} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => handleQuickStock(item, 1)}
                        style={styles.qtyBtnPlus}
                      >
                        <Ionicons name="add" size={15} color={COLORS.white} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* TAB 3: ORDERS & DISPATCH */}
        {activeTab === "orders" && (
          <View style={{ gap: 14 }}>
            <View style={styles.certCard}>
              <Ionicons name="checkmark-circle" size={20} color={COLORS.primary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.certTitle}>Head-Office Verified Store Active</Text>
                <Text style={styles.certSub}>
                  ID: {store.verifiable_store_id} · No: {store.verifiable_store_number}
                </Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Incoming &amp; Active Orders ({orders.length})</Text>

            {orders.map((ord) => (
              <View key={ord.order_id} style={styles.orderCard}>
                <View style={styles.orderTop}>
                  <View style={{ flex: 1 }}>
                    <View style={styles.orderCodeRow}>
                      <Text style={styles.orderCode}>#{ord.order_code}</Text>
                      <View style={styles.statusPill}>
                        <Text style={styles.statusText}>{ord.status.toUpperCase()}</Text>
                      </View>
                    </View>
                    <Text style={styles.orderAddr} numberOfLines={1}>
                      {ord.customer_phone} · {ord.delivery_address}
                    </Text>
                  </View>
                  <View style={{ alignItems: "flex-end" }}>
                    <Text style={styles.orderTotal}>₹{ord.store_gross_total.toFixed(2)}</Text>
                    <Text style={styles.orderProfit}>🔒 +₹{ord.store_profit_total.toFixed(0)}</Text>
                  </View>
                </View>

                <View style={styles.orderItemsBox}>
                  {ord.items.map((it, idx) => (
                    <View key={idx} style={styles.orderItemLine}>
                      <Text style={styles.orderItemText}>
                        {it.product_name} × {it.quantity}
                      </Text>
                      <Text style={styles.orderItemPrice}>₹{it.line_total.toFixed(0)}</Text>
                    </View>
                  ))}
                </View>

                {ord.status === "confirmed" && (
                  <TouchableOpacity
                    onPress={() => handleOrderStatus(ord.order_id, "packed")}
                    style={[styles.orderActionBtn, { backgroundColor: COLORS.primary }]}
                  >
                    <Text style={styles.orderActionText}>Mark Packed</Text>
                  </TouchableOpacity>
                )}
                {ord.status === "packed" && (
                  <TouchableOpacity
                    onPress={() => handleOrderStatus(ord.order_id, "dispatched")}
                    style={[styles.orderActionBtn, { backgroundColor: COLORS.saffron }]}
                  >
                    <Text style={[styles.orderActionText, { color: COLORS.slate900 }]}>
                      Dispatch to Rider
                    </Text>
                  </TouchableOpacity>
                )}
                {ord.status === "dispatched" && (
                  <TouchableOpacity
                    onPress={() => handleOrderStatus(ord.order_id, "delivered")}
                    style={[styles.orderActionBtn, { backgroundColor: COLORS.slate900 }]}
                  >
                    <Text style={styles.orderActionText}>Complete Delivery &amp; Settle</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      {/* Bottom-Right Floating Action Button (Inventory Tab Only) */}
      {activeTab === "inventory" && (
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => setAddOpen(true)}
          style={styles.fab}
        >
          <Ionicons name="add" size={30} color={COLORS.white} />
        </TouchableOpacity>
      )}

      {/* Strictly 3 Bottom Tabs */}
      <View style={styles.tabBar}>
        <View style={[styles.tabBarInner, { maxWidth: maxContainerWidth }]}>
          <TouchableOpacity onPress={() => setActiveTab("insights")} style={styles.tabBtn}>
            <Ionicons
              name="stats-chart"
              size={20}
              color={activeTab === "insights" ? COLORS.primary : COLORS.slate500}
            />
            <Text style={[styles.tabText, activeTab === "insights" && styles.tabTextActive]}>
              Insights
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setActiveTab("inventory")} style={styles.tabBtn}>
            <Ionicons
              name="cube"
              size={20}
              color={activeTab === "inventory" ? COLORS.primary : COLORS.slate500}
            />
            <Text style={[styles.tabText, activeTab === "inventory" && styles.tabTextActive]}>
              Inventory
            </Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={() => setActiveTab("orders")} style={styles.tabBtn}>
            <Ionicons
              name="receipt"
              size={20}
              color={activeTab === "orders" ? COLORS.primary : COLORS.slate500}
            />
            <Text style={[styles.tabText, activeTab === "orders" && styles.tabTextActive]}>
              Orders
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Well-Spaced Overlay Modal for Adding New Inventory */}
      <Modal visible={addOpen} animationType="fade" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>Add New Inventory Item</Text>
                <Text style={styles.modalSub}>
                  Saves privately &amp; syncs nearby customer feeds live
                </Text>
              </View>
              <TouchableOpacity onPress={() => setAddOpen(false)} style={styles.closeBtn}>
                <Ionicons name="close" size={18} color={COLORS.slate700} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 460 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>ITEM NAME</Text>
              <TextInput
                value={itemName}
                onChangeText={setItemName}
                placeholder="e.g. Organic Toor Dal 1kg"
                placeholderTextColor={COLORS.slate400}
                style={styles.input}
              />

              <Text style={styles.inputLabel}>PICTURE PRESET</Text>
              <View style={styles.presetBox}>
                <ProductArtwork imageUrl={imageUrl} name={itemName || "Item"} category={category} size={58} />
                <View style={styles.presetChips}>
                  {PICTURE_PRESETS.map((p) => (
                    <TouchableOpacity
                      key={p.label}
                      onPress={() => {
                        setImageUrl(p.url);
                        setCategory(p.category);
                      }}
                      style={[
                        styles.presetChip,
                        imageUrl === p.url && styles.presetChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetChipText,
                          imageUrl === p.url && { color: COLORS.white },
                        ]}
                      >
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              <View style={styles.twoColRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>UNIT / PACK</Text>
                  <TextInput value={unit} onChangeText={setUnit} style={styles.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>QUANTITY</Text>
                  <TextInput
                    value={quantity}
                    onChangeText={setQuantity}
                    keyboardType="number-pad"
                    style={styles.input}
                  />
                </View>
              </View>

              <View style={styles.twoColRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>SELLER COST (₹)</Text>
                  <TextInput
                    value={costPrice}
                    onChangeText={(v) => handlePriceOrCost(sellPrice, v)}
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>SELL PRICE (₹)</Text>
                  <TextInput
                    value={sellPrice}
                    onChangeText={(v) => handlePriceOrCost(v, costPrice)}
                    keyboardType="decimal-pad"
                    style={[styles.input, { borderColor: COLORS.emeraldBorder, backgroundColor: COLORS.emeraldSoft }]}
                  />
                </View>
              </View>

              {/* Private Internal Margin Box */}
              <View style={styles.privateMarginBox}>
                <View style={styles.privateMarginHead}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <Ionicons name="lock-closed" size={13} color={COLORS.forest} />
                    <Text style={styles.privateMarginTitle}>Internal Profit Margin (%)</Text>
                  </View>
                  <Text style={styles.neverShownText}>Never shown to customers</Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginTop: 8 }}>
                  <TextInput
                    value={marginPct}
                    onChangeText={handleMargin}
                    keyboardType="decimal-pad"
                    style={styles.marginInput}
                  />
                  <Text style={styles.marginUnitProfit}>
                    Net profit: ₹{unitProfit.toFixed(2)}/unit
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                onPress={() => setIsSponsored((v) => !v)}
                style={styles.sponsorCheck}
              >
                <Ionicons
                  name={isSponsored ? "checkbox" : "square-outline"}
                  size={20}
                  color={COLORS.primary}
                />
                <Text style={styles.sponsorCheckText}>Promote in Customer Bottom Feed</Text>
              </TouchableOpacity>
            </ScrollView>

            <TouchableOpacity
              disabled={saving}
              onPress={handleSaveItem}
              style={styles.saveBtn}
            >
              {saving ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <>
                  <Ionicons name="flash" size={16} color={COLORS.saffron} />
                  <Text style={styles.saveBtnText}>Save &amp; Sync Customer Feed</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.surface },
  header: {
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.slate200,
    paddingVertical: 10,
  },
  headerInner: { width: "100%", alignSelf: "center", gap: 8 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  storeLeft: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  storeIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  storeTitleRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  storeName: { fontSize: 15, fontWeight: "800", color: COLORS.slate900 },
  storeIdsRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 3 },
  idPill: { backgroundColor: COLORS.emeraldSoft, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  idPillText: { fontSize: 10, fontWeight: "800", color: COLORS.forest },
  noPill: { backgroundColor: COLORS.slate100, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  noPillText: { fontSize: 10, fontWeight: "700", color: COLORS.slate600 },
  headerBtns: { flexDirection: "row", gap: 6 },
  secondaryBtn: {
    backgroundColor: COLORS.slate100,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  secondaryBtnText: { fontSize: 11, fontWeight: "800", color: COLORS.slate700 },
  socketRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  socketLeft: { flexDirection: "row", alignItems: "center", gap: 5 },
  socketText: { fontSize: 11, fontWeight: "700", color: COLORS.primary },
  refreshBtn: { flexDirection: "row", alignItems: "center", gap: 4 },
  refreshText: { fontSize: 11, fontWeight: "700", color: COLORS.slate600 },
  body: { width: "100%", alignSelf: "center", paddingTop: 14, paddingBottom: 100, gap: 14 },
  toast: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.forest,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toastText: { flex: 1, fontSize: 12, fontWeight: "700", color: COLORS.white },
  gridWrap: { flexDirection: "row", flexWrap: "wrap" },
  kpiCard: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 14,
  },
  kpiLabel: { fontSize: 11, fontWeight: "700", color: COLORS.slate500 },
  kpiVal: { fontSize: 20, fontWeight: "900", color: COLORS.slate900, marginTop: 4 },
  kpiGreen: { fontSize: 11, fontWeight: "700", color: COLORS.primary, marginTop: 3 },
  kpiAmber: { fontSize: 11, fontWeight: "700", color: "#B45309", marginTop: 3 },
  kpiMuted: { fontSize: 11, color: COLORS.slate500, marginTop: 3 },
  marginHero: { backgroundColor: COLORS.slate900, borderRadius: 22, padding: 18 },
  marginHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 },
  marginTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  marginLabel: { fontSize: 12, fontWeight: "800", color: "#4ADE80" },
  eyesOnlyPill: { backgroundColor: "rgba(255,255,255,0.12)", borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  eyesOnlyText: { fontSize: 9, fontWeight: "800", color: "#FDE68A" },
  marginNums: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 10 },
  marginPct: { fontSize: 30, fontWeight: "900", color: "#4ADE80" },
  marginProfit: { fontSize: 13, fontWeight: "700", color: "#E2E8F0" },
  marginNote: { fontSize: 11, color: COLORS.slate400, marginTop: 6 },
  txnHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: COLORS.slate900 },
  segControl: { flexDirection: "row", backgroundColor: COLORS.slate200, borderRadius: 999, padding: 3 },
  segBtn: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  segBtnActive: { backgroundColor: COLORS.primary },
  segText: { fontSize: 11, fontWeight: "700", color: COLORS.slate600 },
  segTextActive: { color: COLORS.white },
  txnCard: {
    backgroundColor: COLORS.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  txnTop: { flexDirection: "row", alignItems: "center", gap: 8 },
  txnCode: { fontSize: 14, fontWeight: "800", color: COLORS.slate900 },
  settledBadge: { backgroundColor: COLORS.emeraldSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  settledText: { fontSize: 9, fontWeight: "800", color: COLORS.primary },
  txnItems: { fontSize: 12, color: COLORS.slate600, marginTop: 4 },
  txnPayout: { fontSize: 14, fontWeight: "900", color: COLORS.slate900 },
  txnProfit: { fontSize: 11, fontWeight: "800", color: COLORS.forest, marginTop: 2 },
  invCard: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 12,
    justifyContent: "space-between",
  },
  invImgBox: {
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: 14,
    height: 98,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  lowBadge: {
    position: "absolute",
    top: 6,
    left: 6,
    zIndex: 2,
    backgroundColor: COLORS.saffronSoft,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  lowBadgeText: { fontSize: 9, fontWeight: "900", color: "#92400E" },
  invMeta: { fontSize: 10, fontWeight: "700", color: COLORS.slate400 },
  invName: { fontSize: 13, fontWeight: "800", color: COLORS.slate900, minHeight: 34, marginTop: 2 },
  invPriceRow: { flexDirection: "row", justifyContent: "space-between", marginTop: 6 },
  invCost: { fontSize: 11, color: COLORS.slate600, fontWeight: "600" },
  invSell: { fontSize: 11, color: COLORS.slate900, fontWeight: "800" },
  invMarginPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.emeraldSoft,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 4,
    marginTop: 6,
  },
  invMarginText: { fontSize: 10, fontWeight: "800", color: COLORS.forest },
  invFoot: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: COLORS.slate100,
    paddingTop: 8,
    marginTop: 8,
  },
  invLeft: { fontSize: 12, fontWeight: "800", color: COLORS.slate700 },
  invBtns: { flexDirection: "row", gap: 6 },
  qtyBtnMinus: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    alignItems: "center",
    justifyContent: "center",
  },
  qtyBtnPlus: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  certCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    borderRadius: 16,
    padding: 14,
  },
  certTitle: { fontSize: 13, fontWeight: "800", color: COLORS.forest },
  certSub: { fontSize: 11, color: COLORS.primary, marginTop: 2 },
  orderCard: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 14,
    gap: 10,
  },
  orderTop: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  orderCodeRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  orderCode: { fontSize: 15, fontWeight: "800", color: COLORS.slate900 },
  statusPill: { backgroundColor: COLORS.slate100, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  statusText: { fontSize: 10, fontWeight: "800", color: COLORS.slate700 },
  orderAddr: { fontSize: 11, color: COLORS.slate500, marginTop: 3 },
  orderTotal: { fontSize: 15, fontWeight: "900", color: COLORS.slate900 },
  orderProfit: { fontSize: 11, fontWeight: "800", color: COLORS.primary },
  orderItemsBox: { backgroundColor: COLORS.surfaceSubtle, borderRadius: 12, padding: 10, gap: 4 },
  orderItemLine: { flexDirection: "row", justifyContent: "space-between" },
  orderItemText: { fontSize: 12, color: COLORS.slate700 },
  orderItemPrice: { fontSize: 12, fontWeight: "700", color: COLORS.slate900 },
  orderActionBtn: { borderRadius: 999, paddingVertical: 10, paddingHorizontal: 16, alignSelf: "flex-start" },
  orderActionText: { fontSize: 12, fontWeight: "800", color: COLORS.white },
  fab: {
    position: "absolute",
    bottom: 78,
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: COLORS.primary,
    shadowOpacity: 0.4,
    shadowRadius: 14,
    elevation: 8,
  },
  tabBar: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: COLORS.white,
    borderTopWidth: 1,
    borderTopColor: COLORS.slate200,
    height: 62,
  },
  tabBarInner: { flex: 1, width: "100%", alignSelf: "center", flexDirection: "row" },
  tabBtn: { flex: 1, alignItems: "center", justifyContent: "center", gap: 3 },
  tabText: { fontSize: 11, fontWeight: "700", color: COLORS.slate500 },
  tabTextActive: { color: COLORS.primary },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 500,
    backgroundColor: COLORS.white,
    borderRadius: 26,
    padding: 22,
    gap: 14,
  },
  modalHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  modalTitle: { fontSize: 19, fontWeight: "800", color: COLORS.slate900 },
  modalSub: { fontSize: 12, color: COLORS.slate500, marginTop: 2 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.slate100,
    alignItems: "center",
    justifyContent: "center",
  },
  inputLabel: { fontSize: 10, fontWeight: "800", color: COLORS.slate600, marginBottom: 6, marginTop: 8 },
  input: {
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.slate900,
  },
  presetBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 16,
    padding: 12,
  },
  presetChips: { flex: 1, flexDirection: "row", flexWrap: "wrap", gap: 6 },
  presetChip: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  presetChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  presetChipText: { fontSize: 11, fontWeight: "700", color: COLORS.slate700 },
  twoColRow: { flexDirection: "row", gap: 12 },
  privateMarginBox: {
    marginTop: 12,
    backgroundColor: COLORS.emeraldSoft,
    borderWidth: 1.5,
    borderColor: COLORS.emeraldBorder,
    borderRadius: 16,
    padding: 14,
  },
  privateMarginHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 },
  privateMarginTitle: { fontSize: 12, fontWeight: "800", color: COLORS.forest },
  neverShownText: { fontSize: 10, fontWeight: "700", color: COLORS.slate600 },
  marginInput: {
    width: 96,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 16,
    fontWeight: "900",
    color: COLORS.primary,
  },
  marginUnitProfit: { fontSize: 12, fontWeight: "700", color: COLORS.forest },
  sponsorCheck: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 12, marginBottom: 4 },
  sponsorCheckText: { fontSize: 12, fontWeight: "700", color: COLORS.slate700 },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 999,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  saveBtnText: { fontSize: 14, fontWeight: "800", color: COLORS.white },
});
