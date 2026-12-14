"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertOctagon,
  ArrowUpRight,
  BookmarkPlus,
  Bot,
  Calculator,
  CheckCircle2,
  ExternalLink,
  FileSpreadsheet,
  GitCompareArrows,
  LayoutGrid,
  Newspaper,
  Percent,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
} from "lucide-react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  Pie,
  PieChart,
  PolarAngleAxis,
  PolarGrid,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatCr, formatINR, formatPct } from "@/lib/api";
import { pickBi } from "@/lib/i18n";
import { DcfValuationPanel } from "./DcfValuationPanel";
import { AiResearchPanel } from "./AiResearchPanel";
import { CompanyLogo } from "./CompanyLogo";
import { ScoreRing } from "./ScoreRing";
import { ScreenerPriceChart } from "./ScreenerPriceChart";
import { SimpleBeginnerGuide } from "./SimpleBeginnerGuide";

export type StockTabKey =
  | "simple_guide"
  | "overview"
  | "fundamentals"
  | "statements"
  | "ratios"
  | "cashflow"
  | "management"
  | "competitors"
  | "valuation"
  | "news"
  | "ai_research";

const SECTIONS: { key: StockTabKey; en: string; hi: string; hindi: string; gu: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: "simple_guide", en: "Simple Guide", hi: "Simple Guide", hindi: "सरल समझ", gu: "સરળ સમજૂતી", icon: Bot },
  { key: "overview", en: "Overview", hi: "Overview", hindi: "सारांश", gu: "સારાંશ", icon: LayoutGrid },
  { key: "fundamentals", en: "Growth & Charts", hi: "Growth & Charts", hindi: "ग्रोथ व चार्ट", gu: "ગ્રોથ અને ચાર્ટ", icon: TrendingUp },
  { key: "statements", en: "Statements", hi: "Statements", hindi: "विवरण", gu: "હિસાબો", icon: FileSpreadsheet },
  { key: "ratios", en: "Ratios", hi: "Ratios", hindi: "अनुपात", gu: "રેશિયો", icon: Percent },
  { key: "cashflow", en: "Cash Flow", hi: "Cash Flow", hindi: "कैश फ्लो", gu: "કેશ ફ્લો", icon: Wallet },
  { key: "management", en: "Shareholding", hi: "Shareholding", hindi: "शेयरधारिता", gu: "શેરહોલ્ડિંગ", icon: Users },
  { key: "competitors", en: "Peers", hi: "Peers", hindi: "प्रतिस्पर्धी", gu: "હરીફો", icon: GitCompareArrows },
  { key: "valuation", en: "Valuation", hi: "Valuation", hindi: "मूल्यांकन", gu: "મૂલ્યાંકન", icon: Calculator },
  { key: "news", en: "News", hi: "News", hindi: "समाचार", gu: "સમાચાર", icon: Newspaper },
  { key: "ai_research", en: "AI Research", hi: "AI Research", hindi: "AI रिसर्च", gu: "AI રિસર્ચ", icon: Sparkles },
];

const SCORE_COLORS = ["#4f46e5", "#10b981", "#0ea5e9", "#8b5cf6", "#14b8a6", "#f59e0b", "#ec4899"];
const SHARE_COLORS = ["#4f46e5", "#10b981", "#0ea5e9", "#f59e0b"];

function fmtUnit(val: number | null | undefined, suffix = "%"): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "N/A";
  return `${val}${suffix}`;
}

function pickCagrDisplay(
  cagrs: Record<string, any>,
  prefix: "revenue" | "profit" | "operating_profit" | "eps",
  titlePrefix: string
): { label: string; value: string } {
  const v5 = cagrs[`${prefix}_5y`];
  const v4 = cagrs[`${prefix}_4y`];
  const v3 = cagrs[`${prefix}_3y`];
  const v1 = cagrs[`${prefix}_yoy`];
  if (v5 !== null && v5 !== undefined) return { label: `${titlePrefix} 5Y`, value: `${v5}%` };
  if (v4 !== null && v4 !== undefined) return { label: `${titlePrefix} 4Y`, value: `${v4}%` };
  if (v3 !== null && v3 !== undefined) return { label: `${titlePrefix} 3Y`, value: `${v3}%` };
  if (v1 !== null && v1 !== undefined) return { label: `${titlePrefix} YoY`, value: `${v1}%` };
  return { label: `${titlePrefix} 3Y / 5Y`, value: "N/A" };
}

