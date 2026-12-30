"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  Bookmark,
  ExternalLink,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch } from "@/lib/api";
import { CompanyLogo } from "@/components/CompanyLogo";
import { prefetchIpoDetail } from "@/lib/ipoDetailCache";
import { pick4 } from "@/lib/i18n";
import { computeAutoGmpEstimate } from "@/lib/ipoGmpEstimator";
import { IpoGmpVsListingTab } from "@/components/ipo/IpoGmpVsListingTab";

type TabId =
  | "overview"
  | "open"
  | "upcoming"
  | "closed"
  | "allotment"
  | "listed"
  | "gmp_vs_listing"
  | "analysis"
  | "historical"
  | "watchlist";

interface IPOSummary {
  id: number;
  slug: string;
  company_name: string;
  symbol: string | null;
  logo_url: string | null;
  industry: string | null;
  sector: string | null;
  ipo_type: string;
  exchange: string;
  status: string;
  registrar_name: string | null;
  registrar_url: string | null;
  dates: {
    open_date: string | null;
    close_date: string | null;
    allotment_date: string | null;
    listing_date: string | null;
  };
  price_band: {
    low?: number | null;
    high?: number | null;
    price_low?: number | null;
    price_high?: number | null;
    final_issue_price?: number | null;
    lot_size?: number | null;
    min_investment?: number | null;
  };
  issue_details: {
    lot_size?: number | null;
    min_investment?: number | null;
    issue_size_cr?: number | null;
    fresh_issue_cr?: number | null;
    ofs_cr?: number | null;
  };
  latest_subscription: {
    total_x: number | null;
    retail_x?: number | null;
    nii_x?: number | null;
    qib_x?: number | null;
  } | null;
  listing_result: {
    issue_price: number | null;
    listing_price: number | null;
    listing_gain_pct: number | null;
    listing_date: string | null;
    current_price?: number | null;
    change_since_listing_pct?: number | null;
  } | null;
  allotment: {
    allotment_date: string | null;
    registrar_name: string | null;
    registrar_url: string | null;
    exchange_info: string | null;
    announcement_status: string | null;
  };
  latest_score?: {
    overall_score: number | null;
    data_completeness_pct?: number | null;
  } | null;
  score?: {
    overall_score: number | null;
    data_completeness_pct?: number | null;
  } | null;
  auto_gmp?: {
    est_gmp_rs?: number | null;
    est_gmp_pct?: number | null;
    est_lot_pnl_rs?: number | null;
  } | null;
}

const TABS: { id: TabId; en: string; hi: string; hindi: string; gu: string }[] = [
  { id: "overview", en: "Overview", hi: "Overview", hindi: "ओवरव्यू", gu: "ઓવરવ્યુ" },
  { id: "open", en: "Open", hi: "Open", hindi: "खुले", gu: "ખુલ્લા" },
  { id: "upcoming", en: "Upcoming", hi: "Upcoming", hindi: "आने वाले", gu: "આવનારા" },
  { id: "closed", en: "Closed", hi: "Closed", hindi: "बंद", gu: "બંધ" },
  { id: "allotment", en: "Allotment", hi: "Allotment", hindi: "अलॉटमेंट", gu: "એલોટમેન્ટ" },
  { id: "listed", en: "Listed", hi: "Listed", hindi: "लिस्टेड", gu: "લિસ્ટેડ" },
  { id: "gmp_vs_listing", en: "GMP vs Listing", hi: "GMP vs Listing", hindi: "GMP बनाम लिस्टिंग", gu: "GMP વિ લિસ્ટિંગ" },
  { id: "analysis", en: "Analysis", hi: "Analysis", hindi: "विश्लेषण", gu: "વિશ્લેષણ" },
  { id: "historical", en: "Historical", hi: "Historical", hindi: "ऐतिहासिक", gu: "ઐતિહાસિક" },
  { id: "watchlist", en: "Watchlist", hi: "Watchlist", hindi: "वॉचलिस्ट", gu: "વોચલિસ્ટ" },
];

