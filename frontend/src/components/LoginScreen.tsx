import { useState } from "react";
import { ArrowRight, CheckCircle2, Phone, ShieldCheck, Sparkles, Store } from "lucide-react";
import { api } from "../api/client";
import type { AuthVerifyResponse } from "../types";

interface LoginScreenProps {
  onSuccess: (auth: AuthVerifyResponse) => void;
}

export function LoginScreen({ onSuccess }: LoginScreenProps) {
  const [phone, setPhone] = useState("+91 98765 43210");
  const [name, setName] = useState("Aarav Sharma");
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState("1234");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedPhone = phone.replace(/\s+/g, "");

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await api.sendOtp(normalizedPhone);
      setOtpSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP");
    } finally {
      setLoading(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await api.verifyOtp(normalizedPhone, otp, name);
      onSuccess(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF8FF] flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-lg p-6 sm:p-8">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#0C831F] text-white flex items-center justify-center shadow-sm">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <div className="font-display font-extrabold text-xl tracking-tight text-slate-900">
                Kirana<span className="text-[#F59E0B]">Mart</span>
              </div>
              <div className="text-[11px] font-medium text-slate-500">
                Hyperlocal Neighborhood Commerce
              </div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 text-[#0C831F] text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5" /> MVP
          </span>
        </div>

        <h1 className="font-display text-2xl font-extrabold text-slate-900 leading-tight mb-2">
          Verify your phone number
        </h1>
        <p className="text-sm text-slate-600 mb-6">
          Sign in once, then choose whether you want to shop as a{" "}
          <span className="font-semibold text-slate-900">Customer</span> or manage your store as a{" "}
          <span className="font-semibold text-slate-900">Seller</span>.
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={otpSent ? handleVerify : handleSendOtp} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
              Your Name
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-medium text-slate-900 focus:border-[#0C831F] focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-slate-600 mb-1.5">
              Mobile Number
            </label>
            <div className="relative">
              <Phone className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-slate-50 pl-10 pr-4 py-3 text-sm font-semibold text-slate-900 focus:border-[#0C831F] focus:bg-white focus:outline-none"
              />
            </div>
          </div>

          {otpSent && (
            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#064E3B] flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-[#0C831F]" /> OTP Sent to {phone}
                </span>
                <span className="text-emerald-700 font-semibold">Demo OTP: 1234</span>
              </div>
              <input
                type="text"
                required
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                maxLength={6}
                placeholder="Enter 4-digit OTP"
                className="w-full rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-center font-display text-lg font-bold tracking-[0.35em] text-slate-900 focus:border-[#0C831F] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[#0C831F] hover:bg-[#096A19] disabled:opacity-60 text-white font-display font-bold text-sm py-3.5 px-5 flex items-center justify-center gap-2 shadow-[0_6px_16px_-2px_rgba(12,131,31,0.3)] transition cursor-pointer"
          >
            {loading
              ? "Please wait..."
              : otpSent
              ? "Verify & Choose Workspace"
              : "Send OTP"}
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-center gap-2 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-[#0C831F]" />
          <span>Phone OTP Verified Session · Real-Time Socket Enabled</span>
        </div>
      </div>
    </div>
  );
}
