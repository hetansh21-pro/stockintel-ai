"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart,
  Bar,
  CartesianGrid,
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  Award,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileText,
  Info,
  Landmark,
  LayoutGrid,
  Lock,
  RefreshCw,
  Scale,
  ShieldAlert,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { CompanyLogo } from "@/components/CompanyLogo";
import { useApp } from "@/context/AppContext";
import { pick4 } from "@/lib/i18n";
import { fmtCr, fmtDate, fmtPriceBand, fmtSub, type IPODetailPayload } from "@/lib/ipoTypes";
import { computeAutoGmpEstimate } from "@/lib/ipoGmpEstimator";
import { fetchIpoDetailFast, getCachedIpoDetail, setCachedIpoDetail } from "@/lib/ipoDetailCache";
import { IpoOverviewFullSections, type IpoJiProfile } from "@/components/ipo/IpoOverviewFullSections";
import { IpoGmpTracker } from "@/components/ipo/IpoGmpTracker";

type DetailTab =
  | "overview"
  | "fundamentals"
  | "valuation"
  | "subscription"
  | "risks"
  | "documents"
  | "score"
  | "gmp";

const DETAIL_TABS: {
  id: DetailTab;
  en: string;
  hi: string;
  hindi: string;
  gu: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: "overview", en: "Overview", hi: "Overview", hindi: "ओवरव्यू", gu: "ઓવરવ્યુ", icon: LayoutGrid },
  { id: "subscription", en: "Subscription", hi: "Subscription", hindi: "सब्सक्रिप्शन", gu: "સબ્સ્ક્રિપ્શન", icon: TrendingUp },
  { id: "gmp", en: "Est. GMP", hi: "Est. GMP", hindi: "अनुमानित GMP", gu: "અંદાજિત GMP", icon: Sparkles },
  { id: "fundamentals", en: "Fundamentals", hi: "Fundamentals", hindi: "फंडामेंटल्स", gu: "ફંડામેન્ટલ્સ", icon: BarChart3 },
  { id: "valuation", en: "Valuation", hi: "Valuation", hindi: "वैल्यूएशन", gu: "વેલ્યુએશન", icon: Scale },
  { id: "risks", en: "Risks", hi: "Risks", hindi: "जोखिम / ताकत", gu: "જોખમ / તાકાત", icon: AlertTriangle },
  { id: "documents", en: "Documents", hi: "Documents", hindi: "दस्तावेज़", gu: "દસ્તાવેજો", icon: FileText },
  { id: "score", en: "Score", hi: "Score", hindi: "स्कोर", gu: "સ્કોર", icon: Award },
];

const HUB_LABELS: Record<string, string> = {
  upcoming: "Upcoming IPOs",
  open: "Open IPOs",
  closed: "Closed IPOs",
  allotment: "Allotment",
  listed: "Listed IPOs",
  analysis: "IPO Analysis",
  historical: "Historical Performance",
  watchlist: "My IPO Watchlist",
};

