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
import { pick4, pickBi } from "@/lib/i18n";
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
  const [statementView, setStatementView] = useState<"annual_pnl" | "quarterly_pnl" | "balance_sheet" | "cash_flow">("annual_pnl");
  const [ratioCategory, setRatioCategory] = useState<string>("All");
  const [watchlistMsg, setWatchlistMsg] = useState("");
  const [showMatchTable, setShowMatchTable] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const navBtnRefs = useRef<Partial<Record<StockTabKey, HTMLButtonElement | null>>>({});
  const navRowRef = useRef<HTMLDivElement | null>(null);
  const stickyBarRef = useRef<HTMLDivElement | null>(null);
  const manualLockUntilRef = useRef<number>(0);

  useEffect(() => {
    if (!data) return;
    const scroller = document.getElementById("app-main-scroll");
    const onScroll = () => {
      if (Date.now() < manualLockUntilRef.current) return;
      const barH = stickyBarRef.current?.getBoundingClientRect().height ?? 56;
      const useMain = !!(scroller && scroller.scrollHeight > scroller.clientHeight + 4);
      if (useMain && scroller) {
        if (scroller.clientHeight + scroller.scrollTop >= scroller.scrollHeight - 40) {
          setActiveNav("ai_research");
          return;
        }
        const threshold = scroller.getBoundingClientRect().top + barH + 24;
        let current: StockTabKey = "simple_guide";
        for (const sec of SECTIONS) {
          const el = document.getElementById(`sec-${sec.key}`);
          if (el && el.getBoundingClientRect().top <= threshold) {
            current = sec.key;
          }
        }
        setActiveNav(current);
      } else {
        if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40) {
          setActiveNav("ai_research");
          return;
        }
        const threshold = barH + 32;
        let current: StockTabKey = "simple_guide";
        for (const sec of SECTIONS) {
          const el = document.getElementById(`sec-${sec.key}`);
          if (el && el.getBoundingClientRect().top <= threshold) {
            current = sec.key;
          }
        }
        setActiveNav(current);
      }
    };
    const useMain = !!(scroller && scroller.scrollHeight > scroller.clientHeight + 4);
    const target: any = useMain ? scroller : window;
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => target.removeEventListener("scroll", onScroll);
  }, [data]);

  useEffect(() => {
    const row = navRowRef.current;
    const btn = navBtnRefs.current[activeNav];
    if (row && btn && row.scrollWidth > row.clientWidth) {
      const targetLeft = btn.offsetLeft - row.clientWidth / 2 + btn.clientWidth / 2;
      row.scrollTo({ left: Math.max(0, targetLeft), behavior: "smooth" });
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
    manualLockUntilRef.current = Date.now() + 850;
    setActiveNav(key);
    const el = document.getElementById(`sec-${key}`);
    if (!el) return;
    const barH = stickyBarRef.current?.getBoundingClientRect().height ?? 56;
    const offset = barH + 10;
    const scroller = document.getElementById("app-main-scroll");
    const useMain = !!(scroller && scroller.scrollHeight > scroller.clientHeight + 4);
    if (useMain && scroller) {
      const y = el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - offset;
      scroller.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    } else {
      const y = el.getBoundingClientRect().top + window.scrollY - offset;
      window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
    }
  };

  useEffect(() => {
    if (!loading && data && initialTab !== "simple_guide" && initialTab !== "overview") {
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
      setWatchlistMsg(pick4(lang, "Saved!", "Saved!", "सेव हो गया!", "સેવ થઈ ગયું!"));
      setTimeout(() => setWatchlistMsg(""), 2500);
    } catch (err: any) {
      setWatchlistMsg(err?.message || "Failed");
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border p-12 text-center" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="text-sm animate-pulse" style={{ color: "var(--text-muted)" }}>
          {pick4(
            lang,
            `Loading full equity research for ${symbol}...`,
            `${symbol} ka complete analysis load ho raha hai...`,
            `${symbol} का पूरा विश्लेषण लोड हो रहा है...`,
            `${symbol} નું સંપૂર્ણ વિશ્લેષણ લોડ થઈ રહ્યું છે...`
          )}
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
          {pick4(lang, "Retry", "Dobara Try Karein", "पुनः प्रयास करें", "ફરી પ્રયાસ કરો")}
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
  const topStanceMap: Record<
    string,
    { badgeCls: string; headlineEn: string; headlineHi: string; headlineHindi: string; headlineGu: string }
  > = {
    "BUY CANDIDATE": {
      badgeCls: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30",
      headlineEn: "YES — Strong Buy Candidate (Good Quality + Attractive/Fair Value)",
      headlineHi: "HAAN — Kharidne ke liye achha stock hai (Fundamentals strong hain aur price sahi hai)",
      headlineHindi: "हाँ — खरीदने के लिए अच्छा शेयर (मजबूत बिजनेस और सही कीमत)",
      headlineGu: "હા — ખરીદવા માટે સારો શેર (મજબૂત બિઝનેસ અને યોગ્ય ભાવ)",
    },
    "WAIT FOR BETTER VALUATION": {
      badgeCls: "bg-amber-500/15 text-amber-600 border-amber-500/30",
      headlineEn: "HOLD / WAIT — Good Business, Wait for Lower Price Before Buying",
      headlineHi: "RUKEN / INTEZAAR KAREIN — Company achhi hai, par abhi price mehenga hai; girawat par dekhein",
      headlineHindi: "रुकें / इंतजार करें — कंपनी अच्छी है, पर अभी भाव महंगा है; गिरावट पर विचार करें",
      headlineGu: "રાહ જુઓ — કંપની સારી છે, પણ હાલમાં ભાવ મોંઘો છે; ભાવ ઘટે ત્યારે વિચારો",
    },
    WATCHLIST: {
      badgeCls: "bg-indigo-500/15 text-indigo-600 border-indigo-500/30",
      headlineEn: "WATCHLIST — Decent Fundamentals; Track Next Quarterly Results",
      headlineHi: "WATCHLIST — Company theek hai; kharidne se pehle agle quarterly nateeje track karein",
      headlineHindi: "वॉचलिस्ट — कंपनी ठीक है; निवेश से पहले अगले तिमाही नतीजे जरूर देखें",
      headlineGu: "વોચલિસ્ટ — કંપની ઠીક છે; રોકાણ પહેલાં આગામી ત્રિમાસિક પરિણામ જુઓ",
    },
    "AVOID / HIGH RISK": {
      badgeCls: "bg-rose-500/15 text-rose-600 border-rose-500/30",
      headlineEn: "NO / AVOID — Elevated Financial, Debt or Governance Risk",
      headlineHi: "NAHI / BACHEIN — High risk dikh raha hai (karz, loss ya red flags); abhi door rahein",
      headlineHindi: "नहीं / बचें — ज्यादा कर्ज, घाटे या चेतावनी संकेतों के कारण अभी दूर रहें",
      headlineGu: "ના / દૂર રહો — વધુ દેવું, નુકસાન કે જોખમના સંકેતોને કારણે અત્યારે દૂર રહો",
    },
    "INSUFFICIENT DATA": {
      badgeCls: "bg-slate-500/15 text-slate-500 border-slate-500/30",
      headlineEn: "WAIT — Complete Financial Data Not Yet Available",
      headlineHi: "ABHI DATA POORA NAHI HAI — Poori jankari aane par hi decision lein",
      headlineHindi: "डेटा अधूरा है — पूरी वित्तीय जानकारी आने पर ही निर्णय लें",
      headlineGu: "ડેટા અધૂરો છે — પૂરી માહિતી આવ્યા પછી જ નિર્ણય લો",
    },
  };
  const topVerdict = topStanceMap[stance] || topStanceMap.WATCHLIST;

  return (
    <div className="space-y-6">
      {/* COMPANY HEADER */}
      <div className="rounded-lg border p-4 sm:p-5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <CompanyLogo symbol={company.symbol} website={company.website} initials={company.logo_initials} size="lg" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight leading-snug">{company.company_name}</h1>
                <span
                  className="font-mono text-xs px-2.5 py-0.5 rounded-md border font-semibold whitespace-nowrap shrink-0"
                  style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)", color: "var(--text-primary)" }}
                >
                  {company.symbol} · {company.exchange}
                </span>
              </div>
              <div className="text-xs sm:text-[13px] mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1" style={{ color: "var(--text-muted)" }}>
                <span>{company.sector} → {company.industry}</span>
                <span className="whitespace-nowrap">BSE: {company.bse_code}</span>
                <a href={company.nse_url} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1 whitespace-nowrap" style={{ color: "var(--accent)" }}>
                  NSE <ExternalLink className="w-3 h-3" />
                </a>
                {prov.provider_match?.screener_url && (
                  <a href={prov.provider_match.screener_url} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1 text-emerald-500 font-medium whitespace-nowrap">
                    Screener.in <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {company.website && (
                  <a href={company.website} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1 whitespace-nowrap" style={{ color: "var(--accent)" }}>
                    Website <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="text-right font-mono-num">
              <div className="text-2xl sm:text-3xl font-semibold">{formatINR(company.current_price)}</div>
              <div className="text-xs sm:text-[13px]" style={{ color: "var(--text-muted)" }}>
                <span className={company.daily_change_pct >= 0 ? "text-emerald-500 font-semibold" : "text-rose-500 font-semibold"}>
                  {formatPct(company.daily_change_pct)}
                </span>
                {" · "}MCap {formatCr(ratios.market_cap_cr)}
              </div>
            </div>
            <button
              onClick={addToWatchlist}
              className="flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold transition hover:opacity-90 whitespace-nowrap cursor-pointer"
              style={{ background: "var(--accent)", color: "#ffffff" }}
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
              <span>{watchlistMsg || "Watchlist"}</span>
            </button>
          </div>
        </div>

        <div className="mt-3.5 pt-3 border-t flex flex-wrap items-center justify-between gap-2 text-xs" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className={`w-1.5 h-1.5 rounded-full ${prov.is_live_quote ? "bg-emerald-500" : "bg-amber-500"}`} />
              {pickBi(lang, prov.freshness_label)}
            </span>
            <span>· {prov.source} · {prov.statement_type} ({prov.currency} {prov.unit})</span>
          </div>

          <div className="flex items-center gap-2 font-mono-num">
            <span>52W: {formatINR(company.week_52_low, 0)}</span>
            <div className="w-24 h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
              <div className="h-full rounded-full bg-indigo-500" style={{ width: `${pricePosPct}%` }} />
            </div>
            <span>{formatINR(company.week_52_high, 0)}</span>
          </div>
        </div>

        {prov.provider_match && (
          <div className="mt-3 pt-3 border-t space-y-2.5" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-semibold" style={{ color: "var(--text-secondary)" }}>
                  {pick4(lang, "Multi-Provider Match:", "Data Providers Matched:", "डेटा स्रोत मिलान:", "ડેટા સ્ત્રોત મેચ:")}
                </span>
                {(prov.provider_match.providers_active || []).map((pName: string) => (
                  <span
                    key={pName}
                    className="px-2 py-0.5 rounded-md border text-[11px] font-semibold bg-emerald-500/10 text-emerald-500 border-emerald-500/25 whitespace-nowrap"
                  >
                    ✓ {pName}
                  </span>
                ))}
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold whitespace-nowrap ${
                    prov.provider_match.overall_status === "Verified Match"
                      ? "bg-indigo-500/15 text-indigo-500"
                      : prov.provider_match.overall_status === "Minor Variance"
                      ? "bg-amber-500/15 text-amber-500"
                      : "bg-slate-500/15 text-slate-400"
                  }`}
                >
                  {prov.provider_match.overall_status} ({prov.provider_match.matched_count}/{prov.provider_match.checked_count})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowMatchTable((prev) => !prev)}
                className="text-xs font-semibold hover:underline whitespace-nowrap"
                style={{ color: "var(--accent)" }}
              >
                {showMatchTable ? "Hide Comparison ▲" : "Show Comparison ▼"}
              </button>
            </div>

            {showMatchTable && (
              <div className="overflow-x-auto rounded-md border" style={{ borderColor: "var(--border-subtle)" }}>
                <table className="w-full text-xs sm:text-sm font-mono-num border-collapse">
                  <thead>
                    <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                      <th className="sticky left-0 z-10 py-2 px-3 font-semibold whitespace-nowrap border-r min-w-[150px]" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>Metric</th>
                      <th className="py-2 px-3 text-right font-semibold whitespace-nowrap">Screener.in</th>
                      <th className="py-2 px-3 text-right font-semibold whitespace-nowrap">Yahoo Finance</th>
                      <th className="py-2 px-3 text-right font-semibold whitespace-nowrap">Reference</th>
                      <th className="py-2 px-3 text-right font-semibold whitespace-nowrap">Used Value</th>
                      <th className="py-2 px-3 text-right font-semibold whitespace-nowrap">Match</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(prov.provider_match.rows || []).map((mr: any) => (
                      <tr key={mr.metric} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                        <td className="sticky left-0 z-10 py-1.5 px-3 font-medium font-sans whitespace-nowrap border-r" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>{mr.metric} ({mr.unit})</td>
                        <td className="py-1.5 px-3 text-right whitespace-nowrap">{mr.screener !== null ? mr.screener.toLocaleString("en-IN") : "—"}</td>
                        <td className="py-1.5 px-3 text-right whitespace-nowrap">{mr.yahoo !== null ? mr.yahoo.toLocaleString("en-IN") : "—"}</td>
                        <td className="py-1.5 px-3 text-right whitespace-nowrap">{mr.reference !== null ? mr.reference.toLocaleString("en-IN") : "—"}</td>
                        <td className="py-1.5 px-3 text-right font-semibold whitespace-nowrap">{mr.selected !== null ? mr.selected.toLocaleString("en-IN") : "—"}</td>
                        <td className="py-1.5 px-3 text-right whitespace-nowrap">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold font-sans text-[11px] ${
                              mr.status === "Matched"
                                ? "bg-emerald-500/15 text-emerald-500"
                                : mr.status === "Minor Variance"
                                ? "bg-amber-500/15 text-amber-500"
                                : mr.status === "Divergence"
                                ? "bg-rose-500/15 text-rose-500"
                                : "bg-slate-500/10 text-slate-400"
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
        ref={stickyBarRef}
        className="sticky top-0 z-30 py-2"
      >
        <div
          className="rounded-lg border p-1.5 backdrop-blur-md"
          style={{
            background: "color-mix(in srgb, var(--bg-surface) 92%, transparent)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <div ref={navRowRef} className="relative flex items-center lg:justify-between gap-1 overflow-x-auto no-scrollbar">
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
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md text-xs sm:text-[13px] font-semibold whitespace-nowrap shrink-0 transition-all touch-manipulation select-none cursor-pointer hover:opacity-90"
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

      {/* TOP 4 CLEAN SUMMARY KPI CARDS (Money Note clean bordered style + StockIntel colors) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div
          className="rounded-lg border p-4 flex items-center justify-between gap-2"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
        >
          <div className="space-y-1">
            <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Market Cap & Price", "Company Keemat & Share", "कंपनी का आकार व भाव", "કંપનીનું કદ અને ભાવ")}</div>
            <div className="font-mono-num text-xl font-semibold">{formatCr(ratios.market_cap_cr)}</div>
            <div className="font-mono-num text-xs" style={{ color: "var(--accent)" }}>
              {formatINR(company.current_price)}{" "}
              <span className={company.daily_change_pct >= 0 ? "text-emerald-500" : "text-rose-500"}>
                ({formatPct(company.daily_change_pct)})
              </span>
            </div>
            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Total market size", "Kul market value", "कंपनी का कुल बाजार मूल्य", "કુલ બજાર મૂલ્ય")}</div>
          </div>
          <div className="w-16 h-12 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={fundamentals.annual_pnl}>
                <Area type="monotone" dataKey="revenue" stroke="#4f46e5" fill="rgba(79,70,229,0.18)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div
          className="rounded-lg border p-4 flex items-center justify-between gap-2"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
        >
          <div className="space-y-1">
            <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>{pick4(lang, "ROE & ROCE", "Paise Par Return (ROE/ROCE)", "पूंजी पर मुनाफा (ROE/ROCE)", "મૂડી પર વળતર (ROE/ROCE)")}</div>
            <div className="font-mono-num text-xl font-semibold text-emerald-500">
              {fmtUnit(ratios.roe_pct, "%")} <span className="text-xs font-normal" style={{ color: "var(--text-muted)" }}>/ {fmtUnit(ratios.roce_pct, "%")}</span>
            </div>
            <div className="font-mono-num text-xs" style={{ color: "var(--text-secondary)" }}>OPM: {fmtUnit(ratios.opm_pct, "%")}</div>
            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Capital efficiency", "Har ₹100 par munafa", "निवेश की गई पूंजी पर कमाई", "રોકેલી મૂડી પર કમાણી")}</div>
          </div>
          <div className="w-16 h-12 shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={fundamentals.annual_pnl}>
                <Bar dataKey="net_profit" fill="#10b981" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div
          className="rounded-lg border p-4 flex items-center justify-between gap-2"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
        >
          <div className="space-y-1">
            <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Valuation & DCF", "Sasta Ya Mehenga (DCF)", "सस्ता या महंगा (DCF)", "સસ્તું કે મોંઘું (DCF)")}</div>
            <div className="font-mono-num text-xl font-semibold text-amber-500">P/E {fmtUnit(ratios.pe_ratio, "x")}</div>
            <div className="font-mono-num text-xs" style={{ color: "var(--text-secondary)" }}>{pick4(lang, "DCF Base:", "Asli Value:", "अनुमानित मूल्य:", "યોગ્ય મૂલ્ય:")} {formatINR(valuation.dcf.base_value, 0)}</div>
            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{valuation.valuation_status}</div>
          </div>
        </div>

        <div
          className="rounded-lg border p-4 flex items-center justify-between gap-2"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
        >
          <div className="space-y-1">
            <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Fundamental Score", "Overall Mazbooti Score", "मजबूती स्कोर (Score)", "મજબૂતી સ્કોર (Score)")}</div>
            <div className="font-mono-num text-xl font-semibold" style={{ color: "var(--accent)" }}>{score.overall_score} / 100</div>
            <div className="text-xs font-semibold" style={{ color: "var(--text-secondary)" }}>{ai_report.investment_stance}</div>
            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Quality + valuation check", "100 mein se health score", "गुणवत्ता और कीमत का कुल स्कोर", "ગુણવત્તા અને ભાવનો કુલ સ્કોર")}</div>
          </div>
          <ScoreRing score={score.overall_score} size={46} />
        </div>
      </section>

      {/* FIRST SEGMENT: SIMPLE 4-LANGUAGE BEGINNER GUIDE */}
      <SimpleBeginnerGuide guide={simple_guide} />

      {/* SCREENER.IN-STYLE HISTORICAL LAUNCH PRICE + DMA CHART */}
      <ScreenerPriceChart symbol={company.symbol} />

      {/* SECTION 1: TOP AI CONCLUSION + YEARLY PROFIT SUMMARY + OVERVIEW */}
      <section id="sec-overview" className="scroll-mt-32 space-y-4">
        {/* TOP BEGINNER SUMMARY: AI CONCLUSION (BUY OR NOT) + EVERY YEAR PROFIT */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Card 1: AI Equity Research Conclusion (7 cols) — Flat clean layout */}
          <div className="lg:col-span-7 rounded-lg border p-4 space-y-3" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-600">
                  <Bot className="w-3.5 h-3.5" />
                  <span>{pick4(lang, "AI Equity Research Conclusion — Buy or Not?", "AI Equity Research Conclusion — Kharidna Chahiye Ya Nahi?", "AI रिसर्च निष्कर्ष — खरीदें या नहीं?", "AI રિસર્ચ નિષ્કર્ષ — ખરીદવું કે નહીં?")}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border uppercase tracking-wide whitespace-nowrap ${topVerdict.badgeCls}`}>
                    {stance}
                  </span>
                  <span className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
                    {ai_report.research_label}
                  </span>
                  <span className="text-[11px] px-2 py-0.5 rounded font-semibold whitespace-nowrap" style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)" }}>
                    Score: {score.overall_score}/100
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => scrollToSection("ai_research")}
                className="px-2.5 py-1.5 rounded text-xs font-semibold transition hover:opacity-90 shrink-0 whitespace-nowrap"
                style={{ background: "var(--accent)", color: "#ffffff" }}
              >
                {pick4(lang, "Full AI Report ↓", "Poora AI Report ↓", "पूरी AI रिपोर्ट ↓", "સંપૂર્ણ AI રિપોર્ટ ↓")}
              </button>
            </div>

            <div className={`rounded border-l-4 px-3 py-2 text-xs sm:text-sm font-semibold ${topVerdict.badgeCls}`}>
              {pick4(lang, topVerdict.headlineEn, topVerdict.headlineHi, topVerdict.headlineHindi, topVerdict.headlineGu)}
            </div>

            {/* Flat 3-Metric Strip (no nested inner cards) */}
            <div className="grid grid-cols-3 divide-x border-t border-b py-2.5 text-center tabular-nums" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="px-2">
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Current Price", "Abhi Ka Price", "मौजूदा भाव", "હાલનો ભાવ")}</div>
                <div className="text-sm font-bold mt-0.5">{formatINR(company.current_price)}</div>
              </div>
              <div className="px-2" style={{ borderColor: "var(--border-subtle)" }}>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Fair Value (DCF)", "Sahi Price (Fair Value)", "अनुमानित उचित मूल्य", "યોગ્ય અંદાજિત મૂલ્ય")}</div>
                <div className="text-sm font-bold mt-0.5">{fairVal != null ? formatINR(fairVal, 0) : "N/A"}</div>
              </div>
              <div className="px-2" style={{ borderColor: "var(--border-subtle)" }}>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Margin of Safety", "Sasta / Mehenga", "सस्ता / महंगा अंतर", "સસ્તું / મોંઘું અંતર")}</div>
                <div className={`text-sm font-bold mt-0.5 ${mosPct != null && mosPct >= 0 ? "text-emerald-600" : "text-rose-500"}`}>
                  {mosPct != null ? `${mosPct > 0 ? "+" : ""}${mosPct}%` : "N/A"}
                </div>
              </div>
            </div>

            {/* Flat Positives vs Risks */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm pt-2">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 font-bold text-emerald-600 uppercase text-xs">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{pick4(lang, "Why Consider Buying", "Kyun Kharidein (Positives)", "क्यों खरीदें (मजबूत पक्ष)", "કેમ ખરીદવું (મજબૂત પાસાં)")}</span>
                </div>
                <ul className="space-y-2 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {((ai_report.why_consider_buying as any)?.[lang] || ai_report.why_consider_buying?.[lang === "en" ? "en" : "hi"] || []).slice(0, 2).map((pt: string, i: number) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>
              <div className="space-y-2 pt-3 border-t md:border-t-0 md:pt-0 md:border-l md:pl-4" style={{ borderColor: "var(--border-subtle)" }}>
                <div className="flex items-center gap-1.5 font-bold text-rose-500 uppercase text-xs">
                  <XCircle className="w-4 h-4 shrink-0" />
                  <span>{pick4(lang, "Why Not / Risks", "Kyun Bachein (Risks)", "क्यों बचें (जोखिम)", "કેમ બચવું (જોખમો)")}</span>
                </div>
                <ul className="space-y-2 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                  {((ai_report.why_not_buy as any)?.[lang] || ai_report.why_not_buy?.[lang === "en" ? "en" : "hi"] || []).slice(0, 2).map((pt: string, i: number) => (
                    <li key={i}>• {pt}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Card 2: Every Year Profit Simple Summary (5 cols) — Flat clean layout */}
          <div className="lg:col-span-5 rounded-lg border p-4 space-y-3" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold">
                  {pick4(lang, "Every Year Profit (Simple View)", "Har Saal Kitna Profit Deti Hai?", "कंपनी हर साल कितना मुनाफा कमाती है?", "કંપની દર વર્ષે કેટલો નફો કમાય છે?")}
                </h2>
                <p className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                  {pick4(
                    lang,
                    "Annual Sales vs Net Profit earned by the company each year",
                    "Company har saal kitni bikri (Sales) aur kitna asli munafa (Net Profit) kamati hai",
                    "हर साल कंपनी की कुल बिक्री (Sales) और असली शुद्ध मुनाफा (Net Profit)",
                    "દર વર્ષે કંપનીનું કુલ વેચાણ (Sales) અને અસલી ચોખ્ખો નફો (Net Profit)"
                  )}
                </p>
              </div>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded whitespace-nowrap" style={{ background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                ₹ in Crores
              </span>
            </div>

            {latestYr && (
              <div className="border-t border-b py-2 text-xs leading-relaxed" style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}>
                {lang === "hindi" ? (
                  <>
                    <strong>{latestYr.period}</strong> में कंपनी ने{" "}
                    <strong className={latestYr.net_profit >= 0 ? "text-emerald-600" : "text-rose-500"}>{formatCr(latestYr.net_profit)}</strong>{" "}
                    शुद्ध मुनाफा कमाया ({firstYr?.period}: {formatCr(firstYr?.net_profit)})।{" "}
                    {latestYr.per100 != null && <span>हर ₹100 की बिक्री पर <strong>₹{latestYr.per100}</strong> मुनाफा बचा।</span>}
                  </>
                ) : lang === "gu" ? (
                  <>
                    <strong>{latestYr.period}</strong> માં કંપનીએ{" "}
                    <strong className={latestYr.net_profit >= 0 ? "text-emerald-600" : "text-rose-500"}>{formatCr(latestYr.net_profit)}</strong>{" "}
                    ચોખ્ખો નફો કમાયો ({firstYr?.period}: {formatCr(firstYr?.net_profit)}).{" "}
                    {latestYr.per100 != null && <span>દર ₹100 ના વેચાણ પર <strong>₹{latestYr.per100}</strong> નફો બચ્યો.</span>}
                  </>
                ) : lang === "hi" ? (
                  <>
                    <strong>{latestYr.period}</strong> mein company ne{" "}
                    <strong className={latestYr.net_profit >= 0 ? "text-emerald-600" : "text-rose-500"}>{formatCr(latestYr.net_profit)}</strong>{" "}
                    asli profit kamaya ({firstYr?.period}: {formatCr(firstYr?.net_profit)}).{" "}
                    {latestYr.per100 != null && <span>Har ₹100 ki kamai par <strong>₹{latestYr.per100}</strong> profit bacha.</span>}
                  </>
                ) : (
                  <>
                    In <strong>{latestYr.period}</strong>, the company earned{" "}
                    <strong className={latestYr.net_profit >= 0 ? "text-emerald-600" : "text-rose-500"}>{formatCr(latestYr.net_profit)}</strong>{" "}
                    net profit ({profitGrewOverall ? "up" : "vs"} {firstYr?.period}: {formatCr(firstYr?.net_profit)}).{" "}
                    {latestYr.per100 != null && <span>Keeps <strong>₹{latestYr.per100}</strong> profit per ₹100 of sales.</span>}
                  </>
                )}
              </div>
            )}

            <div className="space-y-2 tabular-nums">
              {annualProfitRows.map((yr: any) => {
                const isProfit = (yr.net_profit || 0) >= 0;
                const barPct = Math.max(4, Math.min(100, Math.round((Math.abs(yr.net_profit || 0) / maxAbsProfit) * 100)));
                return (
                  <div key={yr.period} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold px-1.5 py-0.5 rounded text-[11px] shrink-0" style={{ background: "var(--bg-elevated)" }}>
                          {yr.period}
                        </span>
                        <span className="truncate" style={{ color: "var(--text-muted)" }}>
                          {pick4(lang, "Sales:", "Bikri:", "बिक्री:", "વેચાણ:")} {yr.revenue != null ? `₹${yr.revenue.toLocaleString("en-IN")} Cr` : "N/A"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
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
                      <div className="flex-1 h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
                        <div
                          className={`h-full rounded-full ${isProfit ? "bg-emerald-500" : "bg-rose-500"}`}
                          style={{ width: `${barPct}%` }}
                        />
                      </div>
                      <span className="text-[11px] w-16 text-right shrink-0" style={{ color: "var(--text-muted)" }}>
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
              <h2 className="text-sm font-bold">{pick4(lang, "Fundamental Score Breakdown", "Company Score Breakdown (100 Mein Se)", "फंडामेंटल स्कोर विश्लेषण (100 में से)", "ફંડામેન્ટલ સ્કોર વિશ્લેષણ (100 માંથી)")}</h2>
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
                    hintHindi: "₹1 कमाई के लिए कीमत",
                    hintGu: "₹1 કમાણી માટે ભાવ",
                  },
                  {
                    label: "P/B Ratio",
                    val: ratios.pb_ratio ? `${ratios.pb_ratio}x` : "N/A",
                    hintEn: "Price vs Book Value",
                    hintHi: "Sampatti se kitna mehenga",
                    hintHindi: "असली संपत्ति से कीमत की तुलना",
                    hintGu: "અસલી મિલકત સાથે ભાવની સરખામણી",
                  },
                  {
                    label: "ROE",
                    val: ratios.roe_pct !== null ? `${ratios.roe_pct}%` : "N/A",
                    hintEn: "Return on equity",
                    hintHi: "Shareholders paise par munafa",
                    hintHindi: "शेयरधारकों के पैसे पर मुनाफा",
                    hintGu: "શેરધારકોના પૈસા પર નફો",
                  },
                  {
                    label: "ROCE",
                    val: ratios.roce_pct !== null ? `${ratios.roce_pct}%` : "N/A",
                    hintEn: "Total capital return",
                    hintHi: "Kul poonji par return",
                    hintHindi: "कुल पूंजी पर सालाना रिटर्न",
                    hintGu: "કુલ મૂડી પર વાર્ષિક વળતર",
                  },
                  {
                    label: "Debt / Equity",
                    val: ratios.debt_to_equity !== null ? `${ratios.debt_to_equity}x` : "N/A",
                    hintEn: "Lower (<1x) is safer",
                    hintHi: "Karz (<1x safe maana jata hai)",
                    hintHindi: "कर्ज (<1x सुरक्षित माना जाता है)",
                    hintGu: "દેવું (<1x સુરક્ષિત ગણાય)",
                  },
                  {
                    label: "Sales CAGR",
                    val: fundamentals.cagrs.revenue_5y !== null ? `${fundamentals.cagrs.revenue_5y}% (5Y)` : fundamentals.cagrs.revenue_3y !== null ? `${fundamentals.cagrs.revenue_3y}% (3Y)` : "N/A",
                    hintEn: "Annual revenue growth",
                    hintHi: "Har saal bikri badhne ki speed",
                    hintHindi: "हर साल बिक्री बढ़ने की रफ्तार",
                    hintGu: "દર વર્ષે વેચાણ વધવાની ઝડપ",
                  },
                  {
                    label: "Profit CAGR",
                    val: fundamentals.cagrs.profit_5y !== null ? `${fundamentals.cagrs.profit_5y}% (5Y)` : fundamentals.cagrs.profit_3y !== null ? `${fundamentals.cagrs.profit_3y}% (3Y)` : "N/A",
                    hintEn: "Annual profit growth",
                    hintHi: "Har saal profit badhne ki speed",
                    hintHindi: "हर साल मुनाफा बढ़ने की रफ्तार",
                    hintGu: "દર વર્ષે નફો વધવાની ઝડપ",
                  },
                  {
                    label: "Div. Yield",
                    val: ratios.dividend_yield_pct !== null ? `${ratios.dividend_yield_pct}%` : "N/A",
                    hintEn: "Yearly cash dividend",
                    hintHi: "Saalana cash dividend %",
                    hintHindi: "सालाना नकद डिविडेंड %",
                    hintGu: "વાર્ષિક રોકડ ડિવિડન્ડ %",
                  },
                ].map((m) => (
                  <div key={m.label} className="rounded-lg border p-2.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>{m.label}</div>
                    <div className="text-sm font-bold mt-0.5">{m.val}</div>
                    <div className="text-[11px] mt-0.5 leading-tight" style={{ color: "var(--text-muted)" }}>
                      {pick4(lang, m.hintEn, m.hintHi, m.hintHindi, m.hintGu)}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-4 text-sm leading-7 pt-2 border-t" style={{ color: "var(--text-secondary)", borderColor: "var(--border-subtle)" }}>
                <p><strong style={{ color: "var(--text-primary)" }}>{pick4(lang, "Overview:", "Business:", "बिजनेस परिचय:", "બિઝનેસ પરિચય:")}</strong> {pickBi(lang, company.about)}</p>
                <p><strong style={{ color: "var(--text-primary)" }}>{pick4(lang, "Model:", "Model:", "कमाई का मॉडल:", "કમાણીનું મોડલ:")}</strong> {pickBi(lang, company.business_model)}</p>
                <p><strong style={{ color: "var(--text-primary)" }}>{pick4(lang, "Moat:", "Moat:", "मुख्य ताकत (Moat):", "મુખ્ય તાકાત (Moat):")}</strong> {pickBi(lang, company.moat)}</p>
              </div>
            </div>

            {/* Screener.in-Style Pros & Cons */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{pick4(lang, "Pros (Why Consider)", "Pros / Positive Points", "मजबूत पक्ष (अच्छी बातें)", "મજબૂત પાસાં (સારી બાબતો)")}</span>
                </h3>
                <ul className="space-y-2.5 text-sm leading-relaxed">
                  {((ai_report.why_consider_buying as any)?.[lang] || ai_report.why_consider_buying?.[lang === "en" ? "en" : "hi"] || []).map((b: string, i: number) => (
                    <li key={i}>• {b}</li>
                  ))}
                </ul>
              </div>
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-rose-600 flex items-center gap-1.5">
                  <AlertOctagon className="w-4 h-4 shrink-0" />
                  <span>{pick4(lang, "Cons (Risks & Cautions)", "Cons / Key Risks", "कमजोरियां व जोखिम (सावधानी)", "નબળાઈઓ અને જોખમો")}</span>
                </h3>
                <ul className="space-y-2.5 text-sm leading-relaxed">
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
              <span>{pick4(lang, "Historical Growth & Scenarios", "Historical Growth aur Aage ke Scenarios", "पिछली ग्रोथ और भविष्य के अनुमान", "અગાઉની વૃદ્ધિ અને ભવિષ્યના અંદાજો")}</span>
            </h2>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "CAGR shows the average yearly compounding rate of sales, profit, and EPS. Faster consistent growth drives long-term share value.",
                "CAGR ka matlab har saal average kitne % se bikri aur profit badha hai. Lagatar growth share price badhne ka main engine hota hai.",
                "CAGR बताता है कि बिक्री और मुनाफा हर साल औसतन किस रफ्तार से बढ़ा। लगातार तेज वृद्धि से शेयर की कीमत को सहारा मिलता है।",
                "CAGR બતાવે છે કે વેચાણ અને નફો દર વર્ષે સરેરાશ કેટલી ઝડપે વધ્યો. સતત વૃદ્ધિ શેરના ભાવ વધવાનું મુખ્ય કારણ બને છે."
              )}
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
                    <span>{lang === "en" ? sc.name : pick4(lang, sc.name, sc.name_hi, sc.name_hi, sc.name_hi)}</span>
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
                {pick4(lang, "Revenue, Net Profit & OPM Trend", "Sales, Net Profit aur Profit Margin (OPM %) Trend", "बिक्री, शुद्ध मुनाफा और ऑपरेटिंग मार्जिन (OPM %) ट्रेंड", "વેચાણ, ચોખ્ખો નફો અને ઓપરેટિંગ માર્જિન (OPM %) ટ્રેન્ડ")}
              </h3>
              <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                {pick4(lang, "OPM % = operating margin per ₹100 sales", "OPM % = ₹100 bikri par operating munafa", "OPM % = ₹100 की बिक्री पर कामकाजी मुनाफा", "OPM % = ₹100 ના વેચાણ પર કામકાજી નફો")}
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
                <span>{pick4(lang, "No automated financial or governance red flags triggered.", "Koi bada red flag nahi mila.", "कोई बड़ा वित्तीय या गवर्नेंस खतरा नहीं मिला।", "કોઈ મોટો નાણાકીય કે ગવર્નન્સ ખતરો દેખાયો નથી.")}</span>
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
            <h2 className="text-base font-bold mr-2">{pick4(lang, "Financial Statements", "Financial Statements (Poora Hisaab)", "वित्तीय विवरण (पूरा हिसाब-किताब)", "નાણાકીય વિગતો (પૂરો હિસાબ)")}</h2>
            {[
              { key: "annual_pnl", label: pick4(lang, "Annual P&L", "Annual P&L (Salana)", "सालाना P&L", "વાર્ષિક P&L") },
              { key: "quarterly_pnl", label: pick4(lang, "Quarterly P&L", "Quarterly (Timaahi)", "तिमाही नतीजे", "ત્રિમાસિક પરિણામ") },
              { key: "balance_sheet", label: pick4(lang, "Balance Sheet", "Balance Sheet (Karz & Asset)", "बैलेंस शीट (कर्ज व संपत्ति)", "બેલેન્સ શીટ (દેવું અને મિલકત)") },
              { key: "cash_flow", label: pick4(lang, "Cash Flow", "Cash Flow (Asli Cash)", "कैश फ्लो (असली नकदी)", "કેશ ફ્લો (અસલી રોકડ)") },
            ].map((s) => (
              <button
                key={s.key}
                onClick={() => setStatementView(s.key as any)}
                className="px-3 py-1.5 rounded-lg text-xs sm:text-[13px] font-semibold transition"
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
          <span className="text-xs sm:text-[13px]" style={{ color: "var(--text-muted)" }}>Consolidated · INR Crores</span>
        </div>

        {fundamentals[statementView].length === 0 ? (
          <div className="rounded-lg border border-dashed p-6 text-center text-sm" style={{ borderColor: "var(--border-strong)", color: "var(--text-muted)" }}>
            {pick4(
              lang,
              "No reporting periods are currently returned by the market feed for this statement view; please check Annual P&L.",
              "Is statement ke liye data provider feed mein periods available nahi hain; Annual statements dekhein.",
              "इस विवरण के लिए अभी डेटा फीड में अवधि उपलब्ध नहीं है; कृपया सालाना P&L देखें।",
              "આ વિગત માટે હાલમાં ડેટા ફીડમાં સમયગાળો ઉપલબ્ધ નથી; કૃપા કરીને વાર્ષિક P&L જુઓ."
            )}
          </div>
        ) : (
        <div className="overflow-x-auto border rounded-md" style={{ borderColor: "var(--border-subtle)" }}>
          <table className="w-full text-xs sm:text-sm font-mono-num border-collapse">
            <thead>
              <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                <th
                  className="sticky left-0 z-10 py-2.5 px-3 font-semibold whitespace-nowrap border-r min-w-[165px] sm:min-w-[205px]"
                  style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
                >
                  Metric
                </th>
                {fundamentals[statementView].map((row: any) => (
                  <th key={row.period} className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                    {row.period}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(statementView === "annual_pnl"
                ? [
                    ["revenue", "Sales +", true],
                    ["operating_expenses", "Expenses", false],
                    ["operating_profit", "Operating Profit", true],
                    ["opm_pct", "OPM %", false],
                    ["other_income", "Other Income", false],
                    ["depreciation", "Depreciation", false],
                    ["ebit", "EBIT", false],
                    ["interest", "Interest", false],
                    ["pbt", "Profit Before Tax", false],
                    ["tax", "Tax", false],
                    ["net_profit", "Net Profit +", true],
                    ["npm_pct", "Net Margin %", false],
                    ["eps", "EPS in Rs", false],
                  ]
                : statementView === "quarterly_pnl"
                ? [
                    ["revenue", "Sales +", true],
                    ["operating_profit", "Operating Profit", true],
                    ["opm_pct", "OPM %", false],
                    ["interest", "Interest", false],
                    ["pbt", "Profit Before Tax", false],
                    ["net_profit", "Net Profit +", true],
                    ["eps", "EPS in Rs", false],
                    ["sales_growth_qoq_pct", "Sales QoQ %", false],
                    ["profit_growth_qoq_pct", "Profit QoQ %", false],
                  ]
                : statementView === "balance_sheet"
                ? [
                    ["share_capital", "Equity Capital", false],
                    ["reserves", "Reserves", false],
                    ["shareholders_equity", "Shareholders' Equity", true],
                    ["total_borrowings", "Borrowings +", true],
                    ["current_liabilities", "Other Liabilities", false],
                    ["total_liabilities", "Total Liabilities", true],
                    ["fixed_assets", "Fixed Assets +", false],
                    ["cash_and_equivalents", "Cash & Equivalents", false],
                    ["trade_receivables", "Trade Receivables", false],
                    ["inventory", "Inventory", false],
                    ["current_assets", "Current Assets", false],
                    ["total_assets", "Total Assets", true],
                    ["net_debt", "Net Debt", false],
                    ["book_value_per_share", "Book Value / Share", false],
                  ]
                : [
                    ["operating_cash_flow", "Cash from Operating Activity +", true],
                    ["investing_cash_flow", "Cash from Investing Activity +", false],
                    ["financing_cash_flow", "Cash from Financing Activity +", false],
                    ["capex", "Capital Expenditure", false],
                    ["free_cash_flow", "Free Cash Flow", true],
                    ["ocf_to_net_profit_pct", "OCF / Net Profit %", false],
                  ]
              ).map(([field, label, isHighlight]: any) => (
                <tr
                  key={field}
                  className="border-b last:border-b-0"
                  style={{
                    borderColor: "var(--border-subtle)",
                    background: isHighlight ? "rgba(79, 70, 229, 0.04)" : "transparent",
                  }}
                >
                  <td
                    className={`sticky left-0 z-10 py-2 px-3 font-sans whitespace-nowrap border-r ${
                      isHighlight ? "font-semibold" : "font-medium"
                    }`}
                    style={{
                      background: "var(--bg-card)",
                      borderColor: "var(--border-subtle)",
                      color: isHighlight ? "var(--text-primary)" : "var(--text-secondary)",
                    }}
                  >
                    {label}
                  </td>
                  {fundamentals[statementView].map((row: any) => (
                    <td
                      key={row.period}
                      className={`py-2 px-3 text-right whitespace-nowrap ${isHighlight ? "font-semibold" : ""}`}
                    >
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

      {/* SECTION 4: FINANCIAL RATIOS (CLEAN TABLE WITH STICKY FIRST COLUMN) */}
      <section id="sec-ratios" className="scroll-mt-32 rounded-lg border p-4 sm:p-5 space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold">
              {pick4(
                lang,
                "Financial Ratios — Meaning, Effect & What To Do",
                "Financial Ratios — Matlab, Asar aur Ab Kya Karein",
                "वित्तीय अनुपात (Ratios) — मतलब, असर और क्या करें",
                "નાણાકીય રેશિયો (Ratios) — અર્થ, અસર અને શું કરવું"
              )}
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "Swipe across columns to inspect Value, Status, Sector Benchmark, Meaning & Action.",
                "Har ratio ka value, good/bad status, matlab aur aapko kya dekhna chahiye — ek clean table mein.",
                "हर अनुपात का मूल्य, स्थिति, मतलब और क्या करें — एक साफ तालिका में।",
                "દરેક રેશિયોની કિંમત, સ્થિતિ, અર્થ અને શું કરવું — એક સ્વચ્છ કોષ્ટકમાં."
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {["All", "Profitability", "Valuation", "Liquidity", "Leverage", "Efficiency"].map((cat) => (
              <button
                key={cat}
                onClick={() => setRatioCategory(cat)}
                className="px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer whitespace-nowrap"
                style={
                  ratioCategory === cat
                    ? { background: "var(--accent)", color: "#ffffff" }
                    : { background: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", color: "var(--text-secondary)" }
                }
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto border rounded-md" style={{ borderColor: "var(--border-subtle)" }}>
          <table className="w-full text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                <th className="sticky left-0 z-10 py-2.5 px-3 font-semibold whitespace-nowrap border-r min-w-[165px]" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                  Ratio
                </th>
                <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Value</th>
                <th className="py-2.5 px-3 text-center font-semibold whitespace-nowrap">Status</th>
                <th className="py-2.5 px-3 font-semibold whitespace-nowrap">Benchmark</th>
                <th className="py-2.5 px-3 font-semibold min-w-[240px]">
                  {pick4(lang, "Meaning & Why It Matters", "Matlab aur Asar", "मतलब और असर", "અર્થ અને અસર")}
                </th>
                <th className="py-2.5 px-3 font-semibold min-w-[240px]">
                  {pick4(lang, "What To Do", "Kya Karein", "क्या करें", "શું કરવું")}
                </th>
              </tr>
            </thead>
            <tbody>
              {ratios.ratios
                .filter((r: any) => ratioCategory === "All" || r.category === ratioCategory)
                .map((r: any) => {
                  const statusText =
                    r.status === "favourable"
                      ? pick4(lang, "Strong", "ACHHA", "अच्छा", "સારું")
                      : r.status === "concerning"
                      ? pick4(lang, "Weak", "CHINTA", "कमजोर", "નબળું")
                      : r.status === "not_applicable"
                      ? "N/A"
                      : pick4(lang, "Normal", "THEEK", "सामान्य", "સામાન્ય");
                  return (
                    <tr key={r.key} className="border-b last:border-b-0 align-top" style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="sticky left-0 z-10 py-2.5 px-3 border-r" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
                        <div className="font-semibold" style={{ color: "var(--text-primary)" }}>{pickBi(lang, r.name)}</div>
                        <div className="text-[10px] uppercase tracking-wider mt-0.5" style={{ color: "var(--accent)" }}>{r.category}</div>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num font-semibold whitespace-nowrap">
                        {r.current_value !== null && r.current_value !== undefined ? `${r.current_value}${r.unit}` : "N/A"}
                      </td>
                      <td className="py-2.5 px-3 text-center whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold uppercase ${
                            r.status === "favourable"
                              ? "bg-emerald-500/15 text-emerald-500"
                              : r.status === "concerning"
                              ? "bg-rose-500/15 text-rose-500"
                              : r.status === "not_applicable"
                              ? "bg-slate-500/15 text-slate-400"
                              : "bg-amber-500/15 text-amber-500"
                          }`}
                        >
                          {statusText}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                        {pickBi(lang, r.industry_benchmark_note)}
                      </td>
                      <td className="py-2.5 px-3 leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                        {pickBi(lang, r.explanation)}
                      </td>
                      <td className="py-2.5 px-3 leading-relaxed" style={{ color: "var(--text-primary)" }}>
                        {r.what_to_do ? pickBi(lang, r.what_to_do) : pickBi(lang, r.why_it_matters)}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 5: CASH FLOW QUALITY DIAGRAM */}
      <section id="sec-cashflow" className="scroll-mt-32 rounded-xl border p-5 shadow-xs space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">
              {pick4(
                lang,
                "Cash Flow Quality: OCF vs Net Profit vs Free Cash Flow",
                "Cash Flow Quality: Asli Cash vs Paper Profit",
                "कैश फ्लो गुणवत्ता: असली नकदी बनाम कागजी मुनाफा",
                "કેશ ફ્લો ગુણવત્તા: અસલી રોકડ વિરુદ્ધ કાગળ પરનો નફો"
              )}
            </h2>
            <p className="text-xs sm:text-sm mt-1 leading-relaxed" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "Checks whether reported profits are backed by real operating cash (OCF) and surplus Free Cash Flow (FCF) after CapEx.",
                "OCF (Operating Cash Flow) dikhata hai ki company ko business se asli cash mila ya sirf paper profit hai. FCF woh cash hai jo naya CapEx lagane ke baad bachta hai.",
                "OCF बताता है कि कंपनी को बिजनेस से असली नकदी मिली या सिर्फ कागजों में मुनाफा दिखा। अगर OCF लगातार Net Profit से कम रहे तो सावधान रहना चाहिए।",
                "OCF બતાવે છે કે કંપનીને બિઝનેસમાંથી અસલી રોકડ મળી કે માત્ર કાગળ પર નફો દેખાયો. જો OCF સતત નફા કરતાં ઓછો રહે તો સાવચેત રહેવું જોઈએ."
              )}
            </p>
          </div>
          <span className="text-xs sm:text-sm px-2.5 py-1 rounded-md bg-emerald-500/10 text-emerald-600 font-semibold tabular-nums">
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
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, fundamentals.cash_flow_narrative)}</p>
      </section>

      {/* SECTION 6: MANAGEMENT & SHAREHOLDING DONUT + PROGRESS BARS */}
      <section id="sec-management" className="scroll-mt-32 grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="rounded-xl border p-5 shadow-xs space-y-3" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <h2 className="text-base font-bold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-indigo-600" />
            <span>{pick4(lang, "Shareholding Breakdown", "Shareholding (Kisne Kitne Shares Rakhe Hain)", "शेयरधारिता (किसके पास कितने शेयर)", "શેરહોલ્ડિંગ (કોની પાસે કેટલા શેર)")}</span>
          </h2>
          <p className="text-xs sm:text-[13px] leading-relaxed" style={{ color: "var(--text-muted)" }}>
            {pick4(
              lang,
              "Promoter = founders/owners; FII/DII = institutional & mutual fund investors. Steady/rising institutional holding adds confidence.",
              "Promoter = company ke malik; FII/DII = bade foreign aur Indian mutual funds/institutions.",
              "प्रमोटर = कंपनी के मालिक; FII/DII = बड़े विदेशी और भारतीय म्यूचुअल फंड निवेशक।",
              "પ્રમોટર = કંપનીના માલિકો; FII/DII = મોટા વિદેશી અને ભારતીય મ્યુચ્યુઅલ ફંડ રોકાણકારો."
            )}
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
            <h2 className="text-sm font-bold">{pick4(lang, "Governance & Management Quality", "Management aur Corporate Governance Quality", "मैनेजमेंट और गवर्नेंस गुणवत्ता", "મેનેજમેન્ટ અને ગવર્નન્સ ગુણવત્તા")}</h2>
            <span className="px-3 py-1 rounded-md bg-indigo-500/15 text-indigo-600 text-xs font-bold">
              Score: {management.management_quality_score_100} / 100
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
              <div style={{ color: "var(--text-muted)" }}>{pick4(lang, "Statutory Auditor", "Statutory Auditor (Hisaab Check Karne Wale)", "ऑडिटर (हिसाब जांचने वाले)", "ઓડિટર (હિસાબ તપાસનાર)")}</div>
              <div className="font-semibold mt-0.5">{management.governance.auditor}</div>
              <div className="mt-0.5 text-indigo-600 font-medium">{management.governance.auditor_opinion}</div>
            </div>
            <div className="p-3 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
              <div style={{ color: "var(--text-muted)" }}>{pick4(lang, "Promoter Pledge & Contingent", "Promoter Pledge (Girvi) & Contingent Risk", "प्रमोटर गिरवी शेयर व आकस्मिक जोखिम", "પ્રમોટર ગીરવે શેર અને આકસ્મિક જોખમ")}</div>
              <div className="font-semibold mt-0.5">Pledge: {management.shareholding.promoter_pledge_pct}% · RPT: {management.governance.related_party_txn_pct_of_rev}%</div>
              <div className="mt-0.5">{pick4(lang, "Contingent:", "Contingent Liab (Bina-book zimmedari):", "आकस्मिक देनदारी:", "આકસ્મિક જવાબદારી:")} {formatCr(management.governance.contingent_liabilities_cr)}</div>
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
                  {pick4(
                    lang,
                    "Sector Peer & Competitor Comparison",
                    "Apne Sector Ki Baaki Companies Se Tulna (Peers)",
                    "इसी सेक्टर की अन्य कंपनियों से तुलना (Peers)",
                    "આ જ સેક્ટરની અન્ય કંપનીઓ સાથે સરખામણી (Peers)"
                  )}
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

          <div className="overflow-x-auto border rounded-md" style={{ borderColor: "var(--border-subtle)" }}>
            <table className="w-full text-xs sm:text-sm font-mono-num border-collapse">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                  <th
                    className="sticky left-0 z-10 py-2.5 px-3 font-semibold whitespace-nowrap border-r min-w-[160px]"
                    style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
                  >
                    Company
                  </th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">MCap (Cr)</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Rev 3Y %</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">PAT 3Y %</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">ROE %</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">ROCE %</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">D/E</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">P/E</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">P/B</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">OPM %</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Score</th>
                </tr>
              </thead>
              <tbody>
                {competitors.comparison_table.map((row: any, idx: number) => (
                  <tr
                    key={row.symbol}
                    className={`border-b last:border-b-0 ${idx === 0 ? "bg-indigo-500/5" : ""}`}
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <td
                      className="sticky left-0 z-10 py-2.5 px-3 font-sans font-semibold whitespace-nowrap border-r"
                      style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
                    >
                      <Link href={`/stocks/${row.symbol}`} className="inline-flex items-center gap-2 hover:underline">
                        <CompanyLogo symbol={row.symbol} name={row.short_name} website={row.website} initials={row.logo_initials} size="sm" />
                        <span className="truncate max-w-[115px]">{row.short_name}</span>
                        <span className="font-mono text-[11px]" style={{ color: "var(--text-muted)" }}>({row.symbol})</span>
                      </Link>
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.market_cap_cr?.toLocaleString("en-IN")}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.revenue_growth_3y_pct ?? "—"}%</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.profit_growth_3y_pct ?? "—"}%</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.roe_pct ?? "—"}%</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.roce_pct ?? "—"}%</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.debt_to_equity ?? "—"}x</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.pe_ratio ?? "—"}x</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.pb_ratio ?? "—"}x</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.opm_pct ?? "—"}%</td>
                    <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">{row.overall_score ?? "—"}</td>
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

          <p className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {pickBi(lang, competitors.balanced_ai_comparison)}
          </p>
        </div>
      </section>

      {/* SECTION 8: VALUATION (RELATIVE + INTERACTIVE DCF) */}
      <section id="sec-valuation" className="scroll-mt-32">
        <DcfValuationPanel symbol={company.symbol} initialValuation={valuation} />
      </section>

      {/* SECTION 9: VERIFIED & LIVE DAILY NEWS (SIMPLE + ACTIONABLE) */}
      <section id="sec-news" className="scroll-mt-32 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold">
              {pick4(
                lang,
                "Company News & What It Means For You",
                "Taaza News — Asaan Bhasha Mein Asar aur Action",
                "ताज़ा खबरें — आसान भाषा में असर और क्या करें",
                "તાજા સમાચાર — સરળ ભાષામાં અસર અને શું કરવું"
              )}
            </h2>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "Each card explains: What happened, How it affects the share, and What an investor should do.",
                "Har news card mein 3 cheezein: Kya Hua, Share Par Asar, aur Ab Kya Karein.",
                "हर खबर में 3 बातें: क्या हुआ, शेयर पर असर, और अब क्या करें।",
                "દરેક સમાચારમાં 3 બાબતો: શું થયું, શેર પર અસર, અને હવે શું કરવું."
              )}
            </p>
          </div>
          <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-600 font-medium">
            {pick4(lang, "Daily Live News Feed", "Rozana Live News", "दैनिक लाइव समाचार", "દૈનિક લાઇવ સમાચાર")}
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {news.map((item: any) => {
            const impactVal = item.ai_interpretation?.impact || "Neutral";
            const impactObj = item.impact_bi || item.ai_interpretation?.impact_bi;
            const impactLabel = impactObj ? pickBi(lang, impactObj) : impactVal;
            const badgeStyle =
              impactVal === "Positive"
                ? "bg-emerald-500/15 text-emerald-700"
                : impactVal === "Negative"
                ? "bg-rose-500/15 text-rose-700"
                : "bg-slate-500/15 text-slate-600";
            return (
              <div
                key={item.id}
                className="rounded-xl border p-4 shadow-xs space-y-2.5 flex flex-col justify-between"
                style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
              >
                <div className="space-y-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 font-semibold">
                        {item.category_bi ? pickBi(lang, item.category_bi) : item.category}
                      </span>
                      <span className={`px-2 py-0.5 rounded font-semibold ${badgeStyle}`}>
                        {impactLabel}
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

                  <h4 className="text-base font-bold leading-snug">
                    {item.headline_bi ? pickBi(lang, item.headline_bi) : item.headline}
                  </h4>

                  <div className="text-sm p-3 rounded-lg leading-relaxed" style={{ background: "var(--bg-elevated)" }}>
                    <strong style={{ color: "var(--text-primary)" }}>
                      {pick4(lang, "What Happened: ", "Kya Hua: ", "क्या हुआ: ", "શું થયું: ")}
                    </strong>
                    <span style={{ color: "var(--text-secondary)" }}>
                      {item.simple_summary
                        ? pickBi(lang, item.simple_summary)
                        : item.verified_facts_bi
                        ? pickBi(lang, item.verified_facts_bi)
                        : item.verified_facts}
                    </span>
                  </div>

                  <div className="text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    <strong style={{ color: "var(--text-primary)" }}>
                      {pick4(lang, "Effect on Share: ", "Share Par Asar: ", "शेयर पर असर: ", "શેર પર અસર: ")}
                    </strong>
                    {pickBi(lang, item.ai_interpretation?.why_it_matters)}
                  </div>

                  {item.what_to_do && (
                    <div className="text-sm p-3 rounded-lg border leading-relaxed" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-card)" }}>
                      <strong className="text-indigo-600">
                        {pick4(lang, "What To Do: ", "Kya Karein: ", "क्या करें: ", "શું કરવું: ")}
                      </strong>
                      <span style={{ color: "var(--text-secondary)" }}>{pickBi(lang, item.what_to_do)}</span>
                    </div>
                  )}
                </div>

                <div className="pt-1 flex justify-end">
                  <a href={item.url} target="_blank" rel="noreferrer" className="text-xs font-medium hover:underline inline-flex items-center gap-1" style={{ color: "var(--accent)" }}>
                    {pick4(lang, "Read Full Article", "Poori Khabar Padhein", "पूरी खबर पढ़ें", "સંપૂર્ણ સમાચાર વાંચો")} <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 10: AI RESEARCH REPORT, 10 CORE QUESTIONS & CHAT */}
      <section id="sec-ai_research" className="scroll-mt-32 space-y-5">
        <AiResearchPanel symbol={company.symbol} report={ai_report} />

        <div className="rounded-xl border p-5 shadow-xs" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-base font-bold">
              {pick4(
                lang,
                "10 Core Investor Questions Answered (Verdict & Why)",
                "10 Sabse Zaroori Investor Sawaal (Yes / No aur Reason)",
                "निवेशकों के 10 सबसे जरूरी सवाल (हाँ / नहीं और कारण)",
                "રોકાણકારોના 10 સૌથી મહત્વના પ્રશ્નો (હા / ના અને કારણ)"
              )}
            </h3>
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "Clean Yes/No verdicts backed by retrieved financial proof",
                "Har jawab data aur financial reason par aadharit hai",
                "हर जवाब असली वित्तीय आंकड़ों और ठोस कारण पर आधारित है",
                "દરેક જવાબ અસલી નાણાકીય ડેટા અને યોગ્ય કારણ પર આધારિત છે"
              )}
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
                <div key={idx} className="rounded-lg border p-4 space-y-3" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="text-[15px] font-bold text-indigo-600 leading-snug">{pickBi(lang, item.q)}</div>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold border shrink-0 uppercase tracking-wide ${badgeCls}`}>
                      {verdictText}
                    </span>
                  </div>
                  <div className="text-sm sm:text-[15px] font-semibold leading-relaxed" style={{ color: "var(--text-primary)" }}>
                    {pickBi(lang, item.a)}
                  </div>
                  {item.reason && (
                    <div className="text-sm p-3 rounded-md border leading-relaxed" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}>
                      <strong className="font-semibold" style={{ color: "var(--text-primary)" }}>
                        {pick4(lang, "Reason (Why): ", "Kyun (Reason): ", "कारण (क्यों): ", "કારણ (કેમ): ")}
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
