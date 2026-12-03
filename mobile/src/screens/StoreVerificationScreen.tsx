import { useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { createApiClient } from "../api/client";
import { ProductArtwork } from "../components/ProductArtwork";
import { COLORS, useResponsiveLayout } from "../theme";
import type { StoreSummary } from "../types";

interface StoreVerificationScreenProps {
  apiBaseUrl: string;
  token: string;
  phone: string;
  dummyStores: StoreSummary[];
  onVerified: (store: StoreSummary) => void;
  onBack: () => void;
}

export function StoreVerificationScreen({
  apiBaseUrl,
  token,
  phone,
  dummyStores,
  onVerified,
  onBack,
}: StoreVerificationScreenProps) {
  const { isTablet, horizontalPad, maxContainerWidth } = useResponsiveLayout();
  const [storeName, setStoreName] = useState("");
  const [address, setAddress] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const client = createApiClient(apiBaseUrl);

  const handleSelectDummy = async (store: StoreSummary) => {
    setError(null);
    setBusyId(store.id);
    try {
      const res = await client.verifyStoreAddress({ store_id: store.id }, token);
      setBanner(res.head_office_message);
      setTimeout(() => onVerified(res.store), 300);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitCustom = async () => {
    if (!storeName.trim() || !address.trim()) {
      setError("Please enter both store name and physical address.");
      return;
    }
    setError(null);
    setBusyId("custom");
    try {
      const res = await client.verifyStoreAddress(
        { store_name: storeName, address },
        token
      );
      setBanner(res.head_office_message);
      setTimeout(() => onVerified(res.store), 350);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Head-office validation failed");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScrollView
      style={styles.root}
      contentContainerStyle={[
        styles.container,
        { paddingHorizontal: horizontalPad, maxWidth: maxContainerWidth },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={18} color={COLORS.slate700} />
          <Text style={styles.backText}>Role Picker</Text>
        </TouchableOpacity>
        <View style={styles.phoneBadge}>
          <Text style={styles.phoneBadgeText}>Verified: {phone} ✓</Text>
        </View>
      </View>

      <View style={styles.panel}>
        <View style={styles.titleRow}>
          <View style={styles.iconBox}>
            <MaterialCommunityIcons name="office-building-marker" size={24} color="#D97706" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Store Address Validation</Text>
            <Text style={styles.subtitle}>
              Kirana-Mart Head Office verifies your address &amp; assigns a Store Number and Store ID
            </Text>
          </View>
        </View>

        {error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        {banner && (
          <View style={styles.successBox}>
            <Ionicons name="checkmark-circle" size={18} color={COLORS.primary} />
            <Text style={styles.successText}>{banner}</Text>
          </View>
        )}

        <Text style={styles.sectionLabel}>MVP QUICK-SELECT: HEAD-OFFICE VERIFIED STORES</Text>
        <View style={[styles.storeGrid, isTablet && styles.storeGridTablet]}>
          {dummyStores.map((store) => (
            <TouchableOpacity
              key={store.id}
              activeOpacity={0.85}
              disabled={busyId !== null}
              onPress={() => handleSelectDummy(store)}
              style={[styles.storeCard, isTablet && styles.storeCardTablet]}
            >
              <View style={styles.storeRow}>
                <ProductArtwork
                  imageUrl={store.image_url || "/stores/store_sharma.png"}
                  name={store.name}
                  category="store"
                  size={56}
                  borderRadius={12}
                />
                <View style={{ flex: 1 }}>
                  <View style={styles.storeHead}>
                    <Text style={styles.storeName} numberOfLines={1}>
                      {store.name}
                    </Text>
                    <Ionicons name="shield-checkmark" size={17} color={COLORS.primary} />
                  </View>
                  <Text style={styles.storeAddr} numberOfLines={1}>
                    {store.address}
                  </Text>
                  <View style={styles.badges}>
                    <View style={styles.idBadge}>
                      <Text style={styles.idBadgeText}>ID: {store.verifiable_store_id}</Text>
                    </View>
                    <View style={styles.noBadge}>
                      <Text style={styles.noBadgeText}>No: {store.verifiable_store_number}</Text>
                    </View>
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.divider} />
        <Text style={styles.sectionLabel}>OR SUBMIT NEW ADDRESS TO HEAD OFFICE</Text>

        <View style={isTablet ? styles.formRowTablet : undefined}>
          <TextInput
            value={storeName}
            onChangeText={setStoreName}
            placeholder="Kirana Store Name (e.g. Patel General Mart)"
            placeholderTextColor={COLORS.slate400}
            style={[styles.input, isTablet && { flex: 1 }]}
          />
          <TextInput
            value={address}
            onChangeText={setAddress}
            placeholder="Store Address (e.g. 14th Cross, Indiranagar)"
            placeholderTextColor={COLORS.slate400}
            style={[styles.input, isTablet && { flex: 1 }]}
          />
        </View>

        <TouchableOpacity
          activeOpacity={0.85}
          disabled={busyId !== null}
          onPress={handleSubmitCustom}
          style={styles.submitBtn}
        >
          {busyId === "custom" ? (
            <ActivityIndicator color={COLORS.white} />
          ) : (
            <Text style={styles.submitBtnText}>Validate Address &amp; Generate Store ID →</Text>
          )}
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.surface },
  container: { width: "100%", alignSelf: "center", paddingVertical: 18, paddingBottom: 40 },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 },
  backText: { fontSize: 13, fontWeight: "700", color: COLORS.slate700 },
  phoneBadge: {
    backgroundColor: COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  phoneBadgeText: { fontSize: 11, fontWeight: "800", color: COLORS.forest },
  panel: {
    backgroundColor: COLORS.white,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 20,
  },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16 },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: COLORS.saffronSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  title: { fontSize: 20, fontWeight: "800", color: COLORS.slate900 },
  subtitle: { fontSize: 12, color: COLORS.slate500, marginTop: 2 },
  errorBox: {
    backgroundColor: COLORS.redSoft,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { fontSize: 12, fontWeight: "700", color: COLORS.redText },
  successBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: COLORS.emeraldSoft,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  successText: { flex: 1, fontSize: 12, fontWeight: "700", color: COLORS.forest },
  sectionLabel: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.slate500,
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  storeGrid: { gap: 10 },
  storeGridTablet: { flexDirection: "row", flexWrap: "wrap" },
  storeCard: {
    backgroundColor: COLORS.surfaceSubtle,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 14,
  },
  storeCardTablet: { width: "48.8%" },
  storeRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  storeHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 4,
  },
  storeName: { fontSize: 14, fontWeight: "800", color: COLORS.slate900, flex: 1 },
  storeAddr: { fontSize: 12, color: COLORS.slate500, marginBottom: 10 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  idBadge: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  idBadgeText: { fontSize: 10, fontWeight: "700", color: COLORS.slate700 },
  noBadge: {
    backgroundColor: COLORS.emeraldSoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  noBadgeText: { fontSize: 10, fontWeight: "800", color: COLORS.forest },
  divider: { height: 1, backgroundColor: COLORS.slate200, marginVertical: 20 },
  formRowTablet: { flexDirection: "row", gap: 12 },
  input: {
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 13,
    color: COLORS.slate900,
    marginBottom: 12,
  },
  submitBtn: {
    backgroundColor: COLORS.slate900,
    borderRadius: 999,
    paddingVertical: 14,
    paddingHorizontal: 22,
    alignItems: "center",
    alignSelf: "flex-start",
  },
  submitBtnText: { fontSize: 13, fontWeight: "800", color: COLORS.white },
});
