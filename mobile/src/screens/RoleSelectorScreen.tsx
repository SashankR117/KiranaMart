import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { COLORS, useResponsiveLayout } from "../theme";
import type { UserProfile } from "../types";

interface RoleSelectorScreenProps {
  user: UserProfile;
  onSelectCustomer: () => void;
  onSelectSeller: () => void;
  onLogout: () => void;
}

export function RoleSelectorScreen({
  user,
  onSelectCustomer,
  onSelectSeller,
  onLogout,
}: RoleSelectorScreenProps) {
  const { isTablet, horizontalPad, maxContainerWidth } = useResponsiveLayout();

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.container,
        { paddingHorizontal: horizontalPad, maxWidth: maxContainerWidth },
      ]}
    >
      {/* Top Navbar */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.logo}>
            <MaterialCommunityIcons name="storefront" size={20} color={COLORS.white} />
          </View>
          <Text style={styles.brandText}>
            Kirana<Text style={{ color: COLORS.saffron }}>Mart</Text>
          </Text>
        </View>
        <TouchableOpacity onPress={onLogout} style={styles.changeBtn}>
          <Text style={styles.changeBtnText}>Change Phone</Text>
        </TouchableOpacity>
      </View>

      {/* Verified Phone Badge */}
      <View style={styles.verifiedPill}>
        <Ionicons name="checkmark-circle" size={16} color={COLORS.primary} />
        <Text style={styles.verifiedText}>Phone Verified: {user.phone}</Text>
      </View>

      <Text style={styles.kicker}>● DUAL WORKSPACE SWITCHER</Text>
      <Text style={styles.title}>How would you like to continue?</Text>
      <Text style={styles.subtitle}>
        Choose Customer ("User") or Seller. Adaptive layout works seamlessly on phones and tablets.
      </Text>

      {/* Role Cards: side-by-side on Tablet, stacked on Phone */}
      <View style={[styles.cardsWrap, isTablet && styles.cardsWrapTablet]}>
        {/* Customer Card */}
        <View style={[styles.card, isTablet && styles.cardHalf]}>
          <View style={styles.cardHead}>
            <View style={[styles.iconBox, { backgroundColor: COLORS.emeraldSoft }]}>
              <Ionicons name="basket" size={24} color={COLORS.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Shop as Customer (User)</Text>
              <Text style={styles.cardSub}>Blinkit &amp; Zepto style quick commerce</Text>
            </View>
            <View style={[styles.tag, { backgroundColor: COLORS.emeraldSoft }]}>
              <Text style={[styles.tagText, { color: COLORS.primary }]}>Instant</Text>
            </View>
          </View>

          <Text style={styles.cardBody}>
            Browse categorized inventory across nearby kirana stores within a selectable 3–15 km
            radius with dynamic delivery ETA reshuffling and live socket updates.
          </Text>

          <View style={styles.badgesRow}>
            <View style={styles.chip}>
              <Ionicons name="flash" size={13} color={COLORS.saffron} />
              <Text style={styles.chipText}>3–15 km Radius</Text>
            </View>
            <View style={styles.chip}>
              <Text style={styles.chipText}>Sponsored Tail</Text>
            </View>
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={onSelectCustomer}
            style={[styles.ctaBtn, { backgroundColor: COLORS.primary }]}
          >
            <Text style={styles.ctaBtnText}>Enter Customer Storefront</Text>
            <Ionicons name="arrow-forward" size={16} color={COLORS.white} />
          </TouchableOpacity>
        </View>

        {/* Seller Card */}
        <View style={[styles.card, isTablet && styles.cardHalf]}>
          <View style={styles.cardHead}>
            <View style={[styles.iconBox, { backgroundColor: COLORS.saffronSoft }]}>
              <MaterialCommunityIcons name="store" size={24} color="#D97706" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Manage as Seller</Text>
              <Text style={styles.cardSub}>Head-Office Verified · 3 Tabs</Text>
            </View>
            <View style={[styles.tag, { backgroundColor: COLORS.saffronSoft }]}>
              <Text style={[styles.tagText, { color: "#92400E" }]}>HO Verify</Text>
            </View>
          </View>

          <Text style={styles.cardBody}>
            Validate store address with Kirana-Mart Head Office to get your verifiable Store ID &amp;
            Store Number, then manage Insights, 2-Col Inventory (+ private margins), and Orders.
          </Text>

          <View style={styles.badgesRow}>
            <View style={styles.chip}>
              <Ionicons name="lock-closed" size={12} color={COLORS.forest} />
              <Text style={styles.chipText}>Private Margins</Text>
            </View>
            <View style={styles.chip}>
              <Text style={styles.chipText}>Socket Auto-Sync</Text>
            </View>
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={onSelectSeller}
            style={[styles.ctaBtn, { backgroundColor: COLORS.slate900 }]}
          >
            <Text style={styles.ctaBtnText}>Proceed to Store Verification</Text>
            <Ionicons name="arrow-forward" size={16} color={COLORS.white} />
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.surface },
  container: {
    width: "100%",
    alignSelf: "center",
    paddingVertical: 20,
    paddingBottom: 40,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  logo: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brandText: { fontSize: 18, fontWeight: "800", color: COLORS.slate900 },
  changeBtn: { paddingVertical: 6, paddingHorizontal: 10 },
  changeBtnText: { fontSize: 12, fontWeight: "700", color: COLORS.slate500 },
  verifiedPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 14,
  },
  verifiedText: { fontSize: 12, fontWeight: "700", color: COLORS.forest },
  kicker: { fontSize: 11, fontWeight: "800", color: "#D97706", letterSpacing: 0.8 },
  title: { fontSize: 26, fontWeight: "800", color: COLORS.slate900, marginTop: 4 },
  subtitle: { fontSize: 14, color: COLORS.slate600, marginTop: 6, marginBottom: 20 },
  cardsWrap: { gap: 16 },
  cardsWrapTablet: { flexDirection: "row", alignItems: "stretch" },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 20,
    justifyContent: "space-between",
  },
  cardHalf: { flex: 1 },
  cardHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  cardTitle: { fontSize: 17, fontWeight: "800", color: COLORS.slate900 },
  cardSub: { fontSize: 12, color: COLORS.slate500, fontWeight: "600" },
  tag: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  tagText: { fontSize: 11, fontWeight: "800" },
  cardBody: { fontSize: 13, color: COLORS.slate600, lineHeight: 19, marginBottom: 14 },
  badgesRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: COLORS.slate100,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipText: { fontSize: 11, fontWeight: "700", color: COLORS.slate700 },
  ctaBtn: {
    borderRadius: 999,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaBtnText: { fontSize: 14, fontWeight: "800", color: COLORS.white },
});