function fmtDate(d?: string | null): string {
  if (!d) return "—";
  const dt = new Date(d.length === 10 ? `${d}T00:00:00` : d);
  if (Number.isNaN(dt.getTime())) return d;
  return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function getPriceLow(pb?: IPOSummary["price_band"]): number | null {
  if (!pb) return null;
  return pb.low ?? pb.price_low ?? null;
}

function getPriceHigh(pb?: IPOSummary["price_band"]): number | null {
  if (!pb) return null;
  return pb.high ?? pb.price_high ?? pb.final_issue_price ?? null;
}

function getLotSize(ipo: IPOSummary): number | null {
  return ipo.price_band?.lot_size ?? ipo.issue_details?.lot_size ?? null;
}

function fmtBand(pb?: IPOSummary["price_band"]): string {
  if (!pb) return "—";
  const lo = getPriceLow(pb);
  const hi = getPriceHigh(pb);
  if (lo && hi && lo !== hi) return `₹${lo}–₹${hi}`;
  const p = pb.final_issue_price || hi || lo;
  return p ? `₹${p}` : "—";
}

function fmtCr(v?: number | null): string {
  if (!v) return "—";
  return v >= 100 ? `₹${Math.round(v).toLocaleString("en-IN")} Cr` : `₹${v.toFixed(1)} Cr`;
}

function getAutoGmp(ipo: IPOSummary): { gmpRs: number; gmpPct: number; lotPnl: number | null } | null {
  try {
    const est = computeAutoGmpEstimate({
      ...(ipo as any),
      price_band: {
        low: getPriceLow(ipo.price_band),
        high: getPriceHigh(ipo.price_band),
        final_issue_price: ipo.price_band?.final_issue_price ?? null,
        lot_size: getLotSize(ipo),
        min_investment: null,
      },
      issue_details: {
        issue_size_cr: ipo.issue_details?.issue_size_cr ?? null,
        fresh_issue_cr: ipo.issue_details?.fresh_issue_cr ?? null,
        ofs_cr: ipo.issue_details?.ofs_cr ?? null,
      },
      latest_subscription: ipo.latest_subscription ?? null,
    });
    if (!est.hasIssuePrice) return null;
    const realLot = getLotSize(ipo);
    return {
      gmpRs: +est.estGmpRs.toFixed(2),
      gmpPct: +est.estGainPct.toFixed(2),
      lotPnl: realLot && realLot > 0 ? est.profitPerLot : null,
    };
  } catch {
    return null;
  }
}

function SharpIpoLogo({
  name,
  logoUrl,
  symbol,
}: {
  name: string;
  logoUrl?: string | null;
  symbol?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const initials = (name || "IP")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("") || "IP";

  if (logoUrl && !failed) {
    return (
      <div
        className="w-8 h-8 shrink-0 border bg-white flex items-center justify-center p-0.5 rounded-sm overflow-hidden"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={logoUrl}
          alt={name}
          onError={() => setFailed(true)}
          loading="lazy"
          decoding="async"
          className="w-full h-full object-contain"
        />
      </div>
    );
  }
  if (symbol) {
    return <CompanyLogo symbol={symbol} name={name} initials={initials} size="sm" className="rounded-sm" />;
  }
  return (
    <div
      className="w-8 h-8 shrink-0 border flex items-center justify-center text-[10px] font-bold tracking-tight rounded-sm"
      style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)", color: "var(--text-primary)" }}
    >
      {initials}
    </div>
  );
}

function StatusTag({ status }: { status: string }) {
  const s = (status || "").toLowerCase();
  const cls =
    s === "open"
      ? "bg-emerald-500/15 text-emerald-500 border-emerald-500/30"
      : s === "upcoming"
      ? "bg-blue-500/15 text-blue-500 border-blue-500/30"
      : s === "listed"
      ? "bg-slate-500/15 text-slate-400 border-slate-500/30"
      : "bg-amber-500/15 text-amber-500 border-amber-500/30";
  return (
    <span className={`inline-block px-1.5 py-0.5 border text-[9px] font-bold uppercase tracking-wider rounded-sm ${cls}`}>
      {s || "—"}
    </span>
  );
}

export function IpoHub() {
  const { user, token, lang, setAuthModalOpen } = useApp();
  const [tab, setTab] = useState<TabId>("overview");
  const [overview, setOverview] = useState<any>(null);
  const [allItems, setAllItems] = useState<IPOSummary[]>([]);
  const [listedData, setListedData] = useState<any>(null);
  const [allotData, setAllotData] = useState<any>(null);
  const [histData, setHistData] = useState<any>(null);
  const [watchlist, setWatchlist] = useState<IPOSummary[]>([]);
  const [watchIds, setWatchIds] = useState<Set<number>>(new Set());

  const [initialLoading, setInitialLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [err, setErr] = useState("");

  // Client-side instant filters (0ms response!)
  const [search, setSearch] = useState("");
  const [boardFilter, setBoardFilter] = useState<"all" | "mainboard" | "sme">("all");
  const [sortBy, setSortBy] = useState<"date" | "size" | "price">("date");
  const [histFy, setHistFy] = useState("");
  const [histBoard, setHistBoard] = useState("all");

  // Single fast parallel preload of core IPO data on mount so ALL tab switches are 0ms instant
  const loadCore = useCallback(async () => {
    setErr("");
    try {
      const [ov, ls, li, al] = await Promise.allSettled([
        apiFetch<any>("/api/ipo/overview"),
        apiFetch<{ items: IPOSummary[] }>("/api/ipo/list?status=all&limit=250"),
        apiFetch<any>("/api/ipo/listed"),
        apiFetch<any>("/api/ipo/allotments"),
      ]);
      if (ov.status === "fulfilled") setOverview(ov.value);
      if (ls.status === "fulfilled") setAllItems(Array.isArray(ls.value?.items) ? ls.value.items : []);
      if (li.status === "fulfilled") setListedData(li.value);
      if (al.status === "fulfilled") setAllotData(al.value);
    } catch (e: any) {
      setErr(e?.message || "Failed to load IPO data.");
    } finally {
      setInitialLoading(false);
    }
  }, []);

  const loadWatchlist = useCallback(async () => {
    if (!token) {
      setWatchlist([]);
      setWatchIds(new Set());
      return;
    }
    try {
      const res = await apiFetch<{ items: IPOSummary[] }>("/api/ipo/watchlist", {}, token);
      const rows = Array.isArray(res?.items) ? res.items : [];
      setWatchlist(rows);
      setWatchIds(new Set(rows.map((x) => x.id)));
    } catch {}
  }, [token]);

  useEffect(() => {
    // Restore active tab from URL ?tab=
    if (typeof window !== "undefined") {
      const t = new URLSearchParams(window.location.search).get("tab") as TabId | null;
      if (t && TABS.some((x) => x.id === t)) setTab(t);
    }
    loadCore();
  }, [loadCore]);

  useEffect(() => {
    loadWatchlist();
  }, [loadWatchlist]);

  useEffect(() => {
    if (tab !== "historical") return;
    const p = new URLSearchParams();
    if (histFy) p.set("fy", histFy);
    if (histBoard !== "all") p.set("ipo_type", histBoard);
    apiFetch<any>(`/api/ipo/analytics/historical?${p.toString()}`)
      .then((res) => setHistData(res))
      .catch(() => {});
  }, [tab, histFy, histBoard]);

  const switchTab = (next: TabId) => {
    setTab(next);
    if (typeof window !== "undefined") {
      const url = next === "overview" ? "/ipo" : `/ipo?tab=${next}`;
      window.history.replaceState(null, "", url);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setErr("");
    try {
      await apiFetch("/api/ipo/sync-nse", { method: "POST" });
      await loadCore();
    } catch (e: any) {
      setErr(e?.message || "Sync failed.");
    } finally {
      setSyncing(false);
    }
  };

  const toggleWatch = async (ipoId: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user || !token) {
      setAuthModalOpen(true);
      return;
    }
    const exists = watchIds.has(ipoId);
    setWatchIds((prev) => {
      const n = new Set(prev);
      if (exists) n.delete(ipoId);
      else n.add(ipoId);
      return n;
    });
    try {
      if (exists) {
        await apiFetch(`/api/ipo/watchlist/${ipoId}`, { method: "DELETE" }, token);
      } else {
        await apiFetch("/api/ipo/watchlist", { method: "POST", body: JSON.stringify({ ipo_id: ipoId }) }, token);
      }
      loadWatchlist();
    } catch {}
  };

  // Instant in-memory filtering & sorting (0ms lag on mobile!)
  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const base =
      tab === "open"
        ? allItems.filter((x) => x.status === "open")
        : tab === "upcoming"
        ? allItems.filter((x) => x.status === "upcoming")
        : tab === "closed"
        ? allItems.filter((x) => x.status === "closed")
        : allItems;

    const filtered = base.filter((x) => {
      if (boardFilter !== "all" && x.ipo_type.toLowerCase() !== boardFilter) return false;
      if (q && !`${x.company_name} ${x.symbol || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === "size") return (b.issue_details?.issue_size_cr || 0) - (a.issue_details?.issue_size_cr || 0);
      if (sortBy === "price") return (getPriceHigh(b.price_band) || 0) - (getPriceHigh(a.price_band) || 0);
      return (b.dates?.open_date || "").localeCompare(a.dates?.open_date || "");
    });
  }, [allItems, tab, boardFilter, search, sortBy]);

  const counts = useMemo(() => {
    const c = { open: 0, upcoming: 0, closed: 0, listed: 0 };
    for (const x of allItems) {
      if (x.status === "open") c.open++;
      else if (x.status === "upcoming") c.upcoming++;
      else if (x.status === "closed") c.closed++;
      else if (x.status === "listed") c.listed++;
    }
    return c;
  }, [allItems]);

  const summary = overview?.summary || {
    total_upcoming: counts.upcoming,
    currently_open: counts.open,
    recently_closed: counts.closed,
    upcoming_listings: counts.closed,
    mainboard_count: allItems.filter((x) => x.ipo_type.toLowerCase() === "mainboard").length,
    sme_count: allItems.filter((x) => x.ipo_type.toLowerCase() === "sme").length,
  };

  const renderSharpList = (rows: IPOSummary[]) => {
    if (rows.length === 0) {
      return (
        <div
          className="border p-8 text-center text-xs rounded-sm"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
        >
          No IPOs match your current filter.
        </div>
      );
    }

    return (
      <>
        {/* Mobile Sharp Cards */}
        <div className="md:hidden divide-y border rounded-sm overflow-hidden" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
          {rows.map((ipo) => {
            const gmp = getAutoGmp(ipo);
            const watched = watchIds.has(ipo.id);
            return (
              <Link
                key={ipo.id}
                href={`/ipo/${ipo.slug}?from=${tab}`}
                className="block p-3 active:opacity-80 transition"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <SharpIpoLogo name={ipo.company_name} logoUrl={ipo.logo_url} symbol={ipo.symbol} />
                    <div className="min-w-0">
                      <div className="text-[13px] font-bold leading-tight truncate">{ipo.company_name}</div>
                      <div className="flex items-center gap-1.5 mt-0.5 text-[10px]" style={{ color: "var(--text-muted)" }}>
                        <span className="uppercase font-semibold">{ipo.ipo_type}</span>
                        <span>·</span>
                        <span>{fmtDate(ipo.dates?.open_date)} – {fmtDate(ipo.dates?.close_date)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <StatusTag status={ipo.status} />
                    <button
                      type="button"
                      onClick={(e) => toggleWatch(ipo.id, e)}
                      className="p-1 cursor-pointer"
                      aria-label="Watchlist"
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${watched ? "fill-blue-500 text-blue-500" : "opacity-40"}`} />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-2 mt-2.5 pt-2 border-t text-[11px] font-mono-num" style={{ borderColor: "var(--border-subtle)" }}>
                  <div>
                    <div className="text-[9px] font-sans uppercase" style={{ color: "var(--text-muted)" }}>Band</div>
                    <div className="font-semibold">{fmtBand(ipo.price_band)}</div>
                  </div>
                  <div>
                    <div className="text-[9px] font-sans uppercase" style={{ color: "var(--text-muted)" }}>Lot</div>
                    <div className="font-semibold">{getLotSize(ipo) || "—"}</div>
                  </div>
                  <div>
                    <div className="text-[9px] font-sans uppercase" style={{ color: "var(--text-muted)" }}>Size</div>
                    <div className="font-semibold">{ipo.issue_details?.issue_size_cr ? `₹${Math.round(ipo.issue_details.issue_size_cr)}C` : "—"}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[9px] font-sans uppercase" style={{ color: "var(--text-muted)" }}>Est. GMP</div>
                    <div className={`font-bold leading-tight ${gmp ? (gmp.gmpRs > 0 ? "text-emerald-500" : gmp.gmpRs < 0 ? "text-rose-500" : "") : ""}`}>
                      {gmp ? `${gmp.gmpRs >= 0 ? "+" : ""}₹${gmp.gmpRs.toFixed(2)} (${gmp.gmpPct >= 0 ? "+" : ""}${gmp.gmpPct.toFixed(2)}%)` : "—"}
                    </div>
                    {gmp && gmp.lotPnl != null && (
                      <div className={`text-[9px] font-semibold leading-tight ${gmp.lotPnl > 0 ? "text-emerald-500/90" : gmp.lotPnl < 0 ? "text-rose-500/90" : ""}`} style={gmp.lotPnl === 0 ? { color: "var(--text-muted)" } : undefined}>
                        1L: {gmp.lotPnl >= 0 ? "+" : ""}₹{Math.round(gmp.lotPnl).toLocaleString("en-IN")}
                      </div>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>

        {/* Desktop Sharp Hairline Table */}
        <div className="hidden md:block border rounded-sm overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr
                className="border-b text-[10px] uppercase tracking-wider"
                style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}
              >
                <th className="py-2.5 px-3 font-semibold">Company</th>
                <th className="py-2.5 px-2.5 font-semibold">Dates</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Price Band</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Lot</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Issue Size</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Sub.</th>
                <th className="py-2.5 px-2.5 font-semibold text-right">Est. GMP*</th>
                <th className="py-2.5 px-3 font-semibold text-right">Save</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
              {rows.map((ipo) => {
                const gmp = getAutoGmp(ipo);
                const watched = watchIds.has(ipo.id);
                return (
                  <tr key={ipo.id} className="hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition">
                    <td className="py-2.5 px-3">
                      <Link href={`/ipo/${ipo.slug}?from=${tab}`} onMouseEnter={() => prefetchIpoDetail(ipo.slug)} onTouchStart={() => prefetchIpoDetail(ipo.slug)} className="flex items-center gap-2.5 min-w-0 group">
                        <SharpIpoLogo name={ipo.company_name} logoUrl={ipo.logo_url} symbol={ipo.symbol} />
                        <div className="min-w-0">
                          <div className="font-bold text-[12.5px] group-hover:text-blue-500 truncate">{ipo.company_name}</div>
                          <div className="text-[10px] flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
                            <span className="uppercase">{ipo.ipo_type}</span>
                            <span>·</span>
                            <span>{ipo.exchange}</span>
                            {ipo.symbol && <><span>·</span><span className="font-mono">{ipo.symbol}</span></>}
                          </div>
                        </div>
                      </Link>
                    </td>
                    <td className="py-2.5 px-2.5 font-mono-num whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
                      {fmtDate(ipo.dates?.open_date)} – {fmtDate(ipo.dates?.close_date)}
                    </td>
                    <td className="py-2.5 px-2.5 font-mono-num text-right font-semibold">{fmtBand(ipo.price_band)}</td>
                    <td className="py-2.5 px-2.5 font-mono-num text-right">{getLotSize(ipo) || "—"}</td>
                    <td className="py-2.5 px-2.5 font-mono-num text-right">{fmtCr(ipo.issue_details?.issue_size_cr)}</td>
                    <td className="py-2.5 px-2.5 font-mono-num text-right font-semibold">
                      {ipo.latest_subscription?.total_x ? `${ipo.latest_subscription.total_x}x` : "—"}
                    </td>
                    <td className={`py-2.5 px-2.5 font-mono-num text-right font-bold whitespace-nowrap ${gmp ? (gmp.gmpRs > 0 ? "text-emerald-500" : gmp.gmpRs < 0 ? "text-rose-500" : "") : ""}`}>
                      {gmp ? (
                        <div>
                          <div>
                            {gmp.gmpRs >= 0 ? "+" : ""}₹{gmp.gmpRs.toFixed(2)} ({gmp.gmpPct >= 0 ? "+" : ""}{gmp.gmpPct.toFixed(2)}%)
                          </div>
                          {gmp.lotPnl != null && (
                            <div className="text-[10px] font-semibold opacity-85">
                              1 lot: {gmp.lotPnl >= 0 ? "+" : ""}₹{Math.round(gmp.lotPnl).toLocaleString("en-IN")}
                            </div>
                          )}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={(e) => toggleWatch(ipo.id, e)}
                        className="p-1 cursor-pointer hover:text-blue-500"
                      >
                        <Bookmark className={`w-3.5 h-3.5 ${watched ? "fill-blue-500 text-blue-500" : "opacity-50"}`} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>
    );
  };

  return (
    <div className="space-y-3">
      {/* Compact Sharp Header */}
      <div
        className="border p-3 sm:p-4 flex items-center justify-between gap-3 rounded-sm"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-base sm:text-lg font-bold tracking-tight truncate">IPO Terminal</h1>
            <span className="hidden sm:inline-block px-1.5 py-0.5 border text-[9px] font-bold uppercase tracking-wider text-emerald-500 border-emerald-500/30 bg-emerald-500/10 rounded-sm">
              NSE · BSE LIVE
            </span>
          </div>
          <p className="text-[11px] mt-0.5 truncate" style={{ color: "var(--text-muted)" }}>
            {(allItems.length || summary.total_records || 0)} IPOs tracked · {summary.total_upcoming} upcoming · {counts.listed} listed
          </p>
        </div>

        <button
          type="button"
          disabled={syncing}
          onClick={handleSync}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 border text-xs font-bold cursor-pointer rounded-sm hover:border-blue-500 transition disabled:opacity-50 shrink-0"
          style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
        >
          <RefreshCw className={`w-3.5 h-3.5 text-blue-500 ${syncing ? "animate-spin" : ""}`} />
          <span>{syncing ? "Syncing…" : "Sync"}</span>
        </button>
      </div>

      {/* Sharp Underline Tabs */}
      <div
        className="flex items-center overflow-x-auto no-scrollbar border-b"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          const badge =
            t.id === "open" && counts.open > 0
              ? counts.open
              : t.id === "upcoming" && counts.upcoming > 0
              ? counts.upcoming
              : t.id === "closed" && counts.closed > 0
              ? counts.closed
              : t.id === "listed" && counts.listed > 0
              ? counts.listed
              : null;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => switchTab(t.id)}
              className={`px-3 py-2 text-xs font-semibold whitespace-nowrap border-b-2 transition cursor-pointer flex items-center gap-1.5 ${
                active ? "border-blue-500 text-blue-500" : "border-transparent hover:opacity-80"
              }`}
              style={active ? undefined : { color: "var(--text-muted)" }}
            >
              <span>{pick4(lang, t.en, t.hi, t.hindi, t.gu)}</span>
              {badge !== null && (
                <span className="text-[9px] font-mono-num font-bold opacity-75">{badge}</span>
              )}
            </button>
          );
        })}
      </div>

      {err && (
        <div className="border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-500 rounded-sm">
          {err}
        </div>
      )}

      {/* Minimal loading skeleton only on very first cold load */}
      {initialLoading && allItems.length === 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-16 border animate-pulse rounded-sm"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            />
          ))}
        </div>
      ) : (
        <>
          {/* 1. OVERVIEW */}
          {tab === "overview" && (
            <div className="space-y-3">
              {/* Sharp KPI Strip */}
              <div className="grid grid-cols-3 sm:grid-cols-6 border divide-x divide-y sm:divide-y-0 rounded-sm overflow-hidden" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                {[
                  { k: "Upcoming", v: summary.total_upcoming, cls: "text-blue-500" },
                  { k: "Open", v: summary.currently_open, cls: "text-emerald-500" },
                  { k: "Closed", v: summary.recently_closed, cls: "text-amber-500" },
                  { k: "Listed", v: counts.listed, cls: "" },
                  { k: "Mainboard", v: summary.mainboard_count, cls: "" },
                  { k: "SME", v: summary.sme_count, cls: "" },
                ].map((kpi) => (
                  <div key={kpi.k} className="p-2.5 sm:p-3" style={{ borderColor: "var(--border-subtle)" }}>
                    <div className="text-[10px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>{kpi.k}</div>
                    <div className={`text-lg sm:text-xl font-bold font-mono-num mt-0.5 ${kpi.cls}`}>{kpi.v}</div>
                  </div>
                ))}
              </div>

              {/* Quick Lists: Upcoming & Recent Listed */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="border rounded-sm overflow-hidden" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                  <div className="px-3 py-2 border-b flex items-center justify-between text-xs font-bold" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <span>Upcoming IPOs</span>
                    <button type="button" onClick={() => switchTab("upcoming")} className="text-blue-500 text-[11px] font-semibold cursor-pointer">
                      View all →
                    </button>
                  </div>
                  <div className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {allItems.filter((x) => x.status === "upcoming").slice(0, 6).map((ipo) => (
                      <Link key={ipo.id} href={`/ipo/${ipo.slug}?from=overview`} onMouseEnter={() => prefetchIpoDetail(ipo.slug)} onTouchStart={() => prefetchIpoDetail(ipo.slug)} className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.03]">
                        <div className="flex items-center gap-2 min-w-0">
                          <SharpIpoLogo name={ipo.company_name} logoUrl={ipo.logo_url} symbol={ipo.symbol} />
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">{ipo.company_name}</div>
                            <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>{ipo.ipo_type} · {fmtDate(ipo.dates?.open_date)}</div>
                          </div>
                        </div>
                        <span className="text-xs font-mono-num font-semibold shrink-0">{fmtBand(ipo.price_band)}</span>
                      </Link>
                    ))}
                  </div>
                </div>

                <div className="border rounded-sm overflow-hidden" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                  <div className="px-3 py-2 border-b flex items-center justify-between text-xs font-bold" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <span>Recently Listed</span>
                    <button type="button" onClick={() => switchTab("listed")} className="text-blue-500 text-[11px] font-semibold cursor-pointer">
                      View all →
                    </button>
                  </div>
                  <div className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {(listedData?.items || []).slice(0, 6).map((ipo: IPOSummary) => {
                      const g = ipo.listing_result?.listing_gain_pct;
                      return (
                        <Link key={ipo.id} href={`/ipo/${ipo.slug}?from=overview`} onMouseEnter={() => prefetchIpoDetail(ipo.slug)} onTouchStart={() => prefetchIpoDetail(ipo.slug)} className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-black/[0.03] dark:hover:bg-white/[0.03]">
                          <div className="flex items-center gap-2 min-w-0">
                            <SharpIpoLogo name={ipo.company_name} logoUrl={ipo.logo_url} symbol={ipo.symbol} />
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">{ipo.company_name}</div>
                              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                                Issue {ipo.listing_result?.issue_price ? `₹${ipo.listing_result.issue_price}` : "—"} → Listed {ipo.listing_result?.listing_price ? `₹${ipo.listing_result.listing_price}` : "—"}
                              </div>
                            </div>
                          </div>
                          {g !== null && g !== undefined ? (
                            <span className={`text-xs font-mono-num font-bold shrink-0 ${g >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                              {g >= 0 ? "+" : ""}{g}%
                            </span>
                          ) : (
                            <span className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>—</span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. OPEN / UPCOMING / CLOSED */}
          {(tab === "open" || tab === "upcoming" || tab === "closed") && (
            <div className="space-y-2.5">
              {/* Compact Sharp Filter Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex-1 min-w-[160px] flex items-center gap-2 px-2.5 py-1.5 border rounded-sm" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                  <Search className="w-3.5 h-3.5 opacity-50 shrink-0" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search IPO name or symbol…"
                    className="w-full bg-transparent text-xs outline-none"
                  />
                </div>
                <div className="flex border rounded-sm overflow-hidden text-[11px] font-bold" style={{ borderColor: "var(--border-subtle)" }}>
                  {(["all", "mainboard", "sme"] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBoardFilter(b)}
                      className={`px-2.5 py-1.5 uppercase cursor-pointer ${boardFilter === b ? "bg-blue-600 text-white" : ""}`}
                      style={boardFilter === b ? undefined : { background: "var(--bg-surface)", color: "var(--text-muted)" }}
                    >
                      {b}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setSortBy((s) => (s === "date" ? "size" : s === "size" ? "price" : "date"))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border text-[11px] font-semibold cursor-pointer rounded-sm"
                  style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                >
                  <ArrowUpDown className="w-3 h-3" />
                  <span className="capitalize">{sortBy}</span>
                </button>
              </div>
              {renderSharpList(filteredRows)}
              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                *Est. GMP is an automated heuristic estimate derived from subscription demand &amp; issue metrics — unofficial and not guaranteed.
              </div>
            </div>
          )}

          {/* 3. ALLOTMENT — Sharp Table on Desktop + Sharp Cards on Mobile */}
          {tab === "allotment" && (
            <div className="space-y-2.5">
              <div className="border px-3 py-2 text-[11px] flex items-center gap-2 rounded-sm" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}>
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>Links go straight to official registrars. We never ask for PAN or application numbers.</span>
              </div>

              {/* Mobile Cards */}
              <div className="md:hidden divide-y border rounded-sm overflow-hidden" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                {(allotData?.items || []).map((ipo: IPOSummary) => (
                  <div key={ipo.id} className="p-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <SharpIpoLogo name={ipo.company_name} logoUrl={ipo.logo_url} symbol={ipo.symbol} />
                        <div className="min-w-0">
                          <Link href={`/ipo/${ipo.slug}?from=allotment`} className="font-bold text-xs hover:text-blue-500 truncate block">
                            {ipo.company_name}
                          </Link>
                          <div className="text-[10px] mt-0.5 flex items-center gap-1.5" style={{ color: "var(--text-muted)" }}>
                            <span className="uppercase">{ipo.ipo_type}</span>
                            <span>·</span>
                            <span>{fmtDate(ipo.allotment?.allotment_date)}</span>
                          </div>
                        </div>
                      </div>
                      <StatusTag status={ipo.status} />
                    </div>
                    {ipo.allotment?.registrar_url && (
                      <a
                        href={ipo.allotment.registrar_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-1 py-1.5 bg-blue-600 text-white text-[11px] font-bold rounded-sm hover:bg-blue-700"
                      >
                        <span>Check Status ({ipo.allotment.registrar_name || "Registrar"})</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop Sharp Table */}
              <div className="hidden md:block border rounded-sm overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b text-[10px] uppercase tracking-wider" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                      <th className="py-2.5 px-3 font-semibold">Company</th>
                      <th className="py-2.5 px-2.5 font-semibold">Board</th>
                      <th className="py-2.5 px-2.5 font-semibold">Status</th>
                      <th className="py-2.5 px-2.5 font-semibold">Allotment Date</th>
                      <th className="py-2.5 px-2.5 font-semibold">Registrar</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Check Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {(allotData?.items || []).map((ipo: IPOSummary) => (
                      <tr key={ipo.id} className="hover:bg-black/[0.03] dark:hover:bg-white/[0.03]">
                        <td className="py-2.5 px-3">
                          <Link href={`/ipo/${ipo.slug}?from=allotment`} className="flex items-center gap-2.5 group">
                            <SharpIpoLogo name={ipo.company_name} logoUrl={ipo.logo_url} symbol={ipo.symbol} />
                            <div>
                              <div className="font-bold text-[12.5px] group-hover:text-blue-500">{ipo.company_name}</div>
                              <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>{ipo.exchange}{ipo.symbol ? ` · ${ipo.symbol}` : ""}</div>
                            </div>
                          </Link>
                        </td>
                        <td className="py-2.5 px-2.5 uppercase text-[11px] font-semibold" style={{ color: "var(--text-secondary)" }}>{ipo.ipo_type}</td>
                        <td className="py-2.5 px-2.5"><StatusTag status={ipo.status} /></td>
                        <td className="py-2.5 px-2.5 font-mono-num whitespace-nowrap">{fmtDate(ipo.allotment?.allotment_date)}</td>
                        <td className="py-2.5 px-2.5" style={{ color: "var(--text-secondary)" }}>{ipo.allotment?.registrar_name || "Awaited"}</td>
                        <td className="py-2.5 px-3 text-right">
                          {ipo.allotment?.registrar_url ? (
                            <a
                              href={ipo.allotment.registrar_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-blue-600 text-white text-[11px] font-bold rounded-sm hover:bg-blue-700 whitespace-nowrap"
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
            </div>
          )}

          {/* 4. LISTED */}
          {tab === "gmp_vs_listing" && <IpoGmpVsListingTab />}

          {tab === "listed" && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-3 border divide-x rounded-sm overflow-hidden" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="p-2.5 sm:p-3" style={{ borderColor: "var(--border-subtle)" }}>
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Listed</div>
                  <div className="text-lg font-bold font-mono-num">{listedData?.count ?? counts.listed}</div>
                </div>
                <div className="p-2.5 sm:p-3" style={{ borderColor: "var(--border-subtle)" }}>
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>Mainboard Avg</div>
                  <div className={`text-lg font-bold font-mono-num ${(listedData?.comparison?.mainboard_avg_gain_pct ?? 0) >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                    {listedData?.comparison?.mainboard_avg_gain_pct !== null && listedData?.comparison?.mainboard_avg_gain_pct !== undefined
                      ? `${listedData.comparison.mainboard_avg_gain_pct >= 0 ? "+" : ""}${listedData.comparison.mainboard_avg_gain_pct}%`
                      : "—"}
                  </div>
                </div>
                <div className="p-2.5 sm:p-3" style={{ borderColor: "var(--border-subtle)" }}>
                  <div className="text-[10px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>SME Avg</div>
                  <div className={`text-lg font-bold font-mono-num ${(listedData?.comparison?.sme_avg_gain_pct ?? 0) >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                    {listedData?.comparison?.sme_avg_gain_pct !== null && listedData?.comparison?.sme_avg_gain_pct !== undefined
                      ? `${listedData.comparison.sme_avg_gain_pct >= 0 ? "+" : ""}${listedData.comparison.sme_avg_gain_pct}%`
                      : "—"}
                  </div>
                </div>
              </div>

              {/* Mobile Sharp Listed Cards */}
              <div className="md:hidden divide-y border rounded-sm overflow-hidden" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                {(listedData?.items || []).map((ipo: IPOSummary) => {
                  const lr = ipo.listing_result;
                  const g = lr?.listing_gain_pct;
                  const chg = lr?.change_since_listing_pct;
                  return (
                    <Link key={ipo.id} href={`/ipo/${ipo.slug}?from=listed`} onMouseEnter={() => prefetchIpoDetail(ipo.slug)} onTouchStart={() => prefetchIpoDetail(ipo.slug)} className="block p-3 active:opacity-80">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <SharpIpoLogo name={ipo.company_name} logoUrl={ipo.logo_url} symbol={ipo.symbol} />
                          <div className="min-w-0">
                            <div className="text-[13px] font-bold truncate">{ipo.company_name}</div>
                            <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                              {ipo.ipo_type} · {fmtDate(lr?.listing_date)}
                            </div>
                          </div>
                        </div>
                        {g !== null && g !== undefined ? (
                          <span className={`px-1.5 py-0.5 border font-mono-num font-bold text-[11px] rounded-sm shrink-0 ${g >= 0 ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30" : "bg-rose-500/10 text-rose-500 border-rose-500/30"}`}>
                            {g >= 0 ? "+" : ""}{g}%
                          </span>
                        ) : (
                          <span className="text-xs font-mono-num" style={{ color: "var(--text-muted)" }}>—</span>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2 mt-2 pt-2 border-t text-[11px] font-mono-num" style={{ borderColor: "var(--border-subtle)" }}>
                        <div>
                          <div className="text-[9px] font-sans uppercase" style={{ color: "var(--text-muted)" }}>Issue</div>
                          <div className="font-semibold">{lr?.issue_price ? `₹${lr.issue_price}` : "—"}</div>
                        </div>
                        <div>
                          <div className="text-[9px] font-sans uppercase" style={{ color: "var(--text-muted)" }}>Listed</div>
                          <div className="font-bold">{lr?.listing_price ? `₹${lr.listing_price}` : "—"}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[9px] font-sans uppercase" style={{ color: "var(--text-muted)" }}>Current</div>
                          <div className="font-semibold">
                            {lr?.current_price ? `₹${lr.current_price}` : "—"}
                            {chg !== null && chg !== undefined && (
                              <span className={`ml-1 text-[10px] ${chg >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                                ({chg >= 0 ? "+" : ""}{chg}%)
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </Link>
                  );
                })}
              </div>

              {/* Desktop Sharp Listed Table */}
              <div className="hidden md:block border rounded-sm overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b text-[10px] uppercase tracking-wider" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                      <th className="py-2.5 px-3 font-semibold">Company</th>
                      <th className="py-2.5 px-2.5 font-semibold text-right">Issue</th>
                      <th className="py-2.5 px-2.5 font-semibold text-right">Listing Price</th>
                      <th className="py-2.5 px-2.5 font-semibold text-right">Listing Gain</th>
                      <th className="py-2.5 px-2.5 font-semibold">Date</th>
                      <th className="py-2.5 px-2.5 font-semibold text-right">Current</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Since Listing</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {(listedData?.items || []).map((ipo: IPOSummary) => {
                      const lr = ipo.listing_result;
                      const g = lr?.listing_gain_pct;
                      const chg = lr?.change_since_listing_pct;
                      return (
                        <tr key={ipo.id} className="hover:bg-black/[0.03] dark:hover:bg-white/[0.03]">
                          <td className="py-2.5 px-3">
                            <Link href={`/ipo/${ipo.slug}?from=listed`} onMouseEnter={() => prefetchIpoDetail(ipo.slug)} onTouchStart={() => prefetchIpoDetail(ipo.slug)} className="flex items-center gap-2.5 group">
                              <SharpIpoLogo name={ipo.company_name} logoUrl={ipo.logo_url} symbol={ipo.symbol} />
                              <div>
                                <div className="font-bold text-[12.5px] group-hover:text-blue-500">{ipo.company_name}</div>
                                <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>{ipo.ipo_type} · {ipo.exchange}{ipo.symbol ? ` · ${ipo.symbol}` : ""}</div>
                              </div>
                            </Link>
                          </td>
                          <td className="py-2.5 px-2.5 font-mono-num text-right">{lr?.issue_price ? `₹${lr.issue_price}` : "—"}</td>
                          <td className="py-2.5 px-2.5 font-mono-num text-right font-bold">{lr?.listing_price ? `₹${lr.listing_price}` : "—"}</td>
                          <td className="py-2.5 px-2.5 text-right">
                            {g !== null && g !== undefined ? (
                              <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 border font-mono-num font-bold text-[11px] rounded-sm ${g >= 0 ? "bg-emerald-500/10 text-emerald-500 border-emerald-500/30" : "bg-rose-500/10 text-rose-500 border-rose-500/30"}`}>
                                {g >= 0 ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
                                {g >= 0 ? "+" : ""}{g}%
                              </span>
                            ) : "—"}
                          </td>
                          <td className="py-2.5 px-2.5 font-mono-num whitespace-nowrap" style={{ color: "var(--text-muted)" }}>{fmtDate(lr?.listing_date)}</td>
                          <td className="py-2.5 px-2.5 font-mono-num text-right font-semibold">{lr?.current_price ? `₹${lr.current_price}` : "—"}</td>
                          <td className={`py-2.5 px-3 font-mono-num text-right font-bold ${(chg ?? 0) >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                            {chg !== null && chg !== undefined ? `${chg >= 0 ? "+" : ""}${chg}%` : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. ANALYSIS */}
          {tab === "analysis" && (
            <div className="divide-y border rounded-sm overflow-hidden" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              {allItems.slice(0, 40).map((ipo) => {
                const sc = ipo.latest_score?.overall_score ?? ipo.score?.overall_score ?? null;
                return (
                  <Link key={ipo.id} href={`/ipo/${ipo.slug}?from=analysis`} className="flex items-center justify-between gap-3 p-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.03]">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <SharpIpoLogo name={ipo.company_name} logoUrl={ipo.logo_url} symbol={ipo.symbol} />
                      <div className="min-w-0">
                        <div className="text-xs sm:text-[13px] font-bold truncate">{ipo.company_name}</div>
                        <div className="text-[10px] uppercase" style={{ color: "var(--text-muted)" }}>{ipo.ipo_type} · {ipo.status}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-bold font-mono-num">{sc !== null ? `${Math.round(sc)}/100` : "—"}</div>
                      <div className="text-[9px] uppercase" style={{ color: "var(--text-muted)" }}>Research Score</div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {/* 6. HISTORICAL */}
          {tab === "historical" && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap gap-2">
                <select value={histFy} onChange={(e) => setHistFy(e.target.value)} className="px-2.5 py-1.5 border text-xs rounded-sm" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                  <option value="">All FY</option>
                  <option value="FY26">FY26</option>
                  <option value="FY25">FY25</option>
                </select>
                <select value={histBoard} onChange={(e) => setHistBoard(e.target.value)} className="px-2.5 py-1.5 border text-xs rounded-sm" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                  <option value="all">All Boards</option>
                  <option value="mainboard">Mainboard</option>
                  <option value="sme">SME</option>
                </select>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 border divide-x divide-y sm:divide-y-0 rounded-sm overflow-hidden" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                {[
                  { k: "Total IPOs", v: histData?.summary?.total_ipos ?? counts.listed },
                  { k: "Avg Listing Gain", v: histData?.summary?.avg_listing_gain_pct != null ? `${histData.summary.avg_listing_gain_pct}%` : "—" },
                  { k: "Positive Listings", v: histData?.summary?.positive_pct != null ? `${histData.summary.positive_pct}%` : "—" },
                  { k: "Negative Listings", v: histData?.summary?.negative_pct != null ? `${histData.summary.negative_pct}%` : "—" },
                ].map((x) => (
                  <div key={x.k} className="p-3" style={{ borderColor: "var(--border-subtle)" }}>
                    <div className="text-[10px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>{x.k}</div>
                    <div className="text-lg font-bold font-mono-num mt-0.5">{x.v}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 7. WATCHLIST */}
          {tab === "watchlist" && (
            !user ? (
              <div className="border p-6 text-center space-y-2.5 rounded-sm" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="text-xs font-semibold">Sign in to save IPOs to your personal watchlist.</div>
                <button type="button" onClick={() => setAuthModalOpen(true)} className="px-4 py-1.5 bg-blue-600 text-white text-xs font-bold rounded-sm cursor-pointer">
                  Sign In
                </button>
              </div>
            ) : (
              renderSharpList(watchlist)
            )
          )}
        </>
      )}
    </div>
  );
}
