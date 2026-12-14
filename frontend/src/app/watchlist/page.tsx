"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, Eye, Plus, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatCr, formatINR, formatPct } from "@/lib/api";
import { pick4, pickBi, tr } from "@/lib/i18n";
import { CompanyLogo } from "@/components/CompanyLogo";
import { StockSearchInput, StockSearchResult } from "@/components/StockSearchInput";

export default function WatchlistPage() {
  const { lang, token, user, setAuthModalOpen, demoLogin, openStockTab } = useApp();
  const [watchlist, setWatchlist] = useState<any>(null);
  const [alertsFeed, setAlertsFeed] = useState<any[]>([]);
  const [selectedStock, setSelectedStock] = useState<StockSearchResult | null>(null);
  const [targetPrice, setTargetPrice] = useState("");
  const [targetPe, setTargetPe] = useState("");
  const [minScore, setMinScore] = useState("70");
  const [maxDe, setMaxDe] = useState("0.8");
  const [error, setError] = useState("");

  const loadData = () => {
    if (!token) {
      setWatchlist(null);
      setAlertsFeed([]);
      return;
    }
    apiFetch("/api/watchlist", {}, token).then(setWatchlist).catch(() => {});
    apiFetch<{ items: any[] }>("/api/alerts", {}, token).then((d) => setAlertsFeed(d.items || [])).catch(() => {});
  };

  useEffect(() => {
    loadData();
  }, [token]);

  const addWatchlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    if (!selectedStock) {
      setError("Please search and select a stock to add.");
      return;
    }
    setError("");
    try {
      await apiFetch(
        "/api/watchlist",
        {
          method: "POST",
          body: JSON.stringify({
            symbol: selectedStock.symbol,
            exchange: selectedStock.exchange || "NSE",
            target_price_below: targetPrice ? Number(targetPrice) : null,
            target_pe_below: targetPe ? Number(targetPe) : null,
            min_fundamental_score: minScore ? Number(minScore) : null,
            max_debt_to_equity: maxDe ? Number(maxDe) : null,
            alert_on_quarterly_results: true,
          }),
        },
        token
      );
      setSelectedStock(null);
      setTargetPrice("");
      setTargetPe("");
      loadData();
    } catch (err: any) {
      setError(err?.message || "Failed to add stock to watchlist.");
    }
  };

  const removeItem = async (id: number) => {
    if (!token) return;
    await apiFetch(`/api/watchlist/${id}`, { method: "DELETE" }, token);
    loadData();
  };

  if (!user || !watchlist) {
    return (
      <div className="rounded-xl border p-8 text-center space-y-4 max-w-md mx-auto" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <Eye className="w-8 h-8 mx-auto" style={{ color: "var(--text-secondary)" }} />
        <h1 className="text-lg font-bold">Watchlist &amp; Alerts</h1>
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
          {pick4(
            lang,
            "Sign in to manage saved stocks and configure price, P/E, debt, and score alerts.",
            "Price, valuation, debt aur score alerts set karne ke liye Sign In karein.",
            "कीमत, P/E, कर्ज और स्कोर अलर्ट सेट करने के लिए साइन इन करें या डेमो खाता खोलें।",
            "ભાવ, P/E, દેવું અને સ્કોર એલર્ટ સેટ કરવા માટે સાઇન ઇન કરો અથવા ડેમો એકાઉન્ટ ખોલો."
          )}
        </p>
        <div className="flex justify-center gap-2.5">
          <button
            onClick={() => setAuthModalOpen(true)}
            className="px-4 py-2 rounded-lg text-sm font-semibold"
            style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
          >
            {tr(lang, "signIn")}
          </button>
          <button
            onClick={() => demoLogin()}
            className="px-4 py-2 rounded-lg border text-sm font-semibold"
            style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
          >
            {tr(lang, "demoLogin")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <form onSubmit={addWatchlist} className="rounded-xl border p-5 space-y-3.5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <h1 className="text-base font-bold flex items-center gap-2">
          <Plus className="w-4 h-4 text-indigo-600" />
          <span>{pick4(lang, "Add Stock & Alert Thresholds", "Watchlist & Alert Rule", "वॉचलिस्ट और अलर्ट नियम जोड़ें", "વોચલિસ્ટ અને એલર્ટ નિયમ ઉમેરો")}</span>
        </h1>
        {error && <div className="text-xs text-rose-500">{error}</div>}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
              Stock (Search Any NSE/BSE)
            </label>
            <StockSearchInput
              compact
              onSelect={(s) => setSelectedStock(s)}
              valueLabel={selectedStock ? `${selectedStock.symbol} — ${selectedStock.short_name || selectedStock.company_name}` : undefined}
              onClear={() => setSelectedStock(null)}
              placeholder="Search stock (e.g. TCS, VEDL, SBIN)..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>Alert Price &le; (INR)</label>
            <input type="number" value={targetPrice} onChange={(e) => setTargetPrice(e.target.value)} placeholder="Optional" className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent" style={{ borderColor: "var(--border-strong)" }} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>Alert P/E &le;</label>
            <input type="number" value={targetPe} onChange={(e) => setTargetPe(e.target.value)} placeholder="Optional" className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent" style={{ borderColor: "var(--border-strong)" }} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>Min Score Alert</label>
            <input type="number" value={minScore} onChange={(e) => setMinScore(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent" style={{ borderColor: "var(--border-strong)" }} />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>Max D/E Alert</label>
            <input type="number" step="0.1" value={maxDe} onChange={(e) => setMaxDe(e.target.value)} className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent" style={{ borderColor: "var(--border-strong)" }} />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              disabled={!selectedStock}
              className="w-full py-2 rounded-lg text-sm font-semibold disabled:opacity-50"
              style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
            >
              Add &amp; Save Rule
            </button>
          </div>
        </div>
      </form>

      {(watchlist.triggered_alerts?.length > 0 || alertsFeed.length > 0) && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-amber-500 flex items-center gap-2">
            <Bell className="w-4 h-4" />
            <span>Active Alerts</span>
          </h2>
          {watchlist.triggered_alerts.map((ta: any) => (
            <div key={ta.symbol} className="text-sm">
              <strong>{ta.symbol}:</strong> {ta.alerts.join(" · ")}
            </div>
          ))}
          {alertsFeed.map((af) => (
            <div key={af.id} className="text-sm border-t pt-2" style={{ borderColor: "var(--border-subtle)" }}>
              <span className="font-semibold text-amber-500">[{af.severity}] {af.symbol}:</span> {pickBi(lang, af.title)} —{" "}
              <span style={{ color: "var(--text-secondary)" }}>{pickBi(lang, af.detail)}</span>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border p-5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                <th className="py-2.5 pr-3 font-semibold">Company</th>
                <th className="py-2.5 px-2 text-right font-semibold">Price</th>
                <th className="py-2.5 px-2 text-right font-semibold">P/E</th>
                <th className="py-2.5 px-2 text-right font-semibold">MCap</th>
                <th className="py-2.5 px-2 text-right font-semibold">Score</th>
                <th className="py-2.5 px-2 font-semibold">Valuation</th>
                <th className="py-2.5 px-2 font-semibold">Latest Quarter</th>
                <th className="py-2.5 px-2 font-semibold">Triggered Alerts</th>
                <th className="py-2.5 pl-2 text-right font-semibold">Remove</th>
              </tr>
            </thead>
            <tbody>
              {watchlist.items.map((w: any) => (
                <tr key={w.id} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                  <td className="py-3 pr-3 font-semibold">
                    <Link href={`/stocks/${w.symbol}`} onClick={() => openStockTab(w.symbol, w.short_name)} className="flex items-center gap-2.5 hover:underline">
                      <CompanyLogo symbol={w.symbol} website={w.website} initials={w.logo_initials} size="sm" />
                      <span>{w.short_name} ({w.symbol})</span>
                    </Link>
                  </td>
                  <td className="py-3 px-2 text-right">
                    {formatINR(w.current_price)}{" "}
                    <span className={w.daily_change_pct >= 0 ? "text-emerald-600" : "text-rose-600"}>
                      ({formatPct(w.daily_change_pct)})
                    </span>
                  </td>
                  <td className="py-3 px-2 text-right">{w.pe_ratio !== null && w.pe_ratio !== undefined ? `${w.pe_ratio}x` : "N/A"}</td>
                  <td className="py-3 px-2 text-right">{formatCr(w.market_cap_cr)}</td>
                  <td className="py-3 px-2 text-right font-bold">{w.fundamental_score}/100</td>
                  <td className="py-3 px-2" style={{ color: "var(--text-secondary)" }}>{w.valuation_status}</td>
                  <td className="py-3 px-2">{w.latest_quarter}</td>
                  <td className="py-3 px-2 text-amber-500">{w.triggered_alerts?.join(", ") || "—"}</td>
                  <td className="py-3 pl-2 text-right">
                    <button onClick={() => removeItem(w.id)} className="text-rose-500 hover:opacity-80 p-1">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
