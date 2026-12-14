"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  BookmarkPlus,
  Eye,
  Plus,
  Search,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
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
import { ScoreRing } from "@/components/ScoreRing";
import { ScreenerBarsIcon } from "@/components/AppShell";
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

  // User-driven Tracked Companies (starts empty by default, no pre-populated stocks)
  const [trackedSymbols, setTrackedSymbols] = useState<string[]>([]);
  const [trackedRows, setTrackedRows] = useState<TrackedSummary[]>([]);
  const [loadingTracked, setLoadingTracked] = useState(false);

  const [heroQuery, setHeroQuery] = useState("");
  const [heroResults, setHeroResults] = useState<any[]>([]);
  const [heroOpen, setHeroOpen] = useState(false);
  const heroRef = useRef<HTMLDivElement>(null);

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
    setLoading(true);
    apiFetch(`/api/dashboard/overview?try_live=${tryLive}`)
      .then((d) => setOverview(d))
      .catch(() => setOverview(null))
      .finally(() => setLoading(false));
  }, [tryLive]);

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

  const kpiGradients = [
    "linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)",
    "linear-gradient(135deg, #10b981 0%, #059669 100%)",
    "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)",
    "linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)",
  ];

  const fourthIndex = indices[3];

  return (
    <div className="space-y-8">
      {/* SCREENER.IN-STYLE CENTERED HOME HERO */}
      <section className="py-6 md:py-10 text-center space-y-5">
        <div className="space-y-2">
          <div className="inline-flex items-center justify-center gap-2.5">
            <span className="text-3xl md:text-4xl font-bold tracking-tight">stockintel</span>
            <ScreenerBarsIcon className="w-7 h-7" />
          </div>
          <p className="text-base" style={{ color: "var(--text-secondary)" }}>
            {pick4(
              lang,
              "Stock analysis and fundamental research tool for investors in India.",
              "Indian investors ke liye stock analysis aur screening platform.",
              "भारतीय निवेशकों के लिए आसान स्टॉक रिसर्च और फंडामेंटल विश्लेषण प्लेटफॉर्म।",
              "ભારતીય રોકાણકારો માટે સરળ સ્ટોક રિસર્ચ અને ફંડામેન્ટલ વિશ્લેષણ પ્લેટફોર્મ."
            )}
          </p>
        </div>

        <div className="max-w-2xl mx-auto relative" ref={heroRef}>
          <form onSubmit={handleHeroSearchSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2" style={{ color: "var(--text-muted)" }} />
              <input
                value={heroQuery}
                onFocus={() => setHeroOpen(true)}
                onChange={(e) => {
                  setHeroQuery(e.target.value);
                  setHeroOpen(true);
                }}
                placeholder={pick4(
                  lang,
                  "Search for any NSE/BSE company (e.g. TCS, Reliance, SBIN, VEDL)",
                  "Koi bhi NSE/BSE company search karein (TCS, Reliance, SBIN, VEDL...)",
                  "कोई भी NSE/BSE कंपनी खोजें (जैसे TCS, Reliance, SBIN, VEDL...)",
                  "કોઈપણ NSE/BSE કંપની શોધો (જેમ કે TCS, Reliance, SBIN, VEDL...)"
                )}
                className="w-full rounded-lg border pl-11 pr-4 py-3 text-base shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 transition"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-surface)" }}
              />
            </div>
            <button
              type="submit"
              className="px-6 py-3 rounded-lg text-base font-semibold shadow-sm transition hover:opacity-90 shrink-0"
              style={{ background: "var(--accent)", color: "#ffffff" }}
            >
              Search
            </button>
          </form>

          {heroOpen && (heroResults.length > 0 || heroQuery.trim().length >= 2) && (
            <div
              className="absolute left-0 right-0 mt-1.5 rounded-xl border shadow-xl max-h-80 overflow-y-auto z-40 text-left"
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
                        <div className={`text-xs ${s.daily_change_pct >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                          {formatPct(s.daily_change_pct)} · {formatCr(s.market_cap_cr)}
                        </div>
                      </>
                    ) : (
                      <span className="text-sm font-medium inline-flex items-center gap-1" style={{ color: "var(--accent)" }}>
                        Analyze <ArrowRight className="w-4 h-4" />
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ANALYTICS DASHBOARD KPI CARDS */}
      {loading || !overview ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-xl border animate-pulse" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }} />
          ))}
        </div>
      ) : (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {indices.slice(0, 3).map((idx, i) => {
            const up = idx.change_pct >= 0;
            return (
              <button
                key={idx.symbol}
                onClick={() => setActiveIndexIdx(i)}
                className="text-left rounded-xl p-4 text-white shadow-sm transition hover:opacity-95 flex items-center justify-between gap-2"
                style={{ background: kpiGradients[i] }}
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-semibold text-white/85 uppercase tracking-wide">{idx.display_symbol}</div>
                  <div className="text-2xl font-bold tabular-nums">
                    {idx.value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </div>
                  <div className="text-xs text-white/95 flex items-center gap-1 tabular-nums">
                    {up ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                    <span>{formatPct(idx.change_pct)} · {idx.trend}</span>
                  </div>
                </div>
                <div className="w-20 h-14 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    {i === 2 ? (
                      <BarChart data={idx.history}>
                        <Bar dataKey="value" fill="rgba(255,255,255,0.75)" radius={[2, 2, 0, 0]} />
                      </BarChart>
                    ) : (
                      <AreaChart data={idx.history}>
                        <Area
                          type="monotone"
                          dataKey="value"
                          stroke="#ffffff"
                          fill="rgba(255,255,255,0.22)"
                          strokeWidth={2}
                        />
                      </AreaChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </button>
            );
          })}

          {user && portfolio ? (
            <Link
              href="/portfolio"
              className="rounded-xl p-4 text-white shadow-sm flex items-center justify-between gap-2 hover:opacity-95"
              style={{ background: kpiGradients[3] }}
            >
              <div className="w-full space-y-1">
                <div className="text-xs font-semibold text-white/85 uppercase tracking-wide">MY PORTFOLIO</div>
                <div className="text-2xl font-bold tabular-nums">{formatINR(portfolio.summary.total_value, 0)}</div>
                <div className="text-xs text-white/95 tabular-nums">
                  {formatPct(portfolio.summary.total_return_pct)} · {portfolio.summary.holdings_count} stocks
                </div>
              </div>
            </Link>
          ) : fourthIndex ? (
            <button
              onClick={() => setActiveIndexIdx(3)}
              className="text-left rounded-xl p-4 text-white shadow-sm transition hover:opacity-95 flex items-center justify-between gap-2"
              style={{ background: kpiGradients[3] }}
            >
              <div className="min-w-0 space-y-1">
                <div className="text-xs font-semibold text-white/85 uppercase tracking-wide">{fourthIndex.display_symbol}</div>
                <div className="text-2xl font-bold tabular-nums">
                  {fourthIndex.value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="text-xs text-white/95 flex items-center gap-1 tabular-nums">
                  {fourthIndex.change_pct >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
                  <span>{formatPct(fourthIndex.change_pct)} · {fourthIndex.trend}</span>
                </div>
              </div>
              <div className="w-20 h-14 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={fourthIndex.history}>
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke="#ffffff"
                      fill="rgba(255,255,255,0.22)"
                      strokeWidth={2}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </button>
          ) : null}
        </section>
      )}

      {/* ROW 2: MARKET ANALYTICS CHART + SECTOR MIX DONUT */}
      {overview && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-8 rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-indigo-500/15 text-indigo-600 flex items-center justify-center shrink-0">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold">{selectedIndex?.display_symbol} Market Analytics</h2>
                  <p className="text-xs tabular-nums" style={{ color: "var(--text-muted)" }}>
                    {selectedIndex?.value?.toLocaleString("en-IN")} ·{" "}
                    <span className={selectedIndex?.change_pct >= 0 ? "text-emerald-600 font-semibold" : "text-rose-600 font-semibold"}>
                      {formatPct(selectedIndex?.change_pct)}
                    </span>{" "}
                    · {selectedIndex?.market_status}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {indices.map((idx, i) => (
                  <button
                    key={idx.symbol}
                    onClick={() => setActiveIndexIdx(i)}
                    className="px-3 py-1 rounded-md text-xs font-semibold transition"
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

            <div className="h-64">
              {selectedIndex && (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={selectedIndex.history}>
                    <defs>
                      <linearGradient id="indigoAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#0ea5e9" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="date" stroke="#64748b" fontSize={12} />
                    <YAxis domain={["auto", "auto"]} stroke="#64748b" fontSize={12} width={60} />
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
                      strokeWidth={2.5}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 rounded-xl border p-5 shadow-xs space-y-3" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">{portfolio ? "Portfolio Sector Mix" : "Tracked Sector Mix"}</h2>
              <span className="text-xs" style={{ color: "var(--text-muted)" }}>Share %</span>
            </div>

            {sectorRows.length > 0 ? (
              <>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie data={sectorRows} dataKey="pct" nameKey="name" innerRadius={42} outerRadius={66} paddingAngle={2}>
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

                <div className="space-y-2.5">
                  {sectorRows.map((row: any, i: number) => (
                    <div key={row.name} className="text-xs space-y-1">
                      <div className="flex justify-between">
                        <span className="flex items-center gap-1.5 truncate pr-2" style={{ color: "var(--text-secondary)" }}>
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                          <span className="truncate">{row.name}</span>
                        </span>
                        <span className="font-semibold tabular-nums">{row.pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
                        <div className="h-full rounded-full" style={{ width: `${row.pct}%`, background: DONUT_COLORS[i % DONUT_COLORS.length] }} />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="h-56 flex flex-col items-center justify-center text-center px-4 space-y-2">
                <p className="text-sm font-medium" style={{ color: "var(--text-secondary)" }}>
                  {pick4(
                    lang,
                    "No tracked companies yet",
                    "Sector allocation dekhne ke liye niche stocks add karein",
                    "सेक्टर वितरण देखने के लिए नीचे शेयर जोड़ें",
                    "સેક્ટર વહેંચણી જોવા માટે નીચે શેર ઉમેરો"
                  )}
                </p>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  {pick4(
                    lang,
                    "Add stocks to your Tracked Companies list below or load your Portfolio to see sector allocation.",
                    "Track list mein companies add karein ya Portfolio kholein.",
                    "अपनी ट्रैक लिस्ट में कंपनियां जोड़ें या पोर्टफोलियो लोड करें।",
                    "તમારી ટ્રેક લિસ્ટમાં કંપનીઓ ઉમેરો અથવા પોર્ટફોલિયો ખોલો."
                  )}
                </p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* ROW 3: USER-DRIVEN TRACKED COMPANIES (MANUAL SEARCH & ADD) + WATCHLIST */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-indigo-500/15 text-indigo-600 flex items-center justify-center">
                <BookmarkPlus className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-base font-bold">
                  {pick4(lang, "My Tracked Companies", "My Tracked Companies", "मेरी ट्रैक की गई कंपनियां", "મારી ટ્રેક કરેલી કંપનીઓ")}
                </h2>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  {pick4(
                    lang,
                    "Manually search and pin companies you want to track here",
                    "Apni pasand ke stocks manual search karke add karein",
                    "अपनी पसंद के शेयर खोजकर यहाँ पिन करें",
                    "તમારી પસંદના શેર શોધીને અહીં પિન કરો"
                  )}
                </p>
              </div>
            </div>

            {trackedSymbols.length > 0 && (
              <button
                onClick={() => setTrackedSymbols([])}
                className="text-xs font-medium px-2.5 py-1 rounded-md border hover:opacity-80"
                style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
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
              "+ Search & add any NSE/BSE company to track (e.g. TCS, VEDL, SBIN)...",
              "+ Track list mein add karne ke liye stock search karein (e.g. TCS, VEDL, SBIN)...",
              "+ ट्रैक लिस्ट में जोड़ने के लिए शेयर खोजें (जैसे TCS, VEDL, SBIN)...",
              "+ ટ્રેક લિસ્ટમાં ઉમેરવા શેર શોધો (જેમ કે TCS, VEDL, SBIN)..."
            )}
          />

          {loadingTracked && trackedRows.length === 0 ? (
            <div className="p-6 text-center text-sm animate-pulse" style={{ color: "var(--text-muted)" }}>
              Fetching latest market data for your tracked companies...
            </div>
          ) : trackedRows.length === 0 ? (
            <div
              className="rounded-xl border border-dashed p-8 text-center space-y-2"
              style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
            >
              <Plus className="w-6 h-6 mx-auto opacity-50" />
              <div className="text-sm font-semibold">
                {pick4(lang, "Your tracked list is empty", "Aapki track list khali hai", "आपकी ट्रैक लिस्ट खाली है", "તમારી ટ્રેક લિસ્ટ ખાલી છે")}
              </div>
              <p className="text-xs max-w-md mx-auto" style={{ color: "var(--text-muted)" }}>
                {pick4(
                  lang,
                  "Use the search input above to add any listed Indian company, or visit the Screener / Compare pages.",
                  "Upar search bar se koi bhi company add karein ya full Screener kholein.",
                  "ऊपर सर्च बॉक्स से कोई भी कंपनी जोड़ें या Screener / Compare पेज देखें।",
                  "ઉપરના સર્ચ બોક્સમાંથી કોઈપણ કંપની ઉમેરો અથવા Screener / Compare પેજ જુઓ."
                )}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                    <th className="py-2 pr-2 font-semibold">Company</th>
                    <th className="py-2 px-2 text-right font-semibold">Price</th>
                    <th className="py-2 px-2 text-right font-semibold">P/E</th>
                    <th className="py-2 px-2 text-right font-semibold">ROE %</th>
                    <th className="py-2 px-2 text-center font-semibold">Score</th>
                    <th className="py-2 pl-2 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {trackedRows.map((s) => (
                    <tr key={s.symbol} className="border-b last:border-b-0 hover:bg-slate-500/5" style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="py-3 pr-2 font-semibold">
                        <Link
                          href={`/stocks/${s.symbol}`}
                          onClick={() => openStockTab(s.symbol, s.short_name)}
                          className="flex items-center gap-2.5 hover:underline"
                        >
                          <CompanyLogo symbol={s.symbol} name={s.company_name} website={s.website} initials={s.logo_initials} size="md" />
                          <div>
                            <div>{s.short_name}</div>
                            <div className="text-xs font-mono font-normal" style={{ color: "var(--text-muted)" }}>
                              {s.symbol} · {formatCr(s.market_cap_cr)}
                            </div>
                          </div>
                        </Link>
                      </td>
                      <td className="py-3 px-2 text-right">
                        <div className="font-semibold">{formatINR(s.current_price)}</div>
                        <div className={`text-xs font-medium ${s.daily_change_pct >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                          {formatPct(s.daily_change_pct)}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-right">{s.pe_ratio ?? "—"}x</td>
                      <td className="py-3 px-2 text-right">{s.roe_pct ?? "—"}%</td>
                      <td className="py-3 px-2 text-center">
                        <ScoreRing score={s.fundamental_score} size={36} />
                      </td>
                      <td className="py-3 pl-2 text-right">
                        <button
                          onClick={() => removeTrackedStock(s.symbol)}
                          className="text-rose-500 hover:opacity-80 p-1.5"
                          title={`Remove ${s.symbol}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-indigo-500/15 text-indigo-600 flex items-center justify-center">
                <Eye className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold">{tr(lang, "watchlistSection")}</h2>
            </div>
            <Link href="/watchlist" className="text-xs font-semibold hover:underline" style={{ color: "var(--accent)" }}>
              Manage →
            </Link>
          </div>

          {!user || !watchlist ? (
            <div className="rounded-xl border p-5 space-y-3" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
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
                  className="px-4 py-2 rounded-lg text-sm font-semibold"
                  style={{ background: "var(--accent)", color: "#ffffff" }}
                >
                  {tr(lang, "signIn")}
                </button>
                <button
                  onClick={() => demoLogin()}
                  className="px-4 py-2 rounded-lg border text-sm font-semibold"
                  style={{ borderColor: "var(--border-strong)", background: "var(--bg-surface)" }}
                >
                  {tr(lang, "demoLogin")}
                </button>
              </div>
            </div>
          ) : watchlist.items?.length === 0 ? (
            <div className="text-sm py-8 text-center" style={{ color: "var(--text-muted)" }}>
              Your watchlist is empty. <Link href="/watchlist" className="underline text-indigo-600">Add stocks</Link>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead>
                  <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                    <th className="py-2 pr-2 font-semibold">Stock</th>
                    <th className="py-2 px-2 text-right font-semibold">Price</th>
                    <th className="py-2 px-2 text-right font-semibold">Score</th>
                  </tr>
                </thead>
                <tbody>
                  {watchlist.items.map((w: any) => (
                    <tr key={w.id} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="py-3 pr-2 font-semibold">
                        <Link href={`/stocks/${w.symbol}`} onClick={() => openStockTab(w.symbol, w.short_name)} className="flex items-center gap-2 hover:underline">
                          <CompanyLogo symbol={w.symbol} name={w.short_name} website={w.website} initials={w.logo_initials} size="sm" />
                          <span>{w.short_name}</span>
                        </Link>
                      </td>
                      <td className="py-3 px-2 text-right">
                        {formatINR(w.current_price)}{" "}
                        <span className={`text-xs ${w.daily_change_pct >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                          ({formatPct(w.daily_change_pct)})
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right font-bold">{w.fundamental_score}/100</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