export function StockDetailTerminal({
  symbol,
  initialTab = "simple_guide",
}: {
  symbol: string;
  initialTab?: StockTabKey;
}) {
  const { lang, tryLive, token, setAuthModalOpen, openStockTab, openTabs } = useApp();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeNav, setActiveNav] = useState<StockTabKey>(initialTab);
  const [stickyTop, setStickyTop] = useState<number>(57);
  const [statementView, setStatementView] = useState<"annual_pnl" | "quarterly_pnl" | "balance_sheet" | "cash_flow">("annual_pnl");
  const [ratioCategory, setRatioCategory] = useState<string>("All");
  const [watchlistMsg, setWatchlistMsg] = useState("");
  const [showMatchTable, setShowMatchTable] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const navBtnRefs = useRef<Partial<Record<StockTabKey, HTMLButtonElement | null>>>({});

  useEffect(() => {
    const updateOffset = () => {
      const hdr = document.getElementById("app-main-header");
      if (hdr) setStickyTop(hdr.getBoundingClientRect().height);
    };
    updateOffset();
    window.addEventListener("resize", updateOffset);
    return () => window.removeEventListener("resize", updateOffset);
  }, [openTabs.length, data]);

  useEffect(() => {
    if (!data) return;
    const onScroll = () => {
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40) {
        setActiveNav("ai_research");
        return;
      }
      const threshold = stickyTop + 88;
      let current: StockTabKey = "simple_guide";
      for (const sec of SECTIONS) {
        const el = document.getElementById(`sec-${sec.key}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= threshold) {
            current = sec.key;
          }
        }
      }
      setActiveNav(current);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [data, stickyTop]);

  useEffect(() => {
    const btn = navBtnRefs.current[activeNav];
    if (btn) {
      btn.scrollIntoView({ inline: "nearest", block: "nearest", behavior: "smooth" });
    }
  }, [activeNav]);

  useEffect(() => {
    setLoading(true);
    setError("");
    apiFetch(`/api/stocks/${symbol}?try_live=${tryLive}`)
      .then((res) => {
        setData(res);
        if (res?.company?.symbol) {
          openStockTab(res.company.symbol, res.company.short_name);
        }
      })
      .catch((err) => setError(err?.message || "Failed to load stock data"))
      .finally(() => setLoading(false));
  }, [symbol, tryLive, reloadTick]);

  const scrollToSection = (key: StockTabKey) => {
    setActiveNav(key);
    const el = document.getElementById(`sec-${key}`);
    if (el) {
      const y = el.getBoundingClientRect().top + window.scrollY - stickyTop - 62;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    }
  };

  useEffect(() => {
    if (!loading && data && initialTab !== "overview") {
      setTimeout(() => scrollToSection(initialTab), 80);
    }
  }, [loading, data, initialTab]);

  const addToWatchlist = async () => {
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    try {
      await apiFetch("/api/watchlist", {
        method: "POST",
        body: JSON.stringify({ symbol: data.company.symbol, exchange: data.company.exchange }),
      }, token);
      setWatchlistMsg(lang === "hi" ? "Saved!" : "Saved!");
      setTimeout(() => setWatchlistMsg(""), 2500);
    } catch (err: any) {
      setWatchlistMsg(err?.message || "Failed");
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border p-12 text-center" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="text-sm animate-pulse" style={{ color: "var(--text-muted)" }}>
          {lang === "hi" ? `${symbol} ka complete analysis load ho raha hai...` : `Loading full equity research for ${symbol}...`}
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 flex flex-wrap items-center justify-between gap-3 text-sm text-rose-500">
        <span>{error || "Stock not found"}</span>
        <button
          type="button"
          onClick={() => setReloadTick((n) => n + 1)}
          className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 text-white hover:opacity-90 transition"
        >
          {lang === "hi" ? "Dobara Try Karein" : "Retry"}
        </button>
      </div>
    );
  }

  const { company, fundamentals, ratios, growth, management, red_flags, score, valuation, competitors, simple_guide, ai_report, news } = data;
  const prov = company.provenance;
  const pricePosPct =
    company.week_52_high > company.week_52_low
      ? Math.min(100, Math.max(0, ((company.current_price - company.week_52_low) / (company.week_52_high - company.week_52_low)) * 100))
      : 50;

  const radarData = score.categories.map((cat: any) => ({
    subject: cat.name.en.split(" ")[0],
    pct: Math.round((cat.score / cat.max_score) * 100),
  }));

  const shareholdingRows = [
    { name: "Promoter", value: management.shareholding.promoter_pct },
    { name: "FII", value: management.shareholding.fii_pct },
    { name: "DII", value: management.shareholding.dii_pct },
    { name: "Public", value: management.shareholding.public_pct },
  ].filter((d) => d.value > 0);

  const recentAnnual = (fundamentals.annual_pnl || []).slice(-6);
  const annualProfitRows = recentAnnual.map((row: any, idx: number) => {
    const prev = idx > 0 ? recentAnnual[idx - 1] : null;
    const rev = row.revenue ?? null;
    const np = row.net_profit ?? null;
    const prevNp = prev?.net_profit ?? null;
    const yoyPct =
      np !== null && prevNp !== null && Math.abs(prevNp) > 0
        ? Math.round(((np - prevNp) / Math.abs(prevNp)) * 1000) / 10
        : null;
    const per100 =
      rev !== null && rev > 0 && np !== null
        ? Math.round((np / rev) * 1000) / 10
        : row.npm_pct ?? null;
    return {
      period: row.period,
      revenue: rev,
      net_profit: np,
      yoy_pct: yoyPct,
      per100,
    };
  });
  const maxAbsProfit = Math.max(
    1,
    ...annualProfitRows.map((r: any) => Math.abs(r.net_profit || 0))
  );
  const latestYr = annualProfitRows[annualProfitRows.length - 1];
  const firstYr = annualProfitRows[0];
  const profitGrewOverall =
    latestYr?.net_profit != null &&
    firstYr?.net_profit != null &&
    latestYr.net_profit > firstYr.net_profit;

  const dcf = valuation?.dcf || {};
  const fairVal = dcf.intrinsic_value_per_share ?? dcf.base_value ?? null;
  const mosPct = dcf.margin_of_safety_pct ?? null;
  const stance = ai_report?.investment_stance || "WATCHLIST";
  const topStanceMap: Record<string, { badgeCls: string; headlineEn: string; headlineHi: string }> = {
    "BUY CANDIDATE": {
      badgeCls: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30",
      headlineEn: "YES — Strong Buy Candidate (Good Quality + Attractive/Fair Value)",
      headlineHi: "HAAN — Kharidne ke liye achha stock hai (Fundamentals strong hain aur price sahi hai)",
    },
    "WAIT FOR BETTER VALUATION": {
      badgeCls: "bg-amber-500/15 text-amber-600 border-amber-500/30",
      headlineEn: "HOLD / WAIT — Good Business, Wait for Lower Price Before Buying",
      headlineHi: "RUKEN / INTEZAAR KAREIN — Company achhi hai, par abhi price mehenga hai; girawat par dekhein",
    },
    WATCHLIST: {
      badgeCls: "bg-indigo-500/15 text-indigo-600 border-indigo-500/30",
      headlineEn: "WATCHLIST — Decent Fundamentals; Track Next Quarterly Results",
      headlineHi: "WATCHLIST — Company theek hai; kharidne se pehle agle quarterly nateeje track karein",
    },
    "AVOID / HIGH RISK": {
      badgeCls: "bg-rose-500/15 text-rose-600 border-rose-500/30",
      headlineEn: "NO / AVOID — Elevated Financial, Debt or Governance Risk",
      headlineHi: "NAHI / BACHEIN — High risk dikh raha hai (karz, loss ya red flags); abhi door rahein",
    },
    "INSUFFICIENT DATA": {
      badgeCls: "bg-slate-500/15 text-slate-500 border-slate-500/30",
      headlineEn: "WAIT — Complete Financial Data Not Yet Available",
      headlineHi: "ABHI DATA POORA NAHI HAI — Poori jankari aane par hi decision lein",
    },
  };
  const topVerdict = topStanceMap[stance] || topStanceMap.WATCHLIST;

  return (
    <div className="space-y-6">
      {/* COMPANY HEADER */}
      <div className="rounded-2xl border p-5 shadow-xs" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <CompanyLogo symbol={company.symbol} website={company.website} initials={company.logo_initials} size="lg" />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl md:text-2xl font-bold tracking-tight">{company.company_name}</h1>
                <span className="font-mono text-xs px-2 py-0.5 rounded-md border font-semibold" style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}>
                  {company.symbol} · {company.exchange}
                </span>
              </div>
              <div className="text-xs mt-1 flex flex-wrap items-center gap-3" style={{ color: "var(--text-muted)" }}>
                <span>{company.sector} → {company.industry}</span>
                <span>BSE: {company.bse_code}</span>
                <a href={company.nse_url} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1" style={{ color: "var(--accent)" }}>
                  NSE <ExternalLink className="w-3 h-3" />
                </a>
                {prov.provider_match?.screener_url && (
                  <a href={prov.provider_match.screener_url} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1 text-emerald-600 font-medium">
                    Screener.in <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                <a href={company.website} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1" style={{ color: "var(--accent)" }}>
                  Website <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right tabular-nums">
              <div className="text-2xl font-bold">{formatINR(company.current_price)}</div>
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                <span className={company.daily_change_pct >= 0 ? "text-emerald-600 font-semibold" : "text-rose-600 font-semibold"}>
                  {formatPct(company.daily_change_pct)}
                </span>
                {" · "}MCap {formatCr(ratios.market_cap_cr)}
              </div>
            </div>
            <button
              onClick={addToWatchlist}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition hover:opacity-90"
              style={{ background: "var(--accent)", color: "#ffffff" }}
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>{watchlistMsg || "Watchlist"}</span>
            </button>
          </div>
        </div>

        <div className="mt-4 pt-3 border-t flex flex-wrap items-center justify-between gap-3 text-xs" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className={`w-1.5 h-1.5 rounded-full ${prov.is_live_quote ? "bg-emerald-500" : "bg-amber-500"}`} />
              {pickBi(lang, prov.freshness_label)}
            </span>
            <span>· {prov.source} · {prov.statement_type} ({prov.currency} {prov.unit})</span>
          </div>

          <div className="flex items-center gap-2 tabular-nums">
            <span>52W: {formatINR(company.week_52_low, 0)}</span>
            <div className="w-28 h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
              <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pricePosPct}%` }} />
            </div>
            <span>{formatINR(company.week_52_high, 0)}</span>
          </div>
        </div>

        {prov.provider_match && (
          <div className="mt-3 pt-3 border-t space-y-2.5" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                  {lang === "hi" ? "Data Providers Matched:" : "Multi-Provider Match:"}
                </span>
                {(prov.provider_match.providers_active || []).map((pName: string) => (
                  <span
                    key={pName}
                    className="px-2 py-0.5 rounded-md border text-xs font-semibold bg-emerald-500/10 text-emerald-600 border-emerald-500/25"
                  >
                    ✓ {pName}
                  </span>
                ))}
                <span
                  className={`px-2 py-0.5 rounded-md text-xs font-semibold ${
                    prov.provider_match.overall_status === "Verified Match"
                      ? "bg-indigo-500/15 text-indigo-600"
                      : prov.provider_match.overall_status === "Minor Variance"
                      ? "bg-amber-500/15 text-amber-600"
                      : "bg-slate-500/15 text-slate-500"
                  }`}
                >
                  {prov.provider_match.overall_status} ({prov.provider_match.matched_count}/{prov.provider_match.checked_count} cross-checked)
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowMatchTable((prev) => !prev)}
                className="text-xs font-semibold hover:underline"
                style={{ color: "var(--accent)" }}
              >
                {showMatchTable ? "Hide Provider Comparison ▲" : "Show Provider Comparison ▼"}
              </button>
            </div>

            {showMatchTable && (
              <div className="overflow-x-auto rounded-lg border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                <table className="w-full text-xs tabular-nums">
                  <thead>
                    <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                      <th className="py-2 px-3 font-semibold">Metric</th>
                      <th className="py-2 px-3 text-right font-semibold">Screener.in</th>
                      <th className="py-2 px-3 text-right font-semibold">Yahoo Finance</th>
                      <th className="py-2 px-3 text-right font-semibold">Reference</th>
                      <th className="py-2 px-3 text-right font-semibold">Used Value</th>
                      <th className="py-2 px-3 text-right font-semibold">Match Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(prov.provider_match.rows || []).map((mr: any) => (
                      <tr key={mr.metric} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                        <td className="py-1.5 px-3 font-medium">{mr.metric} ({mr.unit})</td>
                        <td className="py-1.5 px-3 text-right">{mr.screener !== null ? mr.screener.toLocaleString("en-IN") : "—"}</td>
                        <td className="py-1.5 px-3 text-right">{mr.yahoo !== null ? mr.yahoo.toLocaleString("en-IN") : "—"}</td>
                        <td className="py-1.5 px-3 text-right">{mr.reference !== null ? mr.reference.toLocaleString("en-IN") : "—"}</td>
                        <td className="py-1.5 px-3 text-right font-bold">{mr.selected !== null ? mr.selected.toLocaleString("en-IN") : "—"}</td>
                        <td className="py-1.5 px-3 text-right">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              mr.status === "Matched"
                                ? "bg-emerald-500/15 text-emerald-600"
                                : mr.status === "Minor Variance"
                                ? "bg-amber-500/15 text-amber-600"
                                : mr.status === "Divergence"
                                ? "bg-rose-500/15 text-rose-600"
                                : "bg-slate-500/10 text-slate-500"
                            }`}
                          >
                            {mr.status}{mr.variance_pct !== null ? ` (${mr.variance_pct}%)` : ""}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {prov.conflict_notes?.length > 0 && (
              <div className="text-xs text-amber-600 space-y-0.5">
                {prov.conflict_notes.map((c: string, i: number) => (
                  <div key={i}>⚠ {c}</div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* STICKY DIRECT-SCROLL SECTION JUMP BAR */}
      <div
        className="sticky z-30 py-2"
        style={{ top: stickyTop }}
      >
        <div
          className="rounded-xl border p-1.5 shadow-sm backdrop-blur-md"
          style={{
            background: "color-mix(in srgb, var(--bg-surface) 92%, transparent)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div className="flex items-center lg:justify-between gap-1 overflow-x-auto no-scrollbar">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const isActive = activeNav === s.key;
              return (
                <button
                  key={s.key}
                  ref={(el) => {
                    navBtnRefs.current[s.key] = el;
                  }}
                  type="button"
                  onClick={() => scrollToSection(s.key)}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all touch-manipulation cursor-pointer ${
                    isActive ? "shadow-xs" : "hover:opacity-90"
                  }`}
                  style={
                    isActive
                      ? { background: "var(--accent)", color: "#ffffff" }
                      : { color: "var(--text-secondary)", background: "transparent" }
                  }
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{pickBi(lang, s)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* TOP 4 VIBRANT KPI CARDS (Home Screen Style) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl p-4 text-white shadow-xs flex items-center justify-between gap-2" style={{ background: "linear-gradient(135deg, #4f46e5 0%, #6366f1 100%)" }}>
          <div className="space-y-1">
            <div className="text-xs font-medium text-white/85 uppercase">{lang === "hi" ? "Company Keemat & Share" : "Market Cap & Price"}</div>
            <div className="text-xl font-bold tabular-nums">{formatCr(ratios.market_cap_cr)}</div>
            <div className="text-xs text-white/95 tabular-nums">{formatINR(company.current_price)} ({formatPct(company.daily_change_pct)})</div>
            <div className="text-[11px] text-white/80">{lang === "hi" ? "Kul market value" : "Total market size"}</div>
          </div>
          <div className="w-16 h-12 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={fundamentals.annual_pnl}>
                <Area type="monotone" dataKey="revenue" stroke="#fff" fill="rgba(255,255,255,0.25)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl p-4 text-white shadow-xs flex items-center justify-between gap-2" style={{ background: "linear-gradient(135deg, #10b981 0%, #059669 100%)" }}>
          <div className="space-y-1">
            <div className="text-xs font-medium text-white/85 uppercase">{lang === "hi" ? "Paise Par Return (ROE/ROCE)" : "ROE & ROCE"}</div>
            <div className="text-xl font-bold tabular-nums">
              {fmtUnit(ratios.roe_pct, "%")} <span className="text-sm font-normal text-white/80">/ {fmtUnit(ratios.roce_pct, "%")}</span>
            </div>
            <div className="text-xs text-white/95">OPM: {fmtUnit(ratios.opm_pct, "%")}</div>
            <div className="text-[11px] text-white/80">{lang === "hi" ? "Har ₹100 par munafa" : "Capital efficiency"}</div>
          </div>
          <div className="w-16 h-12 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fundamentals.annual_pnl}>
                <Bar dataKey="net_profit" fill="rgba(255,255,255,0.8)" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl p-4 text-white shadow-xs flex items-center justify-between gap-2" style={{ background: "linear-gradient(135deg, #f59e0b 0%, #d97706 100%)" }}>
          <div className="space-y-1">
            <div className="text-xs font-medium text-white/85 uppercase">{lang === "hi" ? "Sasta Ya Mehenga (DCF)" : "Valuation & DCF"}</div>
            <div className="text-xl font-bold tabular-nums">P/E {fmtUnit(ratios.pe_ratio, "x")}</div>
            <div className="text-xs text-white/95 tabular-nums">{lang === "hi" ? "Asli Value:" : "DCF Base:"} {formatINR(valuation.dcf.base_value, 0)}</div>
            <div className="text-[11px] text-white/85">{valuation.valuation_status}</div>
          </div>
        </div>

        <div className="rounded-xl p-4 text-white shadow-xs flex items-center justify-between gap-2" style={{ background: "linear-gradient(135deg, #0ea5e9 0%, #0284c7 100%)" }}>
          <div className="space-y-1">
            <div className="text-xs font-medium text-white/85 uppercase">{lang === "hi" ? "Overall Mazbooti Score" : "Fundamental Score"}</div>
            <div className="text-xl font-bold tabular-nums">{score.overall_score} / 100</div>
            <div className="text-xs font-semibold text-white/95">{ai_report.investment_stance}</div>
            <div className="text-[11px] text-white/80">{lang === "hi" ? "100 mein se health score" : "Quality + valuation check"}</div>
          </div>
          <div className="bg-white/20 rounded-full p-1">
            <ScoreRing score={score.overall_score} size={44} />
          </div>
        </div>
      </section>

      {/* FIRST SEGMENT: SIMPLE 4-LANGUAGE BEGINNER GUIDE */}
      <SimpleBeginnerGuide guide={simple_guide} />

      {/* SCREENER.IN-STYLE HISTORICAL LAUNCH PRICE + DMA CHART */}
      <ScreenerPriceChart symbol={company.symbol} />

      {/* SECTION 1: TOP AI CONCLUSION + YEARLY PROFIT SUMMARY + OVERVIEW */}
      <section id="sec-overview" className="scroll-mt-32 space-y-5">
        {/* TOP BEGINNER SUMMARY: AI CONCLUSION (BUY OR NOT) + EVERY YEAR PROFIT */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Card 1: AI Equity Research Conclusion (7 cols) */}
          <div className="lg:col-span-7 rounded-2xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-600">
                  <Bot className="w-4 h-4" />
                  <span>{lang === "hi" ? "AI Equity Research Conclusion — Kharidna Chahiye Ya Nahi?" : "AI Equity Research Conclusion — Buy or Not?"}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <span className={`px-3 py-1 rounded-full text-xs font-bold border uppercase tracking-wide ${topVerdict.badgeCls}`}>
                    {stance}
                  </span>
                  <span className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
                    {ai_report.research_label}
                  </span>
                  <span className="text-xs px-2 py-0.5 rounded-md font-semibold" style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)" }}>
                    Score: {score.overall_score}/100
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => scrollToSection("ai_research")}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition hover:opacity-90 shrink-0"
                style={{ background: "var(--accent)", color: "#ffffff" }}
              >
                {lang === "hi" ? "Poora AI Report ↓" : "Full AI Report ↓"}
              </button>
            </div>

            <div className={`rounded-xl border px-3.5 py-2.5 text-sm font-semibold ${topVerdict.badgeCls}`}>
              {lang === "hi" ? topVerdict.headlineHi : topVerdict.headlineEn}
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-center tabular-nums">
              <div className="rounded-xl border p-2.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{lang === "hi" ? "Abhi Ka Price" : "Current Price"}</div>
                <div className="text-sm font-bold mt-0.5">{formatINR(company.current_price)}</div>
              </div>
              <div className="rounded-xl border p-2.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{lang === "hi" ? "Sahi Price (Fair Value)" : "Fair Value (DCF)"}</div>
                <div className="text-sm font-bold mt-0.5">{fairVal != null ? formatINR(fairVal, 0) : "N/A"}</div>
              </div>
              <div className="rounded-xl border p-2.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{lang === "hi" ? "Sasta / Mehenga" : "Margin of Safety"}</div>
                <div className={`text-sm font-bold mt-0.5 ${mosPct != null && mosPct >= 0 ? "text-emerald-600" : "text-rose-500"}`}>
                  {mosPct != null ? `${mosPct > 0 ? "+" : ""}${mosPct}%` : "N/A"}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-emerald-600 uppercase">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{lang === "hi" ? "Kyun Kharidein (Positives)" : "Why Consider Buying"}</span>
                </div>
                <ul className="space-y-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {((ai_report.why_consider_buying as any)?.[lang] || ai_report.why_consider_buying?.[lang === "en" ? "en" : "hi"] || []).slice(0, 2).map((pt: string, i: number) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 font-bold text-rose-500 uppercase">
                  <XCircle className="w-3.5 h-3.5" />
                  <span>{lang === "hi" ? "Kyun Bachein (Risks)" : "Why Not / Risks"}</span>
                </div>
                <ul className="space-y-1 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {((ai_report.why_not_buy as any)?.[lang] || ai_report.why_not_buy?.[lang === "en" ? "en" : "hi"] || []).slice(0, 2).map((pt: string, i: number) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Card 2: Every Year Profit Simple Summary (5 cols) */}
          <div className="lg:col-span-5 rounded-2xl border p-5 shadow-xs space-y-3.5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">
                  {lang === "hi" ? "Har Saal Kitna Profit Deti Hai?" : "Every Year Profit (Simple View)"}
                </h2>
                <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                  {lang === "hi"
                    ? "Company har saal kitni bikri (Sales) aur kitna asli munafa (Net Profit) kamati hai"
                    : "Annual Sales vs Net Profit earned by the company each year"}
                </p>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md" style={{ background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                ₹ in Crores
              </span>
            </div>

            {latestYr && (
              <div className="rounded-xl border px-3 py-2 text-xs leading-relaxed" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}>
                {lang === "hi" ? (
                  <>
                    <strong>{latestYr.period}</strong> mein company ne{" "}
                    <strong className={latestYr.net_profit >= 0 ? "text-emerald-600" : "text-rose-500"}>
                      {formatCr(latestYr.net_profit)}
                    </strong>{" "}
                    asli profit kamaya ({firstYr?.period}: {formatCr(firstYr?.net_profit)}).{" "}
                    {latestYr.per100 != null && (
                      <span>Har ₹100 ki kamai par <strong>₹{latestYr.per100}</strong> profit bacha.</span>
                    )}
                  </>
                ) : (
                  <>
                    In <strong>{latestYr.period}</strong>, the company earned{" "}
                    <strong className={latestYr.net_profit >= 0 ? "text-emerald-600" : "text-rose-500"}>
                      {formatCr(latestYr.net_profit)}
                    </strong>{" "}
                    net profit ({profitGrewOverall ? "up" : "vs"} {firstYr?.period}: {formatCr(firstYr?.net_profit)}).{" "}
                    {latestYr.per100 != null && (
                      <span>Keeps <strong>₹{latestYr.per100}</strong> profit per ₹100 of sales.</span>
                    )}
                  </>
                )}
              </div>
            )}

            <div className="space-y-2.5 tabular-nums">
              {annualProfitRows.map((yr: any) => {
                const isProfit = (yr.net_profit || 0) >= 0;
                const barPct = Math.max(4, Math.min(100, Math.round((Math.abs(yr.net_profit || 0) / maxAbsProfit) * 100)));
                return (
                  <div key={yr.period} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold px-2 py-0.5 rounded text-[11px]" style={{ background: "var(--bg-elevated)" }}>
                          {yr.period}
                        </span>
                        <span className="truncate" style={{ color: "var(--text-muted)" }}>
                          {lang === "hi" ? "Bikri:" : "Sales:"} {yr.revenue != null ? `₹${yr.revenue.toLocaleString("en-IN")} Cr` : "N/A"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {yr.yoy_pct !== null && (
                          <span
                            className={`text-[11px] font-semibold px-1.5 py-0.5 rounded ${
                              yr.yoy_pct >= 0 ? "bg-emerald-500/10 text-emerald-600" : "bg-rose-500/10 text-rose-500"
                            }`}
                          >
                            {yr.yoy_pct > 0 ? `+${yr.yoy_pct}%` : `${yr.yoy_pct}%`}
                          </span>
                        )}
                        <span className={`font-bold ${isProfit ? "text-emerald-600" : "text-rose-500"}`}>
                          {yr.net_profit != null ? `₹${yr.net_profit.toLocaleString("en-IN")} Cr` : "N/A"}
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-2 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
                        <div
                          className={`h-full rounded-full ${isProfit ? "bg-emerald-500" : "bg-rose-500"}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                      <span className="text-[11px] w-16 text-right" style={{ color: "var(--text-muted)" }}>
                        {yr.per100 != null ? `${yr.per100}% margin` : ""}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Score Card + Radar Chart (5 cols) */}
          <div className="lg:col-span-5 rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold">{lang === "hi" ? "Company Score Breakdown (100 Mein Se)" : "Fundamental Score Breakdown"}</h2>
              <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 font-semibold">
                {score.data_coverage_pct}% coverage · {score.confidence_level}
              </span>
            </div>

            <div className="flex items-center gap-4">
              <ScoreRing score={score.overall_score} size={56} strokeWidth={4.5} />
              <div>
                <div className="text-2xl font-bold tabular-nums">{score.overall_score} <span className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>/ 100</span></div>
                <div className="text-xs" style={{ color: "var(--text-secondary)" }}>Quality (ex-Val): <strong>{score.quality_only_score}/100</strong></div>
              </div>
            </div>

            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid stroke="rgba(148,163,184,0.3)" />
                  <PolarAngleAxis dataKey="subject" tick={{ fill: "#64748b", fontSize: 10 }} />
                  <Radar name="Score %" dataKey="pct" stroke="#4f46e5" fill="#4f46e5" fillOpacity={0.28} />
                </RadarChart>
              </ResponsiveContainer>
            </div>

            <div className="space-y-2">
              {score.categories.map((cat: any, idx: number) => (
                <div key={cat.key} className="text-xs">
                  <div className="flex justify-between mb-1">
                    <span style={{ color: "var(--text-secondary)" }}>{pickBi(lang, cat.name)}</span>
                    <span className="font-semibold tabular-nums">{cat.score} / {cat.max_score}</span>
                  </div>
                  <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${(cat.score / cat.max_score) * 100}%`, background: SCORE_COLORS[idx % SCORE_COLORS.length] }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Research Verdict, Ratios & Business Model + Pros/Cons (7 cols) */}
          <div className="lg:col-span-7 space-y-5">
            <div className="rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs uppercase tracking-wider font-semibold" style={{ color: "var(--text-muted)" }}>Research Verdict</div>
                  <div className="text-xl font-bold mt-0.5 flex flex-wrap items-center gap-2">
                    <span>{ai_report.research_label}</span>
                    <span className="text-xs px-2.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-600 font-semibold">
                      {ai_report.investment_stance}
                    </span>
                  </div>
                </div>
                <div className="text-right text-xs tabular-nums">
                  <div style={{ color: "var(--text-muted)" }}>DCF Range (Bear – Bull)</div>
                  <div className="font-bold text-sm text-emerald-600">
                    {formatINR(valuation.dcf.bear_value, 0)} – {formatINR(valuation.dcf.bull_value, 0)}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 tabular-nums">
                {[
                  {
                    label: "P/E Ratio",
                    val: ratios.pe_ratio ? `${ratios.pe_ratio}x` : "N/A",
                    hintEn: "Price per ₹1 profit",
                    hintHi: "₹1 kamane ka daam",
                  },
                  {
                    label: "P/B Ratio",
                    val: ratios.pb_ratio ? `${ratios.pb_ratio}x` : "N/A",
                    hintEn: "Price vs Book Value",
                    hintHi: "Sampatti se kitna mehenga",
                  },
                  {
                    label: "ROE",
                    val: ratios.roe_pct !== null ? `${ratios.roe_pct}%` : "N/A",
                    hintEn: "Return on equity",
                    hintHi: "Shareholders paise par munafa",
                  },
                  {
                    label: "ROCE",
                    val: ratios.roce_pct !== null ? `${ratios.roce_pct}%` : "N/A",
                    hintEn: "Total capital return",
                    hintHi: "Kul poonji par return",
                  },
                  {
                    label: "Debt / Equity",
                    val: ratios.debt_to_equity !== null ? `${ratios.debt_to_equity}x` : "N/A",
                    hintEn: "Lower (<1x) is safer",
                    hintHi: "Karz (<1x safe maana jata hai)",
                  },
                  {
                    label: "Sales CAGR",
                    val: fundamentals.cagrs.revenue_5y !== null ? `${fundamentals.cagrs.revenue_5y}% (5Y)` : fundamentals.cagrs.revenue_3y !== null ? `${fundamentals.cagrs.revenue_3y}% (3Y)` : "N/A",
                    hintEn: "Annual revenue growth",
                    hintHi: "Har saal bikri badhne ki speed",
                  },
                  {
                    label: "Profit CAGR",
                    val: fundamentals.cagrs.profit_5y !== null ? `${fundamentals.cagrs.profit_5y}% (5Y)` : fundamentals.cagrs.profit_3y !== null ? `${fundamentals.cagrs.profit_3y}% (3Y)` : "N/A",
                    hintEn: "Annual profit growth",
                    hintHi: "Har saal profit badhne ki speed",
                  },
                  {
                    label: "Div. Yield",
                    val: ratios.dividend_yield_pct !== null ? `${ratios.dividend_yield_pct}%` : "N/A",
                    hintEn: "Yearly cash dividend",
                    hintHi: "Saalana cash dividend %",
                  },
                ].map((m) => (
                  <div key={m.label} className="rounded-lg border p-2.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>{m.label}</div>
                    <div className="text-sm font-bold mt-0.5">{m.val}</div>
                    <div className="text-[11px] mt-0.5 leading-tight" style={{ color: "var(--text-muted)" }}>
                      {lang === "hi" ? m.hintHi : m.hintEn}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                <p><strong style={{ color: "var(--text-primary)" }}>{lang === "hi" ? "Business:" : "Overview:"}</strong> {pickBi(lang, company.about)}</p>
                <p><strong style={{ color: "var(--text-primary)" }}>{lang === "hi" ? "Model:" : "Model:"}</strong> {pickBi(lang, company.business_model)}</p>
                <p><strong style={{ color: "var(--text-primary)" }}>Moat:</strong> {pickBi(lang, company.moat)}</p>
              </div>
            </div>

            {/* Screener.in-Style Pros & Cons */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 mb-2 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{lang === "hi" ? "Pros / Positive Points" : "Pros (Why Consider)"}</span>
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {((ai_report.why_consider_buying as any)?.[lang] || ai_report.why_consider_buying?.[lang === "en" ? "en" : "hi"] || []).map((b: string, i: number) => (
                    <li key={i}>• {b}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-rose-600 mb-2 flex items-center gap-1.5">
                  <AlertOctagon className="w-4 h-4" />
                  <span>{lang === "hi" ? "Cons / Key Risks" : "Cons (Risks & Cautions)"}</span>
                </h3>
                <ul className="space-y-1.5 text-xs">
                  {((ai_report.why_not_buy as any)?.[lang] || ai_report.why_not_buy?.[lang === "en" ? "en" : "hi"] || []).map((w: string, i: number) => (
                    <li key={i}>• {w}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: FUNDAMENTALS, GRADIENT CHART, GROWTH & RED FLAGS */}
      <section id="sec-fundamentals" className="scroll-mt-32 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="rounded-xl border p-5 shadow-xs space-y-3" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <h2 className="text-sm font-bold flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-indigo-600" />
              <span>{lang === "hi" ? "Historical Growth aur Aage ke Scenarios" : "Historical Growth & Scenarios"}</span>
            </h2>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {lang === "hi"
                ? "CAGR ka matlab har saal average kitne % se bikri aur profit badha hai."
                : "CAGR shows the average yearly compounding rate of sales, profit, and EPS."}
            </p>
            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
                <div style={{ color: "var(--text-muted)" }}>
                  {fundamentals.cagrs.revenue_5y !== null && fundamentals.cagrs.revenue_5y !== undefined
                    ? "Rev 3Y / 5Y"
                    : fundamentals.cagrs.revenue_4y !== null && fundamentals.cagrs.revenue_4y !== undefined
                    ? "Rev 3Y / 4Y"
                    : "Rev 3Y / YoY"}
                </div>
                <div className="font-bold text-sm">
                  {fmtUnit(fundamentals.cagrs.revenue_3y, "%")} /{" "}
                  {fmtUnit(
                    fundamentals.cagrs.revenue_5y ??
                      fundamentals.cagrs.revenue_4y ??
                      fundamentals.cagrs.revenue_yoy,
                    "%"
                  )}
                </div>
              </div>
              <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
                <div style={{ color: "var(--text-muted)" }}>
                  {fundamentals.cagrs.profit_5y !== null && fundamentals.cagrs.profit_5y !== undefined
                    ? "PAT 3Y / 5Y"
                    : fundamentals.cagrs.profit_4y !== null && fundamentals.cagrs.profit_4y !== undefined
                    ? "PAT 3Y / 4Y"
                    : "PAT 3Y / YoY"}
                </div>
                <div className="font-bold text-sm">
                  {fmtUnit(fundamentals.cagrs.profit_3y, "%")} /{" "}
                  {fmtUnit(
                    fundamentals.cagrs.profit_5y ??
                      fundamentals.cagrs.profit_4y ??
                      fundamentals.cagrs.profit_yoy,
                    "%"
                  )}
                </div>
              </div>
              {(() => {
                const op = pickCagrDisplay(fundamentals.cagrs, "operating_profit", "Op. Profit");
                const ep = pickCagrDisplay(fundamentals.cagrs, "eps", "EPS");
                return (
                  <>
                    <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
                      <div style={{ color: "var(--text-muted)" }}>{op.label}</div>
                      <div className="font-bold text-sm">{op.value}</div>
                    </div>
                    <div className="p-2.5 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
                      <div style={{ color: "var(--text-muted)" }}>{ep.label}</div>
                      <div className="font-bold text-sm">{ep.value}</div>
                    </div>
                  </>
                );
              })()}
            </div>
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--border-subtle)" }}>
              {growth.scenarios.map((sc: any) => (
                <div key={sc.name} className="text-xs rounded-lg p-2.5" style={{ background: "var(--bg-elevated)" }}>
                  <div className="flex justify-between font-semibold">
                    <span>{lang === "hi" ? sc.name_hi : sc.name}</span>
                    <span className="text-indigo-600">Rev {sc.projected_revenue_cagr_pct}% · PAT {sc.projected_profit_cagr_pct}%</span>
                  </div>
                  <p className="mt-0.5 text-xs" style={{ color: "var(--text-muted)" }}>{pickBi(lang, sc.assumptions)}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border p-5 shadow-xs lg:col-span-2" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-sm font-bold">
                {lang === "hi" ? "Sales, Net Profit aur Profit Margin (OPM %) Trend" : "Revenue, Net Profit & OPM Trend"}
              </h3>
              <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                {lang === "hi" ? "OPM % = ₹100 bikri par operating munafa" : "OPM % = operating margin per ₹100 sales"}
              </span>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={fundamentals.annual_pnl}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="period" stroke="#64748b" fontSize={12} />
                  <YAxis yAxisId="left" stroke="#64748b" fontSize={12} />
                  <YAxis yAxisId="right" orientation="right" stroke="#f59e0b" fontSize={12} />
                  <Tooltip contentStyle={{ backgroundColor: "var(--tooltip-bg)", borderColor: "var(--tooltip-border)", color: "var(--tooltip-fg)", borderRadius: 8, fontSize: 12 }} />
                  <Legend />
                  <Bar yAxisId="left" dataKey="revenue" name="Revenue (Cr)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  <Bar yAxisId="left" dataKey="net_profit" name="Net Profit (Cr)" fill="#10b981" radius={[4, 4, 0, 0]} />
                  <Line yAxisId="right" type="monotone" dataKey="opm_pct" name="OPM (%)" stroke="#f59e0b" strokeWidth={2.5} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="text-xs mt-3" style={{ color: "var(--text-secondary)" }}>
              {pickBi(lang, fundamentals.pnl_narrative)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded-xl border p-5 shadow-xs" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <h3 className="text-sm font-bold mb-1">Quarterly Result Analyzer</h3>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {pickBi(lang, fundamentals.quarterly_analyzer.summary)}
            </p>
            <p className="text-xs mt-1.5" style={{ color: "var(--text-muted)" }}>
              {pickBi(lang, fundamentals.quarterly_analyzer.analyst_estimates_note)}
            </p>
          </div>

          <div className="rounded-xl border p-5 shadow-xs" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <h3 className="text-sm font-bold mb-2 flex items-center gap-2">
              <AlertOctagon className="w-4 h-4 text-amber-500" />
              <span>Automated Red Flag Detection ({red_flags.length})</span>
            </h3>
            {red_flags.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-emerald-600 font-medium">
                <CheckCircle2 className="w-4 h-4" />
                <span>{lang === "hi" ? "Koi bada red flag nahi mila." : "No automated financial or governance red flags triggered."}</span>
              </div>
            ) : (
              <div className="space-y-2">
                {red_flags.map((rf: any) => (
                  <div key={rf.id} className="rounded-lg border border-rose-500/25 bg-rose-500/5 p-3 text-xs">
                    <div className="flex justify-between font-semibold">
                      <span>{pickBi(lang, rf.detected_issue)}</span>
                      <span className="text-rose-600">{rf.risk_level} Risk</span>
                    </div>
                    <div className="mt-0.5" style={{ color: "var(--text-secondary)" }}>{rf.supporting_data} · {pickBi(lang, rf.why_it_matters)}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 3: FINANCIAL STATEMENTS */}
      <section id="sec-statements" className="scroll-mt-32 rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-bold mr-2">{lang === "hi" ? "Financial Statements (Poora Hisaab)" : "Financial Statements"}</h2>
            {[
              { key: "annual_pnl", label: lang === "hi" ? "Annual P&L (Salana)" : "Annual P&L" },
              { key: "quarterly_pnl", label: lang === "hi" ? "Quarterly (Timaahi)" : "Quarterly P&L" },
              { key: "balance_sheet", label: lang === "hi" ? "Balance Sheet (Karz & Asset)" : "Balance Sheet" },
              { key: "cash_flow", label: lang === "hi" ? "Cash Flow (Asli Cash)" : "Cash Flow" },
            ].map((s) => (
              <button
                key={s.key}
                onClick={() => setStatementView(s.key as any)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                style={
                  statementView === s.key
                    ? { background: "var(--accent)", color: "#ffffff" }
                    : { background: "var(--bg-elevated)", color: "var(--text-secondary)" }
                }
              >
                {s.label}
              </button>
            ))}
          </div>
          <span className="text-xs" style={{ color: "var(--text-muted)" }}>Consolidated · INR Crores</span>
        </div>

        {fundamentals[statementView].length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm" style={{ borderColor: "var(--border-strong)", color: "var(--text-muted)" }}>
            {lang === "hi"
              ? "Is statement ke liye data provider feed mein periods available nahi hain; Annual statements dekhein."
              : "No reporting periods are currently returned by the market feed for this statement view; please check Annual P&L."}
          </div>
        ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums">
            <thead>
              <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                <th className="py-2 pr-4 font-semibold">Metric</th>
                {fundamentals[statementView].map((row: any) => (
                  <th key={row.period} className="py-2 px-3 text-right font-semibold">{row.period}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(statementView === "annual_pnl"
                ? [
                    ["revenue", "Revenue (Sales)"],
                    ["operating_expenses", "Operating Expenses"],
                    ["operating_profit", "Operating Profit"],
                    ["opm_pct", "OPM (%)"],
                    ["other_income", "Other Income"],
                    ["depreciation", "Depreciation"],
                    ["ebit", "EBIT"],
                    ["interest", "Interest"],
                    ["pbt", "Profit Before Tax"],
                    ["tax", "Tax"],
                    ["net_profit", "Net Profit"],
                    ["npm_pct", "Net Margin (%)"],
                    ["eps", "EPS (INR)"],
                  ]
                : statementView === "quarterly_pnl"
                ? [
                    ["revenue", "Revenue (Sales)"],
                    ["operating_profit", "Operating Profit"],
                    ["opm_pct", "OPM (%)"],
                    ["interest", "Interest"],
                    ["pbt", "PBT"],
                    ["net_profit", "Net Profit"],
                    ["eps", "EPS (INR)"],
                    ["sales_growth_qoq_pct", "Sales QoQ (%)"],
                    ["profit_growth_qoq_pct", "Profit QoQ (%)"],
                  ]
                : statementView === "balance_sheet"
                ? [
                    ["share_capital", "Share Capital"],
                    ["reserves", "Reserves"],
                    ["shareholders_equity", "Shareholders' Equity"],
                    ["total_borrowings", "Total Borrowings"],
                    ["total_liabilities", "Total Liabilities"],
                    ["cash_and_equivalents", "Cash & Equivalents"],
                    ["net_debt", "Net Debt"],
                    ["trade_receivables", "Trade Receivables"],
                    ["inventory", "Inventory"],
                    ["current_assets", "Current Assets"],
                    ["current_liabilities", "Current Liabilities"],
                    ["fixed_assets", "Fixed Assets"],
                    ["total_assets", "Total Assets"],
                    ["book_value_per_share", "Book Value / Share (INR)"],
                  ]
                : [
                    ["operating_cash_flow", "Cash Flow from Operations"],
                    ["investing_cash_flow", "Cash Flow from Investing"],
                    ["financing_cash_flow", "Cash Flow from Financing"],
                    ["capex", "Capital Expenditure"],
                    ["free_cash_flow", "Free Cash Flow"],
                    ["ocf_to_net_profit_pct", "OCF / Net Profit (%)"],
                  ]
              ).map(([field, label]) => (
                <tr key={field} className="border-b last:border-b-0 hover:bg-slate-500/5" style={{ borderColor: "var(--border-subtle)" }}>
                  <td className="py-2 pr-4 font-medium" style={{ color: "var(--text-secondary)" }}>{label}</td>
                  {fundamentals[statementView].map((row: any) => (
                    <td key={row.period} className="py-2 px-3 text-right">
                      {row[field] !== null && row[field] !== undefined ? row[field].toLocaleString("en-IN") : "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </section>

      {/* SECTION 4: FINANCIAL RATIOS WITH SPARKLINE DIAGRAMS */}
      <section id="sec-ratios" className="scroll-mt-32 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold">
              {lang === "hi" ? "Financial Ratios — Simple Matlab aur Kyun Zaroori Hai" : "Financial Ratios & Sector Benchmarks"}
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              {lang === "hi"
                ? "Sirf numbers nahi — har ratio ka aasaan matlab, sector se tulna aur good/bad status yahan samjhaya gaya hai."
                : "Plain-language explanation, why each ratio matters, sector comparison, and favourable/concerning status."}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["All", "Profitability", "Valuation", "Liquidity", "Leverage", "Efficiency"].map((cat) => (
              <button
                key={cat}
                onClick={() => setRatioCategory(cat)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold transition"
                style={
                  ratioCategory === cat
                    ? { background: "var(--accent)", color: "#ffffff" }
                    : { background: "var(--bg-card)", border: "1px solid var(--border-subtle)", color: "var(--text-secondary)" }
                }
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {ratios.ratios
            .filter((r: any) => ratioCategory === "All" || r.category === ratioCategory)
            .map((r: any) => {
              const validTrend = (r.historical_trend || []).filter((p: any) => p.value !== null && p.value !== undefined);
              const statusHiMap: Record<string, string> = {
                favourable: "ACHHA (Strong)",
                concerning: "CHINTA (Weak)",
                neutral: "THEEK (Normal)",
                not_applicable: "N/A",
              };
              return (
                <div key={r.key} className="rounded-xl border p-4 shadow-xs space-y-2.5 flex flex-col justify-between" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">{r.category}</span>
                      <h4 className="text-sm font-bold">{pickBi(lang, r.name)}</h4>
                    </div>
                    <div className="text-right tabular-nums shrink-0">
                      <div className="text-lg font-bold">
                        {r.current_value !== null && r.current_value !== undefined ? `${r.current_value}${r.unit}` : "N/A"}
                      </div>
                      <span
                        className={`text-xs px-2 py-0.5 rounded font-semibold uppercase ${
                          r.status === "favourable"
                            ? "bg-emerald-500/15 text-emerald-600"
                            : r.status === "concerning"
                            ? "bg-rose-500/15 text-rose-600"
                            : r.status === "not_applicable"
                            ? "bg-slate-500/15 text-slate-500"
                            : "bg-amber-500/15 text-amber-600"
                        }`}
                      >
                        {lang === "hi" ? statusHiMap[r.status] || r.status : r.status.replace("_", " ")}
                      </span>
                    </div>
                  </div>

                  {validTrend.length >= 3 && (
                    <div className="h-12 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={validTrend}>
                          <Area type="monotone" dataKey="value" stroke="#4f46e5" fill="rgba(79,70,229,0.14)" strokeWidth={1.8} />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}

                  <div className="text-xs font-mono px-2.5 py-1 rounded" style={{ background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                    {r.formula}
                  </div>
                  <p className="text-xs leading-relaxed" style={{ color: "var(--text-primary)" }}>
                    <strong>{lang === "hi" ? "Kya Hai: " : "Meaning: "}</strong>
                    {pickBi(lang, r.explanation)}
                  </p>
                  {r.why_it_matters && (
                    <p className="text-xs leading-relaxed p-2 rounded-lg" style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)" }}>
                      <strong>{lang === "hi" ? "Kyun Zaroori Hai: " : "Why It Matters: "}</strong>
                      {pickBi(lang, r.why_it_matters)}
                    </p>
                  )}
                  <div className="text-xs pt-1.5 border-t" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                    {pickBi(lang, r.industry_benchmark_note)}
                  </div>
                </div>
              );
            })}
        </div>
      </section>

      {/* SECTION 5: CASH FLOW QUALITY DIAGRAM */}
      <section id="sec-cashflow" className="scroll-mt-32 rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">
              {lang === "hi" ? "Cash Flow Quality: Asli Cash vs Paper Profit" : "Cash Flow Quality: OCF vs Net Profit vs Free Cash Flow"}
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              {lang === "hi"
                ? "OCF (Operating Cash Flow) dikhata hai ki company ko business se asli cash mila ya sirf paper profit hai. FCF woh cash hai jo naya CapEx lagane ke baad bachta hai."
                : "Checks whether reported profits are backed by real operating cash (OCF) and surplus Free Cash Flow (FCF) after CapEx."}
            </p>
          </div>
          <span className="text-xs px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-600 font-semibold tabular-nums">
            5Y Cash Conversion: {fmtUnit(fundamentals.cash_flow_metrics.cash_conversion_5y_pct, "%")}
          </span>
        </div>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={fundamentals.cash_flow.map((cf: any, i: number) => ({
                period: cf.period,
                ocf: cf.operating_cash_flow,
                fcf: cf.free_cash_flow,
                net_profit: fundamentals.annual_pnl[i]?.net_profit ?? 0,
              }))}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
              <XAxis dataKey="period" stroke="#64748b" fontSize={12} />
              <YAxis stroke="#64748b" fontSize={12} />
              <Tooltip contentStyle={{ backgroundColor: "var(--tooltip-bg)", borderColor: "var(--tooltip-border)", color: "var(--tooltip-fg)", borderRadius: 8, fontSize: 12 }} />
              <Legend />
              <Bar dataKey="ocf" name="Operating Cash Flow (Cr)" fill="#4f46e5" radius={[4, 4, 0, 0]} />
              <Bar dataKey="net_profit" name="Net Profit (Cr)" fill="#0ea5e9" radius={[4, 4, 0, 0]} />
              <Bar dataKey="fcf" name="Free Cash Flow (Cr)" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, fundamentals.cash_flow_narrative)}</p>
      </section>

      {/* SECTION 6: MANAGEMENT & SHAREHOLDING DONUT + PROGRESS BARS */}
      <section id="sec-management" className="scroll-mt-32 grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="rounded-xl border p-5 shadow-xs space-y-3" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <h2 className="text-sm font-bold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
            <span>{lang === "hi" ? "Shareholding (Kisne Kitne Shares Rakhe Hain)" : "Shareholding Breakdown"}</span>
          </h2>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            {lang === "hi"
              ? "Promoter = company ke malik; FII/DII = bade foreign aur Indian mutual funds/institutions."
              : "Promoter = founders/owners; FII/DII = institutional & mutual fund investors."}
          </p>
          <div className="h-44">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={shareholdingRows} dataKey="value" nameKey="name" innerRadius={42} outerRadius={68} paddingAngle={2}>
                  {shareholdingRows.map((_, i) => (
                    <Cell key={i} fill={SHARE_COLORS[i % SHARE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={{ backgroundColor: "var(--tooltip-bg)", borderColor: "var(--tooltip-border)", color: "var(--tooltip-fg)", borderRadius: 8, fontSize: 12 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="space-y-2">
            {shareholdingRows.map((row, i) => (
              <div key={row.name} className="text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: SHARE_COLORS[i % SHARE_COLORS.length] }} />
                    <span>{row.name}</span>
                  </span>
                  <span className="font-semibold tabular-nums">{row.value}%</span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
                  <div className="h-full rounded-full" style={{ width: `${row.value}%`, background: SHARE_COLORS[i % SHARE_COLORS.length] }} />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border p-5 shadow-xs lg:col-span-2 space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">{lang === "hi" ? "Management aur Corporate Governance Quality" : "Governance & Management Quality"}</h2>
            <span className="px-3 py-1 rounded-md bg-indigo-500/15 text-indigo-600 text-xs font-bold">
              Score: {management.management_quality_score_100} / 100
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
              <div style={{ color: "var(--text-muted)" }}>{lang === "hi" ? "Statutory Auditor (Hisaab Check Karne Wale)" : "Statutory Auditor"}</div>
              <div className="font-semibold mt-0.5">{management.governance.auditor}</div>
              <div className="mt-0.5 text-indigo-600 font-medium">{management.governance.auditor_opinion}</div>
            </div>
            <div className="p-3 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
              <div style={{ color: "var(--text-muted)" }}>{lang === "hi" ? "Promoter Pledge (Girvi) & Contingent Risk" : "Promoter Pledge & Contingent"}</div>
              <div className="font-semibold mt-0.5">Pledge: {management.shareholding.promoter_pledge_pct}% · RPT: {management.governance.related_party_txn_pct_of_rev}%</div>
              <div className="mt-0.5">{lang === "hi" ? "Contingent Liab (Bina-book zimmedari):" : "Contingent:"} {formatCr(management.governance.contingent_liabilities_cr)}</div>
            </div>
          </div>
          <div className="space-y-1.5 text-xs">
            {management.positive_observations.map((p: any, i: number) => (
              <div key={i} className="text-emerald-600 font-medium">✓ {pickBi(lang, p)}</div>
            ))}
            {management.negative_observations.map((n: any, i: number) => (
              <div key={i} className="text-amber-600 font-medium">⚠ {pickBi(lang, n)}</div>
            ))}
          </div>
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>{pickBi(lang, management.evidence_disclaimer)}</p>
        </div>
      </section>

      {/* SECTION 7: COMPETITORS & PEER COMPARISON DIAGRAM */}
      <section id="sec-competitors" className="scroll-mt-32 space-y-5">
        <div className="rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold">
                  {lang === "hi" ? "Apne Sector Ki Baaki Companies Se Tulna (Peers)" : "Sector Peer & Competitor Comparison"}
                </h2>
                {competitors.sector && (
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-indigo-500/10 text-indigo-600 font-semibold">
                    {competitors.sector}{competitors.industry ? ` · ${competitors.industry}` : ""}
                  </span>
                )}
              </div>
              {competitors.sector_comparison_note && (
                <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
                  {pickBi(lang, competitors.sector_comparison_note)}
                </p>
              )}
            </div>
            <Link
              href={`/compare?symbols=${encodeURIComponent(
                competitors.comparison_table.map((r: any) => r.symbol).slice(0, 5).join(",")
              )}`}
              className="text-xs font-semibold hover:underline inline-flex items-center gap-1"
              style={{ color: "var(--accent)" }}
            >
              Open Full Sector Compare Tool <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm tabular-nums">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                  <th className="py-2 pr-3 font-semibold">Company</th>
                  <th className="py-2 px-2 text-right font-semibold">MCap (Cr)</th>
                  <th className="py-2 px-2 text-right font-semibold">Rev 3Y %</th>
                  <th className="py-2 px-2 text-right font-semibold">PAT 3Y %</th>
                  <th className="py-2 px-2 text-right font-semibold">ROE %</th>
                  <th className="py-2 px-2 text-right font-semibold">ROCE %</th>
                  <th className="py-2 px-2 text-right font-semibold">D/E</th>
                  <th className="py-2 px-2 text-right font-semibold">P/E</th>
                  <th className="py-2 px-2 text-right font-semibold">P/B</th>
                  <th className="py-2 px-2 text-right font-semibold">OPM %</th>
                  <th className="py-2 pl-2 text-right font-semibold">Score</th>
                </tr>
              </thead>
              <tbody>
                {competitors.comparison_table.map((row: any, idx: number) => (
                  <tr
                    key={row.symbol}
                    className={`border-b last:border-b-0 hover:bg-slate-500/5 ${idx === 0 ? "bg-indigo-500/5" : ""}`}
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <td className="py-2.5 pr-3 font-semibold">
                      <Link href={`/stocks/${row.symbol}`} className="flex items-center gap-2 hover:underline">
                        <CompanyLogo symbol={row.symbol} name={row.short_name} website={row.website} initials={row.logo_initials} size="sm" />
                        <span>{row.short_name} ({row.symbol})</span>
                      </Link>
                    </td>
                    <td className="py-2.5 px-2 text-right">{row.market_cap_cr?.toLocaleString("en-IN")}</td>
                    <td className="py-2.5 px-2 text-right">{row.revenue_growth_3y_pct ?? "—"}%</td>
                    <td className="py-2.5 px-2 text-right">{row.profit_growth_3y_pct ?? "—"}%</td>
                    <td className="py-2.5 px-2 text-right">{row.roe_pct ?? "—"}%</td>
                    <td className="py-2.5 px-2 text-right">{row.roce_pct ?? "—"}%</td>
                    <td className="py-2.5 px-2 text-right">{row.debt_to_equity ?? "—"}x</td>
                    <td className="py-2.5 px-2 text-right">{row.pe_ratio ?? "—"}x</td>
                    <td className="py-2.5 px-2 text-right">{row.pb_ratio ?? "—"}x</td>
                    <td className="py-2.5 px-2 text-right">{row.opm_pct ?? "—"}%</td>
                    <td className="py-2.5 pl-2 text-right font-bold">{row.overall_score ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="h-56 pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={competitors.comparison_table}>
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

          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            {pickBi(lang, competitors.balanced_ai_comparison)}
          </p>
        </div>
      </section>

      {/* SECTION 8: VALUATION (RELATIVE + INTERACTIVE DCF) */}
      <section id="sec-valuation" className="scroll-mt-32">
        <DcfValuationPanel symbol={company.symbol} initialValuation={valuation} />
      </section>

      {/* SECTION 9: VERIFIED & LIVE DAILY NEWS */}
      <section id="sec-news" className="scroll-mt-32 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">
            {lang === "hi" ? "Taaza Company News aur Corporate Updates" : "Company News & Live Updates"}
          </h2>
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 font-medium">
            {lang === "hi" ? "Rozana Live News Feed" : "Daily Live News Feed"}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {news.map((item: any) => (
            <div key={item.id} className="rounded-xl border p-4 shadow-xs space-y-2.5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 font-semibold">
                    {item.category_bi ? pickBi(lang, item.category_bi) : item.category}
                  </span>
                  {item.is_live_news && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-600 font-semibold">
                      LIVE
                    </span>
                  )}
                </div>
                <span style={{ color: "var(--text-muted)" }}>
                  {item.source} · {item.published_at || item.date}
                </span>
              </div>
              <h4 className="text-sm font-bold leading-snug">
                {item.headline_bi ? pickBi(lang, item.headline_bi) : item.headline}
              </h4>
              <div className="text-xs p-2.5 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
                <strong>{lang === "hi" ? "Verified Jankari:" : "Verified Fact:"}</strong>{" "}
                {item.verified_facts_bi ? pickBi(lang, item.verified_facts_bi) : item.verified_facts}
              </div>
              <div className="text-xs flex flex-wrap items-center justify-between gap-2" style={{ color: "var(--text-secondary)" }}>
                <span>
                  <strong>{lang === "hi" ? `Asar (${item.ai_interpretation.impact}):` : `AI Interpretation (${item.ai_interpretation.impact}):`}</strong>{" "}
                  {pickBi(lang, item.ai_interpretation.why_it_matters)}
                </span>
                <a href={item.url} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1 shrink-0" style={{ color: "var(--accent)" }}>
                  {lang === "hi" ? "Original Source" : "Source"} <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* SECTION 10: AI RESEARCH REPORT, 10 CORE QUESTIONS & CHAT */}
      <section id="sec-ai_research" className="scroll-mt-32 space-y-5">
        <AiResearchPanel symbol={company.symbol} report={ai_report} />

        <div className="rounded-xl border p-5 shadow-xs" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-base font-bold">
              {lang === "hi" ? "10 Sabse Zaroori Investor Sawaal (Yes / No aur Reason)" : "10 Core Investor Questions Answered (Verdict & Why)"}
            </h3>
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              {lang === "hi" ? "Har jawab data aur financial reason par aadharit hai" : "Clean Yes/No verdicts backed by retrieved financial proof"}
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {ai_report.ten_core_questions.map((item: any, idx: number) => {
              const tone = item.verdict_tone || "neutral";
              const badgeCls =
                tone === "positive"
                  ? "bg-emerald-500/15 text-emerald-600 border-emerald-500/30"
                  : tone === "negative"
                  ? "bg-rose-500/15 text-rose-600 border-rose-500/30"
                  : "bg-amber-500/15 text-amber-600 border-amber-500/30";
              const verdictText = item.verdict_label
                ? pickBi(lang, item.verdict_label)
                : item.verdict || "INFO";

              return (
                <div key={idx} className="rounded-lg border p-4 space-y-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-sm font-bold text-indigo-600">{pickBi(lang, item.q)}</div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 uppercase tracking-wide ${badgeCls}`}>
                      {verdictText}
                    </span>
                  </div>
                  <div className="text-sm font-semibold leading-snug" style={{ color: "var(--text-primary)" }}>
                    {pickBi(lang, item.a)}
                  </div>
                  {item.reason && (
                    <div className="text-xs p-2.5 rounded-md border leading-relaxed" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}>
                      <strong className="font-semibold" style={{ color: "var(--text-primary)" }}>
                        {lang === "hi" ? "Kyun (Reason): " : "Reason (Why): "}
                      </strong>
                      {pickBi(lang, item.reason)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
