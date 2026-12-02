import { useState } from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { getDefaultApiBaseUrl } from "./src/api/client";
import { CustomerScreen } from "./src/screens/CustomerScreen";
import { LoginScreen } from "./src/screens/LoginScreen";
import { RoleSelectorScreen } from "./src/screens/RoleSelectorScreen";
import { SellerScreen } from "./src/screens/SellerScreen";
import { StoreVerificationScreen } from "./src/screens/StoreVerificationScreen";
import { COLORS } from "./src/theme";
import type { AuthVerifyResponse, RoleMode, StoreSummary } from "./src/types";

export default function App() {
  const [apiBaseUrl, setApiBaseUrl] = useState(getDefaultApiBaseUrl);
  const [auth, setAuth] = useState<AuthVerifyResponse | null>(null);
  const [mode, setMode] = useState<RoleMode>("role-picker");
  const [verifiedStore, setVerifiedStore] = useState<StoreSummary | null>(null);

  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: COLORS.surface }}>
        <StatusBar style="dark" />
        {!auth ? (
          <LoginScreen
            apiBaseUrl={apiBaseUrl}
            onChangeApiBaseUrl={setApiBaseUrl}
            onSuccess={(data) => {
              setAuth(data);
              setMode("role-picker");
            }}
          />
        ) : mode === "role-picker" ? (
          <RoleSelectorScreen
            user={auth.user}
            onSelectCustomer={() => setMode("customer")}
            onSelectSeller={() => setMode(verifiedStore ? "seller" : "seller-verify")}
            onLogout={() => {
              setAuth(null);
              setVerifiedStore(null);
              setMode("role-picker");
            }}
          />
        ) : mode === "customer" ? (
          <CustomerScreen
            apiBaseUrl={apiBaseUrl}
            token={auth.access_token}
            onSwitchRole={() => setMode("role-picker")}
          />
        ) : mode === "seller-verify" || !verifiedStore ? (
          <StoreVerificationScreen
            apiBaseUrl={apiBaseUrl}
            token={auth.access_token}
            phone={auth.user.phone}
            dummyStores={auth.dummy_verified_stores}
            onBack={() => setMode("role-picker")}
            onVerified={(store) => {
              setVerifiedStore(store);
              setMode("seller");
            }}
          />
        ) : (
          <SellerScreen
            apiBaseUrl={apiBaseUrl}
            token={auth.access_token}
            store={verifiedStore}
            onSwitchRole={() => setMode("role-picker")}
            onChangeStore={() => setMode("seller-verify")}
          />
        )}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}
