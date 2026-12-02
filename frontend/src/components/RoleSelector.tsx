import { ArrowRight, CheckCircle2, Lock, ShoppingBasket, Store, Zap } from "lucide-react";
import type { UserProfile } from "../types";

interface RoleSelectorProps {
  user: UserProfile;
  onSelectCustomer: () => void;
  onSelectSeller: () => void;
  onLogout: () => void;
}

export function RoleSelector({
  user,
  onSelectCustomer,
  onSelectSeller,
  onLogout,
}: RoleSelectorProps) {
  return (
    <div className="min-h-screen bg-[#FAF8FF] flex flex-col items-center px-4 py-6 sm:py-10">
      <div className="w-full max-w-xl">
        {/* Top Navbar */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-xl bg-[#0C831F] text-white flex items-center justify-center font-bold">
              <Store className="w-5 h-5" />
            </div>
            <span className="font-display font-extrabold text-lg text-slate-900">
              Kirana<span className="text-[#F59E0B]">Mart</span>
            </span>
          </div>
          <button
            onClick={onLogout}
            className="text-xs font-semibold text-slate-500 hover:text-slate-900 underline cursor-pointer"
          >
            Change Phone
          </button>
        </div>

        {/* Verified Pill */}
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-xs font-semibold text-[#064E3B] mb-4">
          <CheckCircle2 className="w-4 h-4 text-[#0C831F]" />
          <span>Phone Verified: {user.phone}</span>
        </div>

        <div className="mb-6">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-600 mb-1">
            ● Dual Workspace Switcher
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 leading-tight">
            How would you like to continue?
          </h1>
          <p className="text-sm text-slate-600 mt-1.5">
            Select your active mode below. You can switch between Customer and Seller anytime.
          </p>
        </div>

        {/* Role Cards */}
        <div className="space-y-4">
          {/* Customer Card */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm hover:border-[#0C831F]/50 transition">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-[#0C831F] flex items-center justify-center">
                  <ShoppingBasket className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Shop as Customer (User)
                  </h2>
                  <p className="text-xs text-slate-500 font-medium">
                    Blinkit &amp; Zepto style quick-commerce storefront
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-100 text-[#0C831F] text-[11px] font-bold">
                Instant
              </span>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              Browse categorized inventory aggregated from nearby kirana stores across a selectable{" "}
              <span className="font-semibold text-slate-900">3–15 km radius</span>, see live
              delivery ETA reshuffling, and search with instant live socket updates.
            </p>

            <div className="flex flex-wrap gap-2 mb-5">
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 text-slate-700">
                <Zap className="w-3.5 h-3.5 text-amber-500" /> Dynamic Radius &amp; ETA
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 text-slate-700">
                Live Aggregated Catalog
              </span>
            </div>

            <button
              onClick={onSelectCustomer}
              className="w-full rounded-full bg-[#0C831F] hover:bg-[#096A19] text-white font-display font-bold text-sm py-3.5 px-5 flex items-center justify-center gap-2 shadow-[0_6px_14px_-2px_rgba(12,131,31,0.25)] transition cursor-pointer"
            >
              Enter Customer Storefront
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          {/* Seller Card */}
          <div className="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm hover:border-amber-400/70 transition">
            <div className="flex items-start justify-between gap-3 mb-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Store className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Manage as Seller
                  </h2>
                  <p className="text-xs text-slate-500 font-medium">
                    3-Tab Merchant Console · Head-Office Verified
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">
                <Lock className="w-3 h-3" /> HO Verification
              </span>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed mb-4">
              Validate your store address with Kirana-Mart Head Office to obtain your verifiable
              Store Number &amp; Store ID, then manage{" "}
              <span className="font-semibold text-slate-900">
                Insights, 2-Column Inventory (+ private profit margins), and Live Orders
              </span>
              .
            </p>

            <div className="flex flex-wrap gap-2 mb-5">
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 text-slate-700">
                Private Profit Margins 🔒
              </span>
              <span className="text-xs font-semibold px-3 py-1 rounded-full bg-slate-100 text-slate-700">
                Auto-Syncs Customer Feed
              </span>
            </div>

            <button
              onClick={onSelectSeller}
              className="w-full rounded-full bg-slate-900 hover:bg-slate-800 text-white font-display font-bold text-sm py-3.5 px-5 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              Proceed to Store Verification
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
