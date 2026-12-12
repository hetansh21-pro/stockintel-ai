"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Newspaper, RefreshCw, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch } from "@/lib/api";
import { pickBi } from "@/lib/i18n";
import { StockSearchInput, StockSearchResult } from "@/components/StockSearchInput";

const CATEGORIES: Array<{ key: string; en: string; hi: string }> = [
  { key: "All", en: "All", hi: "Sabhi" },
  { key: "Quarterly Results", en: "Quarterly Results", hi: "Timaahi Nateeje" },
  { key: "Company Announcements", en: "Company Announcements", hi: "Company Updates" },
  { key: "New Contracts", en: "New Contracts", hi: "Naye Orders" },
  { key: "Dividend Announcements", en: "Dividend Announcements", hi: "Dividend" },
  { key: "Mergers & Acquisitions", en: "Mergers & Acquisitions", hi: "Deals / M&A" },
  { key: "Regulatory Updates", en: "Regulatory Updates", hi: "Regulatory" },
  { key: "Industry News", en: "Industry News", hi: "Market & Sector" },
];

export default function NewsPage() {
  const { lang, openStockTab } = useApp();
  const [category, setCategory] = useState("All");
  const [filterStock, setFilterStock] = useState<StockSearchResult | null>(null);
  const [items, setItems] = useState<any[]>([]);
  const [isLive, setIsLive] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadNews = useCallback(
    async (forceRefresh = false) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (category !== "All") params.set("category", category);
        if (filterStock?.symbol) params.set("symbol", filterStock.symbol);
        if (forceRefresh) params.set("refresh", "true");
        const qs = params.toString() ? `?${params.toString()}` : "";
        const d = await apiFetch<{ items: any[]; is_live?: boolean }>(`/api/news${qs}`);
        setItems(d.items || []);
        setIsLive(Boolean(d.is_live));
      } finally {
        setLoading(false);
      }
    },
    [category, filterStock]
  );

  useEffect(() => {
    void loadNews(false);
  }, [loadNews]);

  return (
    <div className="space-y-5">
      <div className="rounded-xl border p-5 space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-bold flex items-center gap-2">
                <Newspaper className="w-5 h-5 text-indigo-600" />
                <span>{lang === "hi" ? "Taaza Market News aur Filings" : "Market News & Live Filings"}</span>
              </h1>
              {isLive && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 border border-emerald-500/30">
                  {lang === "hi" ? "LIVE DAILY FEED" : "LIVE DAILY FEED"}
                </span>
              )}
            </div>
            <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
              {lang === "hi"
                ? "Har din ki taaza asli khabrein, Verified Facts aur AI Interpretation alag-alag dikhaye gaye hain, original source link ke saath."
                : "Daily live market & company news separating verified facts from AI impact interpretation, with original source links."}
            </p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="w-full sm:w-72">
              <StockSearchInput
                compact
                onSelect={(s) => setFilterStock(s)}
                valueLabel={filterStock ? `${lang === "hi" ? "Filter:" : "Filtering:"} ${filterStock.symbol}` : undefined}
                onClear={() => setFilterStock(null)}
                placeholder={lang === "hi" ? "Company se filter karein (e.g. TCS, VEDL)..." : "Filter news by company (e.g. TCS, VEDL)..."}
              />
            </div>
            <button
              type="button"
              onClick={() => void loadNews(true)}
              disabled={loading}
              title={lang === "hi" ? "Taaza news refresh karein" : "Refresh live daily news"}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border shrink-0 transition hover:opacity-90 disabled:opacity-50"
              style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden md:inline">{lang === "hi" ? "Refresh" : "Refresh"}</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c.key}
              onClick={() => setCategory(c.key)}
              className="px-3.5 py-1.5 rounded-lg text-sm font-medium border transition"
              style={
                category === c.key
                  ? { background: "var(--accent)", color: "var(--accent-fg)", borderColor: "var(--accent)" }
                  : { borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }
              }
            >
              {lang === "hi" ? c.hi : c.en}
            </button>
          ))}
          {filterStock && (
            <button
              onClick={() => setFilterStock(null)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium border text-rose-500"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <X className="w-3.5 h-3.5" /> {lang === "hi" ? `${filterStock.symbol} Hatayein` : `Clear ${filterStock.symbol}`}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border p-8 text-center text-sm animate-pulse" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
          {lang === "hi" ? "Taaza live news load ho rahi hain..." : "Fetching live daily market news & corporate filings..."}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border p-8 text-center text-sm" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
          {lang === "hi" ? "Is filter ke liye koi news nahi mili." : "No announcements matched the selected filters."}
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((n) => (
            <div key={n.id} className="rounded-xl border p-5 space-y-2.5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  {n.symbol && n.symbol !== "MARKET" ? (
                    <Link
                      href={`/stocks/${n.symbol}`}
                      onClick={() => openStockTab(n.symbol)}
                      className="px-2.5 py-0.5 rounded font-mono font-semibold border hover:underline"
                      style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
                    >
                      {n.symbol}
                    </Link>
                  ) : (
                    <span className="px-2.5 py-0.5 rounded font-mono font-semibold border" style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}>
                      MARKET
                    </span>
                  )}
                  <span className="px-2.5 py-0.5 rounded border" style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}>
                    {n.category_bi ? pickBi(lang, n.category_bi) : n.category}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded font-medium ${
                      n.ai_interpretation.impact === "Positive"
                        ? "bg-emerald-500/15 text-emerald-600"
                        : n.ai_interpretation.impact === "Negative"
                        ? "bg-rose-500/15 text-rose-600"
                        : "bg-amber-500/15 text-amber-600"
                    }`}
                  >
                    {n.ai_interpretation.impact}
                  </span>
                  {n.is_live_news && (
                    <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 font-semibold">
                      LIVE
                    </span>
                  )}
                </div>
                <span style={{ color: "var(--text-muted)" }}>
                  {n.source} · {n.published_at || n.date}
                </span>
              </div>

              <h3 className="text-base font-bold leading-snug">
                {n.headline_bi ? pickBi(lang, n.headline_bi) : n.headline}
              </h3>
              <div className="text-sm p-3 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
                <strong>{lang === "hi" ? "Verified Jankari:" : "Verified Fact:"}</strong>{" "}
                {n.verified_facts_bi ? pickBi(lang, n.verified_facts_bi) : n.verified_facts}
              </div>
              <div className="text-sm flex flex-wrap items-center justify-between gap-2" style={{ color: "var(--text-secondary)" }}>
                <span>
                  <strong>{lang === "hi" ? "Yeh Kyun Zaroori Hai:" : "Why It Matters:"}</strong>{" "}
                  {pickBi(lang, n.ai_interpretation.why_it_matters)}
                </span>
                <a href={n.url} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1 font-medium text-indigo-600 shrink-0">
                  {lang === "hi" ? "Original Source" : "Source"} <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
