"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  Bookmark,
  Briefcase,
  Calendar,
  CandlestickChart,
  GitCompareArrows,
  Newspaper,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatCr, formatINR, formatPct } from "@/lib/api";
import { pick4, tr } from "@/lib/i18n";
import { CompanyLogo } from "@/components/CompanyLogo";
import { StockSearchInput, StockSearchResult } from "@/components/StockSearchInput";

const DONUT_COLORS = ["#4f46e5", "#10b981", "#f59e0b", "#0ea5e9", "#8b5cf6"];
const TRACKED_STORAGE_KEY = "asi_dash_stocks_v1";

interface TrackedSummary {
  symbol: string;
  short_name: string;
  company_name: string;
  exchange: string;
  sector: string;
  industry: string;
  website?: string | null;
  logo_initials?: string;
  current_price: number;
  daily_change_pct: number;
  market_cap_cr: number;
  pe_ratio?: number | null;
  roe_pct?: number | null;
  fundamental_score: number;
  investment_stance: string;
}

export default function DashboardPage() {
  const router = useRouter();
  const { lang, tryLive, token, user, demoLogin, setAuthModalOpen, openStockTab } = useApp();
  const [overview, setOverview] = useState<any>(null);
  const [portfolio, setPortfolio] = useState<any>(null);
  const [watchlist, setWatchlist] = useState<any>(null);
  const [activeIndexIdx, setActiveIndexIdx] = useState(0);
  const [loading, setLoading] = useState(true);

  const [trackedSymbols, setTrackedSymbols] = useState<string[]>([]);
  const [trackedRows, setTrackedRows] = useState<TrackedSummary[]>([]);
  const [loadingTracked, setLoadingTracked] = useState(false);

  const [heroQuery, setHeroQuery] = useState("");
  const [heroResults, setHeroResults] = useState<any[]>([]);
  const [heroOpen, setHeroOpen] = useState(false);
  const heroRef = useRef<HTMLDivElement>(null);
  const heroInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(TRACKED_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setTrackedSymbols(parsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(TRACKED_STORAGE_KEY, JSON.stringify(trackedSymbols));
    } catch {}
  }, [trackedSymbols]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (heroRef.current && !heroRef.current.contains(e.target as Node)) {
        setHeroOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (heroQuery.trim().length >= 1 || heroOpen) {
        apiFetch<{ results: any[] }>(`/api/stocks/search?q=${encodeURIComponent(heroQuery.trim())}&include_live=${tryLive}`)
          .then((d) => setHeroResults(d.results || []))
          .catch(() => setHeroResults([]));
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [heroQuery, heroOpen, tryLive]);

  useEffect(() => {
    if (!user) {
      setOverview(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    apiFetch(`/api/dashboard/overview?try_live=${tryLive}`)
      .then((d) => setOverview(d))
      .catch(() => setOverview(null))
      .finally(() => setLoading(false));
  }, [tryLive, user]);

  useEffect(() => {
    if (token) {
      apiFetch("/api/portfolio", {}, token).then(setPortfolio).catch(() => {});
      apiFetch("/api/watchlist", {}, token).then(setWatchlist).catch(() => {});
    } else {
      setPortfolio(null);
      setWatchlist(null);
    }
  }, [token]);

  useEffect(() => {
    if (trackedSymbols.length === 0) {
      setTrackedRows([]);
      return;
    }
    let cancelled = false;
    setLoadingTracked(true);
    Promise.all(
      trackedSymbols.map((sym) =>
        apiFetch<any>(`/api/stocks/${encodeURIComponent(sym)}?try_live=${tryLive}`)
          .then((res) => {
            const c = res.company || {};
            const r = res.ratios || {};
            const sc = res.score || {};
            const ai = res.ai_report || {};
            return {
              symbol: c.symbol || sym,
              short_name: c.short_name || sym,
              company_name: c.company_name || sym,
              exchange: c.exchange || "NSE",
              sector: c.sector || "Equity",
              industry: c.industry || "Equity",
              website: c.website,
              logo_initials: c.logo_initials,
              current_price: c.current_price ?? 0,
              daily_change_pct: c.daily_change_pct ?? 0,
              market_cap_cr: r.market_cap_cr ?? 0,
              pe_ratio: r.pe_ratio,
              roe_pct: r.roe_pct,
              fundamental_score: Math.round(sc.overall_score ?? 0),
              investment_stance: ai.investment_stance || "WATCHLIST",
            } as TrackedSummary;
          })
          .catch(() => null)
      )
    )
      .then((items) => {
        if (!cancelled) {
          setTrackedRows(items.filter(Boolean) as TrackedSummary[]);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingTracked(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trackedSymbols, tryLive]);

  const launchStock = (symbol: string, shortName?: string) => {
    const clean = symbol.trim().toUpperCase();
    if (!clean) return;
    openStockTab(clean, shortName || clean);
    setHeroOpen(false);
    router.push(`/stocks/${clean}`);
  };

  const handleHeroSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!heroQuery.trim()) return;
    if (heroResults.length > 0) {
      launchStock(heroResults[0].symbol, heroResults[0].short_name);
    } else {
      launchStock(heroQuery.trim().toUpperCase());
    }
  };

  const addTrackedStock = (stock: StockSearchResult) => {
    const clean = stock.symbol.trim().toUpperCase();
    if (!clean) return;
    setTrackedSymbols((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
  };

  const removeTrackedStock = (symbol: string) => {
    setTrackedSymbols((prev) => prev.filter((s) => s !== symbol));
  };

  const indices: any[] = overview?.indices || [];
  const primaryIdx = indices[0];
  const secondaryIdx = indices[1];
  const thirdIdx = indices[2];
  const selectedIndex = indices[activeIndexIdx] || indices[0];

  const sectorRows = (() => {
    if (portfolio?.sector_allocation?.length) {
      return portfolio.sector_allocation.slice(0, 5).map((s: any) => ({
        name: s.sector,
        pct: s.pct,
        value: s.value,
      }));
    }
    if (trackedRows.length > 0) {
      const map: Record<string, number> = {};
      let total = 0;
      trackedRows.forEach((s) => {
        const m = s.market_cap_cr || 1;
        map[s.sector] = (map[s.sector] || 0) + m;
        total += m;
      });
      return Object.entries(map)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, val]) => ({
          name,
          pct: total > 0 ? Number(((val / total) * 100).toFixed(1)) : 0,
          value: Math.round(val),
        }));
    }
    return [];
  })();

  return (
    <div className="space-y-6">
      {/* 1. CLEAN SEARCH HEADER CARD (Money Note clean minimal top panel) */}
      <div
        className="rounded-lg border p-5 sm:p-6 space-y-4"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
      >
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">
            {pick4(
              lang,
              "Research Indian Stocks",
              "Indian Stocks Ka Complete Research",
              "भारतीय शेयरों का सरल और पूरा विश्लेषण",
              "ભારતીય શેરોનું સરળ અને સંપૂર્ણ વિશ્લેષણ"
            )}
          </h1>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            {pick4(
              lang,
              "Search any NSE or BSE company for financials, ratios, fair value, red flags, and clear buy/wait analysis.",
              "Kisi bhi NSE/BSE company ka profit, debt, sahi price aur buy/wait analysis dekhein.",
              "किसी भी NSE/BSE कंपनी का मुनाफ़ा, कर्ज, सही भाव और खरीदें/रुकें विश्लेषण एक जगह देखें।",
              "કોઈપણ NSE/BSE કંપનીનો નફો, દેવું, યોગ્ય ભાવ અને ખરીદવું/રાહ જોવી વિશ્લેષણ એક જ જગ્યાએ જુઓ."
            )}
          </p>
        </div>

        <div className="relative" ref={heroRef}>
          <form onSubmit={handleHeroSearchSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--text-muted)" }} />
              <input
                ref={heroInputRef}
                value={heroQuery}
                onFocus={() => setHeroOpen(true)}
                onChange={(e) => {
                  setHeroQuery(e.target.value);
                  setHeroOpen(true);
                }}
                placeholder={pick4(
                  lang,
                  "Search company name or NSE/BSE symbol (e.g. TCS, Reliance, SBIN, VEDL)...",
                  "Koi bhi NSE/BSE company search karein (TCS, Reliance, SBIN, VEDL...)",
                  "कोई भी NSE/BSE कंपनी खोजें (जैसे TCS, Reliance, SBIN, VEDL...)",
                  "કોઈપણ NSE/BSE કંપની શોધો (જેમ કે TCS, Reliance, SBIN, VEDL...)"
                )}
                className="w-full rounded-md border pl-10 pr-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-app)" }}
              />
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-md text-sm font-medium transition hover:opacity-90 shrink-0 cursor-pointer"
              style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
            >
              {pick4(lang, "Analyze", "Analyze", "खोजें", "વિશ્લેષણ")}
            </button>
          </form>

          {heroOpen && (heroResults.length > 0 || heroQuery.trim().length >= 2) && (
            <div
              className="absolute left-0 right-0 mt-1.5 rounded-lg border shadow-xl max-h-80 overflow-y-auto z-40"
              style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
            >
              {heroResults.map((s) => (
                <button
                  key={s.symbol}
                  onClick={() => launchStock(s.symbol, s.short_name)}
                  className="w-full text-left px-4 py-3 border-b last:border-b-0 flex items-center justify-between gap-3 transition hover:opacity-85"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <CompanyLogo symbol={s.symbol} website={s.website} initials={s.logo_initials} size="md" />
                    <div className="min-w-0">
                      <div className="text-sm font-semibold truncate">
                        {s.company_name}{" "}
                        <span className="font-mono text-xs font-normal" style={{ color: "var(--text-muted)" }}>
                          ({s.symbol} · {s.exchange})
                        </span>
                      </div>
                      <div className="text-xs truncate" style={{ color: "var(--text-muted)" }}>
                        {s.sector} · {s.industry}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    {s.current_price !== null && s.current_price !== undefined ? (
                      <>
                        <div className="text-sm font-semibold">{formatINR(s.current_price)}</div>
                        <div className={`text-xs ${s.daily_change_pct >= 0 ? "text-emerald-600" : "text-rose-500"}`}>
                          {formatPct(s.daily_change_pct)} · {formatCr(s.market_cap_cr)}
                        </div>
                      </>
                    ) : (
                      <span className="text-xs font-medium inline-flex items-center gap-1" style={{ color: "var(--accent)" }}>
                        Analyze <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 2. TOP 3 CLEAN SUMMARY CARDS — Shown only when signed in so Home loads instantly */}
      {user && (loading || !overview ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-lg border animate-pulse" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }} />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          {/* Card 1: Market Benchmark */}
          <div
            className="rounded-lg border p-5"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
                {primaryIdx?.display_symbol || "NIFTY 50"}
              </span>
              {primaryIdx && (
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    primaryIdx.change_pct >= 0 ? "text-emerald-500" : "text-rose-500"
                  }`}
                >
                  {formatPct(primaryIdx.change_pct)}
                </span>
              )}
            </div>
            <div className="font-mono-num mt-2 text-2xl sm:text-3xl font-semibold tracking-tight">
              {primaryIdx ? primaryIdx.value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}
            </div>
            <div className="mt-3 space-y-1 text-xs" style={{ color: "var(--text-muted)" }}>
              {secondaryIdx && (
                <div className="flex items-center justify-between gap-2">
                  <span>{secondaryIdx.display_symbol}</span>
                  <span className="font-mono-num font-semibold" style={{ color: "var(--text-primary)" }}>
                    {secondaryIdx.value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}{" "}
                    <span className={secondaryIdx.change_pct >= 0 ? "text-emerald-500" : "text-rose-500"}>
                      ({formatPct(secondaryIdx.change_pct)})
                    </span>
                  </span>
                </div>
              )}
              {thirdIdx && (
                <div className="flex items-center justify-between gap-2">
                  <span>{thirdIdx.display_symbol}</span>
                  <span className="font-mono-num font-semibold" style={{ color: "var(--text-primary)" }}>
                    {thirdIdx.value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}{" "}
                    <span className={thirdIdx.change_pct >= 0 ? "text-emerald-500" : "text-rose-500"}>
                      ({formatPct(thirdIdx.change_pct)})
                    </span>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Card 2: My Portfolio — Only show Portfolio value if user actually built holdings; otherwise show Index Price cleanly */}
          <Link
            href="/portfolio"
            className="block rounded-lg border p-5 transition hover:opacity-95"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
          >
            {portfolio && (portfolio.summary?.holdings_count ?? 0) > 0 ? (
              <>
                <div className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
                  {pick4(lang, "My Portfolio", "Mera Portfolio", "मेरा पोर्टफोलियो", "મારો પોર્ટફોલિયો")}
                </div>
                <div className="font-mono-num mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-emerald-500">
                  {formatINR(portfolio.summary.total_value, 0)}
                </div>
                <div className="mt-2 text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
                  <span className={portfolio.summary.total_return_pct >= 0 ? "text-emerald-500 font-semibold" : "text-rose-500 font-semibold"}>
                    {formatPct(portfolio.summary.total_return_pct)}
                  </span>{" "}
                  · {portfolio.summary.holdings_count} holdings →
                </div>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
                    {indices[3]?.display_symbol || "NIFTY IT"}
                  </span>
                  {indices[3] && (
                    <span className={`text-xs font-semibold tabular-nums ${indices[3].change_pct >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                      {formatPct(indices[3].change_pct)}
                    </span>
                  )}
                </div>
                <div className="font-mono-num mt-2 text-2xl sm:text-3xl font-semibold tracking-tight" style={{ color: "var(--accent)" }}>
                  {indices[3] ? indices[3].value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "—"}
                </div>
                <div className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
                  {pick4(lang, "Market Index · Build Portfolio →", "Market Index · Portfolio banayein →", "बाजार सूचकांक · पोर्टफोलियो बनाएं →", "બજાર સૂચકાંક · પોર્ટફોલિયો બનાવો →")}
                </div>
              </>
            )}
          </Link>

          {/* Card 3: Watchlist / Tracked Stocks */}
          <Link
            href="/watchlist"
            className="block rounded-lg border p-5 transition hover:opacity-95"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
          >
            <div className="text-sm font-medium" style={{ color: "var(--text-muted)" }}>
              {pick4(lang, "Tracked & Watchlist", "Tracked & Watchlist", "ट्रैक व वॉचलिस्ट", "ટ્રેક અને વોચલિસ્ટ")}
            </div>
            <div className="font-mono-num mt-2 text-2xl sm:text-3xl font-semibold tracking-tight">
              {trackedSymbols.length + (watchlist?.items?.length || 0)}
            </div>
            <div className="mt-2 text-xs" style={{ color: "var(--text-muted)" }}>
              {pick4(lang, "Click to manage Watchlist & alerts →", "Watchlist & price alerts dekhein →", "वॉचलिस्ट और अलर्ट देखें →", "વોચલિસ્ટ અને એલર્ટ જુઓ →")}
            </div>
          </Link>
        </div>
      ))}

      {/* 3. QUICK ACTION BUTTONS ROW (Exact Money Note Quick Action Row) */}
      <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
        <button
          type="button"
          onClick={() => heroInputRef.current?.focus()}
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md px-4 text-sm font-medium transition hover:opacity-90 cursor-pointer"
          style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
        >
          <Search className="h-4 w-4 shrink-0" />
          <span>{pick4(lang, "Search Stock", "Stock Search", "शेयर खोजें", "શેર શોધો")}</span>
        </button>
        <Link
          href="/charts"
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border px-4 text-sm font-medium transition hover:opacity-85"
          style={{ background: "var(--bg-card)", borderColor: "var(--accent)", color: "var(--accent)" }}
        >
          <CandlestickChart className="h-4 w-4 shrink-0" />
          <span>{pick4(lang, "Charts & Replay", "Candle & Replay", "चार्ट व रिप्ले", "ચાર્ટ અને રિપ્લે")}</span>
        </Link>
        <Link
          href="/ipo"
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border px-4 text-sm font-medium transition hover:opacity-85"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-primary)" }}
        >
          <Calendar className="h-4 w-4 shrink-0 text-blue-500" />
          <span>{pick4(lang, "IPO Terminal", "IPO", "आईपीओ", "આઈપીઓ")}</span>
        </Link>
        <Link
          href="/screener"
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border px-4 text-sm font-medium transition hover:opacity-85"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-primary)" }}
        >
          <SlidersHorizontal className="h-4 w-4 shrink-0" />
          <span>{pick4(lang, "Stock Screener", "Screener", "स्क्रीनर", "સ્ક્રીનર")}</span>
        </Link>
        <Link
          href="/compare"
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border px-4 text-sm font-medium transition hover:opacity-85"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-primary)" }}
        >
          <GitCompareArrows className="h-4 w-4 shrink-0" />
          <span>{pick4(lang, "Compare Peers", "Compare", "तुलना करें", "સરખામણી")}</span>
        </Link>
        <Link
          href="/news"
          className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md border px-4 text-sm font-medium transition hover:opacity-85"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-primary)" }}
        >
          <Newspaper className="h-4 w-4 shrink-0" />
          <span>{pick4(lang, "Simple News", "Taaza News", "ताज़ा खबरें", "તાજા સમાચાર")}</span>
        </Link>
        <Link
          href="/portfolio"
          className="col-span-2 sm:col-span-1 inline-flex h-10 items-center justify-center gap-1.5 rounded-md border px-4 text-sm font-medium transition hover:opacity-85"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-primary)" }}
        >
          <Briefcase className="h-4 w-4 shrink-0" />
          <span>{pick4(lang, "Portfolio", "Portfolio", "पोर्टफोलियो", "પોર્ટફોલિયો")}</span>
        </Link>
      </div>

      {/* 4. TRACKED COMPANIES 3-COLUMN CARD GRID (Exact Money Note "Your Accounts" Card Grid) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">
              {pick4(lang, "Your Tracked Companies", "Aapke Tracked Stocks", "आपकी ट्रैक की गई कंपनियां", "તમારી ટ્રેક કરેલી કંપનીઓ")}
            </h2>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "Search and pin companies below for instant price, P/E, ROE & health check",
                "Apni pasand ke stocks pin karein — click karte hi poora report khulega",
                "नीचे अपनी पसंद की कंपनियां पिन करें — क्लिक करते ही पूरी रिसर्च खुलेगी",
                "નીચે તમારી પસંદની કંપનીઓ પિન કરો — ક્લિક કરતા જ સંપૂર્ણ રિસર્ચ ખુલશે"
              )}
            </p>
          </div>
          {trackedSymbols.length > 0 && (
            <button
              onClick={() => setTrackedSymbols([])}
              className="h-8 px-3 rounded-md border text-xs font-medium transition hover:opacity-80"
              style={{ borderColor: "var(--border-subtle)", background: "var(--bg-card)", color: "var(--text-muted)" }}
            >
              Clear All
            </button>
          )}
        </div>

        <StockSearchInput
          autoClearOnSelect
          excludeSymbols={trackedSymbols}
          onSelect={addTrackedStock}
          placeholder={pick4(
            lang,
            "+ Add company to quick grid (e.g. TCS, VEDL, SBIN, RELIANCE)...",
            "+ Grid mein add karne ke liye company search karein...",
            "+ ग्रिड में जोड़ने के लिए कंपनी खोजें...",
            "+ ગ્રીડમાં ઉમેરવા કંપની શોધો..."
          )}
        />

        {loadingTracked && trackedRows.length === 0 ? (
          <div className="rounded-lg border p-6 text-center text-sm animate-pulse" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
            Loading tracked companies...
          </div>
        ) : trackedRows.length === 0 ? (
          <div
            className="rounded-lg border p-6 text-center text-sm space-y-1.5"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
          >
            <Plus className="w-5 h-5 mx-auto opacity-50" />
            <div>
              {pick4(
                lang,
                "No tracked companies yet. Search above to pin stocks here.",
                "Abhi koi stock pin nahi hai. Upar search karke add karein.",
                "अभी कोई कंपनी पिन नहीं है। ऊपर खोजकर जोड़ें।",
                "હજુ કોઈ કંપની પિન નથી. ઉપર શોધીને ઉમેરો."
              )}
            </div>
          </div>
        ) : (
          <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {trackedRows.map((s) => (
              <div
                key={s.symbol}
                className="rounded-lg border p-4 space-y-2 transition hover:opacity-95"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <Link
                    href={`/stocks/${s.symbol}`}
                    onClick={() => openStockTab(s.symbol, s.short_name)}
                    className="flex min-w-0 items-center gap-2 text-base font-medium hover:underline"
                  >
                    <CompanyLogo symbol={s.symbol} name={s.short_name} website={s.website} initials={s.logo_initials} size="sm" />
                    <span className="truncate">{s.short_name}</span>
                  </Link>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span
                      className="rounded border px-1.5 py-0.5 text-[11px] font-medium"
                      style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}
                    >
                      {s.symbol}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeTrackedStock(s.symbol)}
                      title={`Remove ${s.symbol}`}
                      className="rounded p-1 transition hover:text-rose-500"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <Link href={`/stocks/${s.symbol}`} onClick={() => openStockTab(s.symbol, s.short_name)} className="block space-y-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-mono-num text-2xl font-semibold">
                      {formatINR(s.current_price)}
                    </span>
                    <span className={`font-mono-num text-xs font-semibold ${s.daily_change_pct >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                      {formatPct(s.daily_change_pct)}
                    </span>
                  </div>
                  <div className="text-xs flex items-center justify-between" style={{ color: "var(--text-muted)" }}>
                    <span>P/E {s.pe_ratio ? `${s.pe_ratio}x` : "N/A"} · ROE {s.roe_pct !== null && s.roe_pct !== undefined ? `${s.roe_pct}%` : "N/A"}</span>
                    <span className="font-semibold" style={{ color: "var(--accent)" }}>Score {s.fundamental_score}/100</span>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 5. MARKET ANALYTICS CHART + SECTOR MIX (Shown when signed in) */}
      {user && overview && (
        <section className="grid gap-4 lg:grid-cols-12">
          <div
            className="lg:col-span-8 rounded-lg border p-5 space-y-4"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Activity className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
                <div>
                  <h2 className="text-base font-semibold">{selectedIndex?.display_symbol} Trend</h2>
                  <p className="text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {selectedIndex?.value?.toLocaleString("en-IN")} ·{" "}
                    <span className={selectedIndex?.change_pct >= 0 ? "text-emerald-500 font-semibold" : "text-rose-500 font-semibold"}>
                      {formatPct(selectedIndex?.change_pct)}
                    </span>{" "}
                    · {selectedIndex?.market_status}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1">
                {indices.map((idx, i) => (
                  <button
                    key={idx.symbol}
                    onClick={() => setActiveIndexIdx(i)}
                    className="px-2.5 py-1 rounded-md text-xs font-medium transition"
                    style={
                      activeIndexIdx === i
                        ? { background: "var(--accent)", color: "#ffffff" }
                        : { background: "var(--bg-elevated)", color: "var(--text-secondary)" }
                    }
                  >
                    {idx.display_symbol.replace("NIFTY ", "")}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-56">
              {selectedIndex && (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={selectedIndex.history}>
                    <defs>
                      <linearGradient id="indigoAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.25} />
                        <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.01} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={11} />
                    <YAxis domain={["auto", "auto"]} stroke="#64748b" fontSize={11} width={56} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "var(--tooltip-bg)",
                        borderColor: "var(--tooltip-border)",
                        color: "var(--tooltip-fg)",
                        borderRadius: "8px",
                        fontSize: "12px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#4f46e5"
                      fill="url(#indigoAreaGrad)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div
            className="lg:col-span-4 rounded-lg border p-5 space-y-3"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold">{portfolio ? "Portfolio Sector Mix" : "Tracked Sector Mix"}</h2>
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>Share %</span>
            </div>

            {sectorRows.length > 0 ? (
              <>
                <div className="h-36">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={sectorRows} dataKey="pct" nameKey="name" innerRadius={38} outerRadius={60} paddingAngle={2}>
                        {sectorRows.map((_: any, i: number) => (
                          <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "var(--tooltip-bg)",
                          borderColor: "var(--tooltip-border)",
                          color: "var(--tooltip-fg)",
                          borderRadius: "8px",
                          fontSize: "12px",
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="space-y-2">
                  {sectorRows.map((row: any, i: number) => (
                    <div key={row.name} className="text-xs flex items-center justify-between">
                      <span className="flex items-center gap-1.5 truncate pr-2" style={{ color: "var(--text-secondary)" }}>
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                        <span className="truncate">{row.name}</span>
                      </span>
                      <span className="font-mono-num font-semibold">{row.pct}%</span>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="h-44 flex flex-col items-center justify-center text-center text-xs px-3 space-y-1.5" style={{ color: "var(--text-muted)" }}>
                <p>
                  {pick4(
                    lang,
                    "Add stocks above or load your Portfolio to see sector mix.",
                    "Sector mix dekhne ke liye upar stocks add karein ya Portfolio kholein.",
                    "सेक्टर वितरण देखने के लिए ऊपर शेयर जोड़ें।",
                    "સેક્ટર વહેંચણી જોવા માટે ઉપર શેર ઉમેરો."
                  )}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* 6. CLEAN CARD-BASED WATCHLIST SECTION (Exact Money Note "Recent History" Row Card Pattern) */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold flex items-center gap-2">
            <Bookmark className="w-4 h-4" style={{ color: "var(--accent)" }} />
            <span>{tr(lang, "watchlistSection")}</span>
          </h2>
          <Link href="/watchlist" className="text-xs font-medium hover:underline" style={{ color: "var(--accent)" }}>
            Manage →
          </Link>
        </div>

        {!user || !watchlist ? (
          <div
            className="rounded-lg border p-5 flex flex-wrap items-center justify-between gap-4"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
          >
            <p className="text-sm max-w-xl" style={{ color: "var(--text-secondary)" }}>
              {pick4(
                lang,
                "Sign in to manage your private Watchlist, Price / P/E / Debt alerts, and Portfolio P&L — or launch the 1-click Demo Investor account.",
                "Apna personal Watchlist, Price/P/E/Debt alerts aur Portfolio P&L track karne ke liye Login karein ya 1-click Demo Account kholein.",
                "अपनी पर्सनल वॉचलिस्ट, प्राइस/P/E/कर्ज अलर्ट और पोर्टफोलियो मुनाफा ट्रैक करने के लिए लॉगिन करें या डेमो अकाउंट खोलें।",
                "તમારી પર્સનલ વોચલિસ્ટ, ભાવ/P/E/દેવા એલર્ટ અને પોર્ટફોલિયો નફો જોવા લોગિન કરો અથવા ડેમો એકાઉન્ટ ખોલો."
              )}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2 rounded-md text-xs font-semibold cursor-pointer"
                style={{ background: "var(--accent)", color: "#ffffff" }}
              >
                {tr(lang, "signIn")}
              </button>
              <button
                onClick={() => demoLogin()}
                className="px-4 py-2 rounded-md border text-xs font-semibold cursor-pointer"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
              >
                {tr(lang, "demoLogin")}
              </button>
            </div>
          </div>
        ) : watchlist.items?.length === 0 ? (
          <div className="rounded-lg border p-6 text-center text-sm" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
            Your watchlist is empty. <Link href="/watchlist" className="underline text-indigo-600">Add stocks</Link>
          </div>
        ) : (
          <div className="space-y-2">
            {watchlist.items.map((w: any) => (
              <Link
                key={w.id}
                href={`/stocks/${w.symbol}`}
                onClick={() => openStockTab(w.symbol, w.short_name)}
                className="rounded-lg border px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 transition hover:opacity-95"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <CompanyLogo symbol={w.symbol} name={w.short_name} website={w.website} initials={w.logo_initials} size="sm" />
                  <div className="min-w-0">
                    <div className="text-[15px] font-medium truncate">{w.short_name}</div>
                    <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                      {w.symbol} · Score {w.fundamental_score}/100
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="font-mono-num text-base font-semibold">{formatINR(w.current_price)}</span>
                  <span
                    className={`font-mono-num text-xs font-semibold ${
                      w.daily_change_pct >= 0 ? "text-emerald-500" : "text-rose-500"
                    }`}
                  >
                    {w.daily_change_pct >= 0 ? <TrendingUp className="inline w-3.5 h-3.5 mr-0.5" /> : <TrendingDown className="inline w-3.5 h-3.5 mr-0.5" />}
                    {formatPct(w.daily_change_pct)}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
