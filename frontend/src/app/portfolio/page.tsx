"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Briefcase, Plus, Trash2 } from "lucide-react";
import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatINR, formatPct } from "@/lib/api";
import { pick4, tr } from "@/lib/i18n";
import { CompanyLogo } from "@/components/CompanyLogo";
import { StockSearchInput, StockSearchResult } from "@/components/StockSearchInput";

const PIE_COLORS = ["#4f46e5", "#10b981", "#f59e0b", "#0ea5e9", "#8b5cf6", "#ec4899"];

export default function PortfolioPage() {
  const { lang, token, user, setAuthModalOpen, demoLogin, openStockTab } = useApp();
  const [data, setData] = useState<any>(null);
  const [selectedStock, setSelectedStock] = useState<StockSearchResult | null>(null);
  const [quantity, setQuantity] = useState("10");
  const [avgPrice, setAvgPrice] = useState("");
  const [buyDate, setBuyDate] = useState("2025-01-15");
  const [submitError, setSubmitError] = useState("");

  const loadPortfolio = () => {
    if (!token) {
      setData(null);
      return;
    }
    apiFetch("/api/portfolio", {}, token).then(setData).catch(() => {});
  };

  useEffect(() => {
    loadPortfolio();
  }, [token]);

  const handleSelectStock = (stock: StockSearchResult) => {
    setSelectedStock(stock);
    if (stock.current_price && !avgPrice) {
      setAvgPrice(String(Math.round(stock.current_price)));
    }
  };

  const addHolding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    if (!selectedStock) {
      setSubmitError("Please search and select a company first.");
      return;
    }
    setSubmitError("");
    try {
      await apiFetch(
        "/api/portfolio",
        {
          method: "POST",
          body: JSON.stringify({
            symbol: selectedStock.symbol,
            exchange: selectedStock.exchange || "NSE",
            quantity: Number(quantity),
            avg_buy_price: Number(avgPrice),
            buy_date: buyDate,
          }),
        },
        token
      );
      setSelectedStock(null);
      setAvgPrice("");
      loadPortfolio();
    } catch (err: any) {
      setSubmitError(err?.message || "Failed to add holding.");
    }
  };

  const removeHolding = async (id: number) => {
    if (!token) return;
    await apiFetch(`/api/portfolio/${id}`, { method: "DELETE" }, token);
    loadPortfolio();
  };

  if (!user || !data) {
    return (
      <div className="rounded-xl border p-8 text-center space-y-4 max-w-md mx-auto" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <Briefcase className="w-8 h-8 mx-auto" style={{ color: "var(--text-secondary)" }} />
        <h1 className="text-lg font-bold">Private Portfolio</h1>
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
          {pick4(
            lang,
            "Your holdings, buy prices, and P&L stay private per account. Sign in or load the Demo Investor account.",
            "Aapka portfolio data private session mein rehta hai. Shuru karne ke liye Sign In karein ya Demo Investor login use karein.",
            "आपकी होल्डिंग्स और मुनाफा आपके निजी खाते में सुरक्षित रहते हैं। देखने के लिए लॉगिन करें या डेमो अकाउंट खोलें।",
            "તમારું પોર્ટફોલિયો અને નફો-નુકસાન તમારા ખાતામાં ખાનગી રહે છે. જોવા માટે લોગિન કરો અથવા ડેમો એકાઉન્ટ ખોલો."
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
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 tabular-nums">
        <div className="rounded-xl border p-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Total Value</div>
          <div className="text-xl font-bold mt-1">{formatINR(data.summary.total_value, 0)}</div>
        </div>
        <div className="rounded-xl border p-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Invested</div>
          <div className="text-xl font-bold mt-1">{formatINR(data.summary.invested_amount, 0)}</div>
        </div>
        <div className="rounded-xl border p-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Overall P&amp;L</div>
          <div className={`text-xl font-bold mt-1 ${data.summary.total_profit_loss >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
            {formatINR(data.summary.total_profit_loss, 0)} ({formatPct(data.summary.total_return_pct)})
          </div>
        </div>
        <div className="rounded-xl border p-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Daily Change</div>
          <div className={`text-xl font-bold mt-1 ${data.summary.daily_change >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
            {formatINR(data.summary.daily_change, 0)} ({formatPct(data.summary.daily_change_pct)})
          </div>
        </div>
        <div className="rounded-xl border p-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Weighted Score</div>
          <div className="text-xl font-bold mt-1">{data.risk_summary.weighted_fundamental_score ?? "N/A"} / 100</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <form onSubmit={addHolding} className="rounded-xl border p-5 space-y-3.5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <h2 className="text-base font-bold flex items-center gap-2">
            <Plus className="w-4 h-4 text-indigo-600" />
            <span>{pick4(lang, "Add Holding", "Holding Add Karein", "नया शेयर जोड़ें", "નવો શેર ઉમેરો")}</span>
          </h2>
          {submitError && <div className="text-xs text-rose-500">{submitError}</div>}
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
              Stock (Search &amp; Add Any NSE/BSE)
            </label>
            <StockSearchInput
              compact
              onSelect={handleSelectStock}
              valueLabel={selectedStock ? `${selectedStock.symbol} — ${selectedStock.short_name || selectedStock.company_name}` : undefined}
              onClear={() => setSelectedStock(null)}
              placeholder="Search stock (e.g. TCS, VEDL, SBIN)..."
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>Quantity</label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--border-strong)" }}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>Buy Price (INR)</label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                placeholder="e.g. 3500"
                value={avgPrice}
                onChange={(e) => setAvgPrice(e.target.value)}
                className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent"
                style={{ borderColor: "var(--border-strong)" }}
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>Purchase Date</label>
            <input
              type="date"
              value={buyDate}
              onChange={(e) => setBuyDate(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent"
              style={{ borderColor: "var(--border-strong)" }}
            />
          </div>
          <button
            type="submit"
            disabled={!selectedStock}
            className="w-full py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50"
            style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
          >
            Add to Portfolio
          </button>
        </form>

        <div className="rounded-xl border p-5 lg:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider mb-2" style={{ color: "var(--text-secondary)" }}>Sector Allocation</h3>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={data.sector_allocation} dataKey="value" nameKey="sector" innerRadius={44} outerRadius={76}>
                    {data.sector_allocation.map((_: any, idx: number) => (
                      <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={{ backgroundColor: "var(--tooltip-bg)", borderColor: "var(--tooltip-border)", color: "var(--tooltip-fg)", borderRadius: 8, fontSize: 12 }} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>Risk &amp; Concentration</h3>
            <div className="p-3.5 rounded-lg space-y-2" style={{ background: "var(--bg-elevated)" }}>
              <div className="flex justify-between"><span>Largest Holding:</span><strong>{data.risk_summary.concentration_top_holding_pct}%</strong></div>
              <div className="flex justify-between"><span>High-Risk Exposure:</span><strong className={data.risk_summary.high_risk_exposure_pct > 20 ? "text-rose-500" : "text-emerald-600"}>{data.risk_summary.high_risk_exposure_pct}%</strong></div>
              <div className="flex justify-between"><span>Weighted Fund. Score:</span><strong>{data.risk_summary.weighted_fundamental_score}/100</strong></div>
            </div>
            <div>
              <div className="text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>Best Performers</div>
              {data.best_performers.map((b: any) => (
                <div key={b.id} className="flex justify-between py-0.5 tabular-nums text-sm">
                  <span className="font-medium">{b.symbol}</span>
                  <span className="text-emerald-600 font-semibold">{formatPct(b.return_pct)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border p-5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <h2 className="text-base font-bold mb-3">Holdings</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                <th className="py-2.5 pr-3 font-semibold">Stock</th>
                <th className="py-2.5 px-2 text-right font-semibold">Qty</th>
                <th className="py-2.5 px-2 text-right font-semibold">Avg Buy</th>
                <th className="py-2.5 px-2 text-right font-semibold">Current</th>
                <th className="py-2.5 px-2 text-right font-semibold">Value</th>
                <th className="py-2.5 px-2 text-right font-semibold">P&amp;L</th>
                <th className="py-2.5 px-2 text-right font-semibold">Score</th>
                <th className="py-2.5 px-2 font-semibold">Valuation</th>
                <th className="py-2.5 pl-2 text-right font-semibold">Remove</th>
              </tr>
            </thead>
            <tbody>
              {data.holdings.map((h: any) => (
                <tr key={h.id} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                  <td className="py-3 pr-3 font-semibold">
                    <Link href={`/stocks/${h.symbol}`} onClick={() => openStockTab(h.symbol)} className="flex items-center gap-2.5 hover:underline">
                      <CompanyLogo symbol={h.symbol} website={h.website} initials={h.logo_initials} size="sm" />
                      <div>
                        <div>{h.symbol}</div>
                        <div className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>{h.sector}</div>
                      </div>
                    </Link>
                  </td>
                  <td className="py-3 px-2 text-right">{h.quantity}</td>
                  <td className="py-3 px-2 text-right">{formatINR(h.avg_buy_price)}</td>
                  <td className="py-3 px-2 text-right">{formatINR(h.current_price)}</td>
                  <td className="py-3 px-2 text-right">{formatINR(h.current_value, 0)}</td>
                  <td className={`py-3 px-2 text-right font-semibold ${h.profit_loss >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                    {formatINR(h.profit_loss, 0)} ({formatPct(h.return_pct)})
                  </td>
                  <td className="py-3 px-2 text-right font-bold">{h.fundamental_score}/100</td>
                  <td className="py-3 px-2" style={{ color: "var(--text-secondary)" }}>{h.valuation_status}</td>
                  <td className="py-3 pl-2 text-right">
                    <button onClick={() => removeHolding(h.id)} className="text-rose-500 hover:opacity-80 p-1">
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
