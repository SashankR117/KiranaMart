import { useState } from "react";
import { LoginScreen } from "./components/LoginScreen";
import { RoleSelector } from "./components/RoleSelector";
import { CustomerView } from "./components/customer/CustomerView";
import { StoreVerificationGate } from "./components/seller/StoreVerificationGate";
import { SellerWorkspace } from "./components/seller/SellerWorkspace";
import type { AuthVerifyResponse, RoleMode, StoreSummary } from "./types";

export function App() {
  const [auth, setAuth] = useState<AuthVerifyResponse | null>(null);
  const [mode, setMode] = useState<RoleMode>("role-picker");
  const [verifiedStore, setVerifiedStore] = useState<StoreSummary | null>(null);

  if (!auth) {
    return (
      <LoginScreen
        onSuccess={(data) => {
          setAuth(data);
          setMode("role-picker");
        }}
      />
    );
  }

  if (mode === "role-picker") {
    return (
      <RoleSelector
        user={auth.user}
        onSelectCustomer={() => setMode("customer")}
        onSelectSeller={() => setMode(verifiedStore ? "seller" : "seller-verify")}
        onLogout={() => {
          setAuth(null);
          setVerifiedStore(null);
          setMode("role-picker");
        }}
      />
    );
  }

  if (mode === "customer") {
    return (
      <CustomerView
        token={auth.access_token}
        onSwitchRole={() => setMode("role-picker")}
      />
    );
  }

  if (mode === "seller-verify" || !verifiedStore) {
    return (
      <StoreVerificationGate
        token={auth.access_token}
        phone={auth.user.phone}
        dummyStores={auth.dummy_verified_stores}
        onBack={() => setMode("role-picker")}
        onVerified={(store) => {
          setVerifiedStore(store);
          setMode("seller");
        }}
      />
    );
  }

  return (
    <SellerWorkspace
      token={auth.access_token}
      store={verifiedStore}
      onSwitchRole={() => setMode("role-picker")}
      onChangeStore={() => setMode("seller-verify")}
    />
  );
}

export default App;
