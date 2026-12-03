import { useState } from "react";
import { ArrowLeft, Building2, CheckCircle2, MapPin, ShieldCheck, Store } from "lucide-react";
import { api } from "../../api/client";
import type { StoreSummary } from "../../types";

interface StoreVerificationGateProps {
  token: string;
  phone: string;
  dummyStores: StoreSummary[];
  onVerified: (store: StoreSummary) => void;
  onBack: () => void;
}

export function StoreVerificationGate({
  token,
  phone,
  dummyStores,
  onVerified,
  onBack,
}: StoreVerificationGateProps) {
  const [storeName, setStoreName] = useState("");
  const [address, setAddress] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmedBanner, setConfirmedBanner] = useState<string | null>(null);

  const handleSelectDummy = async (store: StoreSummary) => {
    setError(null);
    setBusyId(store.id);
    try {
      const res = await api.verifyStoreAddress({ store_id: store.id }, token);
      setConfirmedBanner(res.head_office_message);
      setTimeout(() => onVerified(res.store), 350);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitNewAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusyId("custom");
    try {
      const res = await api.verifyStoreAddress({ store_name: storeName, address }, token);
      setConfirmedBanner(res.head_office_message);
      setTimeout(() => onVerified(res.store), 450);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify address");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8FF] px-4 py-6 sm:py-10">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Role Picker
          </button>
          <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-bold text-[#064E3B]">
            Phone Verified: {phone} ✓
          </span>
        </div>

        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
                Store Address Validation
              </h1>
              <p className="text-xs text-slate-500">
                Kirana-Mart Head Office issues a verifiable Store Number &amp; Store ID
              </p>
            </div>
          </div>

          {error && (
            <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-xs font-semibold text-red-700">
              {error}
            </div>
          )}

          {confirmedBanner && (
            <div className="mb-4 rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-bold text-[#064E3B] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#0C831F]" />
              {confirmedBanner}
            </div>
          )}

          {/* Dummy Selectable Verified Stores */}
          <div className="mb-6">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3">
              MVP Quick-Select: Head-Office Verified Stores
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              {dummyStores.map((store) => (
                <button
                  key={store.id}
                  onClick={() => handleSelectDummy(store)}
                  disabled={busyId !== null}
                  className="text-left rounded-2xl border border-slate-200 hover:border-[#0C831F] bg-[#F8FAFC] hover:bg-emerald-50/40 overflow-hidden transition cursor-pointer"
                >
                  <img
                    src={store.image_url || "/stores/store_sharma.png"}
                    alt={store.name}
                    className="w-full h-28 object-cover border-b border-slate-200"
                  />
                  <div className="p-3.5">
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <span className="font-display font-bold text-sm text-slate-900">
                        {store.name}
                      </span>
                      <ShieldCheck className="w-4 h-4 text-[#0C831F] shrink-0" />
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-1 mb-2.5">{store.address}</p>
                    <div className="flex flex-wrap gap-1.5">
                      <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                        ID: {store.verifiable_store_id}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-[10px] font-bold text-[#064E3B]">
                        No: {store.verifiable_store_number}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Or Validate New Store Address */}
          <div className="pt-5 border-t border-slate-200">
            <div className="text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-3">
              Or Submit New Address to Head Office (Dummy Flow)
            </div>
            <form onSubmit={handleSubmitNewAddress} className="space-y-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Kirana Store Name
                  </label>
                  <div className="relative">
                    <Store className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={storeName}
                      onChange={(e) => setStoreName(e.target.value)}
                      placeholder="e.g. Patel General Mart"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 py-2.5 text-sm focus:border-[#0C831F] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Physical Store Address
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="14th Cross, Indiranagar, Bengaluru"
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 pl-10 pr-3 py-2.5 text-sm focus:border-[#0C831F] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={busyId !== null}
                className="w-full sm:w-auto rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-display font-bold text-xs px-6 py-3 transition cursor-pointer"
              >
                {busyId === "custom"
                  ? "Requesting Head Office Approval..."
                  : "Validate Address & Generate Store ID →"}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
