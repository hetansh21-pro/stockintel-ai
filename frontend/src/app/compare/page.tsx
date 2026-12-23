"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Award, CheckCircle2, GitCompare, ShieldAlert, TrendingUp, X } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatCr, formatINR, formatPct } from "@/lib/api";
import { pick4, pickBi } from "@/lib/i18n";
import { CompanyLogo } from "@/components/CompanyLogo";
import { ScoreRing } from "@/components/ScoreRing";
import { StockSearchInput, StockSearchResult } from "@/components/StockSearchInput";

function stanceBadgeClass(stance: string): string {
  if (stance === "BUY CANDIDATE") return "bg-emerald-500/15 text-emerald-600 border-emerald-500/30";
  if (stance === "AVOID / HIGH RISK") return "bg-rose-500/15 text-rose-600 border-rose-500/30";
  if (stance === "WATCHLIST") return "bg-indigo-500/15 text-indigo-600 border-indigo-500/30";
  return "bg-amber-500/15 text-amber-600 border-amber-500/30";
}

function fmtNum(v: number | null | undefined, suffix = "", decimals = 1): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return `${Number(v).toLocaleString("en-IN", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}${suffix}`;
}

export default function ComparePage() {
  const { lang, tryLive, openStockTab } = useApp();
  const [selected, setSelected] = useState<{ symbol: string; shortName?: string; website?: string }[]>([]);
  const [comparison, setComparison] = useState<any>(null);
  const [loadingCompare, setLoadingCompare] = useState(false);
  const [loadingSectorPeers, setLoadingSectorPeers] = useState(false);
  const [compareError, setCompareError] = useState("");

  const COMPARE_STORAGE_KEY = "stockintel_compare_selected_v1";
  const [compareHydrated, setCompareHydrated] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const symsParam = params.get("symbols");
    if (symsParam) {
      const list = symsParam
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
        .slice(0, 5);
      if (list.length > 0) {
        setSelected(list.map((s) => ({ symbol: s, shortName: s })));
        setCompareHydrated(true);
        return;
      }
    }
    try {
      const raw = localStorage.getItem(COMPARE_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setSelected(parsed.slice(0, 5));
        }
      }
    } catch {}
    setCompareHydrated(true);
  }, []);

  useEffect(() => {
    if (!compareHydrated) return;
    try {
      localStorage.setItem(COMPARE_STORAGE_KEY, JSON.stringify(selected));
      if (typeof window !== "undefined") {
        const syms = selected.map((s) => s.symbol).join(",");
        const nextUrl = syms ? `/compare?symbols=${encodeURIComponent(syms)}` : "/compare";
        window.history.replaceState(null, "", nextUrl);
      }
    } catch {}
  }, [compareHydrated, selected]);

  useEffect(() => {
    if (selected.length >= 2) {
      setLoadingCompare(true);
      setCompareError("");
      const syms = selected.map((s) => s.symbol).join(",");
      apiFetch(`/api/compare?symbols=${encodeURIComponent(syms)}&try_live=${tryLive}`)
        .then((res) => setComparison(res))
        .catch((err) => setCompareError(err?.message || "Failed to compare selected stocks"))
        .finally(() => setLoadingCompare(false));
    } else {
      setComparison(null);
      setCompareError("");
    }
  }, [selected, tryLive]);

  const addStock = (stock: StockSearchResult) => {
    const clean = stock.symbol.trim().toUpperCase();
    if (!clean) return;
    if (selected.some((s) => s.symbol === clean)) return;
    if (selected.length >= 5) return;
    setSelected((prev) => [
      ...prev,
      { symbol: clean, shortName: stock.short_name || stock.company_name || clean, website: stock.website || undefined },
    ]);
  };

  const removeStock = (symbol: string) => {
    setSelected((prev) => prev.filter((s) => s.symbol !== symbol));
  };

  const loadBestSectorPeers = async () => {
    if (selected.length === 0 || loadingSectorPeers) return;
    setLoadingSectorPeers(true);
    setCompareError("");
    try {
      const baseSym = selected[0].symbol;
      const detail = await apiFetch<any>(`/api/stocks/${encodeURIComponent(baseSym)}?try_live=${tryLive}`);
      const tableRows: any[] = detail?.competitors?.comparison_table || [];
      const next = [...selected];
      for (const r of tableRows) {
        if (next.length >= 5) break;
        const sym = (r.symbol || "").toUpperCase();
        if (sym && !next.some((x) => x.symbol === sym)) {
          next.push({ symbol: sym, shortName: r.short_name || sym, website: r.website || undefined });
        }
      }
      setSelected(next);
    } catch (err: any) {
      setCompareError(err?.message || "Failed to load sector peers");
    } finally {
      setLoadingSectorPeers(false);
    }
  };

  const rows: any[] = comparison?.rows || [];
  const categoryHighlights: any[] = comparison?.category_highlights || [];

  const groupedMetrics: {
    group: string;
    metrics: { label: string; render: (r: any) => string; bestKey?: string; higherBetter?: boolean }[];
  }[] = [
    {
      group: pick4(lang, "Scale & Market Data", "Scale & Market Data", "बाजार आकार व बिक्री", "બજાર કદ અને વેચાણ"),
      metrics: [
        { label: "Current Price", render: (r) => formatINR(r.current_price) },
        { label: "Market Cap", render: (r) => formatCr(r.market_cap_cr), bestKey: "market_cap_cr", higherBetter: true },
        { label: "Enterprise Value", render: (r) => formatCr(r.enterprise_value_cr) },
        { label: "Latest Revenue (TTM/FY)", render: (r) => formatCr(r.revenue_latest_cr) },
        { label: "Latest Net Profit", render: (r) => formatCr(r.net_profit_latest_cr) },
      ],
    },
    {
      group: pick4(lang, "Growth (3Y & 5Y CAGR)", "Growth (3Y & 5Y CAGR)", "विकास दर (3 व 5 साल CAGR)", "વૃદ્ધિ દર (3 અને 5 વર્ષ CAGR)"),
      metrics: [
        { label: "Revenue Growth (3Y %)", render: (r) => fmtNum(r.revenue_growth_3y_pct, "%"), bestKey: "revenue_growth_3y_pct", higherBetter: true },
        { label: "Revenue Growth (5Y %)", render: (r) => fmtNum(r.revenue_growth_5y_pct, "%"), bestKey: "revenue_growth_5y_pct", higherBetter: true },
        { label: "Profit Growth (3Y %)", render: (r) => fmtNum(r.profit_growth_3y_pct, "%"), bestKey: "profit_growth_3y_pct", higherBetter: true },
        { label: "Profit Growth (5Y %)", render: (r) => fmtNum(r.profit_growth_5y_pct, "%"), bestKey: "profit_growth_5y_pct", higherBetter: true },
      ],
    },
    {
      group: pick4(lang, "Profitability & Return Ratios", "Profitability & Return Ratios", "मुनाफा व रिटर्न क्षमता", "નફો અને વળતર ક્ષમતા"),
      metrics: [
        { label: "ROE %", render: (r) => fmtNum(r.roe_pct, "%"), bestKey: "roe_pct", higherBetter: true },
        { label: "ROCE %", render: (r) => fmtNum(r.roce_pct, "%"), bestKey: "roce_pct", higherBetter: true },
        { label: "ROA %", render: (r) => fmtNum(r.roa_pct, "%"), bestKey: "roa_pct", higherBetter: true },
        { label: "Operating Margin (OPM %)", render: (r) => fmtNum(r.opm_pct, "%"), bestKey: "opm_pct", higherBetter: true },
        { label: "EBITDA Margin %", render: (r) => fmtNum(r.ebitda_margin_pct, "%"), bestKey: "ebitda_margin_pct", higherBetter: true },
        { label: "Net Profit Margin %", render: (r) => fmtNum(r.npm_pct, "%"), bestKey: "npm_pct", higherBetter: true },
      ],
    },
    {
      group: pick4(lang, "Balance Sheet & Cash Flow", "Balance Sheet & Cash Flow", "कर्ज व असली कैश फ्लो", "દેવું અને અસલી કેશ ફ્લો"),
      metrics: [
        { label: "Debt-to-Equity (x)", render: (r) => fmtNum(r.debt_to_equity, "x", 2), bestKey: "debt_to_equity", higherBetter: false },
        { label: "Interest Coverage (x)", render: (r) => fmtNum(r.interest_coverage, "x", 1), bestKey: "interest_coverage", higherBetter: true },
        { label: "Net Debt (Cr)", render: (r) => formatCr(r.net_debt_cr) },
        { label: "Operating Cash Flow (Cr)", render: (r) => formatCr(r.ocf_latest_cr), bestKey: "ocf_latest_cr", higherBetter: true },
        { label: "Free Cash Flow (Cr)", render: (r) => formatCr(r.fcf_latest_cr), bestKey: "fcf_latest_cr", higherBetter: true },
        { label: "OCF / Net Profit (%)", render: (r) => fmtNum(r.ocf_to_np_pct, "%", 0), bestKey: "ocf_to_np_pct", higherBetter: true },
      ],
    },
    {
      group: pick4(lang, "Valuation & Governance", "Valuation & Governance", "कीमत व मैनेजमेंट गुणवत्ता", "મૂલ્યાંકન અને મેનેજમેન્ટ"),
      metrics: [
        { label: "P/E Ratio (x)", render: (r) => fmtNum(r.pe_ratio, "x", 1), bestKey: "pe_ratio", higherBetter: false },
        { label: "P/B Ratio (x)", render: (r) => fmtNum(r.pb_ratio, "x", 1), bestKey: "pb_ratio", higherBetter: false },
        { label: "EV / EBITDA (x)", render: (r) => fmtNum(r.ev_ebitda, "x", 1), bestKey: "ev_ebitda", higherBetter: false },
        { label: "PEG Ratio", render: (r) => fmtNum(r.peg_ratio, "", 2) },
        { label: "Dividend Yield %", render: (r) => fmtNum(r.dividend_yield_pct, "%", 2), bestKey: "dividend_yield_pct", higherBetter: true },
        { label: "DCF Base Intrinsic Value", render: (r) => formatINR(r.dcf_base_value) },
        { label: "Margin of Safety %", render: (r) => fmtNum(r.margin_of_safety_pct, "%", 1), bestKey: "margin_of_safety_pct", higherBetter: true },
        { label: "Management Quality (/100)", render: (r) => fmtNum(r.management_score, "/100", 0), bestKey: "management_score", higherBetter: true },
        { label: "Promoter Holding %", render: (r) => fmtNum(r.promoter_holding_pct, "%", 1) },
        { label: "Promoter Pledge %", render: (r) => fmtNum(r.promoter_pledge_pct, "%", 1), bestKey: "promoter_pledge_pct", higherBetter: false },
        { label: "Red Flags Detected", render: (r) => `${r.red_flags_count ?? 0}` },
      ],
    },
  ];

  function isBestCell(r: any, key?: string, higherBetter?: boolean): boolean {
    if (!key || rows.length < 2) return false;
    const valid = rows.filter((x) => typeof x[key] === "number" && (key === "pe_ratio" || key === "pb_ratio" || key === "ev_ebitda" ? x[key] > 0 : true));
    if (valid.length < 2 || typeof r[key] !== "number") return false;
    const best = higherBetter
      ? Math.max(...valid.map((x) => x[key]))
      : Math.min(...valid.map((x) => x[key]));
    return r[key] === best;
  }

  return (
    <div className="space-y-6">
      {/* Search & Add Stocks Box */}
      <div className="rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold flex items-center gap-2">
              <GitCompare className="w-5 h-5 text-indigo-600" />
              <span>{pick4(lang, "Detailed Stock Comparison Tool (Add 2–5 Stocks)", "Stock Comparison Tool (2–5 Stocks)", "स्टॉक तुलना टूल (2–5 शेयर जोड़ें)", "સ્ટોક સરખામણી ટૂલ (2–5 શેર ઉમેરો)")}</span>
            </h1>
            <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "Search and add any NSE/BSE company below for side-by-side fundamental summaries, 30+ financial ratios, DCF valuation, and AI comparison.",
                "Koi bhi NSE/BSE company search karke add karein aur detailed financial comparison dekhein.",
                "नीचे कोई भी NSE/BSE कंपनी जोड़कर मुनाफा, कर्ज, कीमत और AI निष्कर्ष की तुलना करें।",
                "નીચે કોઈપણ NSE/BSE કંપની ઉમેરીને નફો, દેવું, ભાવ અને AI નિષ્કર્ષની સરખામણી કરો."
              )}
            </p>
          </div>
          {selected.length > 0 && (
            <button
              onClick={() => setSelected([])}
              className="text-sm font-medium px-3.5 py-1.5 rounded-lg border transition hover:opacity-80"
              style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
            >
              Clear All ({selected.length})
            </button>
          )}
        </div>

        <div className="max-w-2xl">
          {selected.length < 5 ? (
            <StockSearchInput
              autoClearOnSelect
              excludeSymbols={selected.map((s) => s.symbol)}
              onSelect={addStock}
              placeholder={pick4(
                lang,
                "+ Search any NSE/BSE company to compare (e.g. TCS, INFY, VEDL, SBIN)...",
                "+ Add karne ke liye company search karein (jaise TCS, SBIN, VEDL, INFY)...",
                "+ तुलना करने के लिए कंपनी खोजें (जैसे TCS, SBIN, VEDL, INFY)...",
                "+ સરખામણી કરવા કંપની શોધો (જેમ કે TCS, SBIN, VEDL, INFY)..."
              )}
            />
          ) : (
            <div className="text-sm font-medium text-amber-600">
              Maximum 5 stocks selected. Remove one below to add another.
            </div>
          )}
        </div>

        {selected.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {selected.map((item) => (
              <div
                key={item.symbol}
                className="flex items-center gap-2 pl-2.5 pr-2 py-1.5 rounded-lg border text-sm font-semibold"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
              >
                <CompanyLogo symbol={item.symbol} name={item.shortName} website={item.website} size="sm" />
                <span>{item.symbol}</span>
                <button
                  onClick={() => removeStock(item.symbol)}
                  className="p-0.5 rounded hover:bg-rose-500/15 hover:text-rose-600 transition"
                  aria-label={`Remove ${item.symbol}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
            {selected.length < 5 && (
              <button
                type="button"
                onClick={loadBestSectorPeers}
                disabled={loadingSectorPeers}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white transition hover:opacity-90 disabled:opacity-60 touch-manipulation"
                style={{ background: "var(--accent)" }}
              >
                {loadingSectorPeers
                  ? "Finding Sector Peers..."
                  : pick4(
                      lang,
                      `+ Compare ${selected[0].symbol} with Best Sector Peers`,
                      `+ ${selected[0].symbol} ke Best Sector Peers Add Karein`,
                      `+ ${selected[0].symbol} के सेक्टर की सर्वश्रेष्ठ कंपनियां जोड़ें`,
                      `+ ${selected[0].symbol} ના સેક્ટરની શ્રેષ્ઠ કંપનીઓ ઉમેરો`
                    )}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Empty / <2 Stocks Prompt */}
      {selected.length < 2 && (
        <div
          className="rounded-xl border border-dashed p-10 text-center space-y-2.5"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
        >
          <GitCompare className="w-9 h-9 mx-auto opacity-50" />
          <div className="text-base font-bold">
            {selected.length === 0
              ? pick4(
                  lang,
                  "Add 2 to 5 stocks above to start comparing",
                  "Compare karne ke liye kam se kam 2 stocks add karein",
                  "तुलना शुरू करने के लिए ऊपर 2 से 5 शेयर जोड़ें",
                  "સરખામણી શરૂ કરવા માટે ઉપર 2 થી 5 શેર ઉમેરો"
                )
              : pick4(
                  lang,
                  `Added ${selected[0].symbol}. Add at least 1 more stock to compare.`,
                  "Comparison dekhne ke liye 1 aur stock add karein",
                  `${selected[0].symbol} जुड़ गया है — तुलना के लिए कम से कम 1 और शेयर जोड़ें`,
                  `${selected[0].symbol} ઉમેરાયો છે — સરખામણી માટે વધુ 1 શેર ઉમેરો`
                )}
          </div>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            {pick4(
              lang,
              "You can search and add any NSE/BSE listed company by name or ticker symbol.",
              "Aap koi bhi NSE/BSE listed company search karke add kar sakte hain.",
              "आप नाम या सिंबल से कोई भी NSE/BSE कंपनी खोजकर जोड़ सकते हैं।",
              "તમે નામ કે સિમ્બોલથી કોઈપણ NSE/BSE કંપની શોધીને ઉમેરી શકો છો."
            )}
          </p>
        </div>
      )}

      {loadingCompare && (
        <div className="rounded-xl border p-8 text-center text-sm animate-pulse" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
          {pick4(
            lang,
            "Fetching financial statements, DCF models & ratios for comparison...",
            "Selected stocks compare ho rahe hain...",
            "चुने गए शेयरों के वित्तीय आंकड़े और मूल्यांकन की तुलना हो रही है...",
            "પસંદ કરેલા શેરના નાણાકીય આંકડા અને મૂલ્યાંકનની સરખામણી થઈ રહી છે..."
          )}
        </div>
      )}

      {compareError && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-500">
          {compareError}
        </div>
      )}

      {!loadingCompare && rows.length >= 2 && (
        <>
          {/* 1. SIDE-BY-SIDE DETAILED EXECUTIVE SUMMARY CARDS */}
          <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {rows.map((r) => (
              <div
                key={r.symbol}
                className="rounded-xl border p-5 shadow-xs space-y-4 flex flex-col justify-between"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      href={`/stocks/${r.symbol}`}
                      onClick={() => openStockTab(r.symbol, r.short_name)}
                      className="flex items-center gap-3 min-w-0 hover:underline"
                    >
                      <CompanyLogo symbol={r.symbol} name={r.company_name} website={r.website} initials={r.logo_initials} size="lg" />
                      <div className="min-w-0">
                        <div className="text-base font-bold truncate">{r.short_name}</div>
                        <div className="text-xs font-mono" style={{ color: "var(--text-muted)" }}>
                          {r.symbol} · {r.exchange} · {r.sector}
                        </div>
                      </div>
                    </Link>
                    <ScoreRing score={Math.round(r.overall_score ?? 0)} size={48} />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 tabular-nums">
                    <div>
                      <div className="text-xl font-bold">{formatINR(r.current_price)}</div>
                      <div className={`text-xs font-semibold ${r.daily_change_pct >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {formatPct(r.daily_change_pct)} · MCap {formatCr(r.market_cap_cr)}
                      </div>
                    </div>
                    <span className={`text-xs font-bold px-2.5 py-1 rounded-md border ${stanceBadgeClass(r.investment_stance)}`}>
                      {r.investment_stance}
                    </span>
                  </div>

                  <div
                    className="grid grid-cols-3 gap-2 rounded-lg p-3 text-center tabular-nums"
                    style={{ background: "var(--bg-elevated)" }}
                  >
                    <div>
                      <div className="text-xs" style={{ color: "var(--text-muted)" }}>DCF Base</div>
                      <div className="text-sm font-bold">{formatINR(r.dcf_base_value)}</div>
                    </div>
                    <div>
                      <div className="text-xs" style={{ color: "var(--text-muted)" }}>Margin Safety</div>
                      <div className={`text-sm font-bold ${(r.margin_of_safety_pct ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        {fmtNum(r.margin_of_safety_pct, "%")}
                      </div>
                    </div>
                    <div>
                      <div className="text-xs" style={{ color: "var(--text-muted)" }}>Red Flags</div>
                      <div className={`text-sm font-bold ${r.red_flags_count > 0 ? "text-amber-600" : "text-emerald-600"}`}>
                        {r.red_flags_count ?? 0}
                      </div>
                    </div>
                  </div>

                  {r.strengths?.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-emerald-600 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Key Strengths
                      </div>
                      <ul className="text-xs space-y-1" style={{ color: "var(--text-secondary)" }}>
                        {r.strengths.map((st: any, idx: number) => (
                          <li key={idx}>• {pickBi(lang, st)}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {r.weaknesses?.length > 0 && (
                    <div className="space-y-1">
                      <div className="text-xs font-bold text-amber-600 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" /> Watch Areas
                      </div>
                      <ul className="text-xs space-y-1" style={{ color: "var(--text-secondary)" }}>
                        {r.weaknesses.map((wk: any, idx: number) => (
                          <li key={idx}>• {pickBi(lang, wk)}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t flex items-center justify-between text-xs" style={{ borderColor: "var(--border-subtle)" }}>
                  <span style={{ color: "var(--text-muted)" }}>Valuation: <strong>{r.valuation_status}</strong></span>
                  <Link
                    href={`/stocks/${r.symbol}`}
                    onClick={() => openStockTab(r.symbol, r.short_name)}
                    className="font-semibold text-indigo-600 hover:underline"
                  >
                    Full Report →
                  </Link>
                </div>
              </div>
            ))}
          </section>

          {/* 2. CATEGORY WINNER HIGHLIGHTS */}
          {categoryHighlights.length > 0 && (
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {categoryHighlights.map((ch, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border p-4 shadow-xs space-y-1.5"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
                >
                  <div className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
                    <Award className="w-4 h-4" />
                    <span>{pickBi(lang, ch.pillar)}</span>
                  </div>
                  <div className="text-base font-bold">{ch.winner} ({ch.symbol})</div>
                  <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {pickBi(lang, ch.detail)}
                  </p>
                </div>
              ))}
            </section>
          )}

          {/* 3. BALANCED AI COMPARISON SUMMARY */}
          <section className="rounded-xl border p-5 shadow-xs space-y-2.5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <h2 className="text-sm font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-2">
              <TrendingUp className="w-4 h-4" />
              <span>{pick4(lang, "Detailed AI Head-to-Head Comparison Summary", "Detailed AI Head-to-Head Summary", "AI तुलनात्मक सारांश (किसमें क्या बेहतर?)", "AI તુલનાત્મક સારાંશ (કોણ કેવું છે?)")}</span>
            </h2>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {pickBi(lang, comparison.balanced_ai_comparison)}
            </p>
            <div className="text-xs pt-1 flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
              <ShieldAlert className="w-3.5 h-3.5" />
              <span>
                {pick4(
                  lang,
                  "Highlighted green values indicate category leaders across the selected stocks; review both quality and valuation before investing.",
                  "Green values dikhati hain ki is metric mein kaunsi company sabse aage hai; hamesha quality aur sasta valuation dono dekh kar decide karein.",
                  "हरे रंग की संख्याएं बताती हैं कि इस पैमाने में कौनसी कंपनी आगे है; हमेशा गुणवत्ता और कीमत दोनों देखकर फैसला लें।",
                  "લીલા રંગના આંકડા બતાવે છે કે આ માપદંડમાં કઈ કંપની આગળ છે; હંમેશા ગુણવત્તા અને ભાવ બંને જોઈને નિર્ણય લો."
                )}
              </span>
            </div>
          </section>

          {/* 4. GROUPED 30+ METRIC COMPARISON MATRIX (TRANSPOSED SIDE-BY-SIDE) */}
          <section className="rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <h2 className="text-base font-bold">
              {pick4(lang, "Complete Side-by-Side Financial Matrix", "Complete Side-by-Side Financial Matrix", "पूर्ण वित्तीय तुलना तालिका (Side-by-Side)", "સંપૂર્ણ નાણાકીય સરખામણી કોષ્ટક")}
            </h2>
            <div className="overflow-x-auto border rounded-md" style={{ borderColor: "var(--border-subtle)" }}>
              <table className="w-full text-xs sm:text-sm font-mono-num border-collapse">
                <thead>
                  <tr className="border-b text-left" style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}>
                    <th
                      className="sticky left-0 z-10 py-3 px-3 font-semibold min-w-[175px] border-r whitespace-nowrap font-sans"
                      style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
                    >
                      Financial Metric
                    </th>
                    {rows.map((r) => (
                      <th key={r.symbol} className="py-3 px-3 text-right font-semibold min-w-[130px] whitespace-nowrap font-sans">
                        <Link
                          href={`/stocks/${r.symbol}`}
                          onClick={() => openStockTab(r.symbol, r.short_name)}
                          className="inline-flex items-center justify-end gap-2 hover:underline"
                        >
                          <CompanyLogo symbol={r.symbol} name={r.short_name} website={r.website} initials={r.logo_initials} size="xs" />
                          <span>{r.symbol}</span>
                        </Link>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {groupedMetrics.map((grp) => (
                    <React.Fragment key={grp.group}>
                      <tr style={{ background: "var(--bg-elevated)" }}>
                        <td
                          className="sticky left-0 z-10 py-2 px-3 text-xs font-semibold uppercase tracking-wider border-r font-sans whitespace-nowrap"
                          style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)", color: "var(--accent)" }}
                        >
                          {grp.group}
                        </td>
                        <td colSpan={rows.length} />
                      </tr>
                      {grp.metrics.map((m) => (
                        <tr key={m.label} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                          <td
                            className="sticky left-0 z-10 py-2.5 px-3 font-medium border-r font-sans whitespace-nowrap"
                            style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
                          >
                            {m.label}
                          </td>
                          {rows.map((r) => {
                            const best = isBestCell(r, m.bestKey, m.higherBetter);
                            return (
                              <td
                                key={r.symbol}
                                className={`py-2.5 px-3 text-right whitespace-nowrap ${best ? "font-semibold text-emerald-500" : ""}`}
                              >
                                {m.render(r)}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* 5. THREE VISUAL COMPARISON CHARTS */}
          <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-xl border p-5 shadow-xs" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
              <h3 className="text-sm font-bold mb-3" style={{ color: "var(--text-secondary)" }}>
                ROE %, ROCE % &amp; OPM %
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="symbol" stroke="#64748b" fontSize={12} />
                    <YAxis stroke="#64748b" fontSize={12} />
                    <Tooltip contentStyle={{ backgroundColor: "var(--tooltip-bg)", borderColor: "var(--tooltip-border)", color: "var(--tooltip-fg)", borderRadius: 8, fontSize: 12 }} />
                    <Legend />
                    <Bar dataKey="roe_pct" name="ROE %" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="roce_pct" name="ROCE %" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="opm_pct" name="OPM %" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border p-5 shadow-xs" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
              <h3 className="text-sm font-bold mb-3" style={{ color: "var(--text-secondary)" }}>
                Valuation Multiples (P/E, P/B, EV/EBITDA)
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="symbol" stroke="#64748b" fontSize={12} />
                    <YAxis stroke="#64748b" fontSize={12} />
                    <Tooltip contentStyle={{ backgroundColor: "var(--tooltip-bg)", borderColor: "var(--tooltip-border)", color: "var(--tooltip-fg)", borderRadius: 8, fontSize: 12 }} />
                    <Legend />
                    <Bar dataKey="pe_ratio" name="P/E (x)" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="pb_ratio" name="P/B (x)" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="ev_ebitda" name="EV/EBITDA (x)" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border p-5 shadow-xs" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
              <h3 className="text-sm font-bold mb-3" style={{ color: "var(--text-secondary)" }}>
                Growth &amp; Quality Scores (/100)
              </h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={rows}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="symbol" stroke="#64748b" fontSize={12} />
                    <YAxis stroke="#64748b" fontSize={12} />
                    <Tooltip contentStyle={{ backgroundColor: "var(--tooltip-bg)", borderColor: "var(--tooltip-border)", color: "var(--tooltip-fg)", borderRadius: 8, fontSize: 12 }} />
                    <Legend />
                    <Bar dataKey="overall_score" name="Overall Score" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="management_score" name="Mgmt Score" fill="#10b981" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="profit_growth_3y_pct" name="PAT 3Y %" fill="#f59e0b" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
