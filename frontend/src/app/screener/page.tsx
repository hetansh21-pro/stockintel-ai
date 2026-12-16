"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bookmark, Filter, RotateCcw, Trash2 } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatCr, formatINR } from "@/lib/api";
import { pick4, pickBi } from "@/lib/i18n";
import { CompanyLogo } from "@/components/CompanyLogo";

const DEFAULT_FILTERS: Record<string, string> = {
  min_market_cap: "",
  max_pe: "",
  max_pb: "",
  min_roe: "",
  min_roce: "",
  min_sales_growth: "",
  min_profit_growth: "",
  max_de: "",
  min_opm: "",
  min_div_yield: "",
  min_promoter: "",
  max_pledge: "",
  min_fcf: "",
  min_score: "",
  industry: "",
};

export default function ScreenerPage() {
  const { lang, tryLive, token, setAuthModalOpen, openStockTab } = useApp();
  const [filters, setFilters] = useState<Record<string, string>>(DEFAULT_FILTERS);
  const [results, setResults] = useState<any[]>([]);
  const [presets, setPresets] = useState<any[]>([]);
  const [savedScreens, setSavedScreens] = useState<any[]>([]);
  const [saveName, setSaveName] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasRunFilter, setHasRunFilter] = useState(false);

  const runFilter = async (custom?: Record<string, any>) => {
    setLoading(true);
    setHasRunFilter(true);
    const active = custom || filters;
    const cleaned: Record<string, any> = {};
    Object.entries(active).forEach(([k, v]) => {
      if (v !== "" && v !== null && v !== undefined) {
        cleaned[k] = k === "industry" ? v : Number(v);
      }
    });
    try {
      const res = await apiFetch<{ results: any[] }>(`/api/screener/filter?try_live=${tryLive}`, {
        method: "POST",
        body: JSON.stringify(cleaned),
      });
      setResults(res.results || []);
    } finally {
      setLoading(false);
    }
  };

  const loadSaved = () => {
    if (!token) {
      setSavedScreens([]);
      return;
    }
    apiFetch<any[]>("/api/screener/saved", {}, token).then(setSavedScreens).catch(() => {});
  };

  useEffect(() => {
    apiFetch<{ presets: any[] }>("/api/screener/presets").then((d) => setPresets(d.presets || []));
  }, [tryLive]);

  useEffect(() => {
    loadSaved();
  }, [token]);

  const applyPreset = (presetFilters: Record<string, any>) => {
    const next = { ...DEFAULT_FILTERS };
    Object.entries(presetFilters).forEach(([k, v]) => {
      next[k] = String(v);
    });
    setFilters(next);
    runFilter(next);
  };

  const handleSaveScreen = async () => {
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    if (!saveName.trim()) return;
    await apiFetch("/api/screener/saved", {
      method: "POST",
      body: JSON.stringify({ name: saveName.trim(), filters }),
    }, token);
    setSaveName("");
    loadSaved();
  };

  const handleDeleteSaved = async (id: number) => {
    if (!token) return;
    await apiFetch(`/api/screener/saved/${id}`, { method: "DELETE" }, token);
    loadSaved();
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border p-5 space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-semibold flex items-center gap-2">
              <Filter className="w-4 h-4" />
              <span>{pick4(lang, "Stock Screener", "Stock Screener", "स्टॉक स्क्रीनर (फ़िल्टर)", "સ્ટોક સ્ક્રીનર (ફિલ્ટર)")}</span>
            </h1>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "Filter NSE/BSE companies across fundamental, valuation, governance & cash-flow criteria. Pick a preset or enter custom limits to find strong companies.",
                "ROCE, ROE, P/E, Karz, Free Cash Flow aur Fundamental Score se filter karein — aur mazboot companies dhoondhein.",
                "ROCE, ROE, P/E, कर्ज, फ्री कैश फ्लो और फंडामेंटल स्कोर के आधार पर मजबूत कंपनियां खोजें।",
                "ROCE, ROE, P/E, દેવું, ફ્રી કેશ ફ્લો અને ફંડામેન્ટલ સ્કોરના આધારે મજબૂત કંપનીઓ શોધો."
              )}
            </p>
          </div>
          <button
            onClick={() => {
              setFilters(DEFAULT_FILTERS);
              runFilter(DEFAULT_FILTERS);
            }}
            className="flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs transition"
            style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
          >
            <RotateCcw className="w-3.5 h-3.5" /> Reset
          </button>
        </div>

        <div>
          <div className="text-xs font-semibold mb-2" style={{ color: "var(--text-muted)" }}>Ready-Made Screens</div>
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => (
              <button
                key={p.id}
                onClick={() => applyPreset(p.filters)}
                className="px-3 py-1.5 rounded-lg border text-xs font-medium transition hover:opacity-85"
                style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
              >
                {pickBi(lang, p.name)}
              </button>
            ))}
          </div>
        </div>

        {savedScreens.length > 0 && (
          <div>
            <div className="text-[11px] font-medium mb-1.5 text-emerald-400">Saved Screens</div>
            <div className="flex flex-wrap gap-2">
              {savedScreens.map((sc) => (
                <div key={sc.id} className="flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs" style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}>
                  <button onClick={() => applyPreset(sc.filters)} className="font-medium hover:underline">{sc.name}</button>
                  <button onClick={() => handleDeleteSaved(sc.id)} className="text-rose-400 ml-1"><Trash2 className="w-3 h-3" /></button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3">
          {[
            ["min_market_cap", "Min Market Cap (Cr)"],
            ["max_pe", "Max P/E"],
            ["max_pb", "Max P/B"],
            ["min_roe", "Min ROE (%)"],
            ["min_roce", "Min ROCE (%)"],
            ["min_sales_growth", "Min 5Y Sales CAGR (%)"],
            ["min_profit_growth", "Min 5Y Profit CAGR (%)"],
            ["max_de", "Max Debt/Equity (x)"],
            ["min_opm", "Min Operating Margin (%)"],
            ["min_div_yield", "Min Div Yield (%)"],
            ["min_promoter", "Min Promoter Hold (%)"],
            ["max_pledge", "Max Pledge (%)"],
            ["min_fcf", "Min Latest FCF (Cr)"],
            ["min_score", "Min Fund. Score"],
            ["industry", "Industry Keyword"],
          ].map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs mb-1 font-medium" style={{ color: "var(--text-muted)" }}>{label}</label>
              <input
                type={key === "industry" ? "text" : "number"}
                step="any"
                value={filters[key]}
                onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}
                className="w-full rounded-lg border px-2.5 py-1.5 text-xs bg-transparent tabular-nums"
                style={{ borderColor: "var(--border-strong)" }}
                placeholder="Any"
              />
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t" style={{ borderColor: "var(--border-subtle)" }}>
          <button
            onClick={() => runFilter()}
            disabled={loading}
            className="px-4 py-2 rounded-lg text-xs font-medium"
            style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
          >
            {loading ? "..." : pick4(lang, "Apply Filters", "Apply Filters", "फ़िल्टर लागू करें", "ફિલ્ટર લાગુ કરો")}
          </button>

          <div className="flex items-center gap-2">
            <input
              value={saveName}
              onChange={(e) => setSaveName(e.target.value)}
              placeholder={pick4(lang, "Screen name...", "Screen naam...", "स्क्रीन का नाम...", "સ્ક્રીનનું નામ...")}
              className="rounded-lg border px-3 py-1.5 text-xs bg-transparent"
              style={{ borderColor: "var(--border-strong)" }}
            />
            <button
              onClick={handleSaveScreen}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border text-xs font-medium"
              style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Save</span>
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border p-5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        {!hasRunFilter ? (
          <div className="py-10 text-center space-y-2">
            <Filter className="w-7 h-7 mx-auto opacity-50" />
            <div className="text-base font-bold">
              {pick4(
                lang,
                "Select a Ready-Made Screen or Apply Filters",
                "Screen chalane ke liye Ready-Made Screen ya Filters chunein",
                "लिस्ट देखने के लिए तैयार स्क्रीन चुनें या फ़िल्टर लागू करें",
                "યાદી જોવા માટે તૈયાર સ્ક્રીન પસંદ કરો અથવા ફિલ્ટર લગાવો"
              )}
            </div>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "Choose any ready-made screen preset above or enter custom ratios and click Apply Filters.",
                "Upar diye presets mein se select karein ya custom ratios daalkar Apply Filters dabayein.",
                "ऊपर दिए गए किसी तैयार स्क्रीन पर क्लिक करें या अपने अनुपात भरकर फ़िल्टर लागू करें।",
                "ઉપર આપેલા તૈયાર સ્ક્રીન પસંદ કરો અથવા તમારા રેશિયો નાખીને ફિલ્ટર લાગુ કરો."
              )}
            </p>
          </div>
        ) : (
          <>
            <div className="text-sm font-semibold mb-3" style={{ color: "var(--text-secondary)" }}>
              {results.length} {pick4(lang, "Matching Companies", "Companies Mili", "कंपनियां मिलीं", "કંપનીઓ મળી")}
            </div>
            <div className="overflow-x-auto border rounded-md" style={{ borderColor: "var(--border-subtle)" }}>
              <table className="w-full text-xs sm:text-sm font-mono-num border-collapse">
                <thead>
                  <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                    <th
                      className="sticky left-0 z-10 py-2.5 px-3 font-semibold whitespace-nowrap border-r font-sans min-w-[165px]"
                      style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
                    >
                      Company
                    </th>
                    <th className="py-2.5 px-3 font-medium whitespace-nowrap font-sans">Industry</th>
                    <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Price</th>
                    <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">MCap</th>
                    <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">P/E</th>
                    <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">ROE %</th>
                    <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">ROCE %</th>
                    <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">D/E</th>
                    <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">5Y Profit %</th>
                    <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {results.map((s) => (
                    <tr key={s.symbol} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                      <td
                        className="sticky left-0 z-10 py-2.5 px-3 font-medium border-r font-sans whitespace-nowrap"
                        style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
                      >
                        <Link href={`/stocks/${s.symbol}`} onClick={() => openStockTab(s.symbol, s.short_name)} className="inline-flex items-center gap-2 hover:underline">
                          <CompanyLogo symbol={s.symbol} website={s.website} initials={s.logo_initials} size="sm" />
                          <span className="truncate max-w-[115px]">{s.short_name}</span>
                          <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>({s.symbol})</span>
                        </Link>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap font-sans" style={{ color: "var(--text-secondary)" }}>{s.industry}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">{formatINR(s.current_price)}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">{formatCr(s.market_cap_cr)}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">{s.pe_ratio !== null && s.pe_ratio !== undefined ? `${s.pe_ratio}x` : "N/A"}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">{s.roe_pct !== null && s.roe_pct !== undefined ? `${s.roe_pct}%` : "N/A"}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">{s.roce_pct !== null && s.roce_pct !== undefined ? `${s.roce_pct}%` : "N/A"}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">{s.debt_to_equity !== null && s.debt_to_equity !== undefined ? `${s.debt_to_equity}x` : "N/A"}</td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">{s.profit_growth_5y !== null && s.profit_growth_5y !== undefined ? `${s.profit_growth_5y}%` : "N/A"}</td>
                      <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">{s.fundamental_score}/100</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
