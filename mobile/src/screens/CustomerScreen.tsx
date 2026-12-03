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
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { createApiClient, createWsUrl, isLocalSocketTarget } from "../api/client";
import { ProductArtwork } from "../components/ProductArtwork";
import { COLORS, useResponsiveLayout } from "../theme";
import type { CustomerFeedResponse, CustomerProduct } from "../types";

interface CustomerScreenProps {
  apiBaseUrl: string;
  token: string;
  onSwitchRole: () => void;
}

const RADII = [3, 5, 10, 15] as const;

export function CustomerScreen({
  apiBaseUrl,
  token,
  onSwitchRole,
}: CustomerScreenProps) {
  const {
    customerColumns,
    categoryColumns,
    horizontalPad,
    maxContainerWidth,
    width,
  } = useResponsiveLayout();
  const client = useMemo(() => createApiClient(apiBaseUrl), [apiBaseUrl]);

  const [radius, setRadius] = useState<number>(10);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [feed, setFeed] = useState<CustomerFeedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [liveToast, setLiveToast] = useState<string | null>(null);

  const [cart, setCart] = useState<Record<string, { product: CustomerProduct; qty: number }>>({});
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [orderBanner, setOrderBanner] = useState<{
    order_code: string;
    eta_minutes: number;
    total: number;
    assigned_stores: string[];
  } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(searchInput.trim()), 200);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchFeed = useCallback(async () => {
    setLoading(true);
    try {
      const data = await client.getCustomerFeed({
        radius,
        category: selectedCategory,
        q: debouncedQuery,
      });
      setFeed(data);
    } finally {
      setLoading(false);
    }
  }, [client, radius, selectedCategory, debouncedQuery]);

  useEffect(() => {
    fetchFeed();
  }, [fetchFeed]);

  const fetchRef = useRef(fetchFeed);
  fetchRef.current = fetchFeed;

  useEffect(() => {
    let ws: WebSocket | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let alive = true;
    let sinceId = 0;

    const handleRefresh = (productName?: string | null) => {
      fetchRef.current();
      setLiveToast(
        productName
          ? `Live feed updated: "${productName}" synced`
          : "Catalog refreshed live"
      );
      setTimeout(() => setLiveToast(null), 4000);
    };

    const startHttpSync = async () => {
      if (pollTimer || !alive) return;
      try {
        const init = await client.getFeedEvents(0);
        sinceId = init.latest_id;
        if (alive) setWsConnected(true);
      } catch {
        // retry on interval
      }
      pollTimer = setInterval(async () => {
        if (!alive) return;
        try {
          const res = await client.getFeedEvents(sinceId);
          sinceId = res.latest_id;
          if (alive) setWsConnected(true);
          if (res.events.length > 0) {
            handleRefresh(res.events[res.events.length - 1].product_name);
          }
        } catch {
          if (alive) setWsConnected(false);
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
      ws = new WebSocket(createWsUrl(apiBaseUrl, "/ws/feed"));
      ws.onopen = () => {
        wsFails = 0;
        setWsConnected(true);
      };
      ws.onclose = () => {
        wsFails += 1;
        if (!alive) return;
        if (wsFails >= 2) {
          startHttpSync();
        } else {
          setWsConnected(false);
          timer = setTimeout(connect, 2000);
        }
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === "inventory_refresh") {
            handleRefresh(msg.product_name);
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
  }, [apiBaseUrl, client]);

  const addToCart = (product: CustomerProduct) => {
    setCart((prev) => {
      const existing = prev[product.product_id];
      const nextQty = existing ? Math.min(product.total_stock, existing.qty + 1) : 1;
      return { ...prev, [product.product_id]: { product, qty: nextQty } };
    });
  };

  const decCart = (productId: string) => {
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
      const res = await client.placeOrder(
        {
          items: cartSummary.entries.map((e) => ({
            product_id: e.product.product_id,
            quantity: e.qty,
          })),
          search_radius_km: radius,
        },
        token
      );
      setOrderBanner(res);
      setCart({});
      setCartOpen(false);
      fetchFeed();
    } catch (err) {
      setLiveToast(err instanceof Error ? err.message : "Order failed");
    } finally {
      setCheckoutBusy(false);
    }
  };

  const contentWidth = Math.min(width, maxContainerWidth) - horizontalPad * 2;
  const gap = 12;
  const catCardWidth = Math.floor((contentWidth - gap * (categoryColumns - 1)) / categoryColumns);
  const prodCardWidth = Math.floor((contentWidth - gap * (customerColumns - 1)) / customerColumns);
  const showCategoryGrid = !selectedCategory && !debouncedQuery;

  return (
    <View style={styles.root}>
      {/* Sticky Header */}
      <View style={styles.header}>
        <View style={[styles.headerInner, { maxWidth: maxContainerWidth, paddingHorizontal: horizontalPad }]}>
          <View style={styles.topRow}>
            <View style={styles.locWrap}>
              {selectedCategory ? (
                <TouchableOpacity
                  onPress={() => setSelectedCategory(null)}
                  style={styles.backCircle}
                >
                  <Ionicons name="arrow-back" size={18} color={COLORS.slate900} />
                </TouchableOpacity>
              ) : (
                <View style={styles.logoCircle}>
                  <MaterialCommunityIcons name="storefront" size={18} color={COLORS.white} />
                </View>
              )}
              <View style={{ flex: 1 }}>
                <View style={styles.locLine}>
                  <Ionicons name="location" size={14} color={COLORS.primary} />
                  <Text style={styles.locTitle} numberOfLines={1}>
                    {selectedCategory || "Indiranagar, Bengaluru"}
                  </Text>
                </View>
                <Text style={styles.locSub} numberOfLines={1}>
                  {feed
                    ? `${feed.nearby_store_count} verified kiranas within ${radius} km`
                    : "Finding nearby kirana stores..."}
                </Text>
              </View>
            </View>

            <View style={styles.headerActions}>
              {feed && (
                <View style={styles.etaPill}>
                  <Ionicons name="flash" size={12} color={COLORS.saffron} />
                  <Text style={styles.etaPillText}>{feed.eta_window}</Text>
                </View>
              )}
              <TouchableOpacity onPress={onSwitchRole} style={styles.switchBtn}>
                <Text style={styles.switchBtnText}>Switch</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Radius Selector + Socket Badge */}
          <View style={styles.radiusRow}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.radiusScroll}>
              <Text style={styles.radiusLabel}>RADIUS:</Text>
              {RADII.map((r) => {
                const active = radius === r;
                return (
                  <TouchableOpacity
                    key={r}
                    onPress={() => setRadius(r)}
                    style={[styles.radiusChip, active && styles.radiusChipActive]}
                  >
                    <Text style={[styles.radiusChipText, active && styles.radiusChipTextActive]}>
                      {r} km
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <View style={[styles.syncBadge, !wsConnected && { backgroundColor: COLORS.saffronSoft }]}>
              <Ionicons
                name="radio"
                size={12}
                color={wsConnected ? COLORS.primary : "#B45309"}
              />
              <Text style={[styles.syncText, !wsConnected && { color: "#92400E" }]}>
                {wsConnected ? "Live Sync" : "Reconnecting"}
              </Text>
            </View>
          </View>

          {/* Search Bar */}
          <View style={styles.searchWrap}>
            <Ionicons name="search" size={18} color={COLORS.slate400} />
            <TextInput
              value={searchInput}
              onChangeText={setSearchInput}
              placeholder="Search atta, milk, dal, snacks..."
              placeholderTextColor={COLORS.slate400}
              style={styles.searchInput}
            />
            {searchInput.length > 0 && (
              <TouchableOpacity onPress={() => setSearchInput("")}>
                <Ionicons name="close-circle" size={18} color={COLORS.slate400} />
              </TouchableOpacity>
            )}
          </View>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.body,
          { maxWidth: maxContainerWidth, paddingHorizontal: horizontalPad },
        ]}
      >
        {liveToast && (
          <View style={styles.toast}>
            <Ionicons name="sparkles" size={15} color={COLORS.saffron} />
            <Text style={styles.toastText}>{liveToast}</Text>
          </View>
        )}

        {orderBanner && (
          <View style={styles.orderConfirm}>
            <Ionicons name="checkmark-circle" size={20} color={COLORS.primary} />
            <View style={{ flex: 1 }}>
              <Text style={styles.orderConfirmTitle}>
                Order #{orderBanner.order_code} Confirmed · ~{orderBanner.eta_minutes} mins
              </Text>
              <Text style={styles.orderConfirmSub}>
                {orderBanner.assigned_stores.join(", ")} · ₹{orderBanner.total}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setOrderBanner(null)}>
              <Ionicons name="close" size={18} color={COLORS.slate500} />
            </TouchableOpacity>
          </View>
        )}

        {/* Reshuffle Banner */}
        {feed && (
          <View style={styles.hero}>
            <View style={{ flex: 1 }}>
              <View style={styles.heroBadge}>
                <Text style={styles.heroBadgeText}>⚡ AGGREGATED KIRANA NETWORK</Text>
              </View>
              <Text style={styles.heroTitle}>
                Delivery in {feed.eta_window} across {feed.nearby_store_count} local stores
              </Text>
              <Text style={styles.heroSub}>{feed.reshuffle_seed_note}</Text>
            </View>
            <View style={styles.heroRight}>
              <View style={styles.heroBasketBox}>
                <ProductArtwork imageUrl="/products/promo_basket.png" name="Basket" size={48} borderRadius={12} />
              </View>
              <View style={styles.heroRadiusBox}>
                <Text style={styles.heroRadiusLabel}>RADIUS</Text>
                <Text style={styles.heroRadiusValue}>{radius} km</Text>
              </View>
            </View>
          </View>
        )}

        {/* Category Grid or Horizontal Chips */}
        {feed && showCategoryGrid ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitle}>Shop by Category</Text>
              <Text style={styles.sectionHint}>Tap to browse</Text>
            </View>
            <View style={[styles.gridWrap, { gap }]}>
              {feed.categories.map((cat) => (
                <TouchableOpacity
                  key={cat.slug}
                  activeOpacity={0.85}
                  onPress={() => setSelectedCategory(cat.name)}
                  style={[styles.catCard, { width: catCardWidth }]}
                >
                  <ProductArtwork imageUrl={cat.preview_image} name={cat.name} category={cat.name} size={74} />
                  <Text style={styles.catName} numberOfLines={2}>
                    {cat.name}
                  </Text>
                  <Text style={styles.catMeta}>
                    {cat.item_count} items · ⚡{cat.min_eta_minutes}m
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        ) : (
          feed && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catChipRow}
            >
              <TouchableOpacity
                onPress={() => setSelectedCategory(null)}
                style={[styles.catChip, !selectedCategory && styles.catChipActive]}
              >
                <Text style={[styles.catChipText, !selectedCategory && styles.catChipTextActive]}>
                  All Categories
                </Text>
              </TouchableOpacity>
              {feed.categories.map((cat) => (
                <TouchableOpacity
                  key={cat.slug}
                  onPress={() => setSelectedCategory(cat.name)}
                  style={[
                    styles.catChip,
                    selectedCategory === cat.name && styles.catChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.catChipText,
                      selectedCategory === cat.name && styles.catChipTextActive,
                    ]}
                  >
                    {cat.name} ({cat.item_count})
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )
        )}

        {/* Product List */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>
              {debouncedQuery
                ? `Search "${debouncedQuery}"`
                : selectedCategory
                ? `${selectedCategory}`
                : "Top In-Stock Nearby"}
            </Text>
            {feed && <Text style={styles.sectionCount}>{feed.items.length} products</Text>}
          </View>

          {loading && !feed ? (
            <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 28 }} />
          ) : feed && feed.items.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No items within {radius} km</Text>
              <Text style={styles.emptySub}>Try expanding your radius to 10 km or 15 km.</Text>
            </View>
          ) : (
            <View style={[styles.gridWrap, { gap }]}>
              {feed?.items.map((item) => (
                <MobileProductCard
                  key={item.product_id}
                  item={item}
                  width={prodCardWidth}
                  qty={cart[item.product_id]?.qty || 0}
                  onAdd={() => addToCart(item)}
                  onDec={() => decCart(item.product_id)}
                />
              ))}
            </View>
          )}
        </View>

        {/* Bottom Sponsored & Promoted Section */}
        {feed && feed.sponsored_items.length > 0 && (
          <View style={[styles.section, styles.sponsoredSection]}>
            <View style={styles.sponsoredHeader}>
              <Text style={styles.sectionTitle}>Sponsored &amp; Promoted Near You</Text>
              <View style={styles.adPill}>
                <Text style={styles.adPillText}>AD</Text>
              </View>
            </View>
            <Text style={styles.sponsoredSub}>
              Promoted picks available within {radius} km
            </Text>

            <View style={[styles.gridWrap, { gap, marginTop: 10 }]}>
              {feed.sponsored_items.map((item) => (
                <MobileProductCard
                  key={`sp-${item.product_id}`}
                  item={item}
                  width={prodCardWidth}
                  qty={cart[item.product_id]?.qty || 0}
                  onAdd={() => addToCart(item)}
                  onDec={() => decCart(item.product_id)}
                  sponsored
                />
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Sticky Floating Cart Bar */}
      {cartSummary.count > 0 && (
        <View style={[styles.cartBarWrap, { paddingHorizontal: horizontalPad }]}>
          <TouchableOpacity
            activeOpacity={0.9}
            onPress={() => setCartOpen(true)}
            style={[styles.cartBar, { maxWidth: Math.min(maxContainerWidth, 640) }]}
          >
            <View style={styles.cartLeft}>
              <View style={styles.cartIconBox}>
                <Ionicons name="bag-handle" size={20} color={COLORS.white} />
              </View>
              <View>
                <Text style={styles.cartBarTitle}>
                  {cartSummary.count} {cartSummary.count === 1 ? "item" : "items"} · ₹
                  {cartSummary.subtotal.toFixed(0)}
                </Text>
                <Text style={styles.cartBarSub}>
                  {cartSummary.deliveryFee === 0
                    ? "FREE Delivery unlocked!"
                    : `Add ₹${Math.max(0, 299 - cartSummary.subtotal).toFixed(0)} for FREE delivery`}
                </Text>
              </View>
            </View>
            <View style={styles.viewCartPill}>
              <Text style={styles.viewCartText}>View Cart →</Text>
            </View>
          </TouchableOpacity>
        </View>
      )}

      {/* Checkout Modal */}
      <Modal visible={cartOpen} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.modalHead}>
              <View>
                <Text style={styles.modalTitle}>Your Kirana-Mart Cart</Text>
                <Text style={styles.modalSub}>
                  Within {radius} km · ETA {feed?.eta_window}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setCartOpen(false)} style={styles.closeBtn}>
                <Ionicons name="close" size={18} color={COLORS.slate700} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 320 }}>
              {cartSummary.entries.map(({ product, qty }) => (
                <View key={product.product_id} style={styles.cartRow}>
                  <ProductArtwork imageUrl={product.image_url} name={product.name} category={product.category} size={46} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cartItemName} numberOfLines={1}>
                      {product.name}
                    </Text>
                    <Text style={styles.cartItemMeta}>
                      {product.unit} · ₹{product.best_price} · {product.fastest_store_name}
                    </Text>
                  </View>
                  <View style={styles.stepper}>
                    <TouchableOpacity onPress={() => decCart(product.product_id)}>
                      <Ionicons name="remove" size={16} color={COLORS.white} />
                    </TouchableOpacity>
                    <Text style={styles.stepperVal}>{qty}</Text>
                    <TouchableOpacity onPress={() => addToCart(product)}>
                      <Ionicons name="add" size={16} color={COLORS.white} />
                    </TouchableOpacity>
                  </View>
                </View>
              ))}
            </ScrollView>

            <View style={styles.billBox}>
              <View style={styles.billLine}>
                <Text style={styles.billLabel}>Subtotal</Text>
                <Text style={styles.billVal}>₹{cartSummary.subtotal.toFixed(2)}</Text>
              </View>
              <View style={styles.billLine}>
                <Text style={styles.billLabel}>Delivery Fee</Text>
                <Text style={styles.billVal}>
                  {cartSummary.deliveryFee === 0 ? "FREE" : `₹${cartSummary.deliveryFee.toFixed(2)}`}
                </Text>
              </View>
              <View style={styles.billLine}>
                <Text style={styles.billLabel}>Platform Fee (2%)</Text>
                <Text style={styles.billVal}>₹{cartSummary.platformFee.toFixed(2)}</Text>
              </View>
              <View style={[styles.billLine, styles.billTotal]}>
                <Text style={styles.billTotalLabel}>Total Payable</Text>
                <Text style={styles.billTotalLabel}>₹{cartSummary.total.toFixed(2)}</Text>
              </View>
            </View>

            <TouchableOpacity
              disabled={checkoutBusy}
              onPress={handleCheckout}
              style={styles.checkoutBtn}
            >
              {checkoutBusy ? (
                <ActivityIndicator color={COLORS.white} />
              ) : (
                <Text style={styles.checkoutBtnText}>
                  Place Order · ₹{cartSummary.total.toFixed(2)}
                </Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

function MobileProductCard({
  item,
  width,
  qty,
  onAdd,
  onDec,
  sponsored = false,
}: {
  item: CustomerProduct;
  width: number;
  qty: number;
  onAdd: () => void;
  onDec: () => void;
  sponsored?: boolean;
}) {
  return (
    <View
      style={[
        styles.prodCard,
        { width },
        sponsored && { borderColor: "#FCD34D", backgroundColor: "#FFFBEB" },
      ]}
    >
      <View style={styles.prodImgBox}>
        {(item.is_sponsored || item.discount_pct > 0) && (
          <View
            style={[
              styles.promoTag,
              { backgroundColor: item.is_sponsored ? COLORS.saffron : COLORS.primary },
            ]}
          >
            <Text
              style={[
                styles.promoTagText,
                { color: item.is_sponsored ? COLORS.slate900 : COLORS.white },
              ]}
            >
              {item.sponsor_badge || `${item.discount_pct}% OFF`}
            </Text>
          </View>
        )}
        <ProductArtwork imageUrl={item.image_url} name={item.name} category={item.category} size={76} />
      </View>

      <View style={styles.etaLine}>
        <Ionicons name="flash" size={11} color={COLORS.saffron} />
        <Text style={styles.etaText} numberOfLines={1}>
          {item.eta_minutes}m · {item.store_count} {item.store_count === 1 ? "store" : "stores"}
        </Text>
      </View>

      <Text style={styles.prodUnit}>{item.unit}</Text>
      <Text style={styles.prodName} numberOfLines={2}>
        {item.name}
      </Text>

      <View style={styles.prodFoot}>
        <View>
          <Text style={styles.prodPrice}>₹{item.best_price}</Text>
          {item.mrp > item.best_price && <Text style={styles.prodMrp}>₹{item.mrp}</Text>}
        </View>

        {qty > 0 ? (
          <View style={styles.stepper}>
            <TouchableOpacity onPress={onDec}>
              <Ionicons name="remove" size={15} color={COLORS.white} />
            </TouchableOpacity>
            <Text style={styles.stepperVal}>{qty}</Text>
            <TouchableOpacity onPress={onAdd}>
              <Ionicons name="add" size={15} color={COLORS.white} />
            </TouchableOpacity>
          </View>
        ) : (
          <TouchableOpacity onPress={onAdd} style={styles.addBtn}>
            <Text style={styles.addBtnText}>+ ADD</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.surface },
  header: {
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.slate200,
    paddingTop: 10,
    paddingBottom: 12,
  },
  headerInner: { width: "100%", alignSelf: "center", gap: 10 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  locWrap: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10 },
  backCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.slate100,
    alignItems: "center",
    justifyContent: "center",
  },
  logoCircle: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  locLine: { flexDirection: "row", alignItems: "center", gap: 4 },
  locTitle: { fontSize: 15, fontWeight: "800", color: COLORS.slate900, flex: 1 },
  locSub: { fontSize: 11, color: COLORS.slate500, fontWeight: "600" },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  etaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.forest,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  etaPillText: { fontSize: 11, fontWeight: "800", color: COLORS.white },
  switchBtn: {
    backgroundColor: COLORS.slate100,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  switchBtnText: { fontSize: 12, fontWeight: "700", color: COLORS.slate700 },
  radiusRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  radiusScroll: { flexDirection: "row", alignItems: "center", gap: 6 },
  radiusLabel: { fontSize: 10, fontWeight: "800", color: COLORS.slate500, marginRight: 2 },
  radiusChip: {
    backgroundColor: COLORS.slate100,
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  radiusChipActive: { backgroundColor: COLORS.primary },
  radiusChipText: { fontSize: 11, fontWeight: "800", color: COLORS.slate700 },
  radiusChipTextActive: { color: COLORS.white },
  syncBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.emeraldSoft,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  syncText: { fontSize: 10, fontWeight: "800", color: COLORS.primary },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  searchInput: { flex: 1, fontSize: 13, color: COLORS.slate900, paddingVertical: 2 },
  body: { width: "100%", alignSelf: "center", paddingTop: 14, paddingBottom: 110, gap: 18 },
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
  orderConfirm: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    borderRadius: 16,
    padding: 12,
  },
  orderConfirmTitle: { fontSize: 13, fontWeight: "800", color: COLORS.slate900 },
  orderConfirmSub: { fontSize: 11, color: COLORS.slate600, marginTop: 2 },
  hero: {
    backgroundColor: COLORS.primary,
    borderRadius: 20,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  heroBadge: {
    alignSelf: "flex-start",
    backgroundColor: COLORS.saffron,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    marginBottom: 6,
  },
  heroBadgeText: { fontSize: 9, fontWeight: "900", color: COLORS.slate900 },
  heroTitle: { fontSize: 17, fontWeight: "800", color: COLORS.white },
  heroSub: { fontSize: 11, color: "#D1FAE5", marginTop: 3 },
  heroRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  heroBasketBox: {
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: 14,
    padding: 4,
  },
  heroRadiusBox: {
    backgroundColor: "rgba(255,255,255,0.16)",
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: "center",
  },
  heroRadiusLabel: { fontSize: 9, fontWeight: "800", color: "#D1FAE5" },
  heroRadiusValue: { fontSize: 16, fontWeight: "900", color: COLORS.white },
  section: { gap: 10 },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  sectionTitle: { fontSize: 16, fontWeight: "800", color: COLORS.slate900 },
  sectionHint: { fontSize: 11, fontWeight: "600", color: COLORS.slate500 },
  sectionCount: { fontSize: 12, fontWeight: "700", color: COLORS.primary },
  gridWrap: { flexDirection: "row", flexWrap: "wrap" },
  catCard: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 12,
    alignItems: "center",
  },
  catName: {
    fontSize: 12,
    fontWeight: "800",
    color: COLORS.slate900,
    textAlign: "center",
    marginTop: 8,
  },
  catMeta: { fontSize: 10, color: COLORS.slate500, fontWeight: "600", marginTop: 2 },
  catChipRow: { gap: 8, paddingVertical: 2 },
  catChip: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  catChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  catChipText: { fontSize: 12, fontWeight: "700", color: COLORS.slate700 },
  catChipTextActive: { color: COLORS.white },
  emptyCard: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 24,
    alignItems: "center",
  },
  emptyTitle: { fontSize: 14, fontWeight: "800", color: COLORS.slate900 },
  emptySub: { fontSize: 12, color: COLORS.slate500, marginTop: 4 },
  prodCard: {
    backgroundColor: COLORS.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 10,
    justifyContent: "space-between",
  },
  prodImgBox: {
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: 14,
    padding: 10,
    alignItems: "center",
    justifyContent: "center",
    height: 102,
    marginBottom: 8,
  },
  promoTag: {
    position: "absolute",
    top: 6,
    left: 6,
    zIndex: 2,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  promoTagText: { fontSize: 9, fontWeight: "900" },
  etaLine: { flexDirection: "row", alignItems: "center", gap: 3, marginBottom: 2 },
  etaText: { fontSize: 10, fontWeight: "700", color: COLORS.primary },
  prodUnit: { fontSize: 10, fontWeight: "600", color: COLORS.slate500 },
  prodName: { fontSize: 13, fontWeight: "800", color: COLORS.slate900, minHeight: 34, marginTop: 2 },
  prodFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderTopWidth: 1,
    borderTopColor: COLORS.slate100,
    paddingTop: 8,
    marginTop: 8,
  },
  prodPrice: { fontSize: 15, fontWeight: "900", color: COLORS.slate900 },
  prodMrp: { fontSize: 10, color: COLORS.slate400, textDecorationLine: "line-through" },
  addBtn: {
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: COLORS.white,
  },
  addBtnText: { fontSize: 11, fontWeight: "800", color: COLORS.primary },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.primary,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  stepperVal: { fontSize: 12, fontWeight: "800", color: COLORS.white },
  sponsoredSection: { borderTopWidth: 1, borderTopColor: COLORS.slate200, paddingTop: 14 },
  sponsoredHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  adPill: { backgroundColor: COLORS.saffronSoft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 },
  adPillText: { fontSize: 9, fontWeight: "900", color: "#92400E" },
  sponsoredSub: { fontSize: 11, color: COLORS.slate500, marginTop: -6 },
  cartBarWrap: { position: "absolute", bottom: 16, left: 0, right: 0, alignItems: "center" },
  cartBar: {
    width: "100%",
    backgroundColor: COLORS.primary,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    shadowColor: COLORS.primary,
    shadowOpacity: 0.35,
    shadowRadius: 14,
    elevation: 6,
  },
  cartLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  cartIconBox: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: "rgba(255,255,255,0.18)",
    alignItems: "center",
    justifyContent: "center",
  },
  cartBarTitle: { fontSize: 14, fontWeight: "800", color: COLORS.white },
  cartBarSub: { fontSize: 11, color: "#D1FAE5" },
  viewCartPill: { backgroundColor: COLORS.white, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  viewCartText: { fontSize: 12, fontWeight: "800", color: COLORS.primary },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.55)",
    justifyContent: "center",
    alignItems: "center",
    padding: 16,
  },
  modalCard: {
    width: "100%",
    maxWidth: 520,
    backgroundColor: COLORS.white,
    borderRadius: 26,
    padding: 20,
    gap: 14,
  },
  modalHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { fontSize: 18, fontWeight: "800", color: COLORS.slate900 },
  modalSub: { fontSize: 12, color: COLORS.slate500 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.slate100,
    alignItems: "center",
    justifyContent: "center",
  },
  cartRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.slate100,
  },
  cartItemName: { fontSize: 13, fontWeight: "800", color: COLORS.slate900 },
  cartItemMeta: { fontSize: 11, color: COLORS.slate500, marginTop: 2 },
  billBox: {
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 16,
    padding: 12,
    gap: 6,
  },
  billLine: { flexDirection: "row", justifyContent: "space-between" },
  billLabel: { fontSize: 12, color: COLORS.slate600 },
  billVal: { fontSize: 12, fontWeight: "700", color: COLORS.slate900 },
  billTotal: { borderTopWidth: 1, borderTopColor: COLORS.slate200, paddingTop: 8, marginTop: 2 },
  billTotalLabel: { fontSize: 14, fontWeight: "800", color: COLORS.slate900 },
  checkoutBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: "center",
  },
  checkoutBtnText: { fontSize: 14, fontWeight: "800", color: COLORS.white },
});
