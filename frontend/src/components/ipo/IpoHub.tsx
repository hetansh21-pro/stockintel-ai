"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BarChart,
  Bar,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import {
  ArrowLeft,
  Award,
  BarChart3,
  Bookmark,
  BookmarkCheck,
  Calendar,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck2,
  Flame,
  Grid3X3,
  LayoutGrid,
  LayoutList,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  Upload,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch } from "@/lib/api";
import { computeAutoGmpEstimate } from "@/lib/ipoGmpEstimator";

function fmtShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem("stockintel_token");
  } catch {
    return null;
  }
}
import {
  fmtCr,
  fmtDate,
  fmtPriceBand,
  fmtSub,
  type IPOOverviewPayload,
  type IPOSummary,
} from "@/lib/ipoTypes";

type HubTab =
  | "overview"
  | "upcoming"
  | "open"
  | "closed"
  | "allotment"
  | "listed"
  | "analysis"
  | "historical"
  | "watchlist";

const HUB_TABS: { id: HubTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "open", label: "Open IPOs", icon: Flame },
  { id: "upcoming", label: "Upcoming", icon: Clock },
  { id: "closed", label: "Closed", icon: CheckCircle2 },
  { id: "allotment", label: "Allotment", icon: FileCheck2 },
  { id: "listed", label: "Listed", icon: TrendingUp },
  { id: "analysis", label: "Analysis", icon: Award },
  { id: "historical", label: "Historical", icon: BarChart3 },
  { id: "watchlist", label: "Watchlist", icon: Bookmark },
];

const CSV_TEMPLATE = `company_name,symbol,sector,industry,ipo_type,exchange,status,open_date,close_date,allotment_date,listing_date,financial_year,price_low,price_high,final_issue_price,lot_size,issue_size_cr,fresh_issue_cr,ofs_cr,registrar_name,registrar_url,source_url`;

function StatusBadge({ status }: { status: string }) {
  const s = (status || "").toLowerCase();
  const style =
    s === "open"
      ? { background: "rgba(8,153,129,0.14)", color: "#089981" }
      : s === "upcoming"
      ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
      : s === "listed"
      ? { background: "rgba(168,85,247,0.14)", color: "#a855f7" }
      : { background: "rgba(245,158,11,0.14)", color: "#f59e0b" };
  return (
    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase" style={style}>
      {status}
    </span>
  );
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div
      className="rounded-xl border p-8 text-center"
      style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
    >
      <div className="text-sm font-semibold">{title}</div>
      <div className="text-xs mt-1 max-w-lg mx-auto" style={{ color: "var(--text-muted)" }}>
        {detail}
      </div>
    </div>
  );
}

