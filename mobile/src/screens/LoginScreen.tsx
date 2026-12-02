import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { Ionicons, MaterialCommunityIcons } from "@expo/vector-icons";
import { createApiClient } from "../api/client";
import { COLORS, useResponsiveLayout } from "../theme";
import type { AuthVerifyResponse } from "../types";

interface LoginScreenProps {
  apiBaseUrl: string;
  onChangeApiBaseUrl: (nextUrl: string) => void;
  onSuccess: (auth: AuthVerifyResponse) => void;
}

export function LoginScreen({
  apiBaseUrl,
  onChangeApiBaseUrl,
  onSuccess,
}: LoginScreenProps) {
  const { isTablet } = useResponsiveLayout();
  const [phone, setPhone] = useState("+91 98765 43210");
  const [name, setName] = useState("Aarav Sharma");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("1234");
  const [showServerConfig, setShowServerConfig] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedPhone = phone.replace(/\s+/g, "");
  const client = createApiClient(apiBaseUrl);

  const handleSendOtp = async () => {
    setError(null);
    setLoading(true);
    try {
      await client.sendOtp(normalizedPhone);
      setOtpSent(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? `${err.message} (Check Server URL below if on physical phone/tablet)`
          : "Could not send OTP"
      );
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await client.verifyOtp(normalizedPhone, otp, name);
      onSuccess(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          isTablet && styles.scrollContentTablet,
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={[styles.card, isTablet && styles.cardTablet]}>
          {/* Header */}
          <View style={styles.brandRow}>
            <View style={styles.brandLeft}>
              <View style={styles.logoBox}>
                <MaterialCommunityIcons name="storefront" size={22} color={COLORS.white} />
              </View>
              <View>
                <Text style={styles.brandTitle}>
                  Kirana<Text style={{ color: COLORS.saffron }}>Mart</Text>
                </Text>
                <Text style={styles.brandSub}>Mobile &amp; Tablet App</Text>
              </View>
            </View>
            <View style={styles.mvpPill}>
              <Ionicons name="sparkles" size={13} color={COLORS.primary} />
              <Text style={styles.mvpPillText}>MVP</Text>
            </View>
          </View>

          <Text style={styles.heading}>Verify your phone number</Text>
          <Text style={styles.subtitle}>
            Sign in once, then pick Customer ("User") or Seller on the next screen.
          </Text>

          {error && (
            <View style={styles.errorBox}>
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Text style={styles.label}>YOUR NAME</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. Aarav Sharma"
            placeholderTextColor={COLORS.slate400}
            style={styles.input}
          />

          <Text style={styles.label}>MOBILE NUMBER</Text>
          <View style={styles.phoneInputWrap}>
            <Ionicons name="call-outline" size={18} color={COLORS.slate400} />
            <TextInput
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="+91 98765 43210"
              placeholderTextColor={COLORS.slate400}
              style={styles.phoneInput}
            />
          </View>

          {otpSent && (
            <View style={styles.otpBox}>
              <View style={styles.otpHeader}>
                <View style={styles.otpSentRow}>
                  <Ionicons name="checkmark-circle" size={16} color={COLORS.primary} />
                  <Text style={styles.otpSentText}>OTP Sent to {phone}</Text>
                </View>
                <Text style={styles.otpHint}>Demo: 1234</Text>
              </View>
              <TextInput
                value={otp}
                onChangeText={setOtp}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="1234"
                style={styles.otpInput}
              />
            </View>
          )}

          <TouchableOpacity
            activeOpacity={0.85}
            disabled={loading}
            onPress={otpSent ? handleVerify : handleSendOtp}
            style={[styles.primaryBtn, loading && { opacity: 0.65 }]}
          >
            {loading ? (
              <ActivityIndicator color={COLORS.white} />
            ) : (
              <>
                <Text style={styles.primaryBtnText}>
                  {otpSent ? "Verify & Choose Workspace" : "Send OTP"}
                </Text>
                <Ionicons name="arrow-forward" size={18} color={COLORS.white} />
              </>
            )}
          </TouchableOpacity>

          {/* Optional Server URL toggle for physical phones/tablets on LAN */}
          <TouchableOpacity
            onPress={() => setShowServerConfig((v) => !v)}
            style={styles.serverToggle}
          >
            <Ionicons name="server-outline" size={14} color={COLORS.slate500} />
            <Text style={styles.serverToggleText}>
              Backend URL: {apiBaseUrl} (tap to edit for LAN device)
            </Text>
          </TouchableOpacity>

          {showServerConfig && (
            <View style={styles.serverBox}>
              <Text style={styles.serverHint}>
                On a physical phone or tablet via Expo Go, enter your PC&apos;s LAN IP (e.g.
                http://192.168.1.25:8000):
              </Text>
              <TextInput
                value={apiBaseUrl}
                onChangeText={onChangeApiBaseUrl}
                autoCapitalize="none"
                autoCorrect={false}
                placeholder="http://192.168.x.x:8000"
                style={styles.input}
              />
            </View>
          )}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.surface },
  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
    padding: 16,
  },
  scrollContentTablet: {
    paddingHorizontal: 40,
    paddingVertical: 36,
  },
  card: {
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    backgroundColor: COLORS.white,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    padding: 22,
    shadowColor: COLORS.slate900,
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  cardTablet: {
    padding: 32,
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 22,
  },
  brandLeft: { flexDirection: "row", alignItems: "center", gap: 10 },
  logoBox: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: COLORS.primary,
    alignItems: "center",
    justifyContent: "center",
  },
  brandTitle: { fontSize: 20, fontWeight: "800", color: COLORS.slate900 },
  brandSub: { fontSize: 11, fontWeight: "600", color: COLORS.slate500 },
  mvpPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.emeraldSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  mvpPillText: { fontSize: 11, fontWeight: "700", color: COLORS.primary },
  heading: { fontSize: 24, fontWeight: "800", color: COLORS.slate900, marginBottom: 6 },
  subtitle: { fontSize: 13, color: COLORS.slate600, lineHeight: 19, marginBottom: 20 },
  errorBox: {
    backgroundColor: COLORS.redSoft,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
  },
  errorText: { fontSize: 12, fontWeight: "600", color: COLORS.redText },
  label: {
    fontSize: 11,
    fontWeight: "800",
    color: COLORS.slate600,
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  input: {
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontWeight: "600",
    color: COLORS.slate900,
    marginBottom: 14,
  },
  phoneInputWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: COLORS.surfaceSubtle,
    borderWidth: 1,
    borderColor: COLORS.slate200,
    borderRadius: 16,
    paddingHorizontal: 14,
    marginBottom: 16,
  },
  phoneInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "700",
    color: COLORS.slate900,
  },
  otpBox: {
    backgroundColor: COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    borderRadius: 18,
    padding: 14,
    marginBottom: 16,
  },
  otpHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  otpSentRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  otpSentText: { fontSize: 12, fontWeight: "700", color: COLORS.forest },
  otpHint: { fontSize: 11, fontWeight: "700", color: COLORS.primary },
  otpInput: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    borderRadius: 12,
    paddingVertical: 10,
    fontSize: 20,
    fontWeight: "800",
    letterSpacing: 8,
    textAlign: "center",
    color: COLORS.slate900,
  },
  primaryBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 999,
    paddingVertical: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 4,
  },
  primaryBtnText: { fontSize: 15, fontWeight: "800", color: COLORS.white },
  serverToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.slate100,
  },
  serverToggleText: { fontSize: 11, color: COLORS.slate500, fontWeight: "600" },
  serverBox: { marginTop: 10 },
  serverHint: { fontSize: 11, color: COLORS.slate600, marginBottom: 8, lineHeight: 16 },
});
