"use client";

import React, { useState } from "react";
import { Lock, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { pick4 } from "@/lib/i18n";

export function AuthModal() {
  const { authModalOpen, setAuthModalOpen, login, register, demoLogin, lang } = useApp();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  if (!authModalOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register(email, fullName, password);
      }
    } catch (err: any) {
      setError(err?.message || "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError("");
    setLoading(true);
    try {
      await demoLogin();
    } catch (err: any) {
      setError(err?.message || "Demo login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div
        className="w-full max-w-md rounded-2xl border p-6 shadow-2xl"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4" style={{ color: "var(--text-secondary)" }} />
            <h2 className="text-base font-semibold">
              {mode === "login"
                ? pick4(lang, "Sign in", "Account Login Karein", "खाते में लॉगिन करें", "એકાઉન્ટમાં લોગિન કરો")
                : pick4(lang, "Create account", "Naya Account Banayein", "नया खाता बनाएं", "નવું એકાઉન્ટ બનાવો")}
            </h2>
          </div>
          <button
            onClick={() => setAuthModalOpen(false)}
            className="p-1.5 rounded-lg transition hover:opacity-80"
            style={{ background: "var(--bg-elevated)" }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs mb-4 leading-relaxed" style={{ color: "var(--text-muted)" }}>
          {pick4(
            lang,
            "Your portfolio, watchlist alerts, and saved screens remain private to your account.",
            "Aapka personal portfolio, watchlist aur saved screens private session mein rehte hain.",
            "आपका पोर्टफोलियो, वॉचलिस्ट अलर्ट और सेव स्क्रीन आपके खाते में निजी रहते हैं।",
            "તમારું પોર્ટફોલિયો, વોચલિસ્ટ એલર્ટ અને સેવ કરેલી સ્ક્રીન તમારા ખાતામાં ખાનગી રહે છે."
          )}
        </p>

        {error && (
          <div className="mb-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === "register" && (
            <div>
              <label className="block text-xs mb-1" style={{ color: "var(--text-secondary)" }}>
                {pick4(lang, "Full Name", "Poora Naam", "पूरा नाम", "પૂરું નામ")}
              </label>
              <input
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent focus:outline-none"
                style={{ borderColor: "var(--border-strong)" }}
                placeholder="Aarav Sharma"
              />
            </div>
          )}
          <div>
            <label className="block text-xs mb-1" style={{ color: "var(--text-secondary)" }}>Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent focus:outline-none"
              style={{ borderColor: "var(--border-strong)" }}
              placeholder="you@example.com"
            />
          </div>
          <div>
            <label className="block text-xs mb-1" style={{ color: "var(--text-secondary)" }}>Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent focus:outline-none"
              style={{ borderColor: "var(--border-strong)" }}
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg font-medium py-2 text-sm transition"
            style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
          >
            {loading ? "..." : mode === "login" ? "Sign In" : "Create Account"}
          </button>
        </form>

        <div className="my-4 flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
          <div className="h-px flex-1" style={{ background: "var(--border-subtle)" }} />
          <span>OR</span>
          <div className="h-px flex-1" style={{ background: "var(--border-subtle)" }} />
        </div>

        <button
          onClick={handleDemo}
          disabled={loading}
          className="w-full rounded-lg border font-medium py-2 text-xs transition hover:opacity-90"
          style={{ background: "var(--bg-elevated)", borderColor: "var(--border-strong)", color: "var(--text-primary)" }}
        >
          {pick4(lang, "Continue with Demo Investor Account", "1-Click Demo Investor Account", "1-क्लिक डेमो अकाउंट से शुरू करें", "1-ક્લિક ડેમો એકાઉન્ટથી શરૂ કરો")}
        </button>

        <div className="mt-4 text-center text-xs" style={{ color: "var(--text-muted)" }}>
          {mode === "login" ? (
            <button onClick={() => setMode("register")} className="hover:underline" style={{ color: "var(--text-secondary)" }}>
              {pick4(lang, "New here? Create an account", "Naya account banana hai? Register karein", "नए हैं? नया खाता बनाएं", "નવા છો? નવું એકાઉન્ટ બનાવો")}
            </button>
          ) : (
            <button onClick={() => setMode("login")} className="hover:underline" style={{ color: "var(--text-secondary)" }}>
              {pick4(lang, "Already have an account? Sign in", "Pehle se account hai? Login karein", "पहले से खाता है? साइन इन करें", "પહેલાંથી એકાઉન્ટ છે? સાઇન ઇન કરો")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