export function IpoHub() {
  const { user, setAuthModalOpen } = useApp();
  const [tab, setTab] = useState<HubTab>("overview");
  // Ensures at most ONE history entry exists above Overview:
  // [Home] -> [IPO Overview] -> [Current Sub-Tab]
  const hasPushedSubTabRef = useRef(false);

  const isValidHubTab = (v: string | null): v is HubTab =>
    Boolean(v && HUB_TABS.some((t) => t.id === v));

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const initial = params.get("tab");
    if (isValidHubTab(initial) && initial !== "overview") {
      setTab(initial);
      // Seed Overview underneath so Back from a direct sub-tab link goes to Overview first
      if (window.history.state?.ipoHubTab !== initial) {
        const baseUrl = new URL(window.location.href);
        baseUrl.searchParams.delete("tab");
        const curUrl = window.location.href;
        window.history.replaceState({ ipoHubTab: "overview" }, "", baseUrl.toString());
        window.history.pushState({ ipoHubTab: initial }, "", curUrl);
        hasPushedSubTabRef.current = true;
      }
    }
    const onPop = () => {
      const p = new URLSearchParams(window.location.search);
      const next = p.get("tab");
      const resolved: HubTab = isValidHubTab(next) ? next : "overview";
      hasPushedSubTabRef.current = resolved !== "overview";
      setTab(resolved);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigateTab = useCallback(
    (next: HubTab) => {
      if (next === tab) return;
      if (typeof window === "undefined") {
        setTab(next);
        return;
      }
      const url = new URL(window.location.href);
      if (next === "overview") {
        if (hasPushedSubTabRef.current) {
          // Pop the single sub-tab entry so the next Back goes straight to Home
          hasPushedSubTabRef.current = false;
          window.history.back();
          return;
        }
        url.searchParams.delete("tab");
        window.history.replaceState({ ipoHubTab: "overview" }, "", url.toString());
        setTab("overview");
        return;
      }
      url.searchParams.set("tab", next);
      if (!hasPushedSubTabRef.current) {
        // First move away from Overview: push ONE entry so Back lands on Overview
        window.history.pushState({ ipoHubTab: next }, "", url.toString());
        hasPushedSubTabRef.current = true;
      } else {
        // Switching between sub-tabs: replace so Back ALWAYS returns straight to Overview
        window.history.replaceState({ ipoHubTab: next }, "", url.toString());
      }
      setTab(next);
    },
    [tab]
  );
  const [overview, setOverview] = useState<IPOOverviewPayload | null>(null);
  const [listItems, setListItems] = useState<IPOSummary[]>([]);
  const [allotmentPayload, setAllotmentPayload] = useState<{ privacy_notice: string; items: IPOSummary[] } | null>(null);
  const [listedPayload, setListedPayload] = useState<any>(null);
  const [histPayload, setHistPayload] = useState<any>(null);
  const [watchlist, setWatchlist] = useState<IPOSummary[]>([]);
  const [watchlistIds, setWatchlistIds] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters & sorting
  const [search, setSearch] = useState("");
  const [ipoTypeFilter, setIpoTypeFilter] = useState("all");
  const [sizeFilter, setSizeFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"open_date" | "price_band" | "issue_size">("open_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [viewMode, setViewMode] = useState<"table" | "grid">("table");
  const [subCategory, setSubCategory] = useState<"total_x" | "retail_x" | "nii_x" | "qib_x" | "employee_x" | "shareholder_x">("total_x");

  // Historical filters
  const [histFy, setHistFy] = useState("all");
  const [histType, setHistType] = useState("all");
  const [histSector, setHistSector] = useState("all");
  const [histGain, setHistGain] = useState("all");

  // Admin ingestion modal
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState(CSV_TEMPLATE + "\n");
  const [importMsg, setImportMsg] = useState("");
  const [syncing, setSyncing] = useState(false);

  const handleSyncNse = async () => {
    setSyncing(true);
    setError("");
    try {
      await apiFetch("/api/ipo/sync-nse", { method: "POST" });
      await loadOverview();
      if (tab === "upcoming" || tab === "open" || tab === "closed") await loadList(tab);
      else if (tab === "analysis") await loadList("all");
      else if (tab === "allotment") setAllotmentPayload(await apiFetch("/api/ipo/allotments"));
      else if (tab === "listed") setListedPayload(await apiFetch("/api/ipo/listed"));
    } catch (e: any) {
      setError(e?.message || "Failed to sync live NSE IPO data.");
    } finally {
      setSyncing(false);
    }
  };

  const loadOverview = useCallback(async () => {
    try {
      const data = await apiFetch<IPOOverviewPayload>("/api/ipo/overview");
      setOverview(data);
    } catch (e: any) {
      setError(e?.message || "Failed to load IPO overview");
    }
  }, []);

  const loadList = useCallback(async (status: string) => {
    const params = new URLSearchParams({
      status,
      ipo_type: ipoTypeFilter,
      search: search.trim(),
      sort_by: sortBy,
      sort_dir: sortDir,
    });
    if (sizeFilter === "small") params.set("max_size_cr", "100");
    else if (sizeFilter === "mid") {
      params.set("min_size_cr", "100");
      params.set("max_size_cr", "1000");
    } else if (sizeFilter === "large") params.set("min_size_cr", "1000");
    const data = await apiFetch<{ items: IPOSummary[] }>(`/api/ipo/list?${params.toString()}`);
    setListItems(Array.isArray(data?.items) ? data.items : []);
  }, [ipoTypeFilter, search, sortBy, sortDir, sizeFilter]);

  const loadWatchlist = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setWatchlist([]);
      setWatchlistIds(new Set());
      return;
    }
    try {
      const data = await apiFetch<{ items: IPOSummary[] }>("/api/ipo/watchlist");
      const items = Array.isArray(data?.items) ? data.items : [];
      setWatchlist(items);
      setWatchlistIds(new Set(items.map((x) => x.id)));
    } catch {}
  }, []);

  useEffect(() => {
    const hasCachedForTab =
      (tab === "overview" && Boolean(overview)) ||
      ((tab === "upcoming" || tab === "open" || tab === "closed" || tab === "analysis") && listItems.length > 0) ||
      (tab === "allotment" && Boolean(allotmentPayload)) ||
      (tab === "listed" && Boolean(listedPayload)) ||
      (tab === "historical" && Boolean(histPayload)) ||
      (tab === "watchlist" && watchlist.length > 0);
    if (!hasCachedForTab) setLoading(true);
    setError("");
    const run = async () => {
      try {
        if (tab === "overview") await loadOverview();
        else if (tab === "upcoming" || tab === "open" || tab === "closed") await loadList(tab);
        else if (tab === "analysis") await loadList("all");
        else if (tab === "allotment") {
          setAllotmentPayload(await apiFetch("/api/ipo/allotments"));
        } else if (tab === "listed") {
          setListedPayload(await apiFetch("/api/ipo/listed"));
        } else if (tab === "historical") {
          const p = new URLSearchParams({
            fy: histFy,
            ipo_type: histType,
            sector: histSector,
            gain_filter: histGain,
          });
          setHistPayload(await apiFetch(`/api/ipo/analytics/historical?${p.toString()}`));
        } else if (tab === "watchlist") {
          await loadWatchlist();
        }
      } catch (e: any) {
        setError(e?.message || "Failed to load IPO data");
      } finally {
        setLoading(false);
      }
    };
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, loadOverview, loadList, loadWatchlist, histFy, histType, histSector, histGain]);

  useEffect(() => {
    if (user) loadWatchlist();
  }, [user, loadWatchlist]);

  const toggleWatchlist = async (ipoId: number) => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    const isSaved = watchlistIds.has(ipoId);
    try {
      if (isSaved) {
        await apiFetch(`/api/ipo/watchlist/${ipoId}`, { method: "DELETE" });
      } else {
        await apiFetch("/api/ipo/watchlist", {
          method: "POST",
          body: JSON.stringify({ ipo_id: ipoId }),
        });
      }
      await loadWatchlist();
    } catch {}
  };

  const saveNote = async (ipoId: number, note: string) => {
    if (!user) return;
    await apiFetch(`/api/ipo/watchlist/${ipoId}/notes`, {
      method: "PUT",
      body: JSON.stringify({ note }),
    });
  };

  const submitCsvImport = async () => {
    setImportMsg("Importing...");
    try {
      const res = await apiFetch<{ status: string; processed: number; errors: string[] }>(
        "/api/ipo/admin/import-csv",
        { method: "POST", body: JSON.stringify({ csv_text: csvText, source_name: "admin_csv" }) }
      );
      setImportMsg(`Imported ${res.processed} record(s) (${res.status}). ${res.errors.join(" ")}`);
      await loadOverview();
      if (tab === "upcoming" || tab === "open" || tab === "closed") await loadList(tab);
    } catch (e: any) {
      setImportMsg(e?.message || "Import failed (admin/analyst login required).");
    }
  };

  const summaryCards = useMemo(() => {
    const s = overview?.summary;
    return [
      { label: "Upcoming IPOs", val: s?.total_upcoming ?? 0, color: "#2962ff" },
      { label: "Currently Open", val: s?.currently_open ?? 0, color: "#089981" },
      { label: "Recently Closed", val: s?.recently_closed ?? 0, color: "#f59e0b" },
      { label: "Upcoming Listings", val: s?.upcoming_listings ?? 0, color: "#a855f7" },
      { label: "Mainboard IPOs", val: s?.mainboard_count ?? 0, color: "#06b6d4" },
      { label: "SME IPOs", val: s?.sme_count ?? 0, color: "#ec4899" },
    ];
  }, [overview]);

  const isPrivileged = user?.role === "admin" || user?.role === "analyst";

  const renderTableOrGrid = (items: IPOSummary[], mode: "default" | "open" = "default") => {
    if (items.length === 0) {
      return (
        <EmptyState
          title="Data unavailable"
          detail="No verified IPO records match this view yet. Only official NSE/BSE/SEBI disclosures are displayed — no fabricated IPOs or subscription numbers are shown."
        />
      );
    }

    const getInitials = (name: string) => {
      const words = (name || "")
        .replace(/\b(Limited|Ltd\.?|Private|Pvt\.?|India|Holdings|Technologies)\b/gi, "")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
      if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
      return (name || "IP").slice(0, 2).toUpperCase();
    };

    // Consistent financial sign coloring: positive = green, negative = red, zero = neutral
    const gmpNumColor = (val: number) =>
      val > 0 ? "text-emerald-500" : val < 0 ? "text-rose-500" : "text-slate-400";
    const gmpPillCls = (val: number) =>
      val > 0
        ? "bg-emerald-500/12 text-emerald-500 border-emerald-500/25"
        : val < 0
          ? "bg-rose-500/12 text-rose-500 border-rose-500/25"
          : "bg-slate-500/10 text-slate-400 border-slate-500/20";

    if (viewMode === "grid") {
      return (
        <div className="space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {items.map((ipo) => {
              const gmp = computeAutoGmpEstimate(ipo);
              return (
                <div
                  key={ipo.id}
                  className="rounded-2xl border p-4 flex flex-col gap-3 transition hover:border-blue-500/40"
                  style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                        {getInitials(ipo.company_name)}
                      </div>
                      <div className="min-w-0">
                        <Link href={`/ipo/${ipo.slug}?from=${tab}`} className="text-sm font-bold hover:text-blue-500 truncate block">
                          {ipo.company_name}
                        </Link>
                        <div className="text-[10px] flex items-center gap-1.5 mt-0.5" style={{ color: "var(--text-muted)" }}>
                          <span className="font-semibold">{ipo.ipo_type}</span>
                          <span>·</span>
                          <span>{ipo.exchange}</span>
                          {ipo.latest_subscription?.total_x != null && (
                            <>
                              <span>·</span>
                              <span className="font-mono-num font-semibold text-blue-500">
                                {fmtSub(ipo.latest_subscription.total_x)}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <StatusBadge status={ipo.status} />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 text-[11px]">
                    <div className="rounded-xl p-2.5 border" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                      <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Price &amp; Lot</div>
                      <div className="font-mono-num font-bold mt-0.5">{fmtPriceBand(ipo.price_band)}</div>
                      <div className="text-[10px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                        Lot {ipo.price_band.lot_size ?? "—"} · {ipo.price_band.min_investment ? `₹${ipo.price_band.min_investment.toLocaleString("en-IN")}` : "—"}
                      </div>
                    </div>
                    <div className="rounded-xl p-2.5 border" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                      <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Est. GMP*</div>
                      {gmp.hasIssuePrice ? (
                        <>
                          <div className={`font-mono-num font-bold mt-0.5 ${gmpNumColor(gmp.estGmpRs)}`}>
                            {gmp.estGmpRs >= 0 ? "+" : ""}₹{gmp.estGmpRs.toFixed(1)} ({gmp.estGainPct >= 0 ? "+" : ""}{gmp.estGainPct.toFixed(1)}%)
                          </div>
                          <div className={`text-[10px] font-mono-num font-semibold ${gmpNumColor(gmp.profitPerLot)}`}>
                            1-Lot: {gmp.profitPerLot >= 0 ? "+" : ""}₹{gmp.profitPerLot.toLocaleString("en-IN")}
                          </div>
                        </>
                      ) : (
                        <div className="mt-0.5" style={{ color: "var(--text-muted)" }}>—</div>
                      )}
                    </div>
                    <div>
                      <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Issue Size</div>
                      <div className="font-mono-num font-semibold">{fmtCr(ipo.issue_details.issue_size_cr)}</div>
                    </div>
                    <div>
                      <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Open – Close</div>
                      <div className="font-mono-num">{fmtShortDate(ipo.dates.open_date)} – {fmtShortDate(ipo.dates.close_date)}</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-2.5 border-t" style={{ borderColor: "var(--border-subtle)" }}>
                    <Link href={`/ipo/${ipo.slug}?from=${tab}`} className="text-xs font-semibold text-blue-500 hover:underline">
                      View Details →
                    </Link>
                    <button
                      type="button"
                      onClick={() => toggleWatchlist(ipo.id)}
                      className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                      title={watchlistIds.has(ipo.id) ? "Remove from watchlist" : "Add to watchlist"}
                    >
                      {watchlistIds.has(ipo.id) ? (
                        <BookmarkCheck className="w-4 h-4 text-emerald-500" />
                      ) : (
                        <Bookmark className="w-4 h-4" style={{ color: "var(--text-muted)" }} />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="text-[10px] px-1" style={{ color: "var(--text-muted)" }}>
            *Est. GMP &amp; 1-Lot P/L are auto-calculated by our heuristic model from NSE subscription, Fresh/OFS mix &amp; issue size (unofficial estimate — not a scraped market quote).
          </div>
        </div>
      );
    }

    return (
      <div className="space-y-2.5">
        {/* Dedicated Mobile Card View (< md) — no awkward sideways scrolling */}
        <div className="md:hidden space-y-2.5">
          {items.map((ipo) => {
            const gmp = computeAutoGmpEstimate(ipo);
            const sub = ipo.latest_subscription;
            return (
              <div
                key={ipo.id}
                className="rounded-2xl border p-3.5 space-y-3"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white text-[11px] font-bold flex items-center justify-center shrink-0">
                      {getInitials(ipo.company_name)}
                    </div>
                    <div className="min-w-0">
                      <Link href={`/ipo/${ipo.slug}?from=${tab}`} className="text-[13px] font-bold hover:text-blue-500 truncate block">
                        {ipo.company_name}
                      </Link>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[10px]" style={{ color: "var(--text-muted)" }}>
                        <span className="font-semibold">{ipo.ipo_type}</span>
                        <span>·</span>
                        <span>{ipo.exchange}</span>
                        <span>·</span>
                        <StatusBadge status={ipo.status} />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleWatchlist(ipo.id)}
                    className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                  >
                    {watchlistIds.has(ipo.id) ? (
                      <BookmarkCheck className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <Bookmark className="w-4 h-4" style={{ color: "var(--text-muted)" }} />
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div className="rounded-xl p-2 border" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                    <div className="text-[9px] uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>Price Band</div>
                    <div className="font-mono-num font-bold mt-0.5 text-[11px]">{fmtPriceBand(ipo.price_band)}</div>
                  </div>
                  <div className="rounded-xl p-2 border" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                    <div className="text-[9px] uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                      {mode === "open" ? "Sub Total" : "Issue Size"}
                    </div>
                    <div className="font-mono-num font-bold mt-0.5 text-[11px]">
                      {mode === "open" ? fmtSub(sub?.[subCategory]) : fmtCr(ipo.issue_details.issue_size_cr)}
                    </div>
                  </div>
                  <div className="rounded-xl p-2 border" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                    <div className="text-[9px] uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>Est. GMP*</div>
                    {gmp.hasIssuePrice ? (
                      <div className={`font-mono-num font-bold mt-0.5 text-[11px] ${gmpNumColor(gmp.estGmpRs)}`}>
                        {gmp.estGmpRs >= 0 ? "+" : ""}₹{gmp.estGmpRs.toFixed(1)}
                      </div>
                    ) : (
                      <div className="mt-0.5" style={{ color: "var(--text-muted)" }}>—</div>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t text-[11px]" style={{ borderColor: "var(--border-subtle)" }}>
                  <div className="font-mono-num" style={{ color: "var(--text-muted)" }}>
                    {fmtShortDate(ipo.dates.open_date)} – {fmtShortDate(ipo.dates.close_date)}
                    {ipo.price_band.lot_size ? ` · Lot ${ipo.price_band.lot_size}` : ""}
                  </div>
                  <div className="flex items-center gap-2">
                    {gmp.hasIssuePrice && (
                      <span className={`px-2 py-0.5 rounded-full border font-mono-num font-bold text-[10px] ${gmpPillCls(gmp.profitPerLot)}`}>
                        {gmp.profitPerLot >= 0 ? "+" : ""}₹{gmp.profitPerLot.toLocaleString("en-IN")}
                      </span>
                    )}
                    <Link href={`/ipo/${ipo.slug}?from=${tab}`} className="text-blue-500 font-semibold whitespace-nowrap">
                      Details →
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Styled Table (md+) */}
        <div
          className="hidden md:block rounded-2xl border overflow-x-auto"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr
                className="border-b text-[11px] uppercase tracking-wider"
                style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}
              >
                <th className="py-3 px-4 sticky left-0 z-10 font-semibold" style={{ background: "var(--bg-elevated)" }}>Company</th>
                <th className="py-3 px-3 font-semibold">Price &amp; Lot</th>
                <th className="py-3 px-3 font-semibold text-right">Issue Size</th>
                <th className="py-3 px-3 font-semibold">Dates</th>
                {mode === "open" ? (
                  <th className="py-3 px-3 font-semibold text-right">Subscription</th>
                ) : (
                  <th className="py-3 px-3 font-semibold">Allotment / List</th>
                )}
                <th className="py-3 px-3 font-semibold text-right">Est. GMP*</th>
                <th className="py-3 px-3 font-semibold text-right">Est. 1-Lot P/L</th>
                <th className="py-3 px-4 font-semibold text-center w-14">Watch</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
              {items.map((ipo) => {
                const gmp = computeAutoGmpEstimate(ipo);
                const sub = ipo.latest_subscription;
                const hasSplit = sub && (sub.retail_x != null || sub.nii_x != null || sub.qib_x != null);
                return (
                  <tr
                    key={ipo.id}
                    className="transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.03]"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <td className="py-3.5 px-4 sticky left-0 z-10" style={{ background: "var(--bg-surface)" }}>
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                          {getInitials(ipo.company_name)}
                        </div>
                        <div className="min-w-0">
                          <Link href={`/ipo/${ipo.slug}?from=${tab}`} className="font-bold text-[13px] hover:text-blue-500 transition-colors block whitespace-nowrap">
                            {ipo.company_name}
                          </Link>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[10px]" style={{ color: "var(--text-muted)" }}>
                            <span className="px-1.5 py-0.5 rounded font-semibold" style={{ background: "var(--bg-elevated)" }}>{ipo.ipo_type}</span>
                            <span>{ipo.exchange}</span>
                            <span>·</span>
                            <StatusBadge status={ipo.status} />
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <div className="font-mono-num font-bold text-[12px]">{fmtPriceBand(ipo.price_band)}</div>
                      <div className="font-mono-num text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                        Lot {ipo.price_band.lot_size ?? "—"} · {ipo.price_band.min_investment ? `₹${ipo.price_band.min_investment.toLocaleString("en-IN")}` : "—"}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 font-mono-num font-semibold text-right whitespace-nowrap">
                      {fmtCr(ipo.issue_details.issue_size_cr)}
                    </td>
                    <td className="py-3.5 px-3 whitespace-nowrap">
                      <div className="font-mono-num font-medium">
                        {fmtShortDate(ipo.dates.open_date)} – {fmtShortDate(ipo.dates.close_date)}
                      </div>
                      <div className="font-mono-num text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                        {ipo.dates.listing_date ? `List: ${fmtShortDate(ipo.dates.listing_date)}` : "List: TBA"}
                      </div>
                    </td>
                    {mode === "open" ? (
                      <td className="py-3.5 px-3 text-right whitespace-nowrap">
                        <div className="font-mono-num font-bold text-[13px]">{fmtSub(sub?.[subCategory])}</div>
                        <div className="font-mono-num text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                          {hasSplit
                            ? `R ${sub?.retail_x != null ? sub.retail_x.toFixed(2) : "—"} · N ${sub?.nii_x != null ? sub.nii_x.toFixed(2) : "—"} · Q ${sub?.qib_x != null ? sub.qib_x.toFixed(2) : "—"}`
                            : "Category split pending"}
                        </div>
                      </td>
                    ) : (
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="font-mono-num">Allot: {fmtShortDate(ipo.dates.allotment_date)}</div>
                        <div className="font-mono-num text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                          List: {fmtShortDate(ipo.dates.listing_date)}
                        </div>
                      </td>
                    )}
                    <td className="py-3.5 px-3 text-right whitespace-nowrap">
                      {gmp.hasIssuePrice ? (
                        <>
                          <div className={`font-mono-num font-bold text-[13px] ${gmpNumColor(gmp.estGmpRs)}`}>
                            {gmp.estGmpRs >= 0 ? "+" : ""}₹{gmp.estGmpRs.toFixed(1)}{" "}
                            <span className="text-[11px] font-semibold">
                              ({gmp.estGainPct >= 0 ? "+" : ""}{gmp.estGainPct.toFixed(1)}%)
                            </span>
                          </div>
                          <div className="font-mono-num text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                            Est. List: ₹{gmp.estListingPrice.toLocaleString("en-IN", { maximumFractionDigits: 1 })}
                          </div>
                        </>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-3 text-right whitespace-nowrap">
                      {gmp.hasIssuePrice ? (
                        <span
                          className={`inline-block px-2.5 py-1 rounded-full border font-mono-num font-bold text-[11px] ${gmpPillCls(gmp.profitPerLot)}`}
                        >
                          {gmp.profitPerLot >= 0 ? "+" : ""}₹{gmp.profitPerLot.toLocaleString("en-IN")}
                        </span>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>—</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <button
                        type="button"
                        onClick={() => toggleWatchlist(ipo.id)}
                        className="p-1.5 rounded-lg cursor-pointer hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
                        title={watchlistIds.has(ipo.id) ? "Remove from watchlist" : "Add to watchlist"}
                      >
                        {watchlistIds.has(ipo.id) ? (
                          <BookmarkCheck className="w-4 h-4 text-emerald-500 inline" />
                        ) : (
                          <Bookmark className="w-4 h-4 inline" style={{ color: "var(--text-muted)" }} />
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="text-[10px] px-1" style={{ color: "var(--text-muted)" }}>
          *Est. GMP &amp; 1-Lot P/L are auto-calculated by our heuristic model from official NSE subscription demand, Fresh/OFS mix &amp; issue size (unofficial estimate — not a scraped market GMP quote). Green = positive estimate, Red = negative.
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Hero Header Card */}
      <div
        className="rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Calendar className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight truncate">
              Indian IPO Research Terminal
            </h1>
            <p className="text-xs mt-0.5 truncate" style={{ color: "var(--text-muted)" }}>
              Live NSE Mainboard &amp; SME tracker, auto Est. GMP, allotment links &amp; research analytics.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleSyncNse}
            disabled={syncing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer hover:border-emerald-500/50 transition disabled:opacity-60 whitespace-nowrap"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
            title="Fetch live open, upcoming and recent past IPOs from NSE India"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-500 ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? "Syncing NSE..." : "Sync Live NSE"}</span>
          </button>
          {isPrivileged && (
            <button
              type="button"
              onClick={() => setShowImport(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer hover:border-blue-500/50 transition whitespace-nowrap"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
            >
              <Upload className="w-3.5 h-3.5 text-blue-500" />
              <span>Import CSV</span>
            </button>
          )}
        </div>
      </div>

      {/* Modern Pill Section Tabs */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-1.5 rounded-2xl border"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        {HUB_TABS.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          const count =
            t.id === "open"
              ? overview?.summary.currently_open
              : t.id === "upcoming"
                ? overview?.summary.total_upcoming
                : t.id === "closed"
                  ? overview?.summary.recently_closed
                  : t.id === "watchlist"
                    ? watchlistIds.size > 0 ? watchlistIds.size : undefined
                    : undefined;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => navigateTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-all shrink-0 ${
                active ? "bg-blue-600 text-white shadow-sm" : "hover:bg-black/5 dark:hover:bg-white/5"
              }`}
              style={active ? undefined : { color: "var(--text-muted)" }}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
              {typeof count === "number" && count > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold font-mono-num leading-none ${
                    active ? "bg-white/20 text-white" : "bg-blue-500/12 text-blue-500"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-400">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-20 rounded-xl animate-pulse border" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }} />
          ))}
        </div>
      ) : null}

      {/* 1. OVERVIEW */}
      {!loading && tab === "overview" && overview && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {summaryCards.map((c) => {
              const targetTab: HubTab | null =
                c.label === "Upcoming IPOs"
                  ? "upcoming"
                  : c.label === "Currently Open"
                    ? "open"
                    : c.label === "Recently Closed"
                      ? "closed"
                      : null;
              return (
                <div
                  key={c.label}
                  onClick={() => targetTab && navigateTab(targetTab)}
                  className={`rounded-2xl border p-3.5 transition ${targetTab ? "cursor-pointer hover:border-blue-500/50" : ""}`}
                  style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                >
                  <div className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>{c.label}</div>
                  <div className="text-2xl font-bold font-mono-num mt-1" style={{ color: c.color }}>{c.val}</div>
                </div>
              );
            })}
          </div>

          <div
            className="rounded-xl border px-3.5 py-2.5 text-[11px] flex items-center justify-between gap-2 flex-wrap"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
          >
            <span>{overview.data_notice}</span>
            <span className="inline-flex items-center gap-1.5 font-semibold px-2 py-0.5 rounded-full border" style={{ borderColor: "var(--border-subtle)" }}>
              <ShieldCheck className="w-3.5 h-3.5 text-blue-500" />
              GMP Module: {overview.gmp_module_approved ? "Approved" : "Compliance-Locked"}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div
              className="lg:col-span-2 rounded-2xl border p-4 sm:p-5"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <div className="text-sm font-bold mb-3">Historical IPO Activity by Month</div>
              {overview.monthly_activity.length === 0 ? (
                <div className="h-52 flex items-center justify-center text-xs" style={{ color: "var(--text-muted)" }}>
                  Data unavailable — no monthly IPO records ingested yet.
                </div>
              ) : (
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={overview.monthly_activity}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                      <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="mainboard" name="Mainboard" fill="#2962ff" radius={[5, 5, 0, 0]} />
                      <Bar dataKey="sme" name="SME" fill="#089981" radius={[5, 5, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div
              className="rounded-2xl border p-4 sm:p-5 space-y-3"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <div className="text-sm font-bold">Latest Updates &amp; Disclosures</div>
              {overview.latest_updates.length === 0 ? (
                <div className="text-xs py-6 text-center" style={{ color: "var(--text-muted)" }}>
                  No recent ingestion updates recorded.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
                  {overview.latest_updates.map((u) => (
                    <div
                      key={u.id}
                      className="rounded-xl border p-2.5 text-xs"
                      style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold truncate">{u.source_name}</span>
                        <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${u.status === "success" ? "bg-emerald-500/15 text-emerald-500" : "bg-amber-500/15 text-amber-500"}`}>
                          {u.status}
                        </span>
                      </div>
                      <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                        {u.operation} · {u.records_processed} record(s)
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { title: "Opening This Week", rows: overview.opening_this_week, accent: "#2962ff" },
              { title: "Closing This Week", rows: overview.closing_this_week, accent: "#f59e0b" },
              { title: "Awaiting Allotment", rows: overview.awaiting_allotment, accent: "#8b5cf6" },
              { title: "Listing Soon", rows: overview.listing_soon, accent: "#089981" },
            ].map((sec) => (
              <div
                key={sec.title}
                className="rounded-2xl border p-4 space-y-2.5"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full" style={{ background: sec.accent }} />
                    <span>{sec.title}</span>
                  </div>
                  <span className="text-[10px] font-mono-num font-bold px-1.5 py-0.5 rounded-full" style={{ background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                    {sec.rows.length}
                  </span>
                </div>
                {sec.rows.length === 0 ? (
                  <div className="text-[11px] py-2" style={{ color: "var(--text-muted)" }}>None scheduled.</div>
                ) : (
                  <div className="space-y-1.5">
                    {sec.rows.map((r) => (
                      <Link
                        key={r.id}
                        href={`/ipo/${r.slug}?from=overview`}
                        className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/5 transition"
                      >
                        <span className="font-medium truncate">{r.company_name}</span>
                        <span className="text-[10px] shrink-0 px-1.5 py-0.5 rounded font-semibold" style={{ background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                          {r.ipo_type}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2, 3, 4. UPCOMING / OPEN / CLOSED */}
      {!loading && (tab === "upcoming" || tab === "open" || tab === "closed") && (
        <div className="space-y-3">
          <div
            className="rounded-2xl border p-2.5 flex flex-wrap items-center gap-2"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border flex-1 min-w-[200px]" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
              <Search className="w-3.5 h-3.5" style={{ color: "var(--text-muted)" }} />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company or ticker..."
                className="bg-transparent text-xs flex-1 focus:outline-none"
              />
            </div>
            <select value={ipoTypeFilter} onChange={(e) => setIpoTypeFilter(e.target.value)} className="px-2.5 py-1.5 rounded-xl border text-xs font-medium" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
              <option value="all">All Types</option>
              <option value="Mainboard">Mainboard</option>
              <option value="SME">SME</option>
            </select>
            <select value={sizeFilter} onChange={(e) => setSizeFilter(e.target.value)} className="px-2.5 py-1.5 rounded-xl border text-xs font-medium" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
              <option value="all">Any Size</option>
              <option value="small">&lt; ₹100 Cr</option>
              <option value="mid">₹100–1000 Cr</option>
              <option value="large">&gt; ₹1000 Cr</option>
            </select>
            <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="px-2.5 py-1.5 rounded-xl border text-xs font-medium" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
              <option value="open_date">Sort: Open Date</option>
              <option value="price_band">Sort: Price Band</option>
              <option value="issue_size">Sort: Issue Size</option>
            </select>
            <button type="button" onClick={() => setSortDir((d) => (d === "asc" ? "desc" : "asc"))} className="px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
              {sortDir === "asc" ? "↑ Asc" : "↓ Desc"}
            </button>
            {tab === "open" && (
              <select value={subCategory} onChange={(e) => setSubCategory(e.target.value as any)} className="px-2.5 py-1.5 rounded-xl border text-xs font-medium" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                <option value="total_x">Category: Total</option>
                <option value="retail_x">Retail</option>
                <option value="nii_x">NII</option>
                <option value="qib_x">QIB</option>
                <option value="employee_x">Employee</option>
                <option value="shareholder_x">Shareholder</option>
              </select>
            )}
            <div className="inline-flex rounded-xl border overflow-hidden" style={{ borderColor: "var(--border-subtle)" }}>
              <button type="button" onClick={() => setViewMode("table")} className="p-2 cursor-pointer" style={{ background: viewMode === "table" ? "rgba(41,98,255,0.18)" : "var(--bg-elevated)" }} title="Table View">
                <LayoutList className="w-3.5 h-3.5" />
              </button>
              <button type="button" onClick={() => setViewMode("grid")} className="p-2 cursor-pointer" style={{ background: viewMode === "grid" ? "rgba(41,98,255,0.18)" : "var(--bg-elevated)" }} title="Grid View">
                <Grid3X3 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {renderTableOrGrid(listItems, tab === "open" ? "open" : "default")}
        </div>
      )}

      {/* 5. ALLOTMENT */}
      {!loading && tab === "allotment" && allotmentPayload && (
        <div className="space-y-3">
          <div className="rounded-xl border px-3.5 py-2.5 text-xs flex items-center gap-2" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}>
            <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-500" />
            <span>{allotmentPayload.privacy_notice}</span>
          </div>
          {allotmentPayload.items.length === 0 ? (
            <EmptyState title="No allotments tracked yet" detail="Closed and listed IPOs with official registrar links will appear here once ingested." />
          ) : (
            <>
              {/* Sharp Mobile Allotment Cards */}
              <div className="md:hidden space-y-2.5">
                {allotmentPayload.items.map((ipo) => (
                  <div
                    key={ipo.id}
                    className="rounded-2xl border p-3.5 space-y-2.5"
                    style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/ipo/${ipo.slug}?from=${tab}`} className="min-w-0">
                        <div className="font-bold text-sm leading-snug truncate">{ipo.company_name}</div>
                        <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                          {ipo.ipo_type} · {ipo.allotment.exchange_info || ipo.exchange}
                        </div>
                      </Link>
                      <StatusBadge status={ipo.status} />
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-[11px] pt-2 border-t" style={{ borderColor: "var(--border-subtle)" }}>
                      <div>
                        <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Allotment Date</div>
                        <div className="font-semibold font-mono-num mt-0.5">{fmtShortDate(ipo.allotment.allotment_date)}</div>
                      </div>
                      <div>
                        <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Registrar</div>
                        <div className="font-medium mt-0.5 truncate">{ipo.allotment.registrar_name || "—"}</div>
                      </div>
                    </div>
                    {ipo.allotment.registrar_url && (
                      <a
                        href={ipo.allotment.registrar_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 active:scale-[0.99] transition"
                      >
                        <span>Check Allotment Status</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Allotment Table */}
              <div className="hidden md:block rounded-2xl border overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b text-[11px] uppercase tracking-wider" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                    <th className="py-3 px-4 font-semibold">Company</th>
                    <th className="py-3 px-3 font-semibold">Allotment Date</th>
                    <th className="py-3 px-3 font-semibold">Registrar</th>
                    <th className="py-3 px-3 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right">Check Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {allotmentPayload.items.map((ipo) => (
                    <tr key={ipo.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition" style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="py-3 px-4">
                        <Link href={`/ipo/${ipo.slug}?from=${tab}`} className="font-bold text-[13px] hover:text-blue-500 block whitespace-nowrap">
                          {ipo.company_name}
                        </Link>
                        <div className="text-[10px] mt-0.5 flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
                          <span>{ipo.ipo_type}</span>
                          <span>·</span>
                          <span>{ipo.allotment.exchange_info || ipo.exchange}</span>
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono-num whitespace-nowrap">{fmtShortDate(ipo.allotment.allotment_date)}</td>
                      <td className="py-3 px-3">{ipo.allotment.registrar_name || "Data unavailable"}</td>
                      <td className="py-3 px-3">
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={ipo.status} />
                          <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>{ipo.allotment.announcement_status}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {ipo.allotment.registrar_url ? (
                          <a
                            href={ipo.allotment.registrar_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-[11px] font-semibold hover:bg-blue-700 transition whitespace-nowrap"
                          >
                            <span>Open Registrar</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span style={{ color: "var(--text-muted)" }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      )}

      {/* 6. LISTED IPOS */}
      {!loading && tab === "listed" && listedPayload && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>Listed Count</div>
              <div className="text-2xl font-bold font-mono-num mt-1">{listedPayload.count}</div>
            </div>
            <div className="rounded-2xl border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>Mainboard Avg Gain</div>
              <div className={`text-2xl font-bold font-mono-num mt-1 ${(listedPayload.comparison?.mainboard_avg_gain_pct ?? 0) >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                {listedPayload.comparison?.mainboard_avg_gain_pct !== null ? `${listedPayload.comparison.mainboard_avg_gain_pct}%` : "—"}
              </div>
            </div>
            <div className="rounded-2xl border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>SME Avg Gain</div>
              <div className={`text-2xl font-bold font-mono-num mt-1 ${(listedPayload.comparison?.sme_avg_gain_pct ?? 0) >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                {listedPayload.comparison?.sme_avg_gain_pct !== null ? `${listedPayload.comparison.sme_avg_gain_pct}%` : "—"}
              </div>
            </div>
            <div className="rounded-2xl border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>Formula</div>
              <div className="text-[11px] font-mono mt-1.5" style={{ color: "var(--text-secondary)" }}>(Listing − Issue) / Issue × 100</div>
            </div>
          </div>

          {listedPayload.items.length === 0 ? (
            <EmptyState title="No listed IPO results yet" detail="Official exchange listing prices and subsequent market performance will appear here once verified records are loaded." />
          ) : (
            <>
              {/* Sharp Mobile Listed IPO Cards */}
              <div className="md:hidden space-y-2.5">
                {listedPayload.items.map((ipo: IPOSummary) => {
                  const lr = ipo.listing_result;
                  const gain = lr?.listing_gain_pct;
                  const chg = lr?.change_since_listing_pct;
                  return (
                    <Link
                      key={ipo.id}
                      href={`/ipo/${ipo.slug}?from=${tab}`}
                      className="block rounded-2xl border p-3.5 space-y-2.5 active:scale-[0.99] transition"
                      style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-bold text-sm leading-snug truncate">{ipo.company_name}</div>
                          <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                            {ipo.ipo_type} · {ipo.exchange} · {fmtShortDate(lr?.listing_date)}
                          </div>
                        </div>
                        {gain !== null && gain !== undefined ? (
                          <span className={`shrink-0 px-2 py-0.5 rounded-lg font-mono-num font-bold text-xs ${gain >= 0 ? "bg-emerald-500/15 text-emerald-500" : "bg-rose-500/15 text-rose-500"}`}>
                            {gain >= 0 ? "+" : ""}{gain}%
                          </span>
                        ) : (
                          <span className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>—</span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 pt-2 border-t text-xs font-mono-num" style={{ borderColor: "var(--border-subtle)" }}>
                        <div>
                          <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Issue</div>
                          <div className="font-semibold mt-0.5">{lr?.issue_price ? `₹${lr.issue_price}` : "—"}</div>
                        </div>
                        <div>
                          <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Listed</div>
                          <div className="font-bold mt-0.5">{lr?.listing_price ? `₹${lr.listing_price}` : "—"}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Current</div>
                          <div className="font-semibold mt-0.5">
                            {lr?.current_price ? `₹${lr.current_price}` : "—"}
                            {chg !== null && chg !== undefined && (
                              <span className={`block text-[10px] ${chg >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                                {chg >= 0 ? "+" : ""}{chg}%
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>

              {/* Desktop Listed IPO Table */}
              <div className="hidden md:block rounded-2xl border overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b text-[11px] uppercase tracking-wider" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                    <th className="py-3 px-4 font-semibold">Company</th>
                    <th className="py-3 px-3 font-semibold text-right">Issue Price</th>
                    <th className="py-3 px-3 font-semibold text-right">Listing Price</th>
                    <th className="py-3 px-3 font-semibold text-right">Listing Gain</th>
                    <th className="py-3 px-3 font-semibold">Listing Date</th>
                    <th className="py-3 px-3 font-semibold text-right">Current Price</th>
                    <th className="py-3 px-4 font-semibold text-right">Since Listing</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {listedPayload.items.map((ipo: IPOSummary) => {
                    const lr = ipo.listing_result;
                    return (
                      <tr key={ipo.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02] transition" style={{ borderColor: "var(--border-subtle)" }}>
                        <td className="py-3 px-4">
                          <Link href={`/ipo/${ipo.slug}?from=${tab}`} className="font-bold text-[13px] hover:text-blue-500 block whitespace-nowrap">
                            {ipo.company_name}
                          </Link>
                          <div className="text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                            {ipo.ipo_type} · {ipo.exchange}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono-num text-right">{lr?.issue_price ? `₹${lr.issue_price}` : "—"}</td>
                        <td className="py-3 px-3 font-mono-num text-right font-semibold">{lr?.listing_price ? `₹${lr.listing_price}` : "—"}</td>
                        <td className="py-3 px-3 text-right">
                          {lr?.listing_gain_pct !== null && lr?.listing_gain_pct !== undefined ? (
                            <span className={`inline-block px-2 py-0.5 rounded-md font-mono-num font-bold text-[11px] ${lr.listing_gain_pct >= 0 ? "bg-emerald-500/12 text-emerald-500" : "bg-rose-500/12 text-rose-500"}`}>
                              {lr.listing_gain_pct >= 0 ? "+" : ""}{lr.listing_gain_pct}%
                            </span>
                          ) : "—"}
                        </td>
                        <td className="py-3 px-3 font-mono-num whitespace-nowrap">{fmtShortDate(lr?.listing_date)}</td>
                        <td className="py-3 px-3 font-mono-num text-right">{lr?.current_price ? `₹${lr.current_price}` : "—"}</td>
                        <td className={`py-3 px-4 font-mono-num text-right font-semibold ${(lr?.change_since_listing_pct ?? 0) >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                          {lr?.change_since_listing_pct !== null && lr?.change_since_listing_pct !== undefined ? `${lr.change_since_listing_pct >= 0 ? "+" : ""}${lr.change_since_listing_pct}%` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </>
          )}
        </div>
      )}

      {/* 7. IPO ANALYSIS (Scoring Engine Overview) */}
      {!loading && tab === "analysis" && (
        <div className="space-y-4">
          <div className="rounded-2xl border p-4 sm:p-5 text-xs space-y-2.5" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
            <div className="flex items-center gap-2 text-sm font-bold">
              <Award className="w-4 h-4 text-blue-500" />
              <span>Internal IPO Research Scoring Model (v1.0)</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {[
                "Revenue Growth 15%",
                "Profit Growth 15%",
                "Financial Health 10%",
                "Relative Valuation 20%",
                "Official Subscription 20%",
                "Sector Conditions 10%",
                "IPO Risks 10%",
              ].map((w) => (
                <span key={w} className="px-2 py-1 rounded-lg border text-[11px] font-semibold" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                  {w}
                </span>
              ))}
            </div>
            <p className="text-[11px] text-amber-500">
              Disclaimer: Internal research score based on verified disclosures only. Not an investment recommendation or guaranteed listing-return prediction.
            </p>
          </div>
          {renderTableOrGrid(listItems)}
        </div>
      )}

      {/* 8. HISTORICAL PERFORMANCE */}
      {!loading && tab === "historical" && histPayload && (
        <div className="space-y-4">
          <div
            className="rounded-2xl border p-2.5 flex flex-wrap items-center gap-2"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <select value={histFy} onChange={(e) => setHistFy(e.target.value)} className="px-2.5 py-1.5 rounded-xl border text-xs font-medium" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
              <option value="all">All FY</option>
              {(histPayload.available_fys || []).map((f: string) => <option key={f} value={f}>{f}</option>)}
            </select>
            <select value={histType} onChange={(e) => setHistType(e.target.value)} className="px-2.5 py-1.5 rounded-xl border text-xs font-medium" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
              <option value="all">All Types</option>
              <option value="Mainboard">Mainboard</option>
              <option value="SME">SME</option>
            </select>
            <select value={histSector} onChange={(e) => setHistSector(e.target.value)} className="px-2.5 py-1.5 rounded-xl border text-xs font-medium" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
              <option value="all">All Sectors</option>
              {(histPayload.available_sectors || []).map((s: string) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={histGain} onChange={(e) => setHistGain(e.target.value)} className="px-2.5 py-1.5 rounded-xl border text-xs font-medium" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
              <option value="all">All Listings</option>
              <option value="positive">Positive Gain Only</option>
              <option value="negative">Negative Gain Only</option>
            </select>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: "Total IPOs", val: histPayload.total_ipos, cls: "" },
              { label: "Avg Listing Gain", val: histPayload.avg_listing_gain_pct !== null ? `${histPayload.avg_listing_gain_pct}%` : "—", cls: "text-blue-500" },
              { label: "Median Gain", val: histPayload.median_listing_gain_pct !== null ? `${histPayload.median_listing_gain_pct}%` : "—", cls: "" },
              { label: "Positive %", val: histPayload.positive_listing_pct !== null ? `${histPayload.positive_listing_pct}%` : "—", cls: "text-emerald-500" },
              { label: "Negative %", val: histPayload.negative_listing_pct !== null ? `${histPayload.negative_listing_pct}%` : "—", cls: "text-rose-500" },
            ].map((k) => (
              <div key={k.label} className="rounded-2xl border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>{k.label}</div>
                <div className={`text-xl font-bold font-mono-num mt-1 ${k.cls}`}>{k.val}</div>
              </div>
            ))}
          </div>
          <div className="rounded-2xl border p-4 sm:p-5" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
            <div className="text-sm font-bold mb-3">Sector-Wise Average Listing Gain</div>
            {histPayload.sector_performance.length === 0 ? (
              <div className="text-xs py-6 text-center" style={{ color: "var(--text-muted)" }}>Data unavailable for selected filters.</div>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={histPayload.sector_performance}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                    <XAxis dataKey="sector" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="avg_gain_pct" name="Avg Listing Gain %" fill="#2962ff" radius={[5, 5, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
          <div className="rounded-xl border px-3.5 py-2.5 text-[11px]" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
            Backtest Evaluations: <strong>{histPayload.backtest_summary?.evaluated_predictions ?? 0}</strong> · {histPayload.backtest_summary?.note}
          </div>
        </div>
      )}

      {/* 9. MY IPO WATCHLIST */}
      {!loading && tab === "watchlist" && (
        !user ? (
          <EmptyState
            title="Sign in to use your IPO Watchlist"
            detail="Save IPOs, track key dates, view subscription updates and keep private research notes synced to your account."
          />
        ) : watchlist.length === 0 ? (
          <EmptyState title="Your IPO Watchlist is empty" detail="Click the bookmark icon on any IPO row to track it here." />
        ) : (
          <div className="space-y-3">
            {watchlist.map((ipo) => (
              <div key={ipo.id} className="rounded-xl border p-3.5 space-y-2" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <Link href={`/ipo/${ipo.slug}?from=${tab}`} className="text-sm font-bold hover:text-blue-500">{ipo.company_name}</Link>
                    <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {ipo.ipo_type} · Open {fmtDate(ipo.dates.open_date)} – Close {fmtDate(ipo.dates.close_date)} · Score: {ipo.latest_score?.overall_score ?? "—"}
                    </div>
                  </div>
                  <button type="button" onClick={() => toggleWatchlist(ipo.id)} className="text-xs text-rose-500 hover:underline cursor-pointer">
                    Remove
                  </button>
                </div>
                <textarea
                  defaultValue={ipo.note || ""}
                  onBlur={(e) => saveNote(ipo.id, e.target.value)}
                  placeholder="Private research notes (auto-saved on blur)..."
                  rows={2}
                  className="w-full px-2.5 py-1.5 rounded-lg border bg-transparent text-xs focus:outline-none"
                  style={{ borderColor: "var(--border-subtle)" }}
                />
              </div>
            ))}
          </div>
        )
      )}

      {/* Admin CSV Import Modal */}
      {showImport && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-3">
          <div className="w-full max-w-2xl rounded-xl border p-4 space-y-3 shadow-2xl" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">Import Verified IPO CSV</div>
              <button type="button" onClick={() => setShowImport(false)} className="p-1 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <textarea
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              rows={8}
              className="w-full rounded-lg border bg-transparent p-2.5 text-[11px] font-mono focus:outline-none"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            {importMsg && <div className="text-xs text-emerald-500">{importMsg}</div>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowImport(false)} className="px-3 py-1.5 rounded text-xs border cursor-pointer" style={{ borderColor: "var(--border-subtle)" }}>Cancel</button>
              <button type="button" onClick={submitCsvImport} className="px-3 py-1.5 rounded text-xs font-bold bg-blue-600 text-white cursor-pointer">Import</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