function fmtPrettyDate(iso: string | null | undefined): string {
  if (!iso) return "TBA";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function getInitials(name: string): string {
  const words = (name || "")
    .replace(/\b(Limited|Ltd\.?|Private|Pvt\.?|India|Holdings|Technologies)\b/gi, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (name || "IP").slice(0, 2).toUpperCase();
}

function StatusPill({ status }: { status: string }) {
  const s = (status || "").toLowerCase();
  const cls =
    s === "open"
      ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
      : s === "upcoming"
        ? "bg-blue-500/15 text-blue-500 border-blue-500/30"
        : s === "closed"
          ? "bg-amber-500/15 text-amber-500 border-amber-500/30"
          : s === "listed"
            ? "bg-purple-500/15 text-purple-500 border-purple-500/30"
            : "bg-slate-500/15 text-slate-400 border-slate-500/30";
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase tracking-wide ${cls}`}>
      {s === "open" && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />}
      {s || "UNKNOWN"}
    </span>
  );
}

function EmptyCard({
  icon: Icon,
  title,
  message,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  message: string;
}) {
  return (
    <div
      className="rounded-sm border p-10 text-center flex flex-col items-center gap-2"
      style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
    >
      <div
        className="w-10 h-10 rounded-full flex items-center justify-center mb-1"
        style={{ background: "var(--bg-elevated)", color: "var(--text-muted)" }}
      >
        <Icon className="w-5 h-5" />
      </div>
      <div className="text-sm font-bold">{title}</div>
      <p className="text-xs max-w-md" style={{ color: "var(--text-muted)" }}>
        {message}
      </p>
    </div>
  );
}

function fmtSubTimestamp(raw: string | null | undefined): string {
  if (!raw) return "—";
  const hasTz = /[zZ]|[+-]\d\d:\d\d$/.test(raw);
  const d = new Date(hasTz ? raw : `${raw}Z`);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

const CHART_TOOLTIP_STYLE: React.CSSProperties = {
  background: "var(--bg-elevated)",
  border: "1px solid var(--border-subtle)",
  borderRadius: "2px",
  color: "var(--text-primary)",
  fontSize: "12px",
};

export function IpoDetailView({ slug }: { slug: string }) {
  const { lang } = useApp();
  const [ipo, setIpo] = useState<IPODetailPayload | null>(null);
  const [tab, setTab] = useState<DetailTab>("overview");
  const [fromHubTab, setFromHubTab] = useState<string>("overview");
  const [gmpData, setGmpData] = useState<any>(null);
  const [gmpBlockedMsg, setGmpBlockedMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [subRefreshing, setSubRefreshing] = useState(false);
  const [error, setError] = useState("");

  const isValidDetailTab = (v: string | null): v is DetailTab =>
    Boolean(v && DETAIL_TABS.some((t) => t.id === v));

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const initialTab = params.get("tab");
    const fromParam = params.get("from");
    if (isValidDetailTab(initialTab)) setTab(initialTab);
    if (fromParam) setFromHubTab(fromParam);

    const onPop = () => {
      const p = new URLSearchParams(window.location.search);
      const next = p.get("tab");
      setTab(isValidDetailTab(next) ? next : "overview");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigateDetailTab = (next: DetailTab) => {
    if (next === tab) return;
    setTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "overview") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.replaceState({ ipoDetailTab: next }, "", url.toString());
    }
  };

  const goBackToOverview = () => {
    if (tab !== "overview") {
      setTab("overview");
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("tab");
        window.history.replaceState({ ipoDetailTab: "overview" }, "", url.toString());
      }
    }
  };

  const backToHubHref =
    fromHubTab && fromHubTab !== "overview" ? `/ipo?tab=${encodeURIComponent(fromHubTab)}` : "/ipo";
  const hubTabLabel = HUB_LABELS[fromHubTab] || "IPO Overview";

  useEffect(() => {
    const cached = getCachedIpoDetail(slug);
    if (cached) {
      setIpo(cached);
      setLoading(false);
      setError("");
      return;
    }
    setLoading(true);
    setError("");
    fetchIpoDetailFast(slug)
      .then((d) => setIpo(d))
      .catch((e: any) => setError(e?.message || "Failed to load IPO details"))
      .finally(() => setLoading(false));
  }, [slug]);

  const refreshSubscription = async (force = false) => {
    setSubRefreshing(true);
    try {
      const res = await apiFetch<{ history: IPODetailPayload["subscriptions"] }>(
        `/api/ipo/${encodeURIComponent(slug)}/subscription${force ? "?refresh=1" : ""}`
      );
      if (Array.isArray(res?.history)) {
        setIpo((prev) => {
          if (!prev) return prev;
          const nextLatest = res.history.length ? res.history[res.history.length - 1] : null;
          const updated = {
            ...prev,
            subscriptions: res.history,
            latest_subscription: nextLatest ?? prev.latest_subscription,
          };
          setCachedIpoDetail(slug, updated);
          return updated;
        });
      }
    } catch {
      // keep existing data on transient errors
    } finally {
      setSubRefreshing(false);
    }
  };

  useEffect(() => {
    if (tab !== "subscription" || !ipo) return;
    const latest = ipo.latest_subscription;
    const missingBreakdown =
      !latest ||
      latest.retail_x == null ||
      latest.nii_x == null ||
      latest.qib_x == null;
    if (missingBreakdown) {
      void refreshSubscription(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, slug, ipo?.slug]);

  useEffect(() => {
    if (tab !== "gmp") return;
    setGmpBlockedMsg("");
    apiFetch(`/api/ipo/${encodeURIComponent(slug)}/gmp-validation`)
      .then((d) => setGmpData(d))
      .catch((e: any) => {
        setGmpData(null);
        setGmpBlockedMsg(
          e?.message || "Private GMP validation module is disabled pending active compliance approval."
        );
      });
  }, [tab, slug]);

  if (loading) {
    return (
      <div className="space-y-4">
        <div
          className="h-28 rounded-sm border animate-pulse"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        />
        <div
          className="h-12 rounded-sm border animate-pulse"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        />
        <div
          className="h-56 rounded-sm border animate-pulse"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        />
      </div>
    );
  }

  if (error || !ipo) {
    return (
      <div className="space-y-3">
        <Link href={backToHubHref} className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-500 hover:underline">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to {hubTabLabel}
        </Link>
        <div className="rounded-sm border border-rose-500/40 bg-rose-500/10 p-5 text-xs text-rose-500">
          {error || "IPO record not found."}
        </div>
      </div>
    );
  }

  const autoGmp = computeAutoGmpEstimate(ipo);
  const toneBadge =
    autoGmp.signalTone === "emerald"
      ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
      : autoGmp.signalTone === "blue"
        ? "bg-blue-500/15 text-blue-500 border-blue-500/30"
        : autoGmp.signalTone === "amber"
          ? "bg-amber-500/15 text-amber-500 border-amber-500/30"
          : autoGmp.signalTone === "rose"
            ? "bg-rose-500/15 text-rose-500 border-rose-500/30"
            : "bg-slate-500/15 text-slate-400 border-slate-500/30";
  const toneText =
    autoGmp.estGmpRs > 0
      ? "text-emerald-500"
      : autoGmp.estGmpRs < 0
        ? "text-rose-500"
        : "text-slate-400";

  const todayIso = new Date().toISOString().slice(0, 10);
  const timelineSteps = [
    { label: "Open Date", date: ipo.dates.open_date },
    { label: "Close Date", date: ipo.dates.close_date },
    { label: "Allotment", date: ipo.dates.allotment_date },
    { label: "Refunds", date: ipo.dates.refund_date },
    { label: "Listing Date", date: ipo.dates.listing_date },
  ];

  const freshCr = ipo.issue_details.fresh_issue_cr ?? 0;
  const ofsCr = ipo.issue_details.ofs_cr ?? 0;
  const splitTotal = freshCr + ofsCr;
  const freshSharePct = splitTotal > 0 ? Math.round((freshCr / splitTotal) * 100) : 0;
  const ofsSharePct = splitTotal > 0 ? 100 - freshSharePct : 0;

  const rhpDoc = ipo.documents.find((d) => (d.doc_type || "").toUpperCase() === "RHP") || ipo.documents[0] || null;
  const latestSub = ipo.latest_subscription;
  const overallScore = ipo.score?.overall_score ?? null;

  return (
    <div className="space-y-4">
      {/* Breadcrumb / Single-Step Back */}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {tab !== "overview" ? (
          <button
            type="button"
            onClick={goBackToOverview}
            className="inline-flex items-center gap-1.5 font-semibold text-blue-500 hover:underline cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{pick4(lang, "Back to Overview", "Back to Overview", "ओवरव्यू पर वापस", "ઓવરવ્યુ પર પાછા")}</span>
          </button>
        ) : (
          <Link
            href={backToHubHref}
            className="inline-flex items-center gap-1.5 font-semibold text-blue-500 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to {hubTabLabel}</span>
          </Link>
        )}
        {tab !== "overview" && (
          <>
            <span style={{ color: "var(--text-muted)" }}>/</span>
            <Link href={backToHubHref} className="hover:underline" style={{ color: "var(--text-muted)" }}>
              {hubTabLabel}
            </Link>
          </>
        )}
      </div>

      {/* Hero Company Header Card — Sharp Institutional */}
      <div
        className="rounded-sm border p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3.5"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          {ipo.logo_url ? (
            <div
              className="w-11 h-11 rounded-sm border bg-white flex items-center justify-center p-1 shrink-0 overflow-hidden"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={ipo.logo_url}
                alt={ipo.company_name}
                loading="eager"
                decoding="async"
                className="w-full h-full object-contain"
              />
            </div>
          ) : ipo.symbol ? (
            <CompanyLogo symbol={ipo.symbol} name={ipo.company_name} initials={getInitials(ipo.company_name)} size="lg" className="rounded-sm" />
          ) : (
            <div
              className="w-11 h-11 rounded-sm border font-bold text-sm flex items-center justify-center shrink-0"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
            >
              {getInitials(ipo.company_name)}
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">{ipo.company_name}</h1>
              <StatusPill status={ipo.status} />
            </div>
            <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[10.5px]" style={{ color: "var(--text-muted)" }}>
              <span
                className="px-1.5 py-0.5 rounded-sm font-semibold uppercase border"
                style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-primary)" }}
              >
                {ipo.ipo_type}
              </span>
              <span
                className="px-1.5 py-0.5 rounded-sm font-semibold border"
                style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
              >
                {ipo.exchange}
              </span>
              {ipo.symbol && (
                <span className="font-mono-num px-1.5 py-0.5 rounded-sm border" style={{ borderColor: "var(--border-subtle)" }}>
                  {ipo.symbol}
                </span>
              )}
              {ipo.sector && <span>· {ipo.sector}</span>}
            </div>
          </div>
        </div>

        {/* Right Quick-Glance Sharp KPI Strip */}
        <div
          className="grid grid-cols-3 border divide-x rounded-sm overflow-hidden shrink-0"
          style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
        >
          <div className="px-3 py-2 text-right" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="text-[9.5px] uppercase tracking-wider font-medium" style={{ color: "var(--text-muted)" }}>
              {pick4(lang, "Price Band", "Price Band", "प्राइस बैंड", "પ્રાઈસ બેન્ડ")}
            </div>
            <div className="text-xs sm:text-sm font-bold font-mono-num mt-0.5 whitespace-nowrap">
              {fmtPriceBand(ipo.price_band)}
            </div>
          </div>
          {ipo.status === "listed" && ipo.listing_result?.listing_price ? (
            <div className="px-3 py-2 text-right" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="text-[9.5px] uppercase tracking-wider font-medium" style={{ color: "var(--text-muted)" }}>
                {pick4(lang, "Listed Price", "Listed Price", "लिस्टिंग प्राइस", "લિસ્ટિંગ પ્રાઈસ")}
              </div>
              <div
                className={`text-xs sm:text-sm font-bold font-mono-num mt-0.5 whitespace-nowrap ${
                  (ipo.listing_result.listing_gain_pct ?? 0) >= 0 ? "text-emerald-500" : "text-rose-500"
                }`}
              >
                ₹{ipo.listing_result.listing_price}
                {ipo.listing_result.listing_gain_pct != null && (
                  <span className="ml-1 text-[10px]">
                    ({ipo.listing_result.listing_gain_pct >= 0 ? "+" : ""}
                    {ipo.listing_result.listing_gain_pct}%)
                  </span>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => navigateDetailTab("gmp")}
              className="px-3 py-2 text-right cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="text-[9.5px] uppercase tracking-wider font-medium" style={{ color: "var(--text-muted)" }}>
                Est. GMP*
              </div>
              <div className={`text-xs sm:text-sm font-bold font-mono-num mt-0.5 whitespace-nowrap ${autoGmp.hasIssuePrice ? toneText : ""}`}>
                {autoGmp.hasIssuePrice
                  ? `${autoGmp.estGmpRs >= 0 ? "+" : ""}₹${autoGmp.estGmpRs.toFixed(2)}`
                  : "—"}
              </div>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigateDetailTab("score")}
            className="px-3 py-2 text-right cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            <div className="text-[9.5px] uppercase tracking-wider font-medium" style={{ color: "var(--text-muted)" }}>
              Score
            </div>
            <div className="text-xs sm:text-sm font-bold font-mono-num mt-0.5 whitespace-nowrap">
              {overallScore !== null ? `${overallScore}/100` : "—"}
            </div>
          </button>
        </div>
      </div>

      {/* Sharp Underline Tab Navigation */}
      <div
        className="flex items-center overflow-x-auto no-scrollbar border-b"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {DETAIL_TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => navigateDetailTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer border-b-2 transition ${
                active ? "border-blue-500 text-blue-500" : "border-transparent hover:opacity-80"
              }`}
              style={active ? undefined : { color: "var(--text-muted)" }}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{pick4(lang, t.en, t.hi, t.hindi, t.gu)}</span>
            </button>
          );
        })}
      </div>

      {/* A. OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-4">
          {/* Auto-Calculated Est. GMP Highlight Banner */}
          {autoGmp.hasIssuePrice && (
            <div
              className="rounded-sm border p-4 sm:p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-500" />
                  <span className="text-sm font-bold">Auto-Calculated Est. GMP (Model Heuristic)</span>
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${toneBadge}`}>
                    {autoGmp.signal}
                  </span>
                </div>
                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Computed automatically from live NSE subscription, Fresh/OFS split &amp; issue size — unofficial estimate, not a scraped market quote.
                </p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-center shrink-0">
                <div>
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Est. GMP</div>
                  <div className={`font-mono-num font-bold text-sm ${toneText}`}>
                    {autoGmp.estGmpRs >= 0 ? "+" : ""}₹{autoGmp.estGmpRs.toFixed(2)} ({autoGmp.estGainPct >= 0 ? "+" : ""}{autoGmp.estGainPct.toFixed(2)}%)
                  </div>
                </div>
                <div>
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Est. Listing</div>
                  <div className="font-mono-num font-bold text-sm">
                    ₹{autoGmp.estListingPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                  </div>
                </div>
                <div>
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>1-Lot Profit</div>
                  <div className={`font-mono-num font-bold text-sm ${autoGmp.profitPerLot >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                    {ipo.price_band.lot_size && ipo.price_band.lot_size > 0
                      ? `${autoGmp.profitPerLot >= 0 ? "+" : ""}₹${autoGmp.profitPerLot.toLocaleString("en-IN")}`
                      : "—"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigateDetailTab("gmp")}
                  className="px-3 py-1.5 rounded-sm bg-blue-600/10 text-blue-500 hover:bg-blue-600/20 text-xs font-semibold cursor-pointer transition whitespace-nowrap"
                >
                  View Formula →
                </button>
              </div>
            </div>
          )}

          {/* Visual IPO Timeline Stepper */}
          <div
            className="rounded-sm border p-4 sm:p-5"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center gap-2 text-xs font-bold mb-4">
              <CalendarDays className="w-4 h-4 text-blue-500" />
              <span>{pick4(lang, "IPO Timeline", "IPO Timeline", "IPO टाइमलाइन", "IPO ટાઈમલાઈન")}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {timelineSteps.map((step, i) => {
                const isDone = Boolean(step.date && step.date <= todayIso);
                return (
                  <div
                    key={step.label}
                    className="rounded-sm border p-3 relative"
                    style={{
                      background: isDone ? "rgba(16,185,129,0.06)" : "var(--bg-elevated)",
                      borderColor: isDone ? "rgba(16,185,129,0.35)" : "var(--border-subtle)",
                    }}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                        Step {i + 1}
                      </span>
                      {isDone ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Clock className="w-3.5 h-3.5" style={{ color: "var(--text-muted)" }} />
                      )}
                    </div>
                    <div className="text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>
                      {step.label}
                    </div>
                    <div className="font-mono-num font-bold text-xs mt-0.5">{fmtPrettyDate(step.date)}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2-Column Issue Structure & Application Card */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Issue Size & Mix */}
            <div
              className="rounded-sm border p-4 sm:p-5 space-y-4"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Building2 className="w-4 h-4 text-blue-500" />
                <span>{pick4(lang, "Issue Structure", "Issue Structure", "इश्यू संरचना", "ઇશ્યૂ માળખું")}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-sm border p-3" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Total Issue Size", "Total Issue Size", "कुल इश्यू साइज", "કુલ ઇશ્યૂ સાઈઝ")}</div>
                  <div className="font-mono-num font-bold text-base mt-0.5">{fmtCr(ipo.issue_details.issue_size_cr)}</div>
                </div>
                <div className="rounded-sm border p-3" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Price Band</div>
                  <div className="font-mono-num font-bold text-base mt-0.5">{fmtPriceBand(ipo.price_band)}</div>
                </div>
                <div className="rounded-sm border p-3" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Fresh Issue", "Fresh Issue", "फ्रेश इश्यू", "ફ્રેશ ઇશ્યૂ")}</div>
                  <div className="font-mono-num font-bold text-sm mt-0.5 text-emerald-500">
                    {fmtCr(ipo.issue_details.fresh_issue_cr)}
                  </div>
                </div>
                <div className="rounded-sm border p-3" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Offer for Sale (OFS)", "OFS", "ऑफर फॉर सेल (OFS)", "ઓફર ફોર સેલ (OFS)")}</div>
                  <div className="font-mono-num font-bold text-sm mt-0.5 text-amber-500">
                    {fmtCr(ipo.issue_details.ofs_cr)}
                  </div>
                </div>
              </div>
              {splitTotal > 0 && (
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[11px] font-semibold">
                    <span className="text-emerald-500">Fresh Issue {freshSharePct}%</span>
                    <span className="text-amber-500">OFS {ofsSharePct}%</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden flex" style={{ background: "var(--bg-elevated)" }}>
                    <div className="bg-emerald-500 h-full" style={{ width: `${freshSharePct}%` }} />
                    <div className="bg-amber-500 h-full" style={{ width: `${ofsSharePct}%` }} />
                  </div>
                </div>
              )}
            </div>

            {/* Lot Size, Investment & Registrar */}
            <div
              className="rounded-sm border p-4 sm:p-5 space-y-4"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2 text-xs font-bold">
                <Landmark className="w-4 h-4 text-blue-500" />
                <span>{pick4(lang, "Application & Registrar", "Application & Registrar", "आवेदन और रजिस्ट्रार", "અરજી અને રજિસ્ટ્રાર")}</span>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-sm border p-3" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Lot Size", "Lot Size", "लॉट साइज", "લોટ સાઈઝ")}</div>
                  <div className="font-mono-num font-bold text-base mt-0.5">
                    {ipo.price_band.lot_size ? `${ipo.price_band.lot_size} shares` : "—"}
                  </div>
                </div>
                <div className="rounded-sm border p-3" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Min Investment (1 Lot)", "Min Investment", "न्यूनतम निवेश (1 लॉट)", "લઘુત્તમ રોકાણ (1 લોટ)")}</div>
                  <div className="font-mono-num font-bold text-base mt-0.5">
                    {ipo.price_band.min_investment ? `₹${ipo.price_band.min_investment.toLocaleString("en-IN")}` : "—"}
                  </div>
                </div>
              </div>
              <div
                className="rounded-sm border p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              >
                <div>
                  <div className="text-[10px] uppercase tracking-wide font-semibold" style={{ color: "var(--text-muted)" }}>
                    Official Registrar
                  </div>
                  <div className="font-semibold mt-0.5">
                    {ipo.allotment?.registrar_name || ipo.registrar_name || "Data unavailable"}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {(ipo.allotment?.registrar_url || ipo.registrar_url) && (
                    <a
                      href={ipo.allotment?.registrar_url || ipo.registrar_url || "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 transition"
                    >
                      <span>Allotment</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                  {rhpDoc && (
                    <a
                      href={rhpDoc.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-sm border text-[11px] font-semibold hover:border-blue-500 transition"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <span>{rhpDoc.doc_type || "RHP"}</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
              {ipo.industry && (
                <div className="text-xs flex items-center gap-2">
                  <span style={{ color: "var(--text-muted)" }}>Industry:</span>
                  <span className="font-semibold">{ipo.industry}</span>
                </div>
              )}
            </div>
          </div>

          {/* Issue Description */}
          {ipo.description && !(ipo as any).ipoji_profile?.about?.length && (
            <div
              className="rounded-sm border p-4 sm:p-5 text-xs leading-relaxed"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2 font-bold mb-1.5">
                <Info className="w-4 h-4 text-blue-500" />
                <span>About the Issue</span>
              </div>
              <p style={{ color: "var(--text-secondary)" }}>{ipo.description}</p>
            </div>
          )}

          {/* Full Institutional Company Sections (Details, Market Lot, Reservation Pie, Subscription, Valuations, Financials, About, Promoters, Objectives, Peers) */}
          <IpoOverviewFullSections
            ipo={ipo}
            profile={(ipo as IPODetailPayload & { ipoji_profile?: IpoJiProfile | null }).ipoji_profile}
          />
        </div>
      )}

      {/* B. FUNDAMENTALS */}
      {tab === "fundamentals" && (
        ipo.financials.length === 0 ? (
          <EmptyCard
            icon={BarChart3}
            title="Financials Not Yet Published"
            message="Audited RHP/DRHP financial periods (Revenue, EBITDA, PAT, Borrowings, Cash Flow) have not been ingested for this IPO yet."
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-sm border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="text-xs font-bold mb-3">Revenue &amp; PAT (₹ Cr)</div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ipo.financials}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                      <XAxis dataKey="period_label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend />
                      <Bar dataKey="revenue_cr" name="Revenue" fill="#2962ff" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="pat_cr" name="PAT" fill="#089981" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="rounded-sm border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="text-xs font-bold mb-3">Debt &amp; EBITDA Margin</div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={ipo.financials}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                      <XAxis dataKey="period_label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                      <Legend />
                      <Line type="monotone" dataKey="borrowings_cr" name="Borrowings (Cr)" stroke="#f23645" strokeWidth={2} />
                      <Line type="monotone" dataKey="ebitda_margin_pct" name="EBITDA Margin %" stroke="#f59e0b" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
            <div className="rounded-sm border overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b text-[11px] uppercase tracking-wider" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                    <th className="py-2.5 px-3">Period</th>
                    <th className="py-2.5 px-3 text-right">Revenue</th>
                    <th className="py-2.5 px-3 text-right">EBITDA</th>
                    <th className="py-2.5 px-3 text-right">PAT</th>
                    <th className="py-2.5 px-3 text-right">EPS</th>
                    <th className="py-2.5 px-3 text-right">Assets</th>
                    <th className="py-2.5 px-3 text-right">Borrowings</th>
                    <th className="py-2.5 px-3 text-right">Net Worth</th>
                    <th className="py-2.5 px-3 text-right">CFO</th>
                    <th className="py-2.5 px-3">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {ipo.financials.map((f) => (
                    <tr key={f.period_label} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]" style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="py-2.5 px-3 font-bold">{f.period_label}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtCr(f.revenue_cr)}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtCr(f.ebitda_cr)}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtCr(f.pat_cr)}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{f.eps ?? "—"}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtCr(f.total_assets_cr)}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtCr(f.borrowings_cr)}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtCr(f.net_worth_cr)}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtCr(f.cfo_cr)}</td>
                      <td className="py-2.5 px-3 text-[11px]" style={{ color: "var(--text-muted)" }}>{f.source_ref || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* C. VALUATION */}
      {tab === "valuation" && (
        !ipo.valuation ? (
          <EmptyCard
            icon={Scale}
            title="Valuation Analysis Pending"
            message="Verified P/E, P/B, EV/EBITDA metrics and listed peer comparisons will appear here once ingested from the RHP."
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              {[
                { k: "P/E Ratio", v: ipo.valuation.pe_ratio ? `${ipo.valuation.pe_ratio}x` : "—" },
                { k: "P/B Ratio", v: ipo.valuation.pb_ratio ? `${ipo.valuation.pb_ratio}x` : "—" },
                { k: "EV / EBITDA", v: ipo.valuation.ev_ebitda ? `${ipo.valuation.ev_ebitda}x` : "—" },
                { k: "Market Cap", v: fmtCr(ipo.valuation.market_cap_cr) },
              ].map((m) => (
                <div key={m.k} className="rounded-sm border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{m.k}</div>
                  <div className="text-xl font-bold font-mono-num mt-1">{m.v}</div>
                </div>
              ))}
            </div>
            {ipo.valuation.methodology && (
              <div className="rounded-sm border p-4 text-xs" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                <strong>Methodology:</strong> {ipo.valuation.methodology}
              </div>
            )}
          </div>
        )
      )}

      {/* D. SUBSCRIPTION */}
      {tab === "subscription" && (
        ipo.subscriptions.length === 0 ? (
          <div className="space-y-3">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void refreshSubscription(true)}
                disabled={subRefreshing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border text-xs font-semibold cursor-pointer hover:border-blue-500 transition disabled:opacity-60"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${subRefreshing ? "animate-spin" : ""}`} />
                <span>{subRefreshing ? "Fetching..." : "Refresh Subscription"}</span>
              </button>
            </div>
            <EmptyCard
              icon={Activity}
              title={subRefreshing ? "Fetching Subscription Data..." : "Subscription Not Yet Live"}
              message="Official NSE/BSE category-wise bidding updates (Retail, NII, QIB, Total) will display here once bidding begins."
            />
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Category-wise bidding multiples (Retail, NII/HNI, QIB, Total)
              </div>
              <button
                type="button"
                onClick={() => void refreshSubscription(true)}
                disabled={subRefreshing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border text-xs font-semibold cursor-pointer hover:border-blue-500 transition disabled:opacity-60"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${subRefreshing ? "animate-spin" : ""}`} />
                <span>{subRefreshing ? pick4(lang, "Refreshing...", "Refreshing...", "रिफ्रेश हो रहा है...", "રિફ્રેશ થાય છે...") : pick4(lang, "Refresh", "Refresh", "रिफ्रेश", "રિફ્રેશ")}</span>
              </button>
            </div>
            {/* Live Category Cards */}
            {latestSub && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                {[
                  { label: "Retail (RII)", val: latestSub.retail_x, color: "#2962ff" },
                  { label: "NII (HNI)", val: latestSub.nii_x, color: "#f59e0b" },
                  { label: "QIB", val: latestSub.qib_x, color: "#089981" },
                  { label: "Total Subscription", val: latestSub.total_x, color: "#8b5cf6" },
                ].map((c) => {
                  const pct = c.val && c.val > 0 ? Math.min(100, (c.val / 10) * 100) : 0;
                  return (
                    <div
                      key={c.label}
                      className="rounded-sm border p-4 space-y-2"
                      style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                    >
                      <div className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>{c.label}</div>
                      <div className="text-2xl font-bold font-mono-num">{fmtSub(c.val)}</div>
                      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
                        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: c.color }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="rounded-sm border p-4 h-64" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={ipo.subscriptions}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="day_label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend />
                  <Line type="monotone" dataKey="retail_x" name="Retail" stroke="#2962ff" strokeWidth={2} />
                  <Line type="monotone" dataKey="nii_x" name="NII" stroke="#f59e0b" strokeWidth={2} />
                  <Line type="monotone" dataKey="qib_x" name="QIB" stroke="#089981" strokeWidth={2} />
                  <Line type="monotone" dataKey="total_x" name="Total" stroke="#8b5cf6" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>

            <div className="rounded-sm border overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b text-[11px] uppercase tracking-wider" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                    <th className="py-2.5 px-3">Updated</th>
                    <th className="py-2.5 px-3">Day</th>
                    <th className="py-2.5 px-3 text-right">Retail</th>
                    <th className="py-2.5 px-3 text-right">NII</th>
                    <th className="py-2.5 px-3 text-right">QIB</th>
                    <th className="py-2.5 px-3 text-right">Employee</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {ipo.subscriptions.map((s, idx) => (
                    <tr key={idx} style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="py-2.5 px-3 font-mono-num whitespace-nowrap">{fmtSubTimestamp(s.recorded_at)}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{s.day_label || "—"}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtSub(s.retail_x)}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtSub(s.nii_x)}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtSub(s.qib_x)}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right">{fmtSub(s.employee_x)}</td>
                      <td className="py-2.5 px-3 font-mono-num text-right font-bold">{fmtSub(s.total_x)}</td>
                      <td className="py-2.5 px-3 whitespace-nowrap">{s.source || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* E. RISKS */}
      {tab === "risks" && (
        ipo.risks.length === 0 ? (
          <EmptyCard
            icon={AlertTriangle}
            title="No Risk Factors Extracted Yet"
            message="Key business, financial, industry, and legal risk disclosures extracted from the RHP/DRHP will appear here."
          />
        ) : (
          <div className="space-y-3">
            {ipo.risks.map((r, i) => (
              <div key={i} className="rounded-sm border p-4 text-xs" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-sm">{r.title}</span>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30">
                    {r.category}
                  </span>
                </div>
                <p className="mt-1.5 leading-relaxed" style={{ color: "var(--text-secondary)" }}>{r.detail}</p>
                {r.doc_ref && <div className="mt-1.5 text-[10px]" style={{ color: "var(--text-muted)" }}>Ref: {r.doc_ref}</div>}
              </div>
            ))}
          </div>
        )
      )}

      {/* F. DOCUMENTS */}
      {tab === "documents" && (
        ipo.documents.length === 0 ? (
          <EmptyCard
            icon={FileText}
            title="No Documents Attached Yet"
            message="Official DRHP, RHP, prospectus, and exchange announcement links will appear here once published."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {ipo.documents.map((d) => (
              <a
                key={d.id}
                href={d.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-sm border p-4 flex items-center justify-between gap-3 hover:border-blue-500 transition text-xs group"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-sm bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0">
                    <FileText className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold truncate group-hover:text-blue-500 transition">{d.title}</div>
                    <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                      {d.doc_type} · {d.source || "Official"} · {fmtPrettyDate(d.published_date)}
                    </div>
                  </div>
                </div>
                <ExternalLink className="w-4 h-4 text-blue-500 shrink-0" />
              </a>
            ))}
          </div>
        )
      )}

      {/* G. RESEARCH SCORE */}
      {tab === "score" && (
        !ipo.score ? (
          <EmptyCard
            icon={Award}
            title="Research Score Pending"
            message="Internal multi-factor research score will appear here once sufficient verified data is available."
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-sm border p-5" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Overall Research Score</div>
                <div className="text-3xl font-bold font-mono-num mt-1">
                  {ipo.score.overall_score ?? "—"}
                  <span className="text-base font-normal" style={{ color: "var(--text-muted)" }}>/100</span>
                </div>
              </div>
              <div className="rounded-sm border p-5" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Data Completeness</div>
                <div className="text-3xl font-bold font-mono-num mt-1">{ipo.score.data_completeness_pct}%</div>
              </div>
              <div className="rounded-sm border p-5" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="text-xs font-medium" style={{ color: "var(--text-muted)" }}>Model Confidence</div>
                <div className="text-3xl font-bold mt-1">{ipo.score.model_confidence}</div>
              </div>
            </div>
            <div className="rounded-sm border p-5 space-y-3" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="text-xs font-bold">Category Breakdown</div>
              {Object.entries(ipo.score.category_scores || {}).map(([k, v]) => (
                <div key={k} className="space-y-1.5 text-xs">
                  <div className="flex justify-between capitalize">
                    <span className="font-medium">{k.replace(/_/g, " ")}</span>
                    <span className="font-mono-num font-bold">{v !== null ? `${v}/100` : "Data unavailable"}</span>
                  </div>
                  <div className="h-2 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
                    <div
                      className={`h-full rounded-full transition-all ${(v ?? 0) >= 65 ? "bg-emerald-500" : (v ?? 0) >= 40 ? "bg-blue-500" : "bg-amber-500"}`}
                      style={{ width: `${v ?? 0}%` }}
                    />
                  </div>
                </div>
              ))}
              <p className="text-[11px] pt-2 border-t" style={{ color: "var(--text-muted)", borderColor: "var(--border-subtle)" }}>
                Internal research score for informational analysis only — not an investment recommendation or guaranteed listing-return prediction.
              </p>
            </div>
          </div>
        )
      )}

      {/* H. REPORTED GMP TRACKER + AUTO-CALCULATED MODEL ESTIMATE */}
      {tab === "gmp" && (
        <div className="space-y-4">
          <IpoGmpTracker
            slug={slug}
            defaultIssuePrice={ipo.price_band.final_issue_price || ipo.price_band.high || ipo.price_band.low}
          />
          <div className="rounded-sm border p-5 space-y-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Sparkles className="w-4 h-4 text-blue-500" />
                  <span className="text-sm font-bold">Auto-Calculated Model GMP Estimate</span>
                  <span className={`px-2 py-0.5 rounded-full border text-[10px] font-bold ${toneBadge}`}>
                    {autoGmp.signal}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                    Confidence: {autoGmp.confidence}
                  </span>
                </div>
                <p className="text-[11px] mt-1" style={{ color: "var(--text-muted)" }}>
                  Automatically computed from official NSE subscription demand, Fresh/OFS split, issue size &amp; research score. Unofficial heuristic estimate — not a scraped market GMP quote or investment advice.
                </p>
              </div>
            </div>

            {!autoGmp.hasIssuePrice ? (
              <EmptyCard
                icon={Sparkles}
                title="Price Band Pending"
                message="Estimated GMP will calculate automatically once the official price band is announced."
              />
            ) : (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <div className="rounded-sm border p-3.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Est. GMP / Share</div>
                    <div className={`text-xl font-bold font-mono-num mt-0.5 ${autoGmp.estGmpRs >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                      {autoGmp.estGmpRs >= 0 ? "+" : ""}₹{autoGmp.estGmpRs.toFixed(2)}
                    </div>
                    <div className="text-[10px] font-mono-num mt-0.5" style={{ color: "var(--text-muted)" }}>
                      Range: ₹{autoGmp.estGmpLowRs.toFixed(2)} – ₹{autoGmp.estGmpHighRs.toFixed(2)}
                    </div>
                  </div>
                  <div className="rounded-sm border p-3.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Est. Listing Price</div>
                    <div className="text-xl font-bold font-mono-num mt-0.5">
                      ₹{autoGmp.estListingPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                    </div>
                    <div className="text-[10px] font-mono-num mt-0.5" style={{ color: "var(--text-muted)" }}>
                      Issue: ₹{autoGmp.issuePrice.toLocaleString("en-IN")}
                    </div>
                  </div>
                  <div className="rounded-sm border p-3.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Est. Listing Gain</div>
                    <div className={`text-xl font-bold font-mono-num mt-0.5 ${autoGmp.estGainPct >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                      {autoGmp.estGainPct >= 0 ? "+" : ""}{autoGmp.estGainPct.toFixed(2)}%
                    </div>
                    <div className="text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                      {autoGmp.hasSubscription ? "Live-demand adjusted" : "Pre-open baseline"}
                    </div>
                  </div>
                  <div className="rounded-sm border p-3.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {ipo.price_band.lot_size && ipo.price_band.lot_size > 0
                        ? `Est. Profit (1 Lot · ${autoGmp.lotSize} sh)`
                        : "Est. Profit (1 Lot)"}
                    </div>
                    <div className={`text-xl font-bold font-mono-num mt-0.5 ${autoGmp.profitPerLot >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                      {ipo.price_band.lot_size && ipo.price_band.lot_size > 0
                        ? `${autoGmp.profitPerLot >= 0 ? "+" : ""}₹${autoGmp.profitPerLot.toLocaleString("en-IN")}`
                        : "—"}
                    </div>
                    <div className="text-[10px] font-mono-num mt-0.5" style={{ color: "var(--text-muted)" }}>
                      Inv: ₹{autoGmp.minInvestment.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                    </div>
                  </div>
                </div>

                <div className="rounded-sm border overflow-hidden" style={{ borderColor: "var(--border-subtle)" }}>
                  <div className="px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider border-b" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                    Model Calculation Breakdown
                  </div>
                  <table className="w-full text-xs">
                    <tbody>
                      {autoGmp.factors.map((f) => (
                        <tr key={f.label} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                          <td className="py-2.5 px-4 font-semibold">{f.label}</td>
                          <td className="py-2.5 px-4" style={{ color: "var(--text-muted)" }}>{f.detail}</td>
                          <td className={`py-2.5 px-4 text-right font-mono-num font-bold ${f.impactPct > 0 ? "text-emerald-500" : f.impactPct < 0 ? "text-rose-500" : ""}`}>
                            {f.impactPct > 0 ? "+" : ""}{f.impactPct.toFixed(2)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          {gmpBlockedMsg ? (
            <div className="rounded-sm border p-4 space-y-1.5 text-xs" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="flex items-center gap-2 text-amber-500 font-bold">
                <Lock className="w-4 h-4" />
                <span>External GMP Benchmark Storage Locked</span>
              </div>
              <p style={{ color: "var(--text-secondary)" }}>{gmpBlockedMsg}</p>
              <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Unofficial external GMP observations stay strictly separate from official exchange listing prices and require active compliance approval.
              </p>
            </div>
          ) : gmpData ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-sm border px-3.5 py-2.5 flex items-center gap-2 text-amber-500" style={{ borderColor: "rgba(245,158,11,0.35)", background: "rgba(245,158,11,0.08)" }}>
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{gmpData.unofficial_notice}</span>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-sm border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                  <div style={{ color: "var(--text-muted)" }}>Avg Diff (₹)</div>
                  <div className="text-lg font-bold font-mono-num mt-1">{gmpData.metrics?.avg_difference_rs ?? "—"}</div>
                </div>
                <div className="rounded-sm border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                  <div style={{ color: "var(--text-muted)" }}>Avg Rel. Diff (%)</div>
                  <div className="text-lg font-bold font-mono-num mt-1">{gmpData.metrics?.avg_relative_diff_pct ?? "—"}</div>
                </div>
                <div className="rounded-sm border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                  <div style={{ color: "var(--text-muted)" }}>Directional Agree</div>
                  <div className="text-lg font-bold font-mono-num mt-1">{gmpData.metrics?.directional_agreement_pct ?? "—"}%</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 text-xs" style={{ color: "var(--text-muted)" }}>Checking compliance status...</div>
          )}
        </div>
      )}
    </div>
  );
}
