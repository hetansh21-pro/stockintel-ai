"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Newspaper, RefreshCw, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch } from "@/lib/api";
import { BiText, pick4, pickBi } from "@/lib/i18n";
import { StockSearchInput, StockSearchResult } from "@/components/StockSearchInput";

const CATEGORIES: Array<{ key: string } & BiText> = [
  { key: "All", en: "All", hi: "Sabhi", hindi: "सभी", gu: "બધા" },
  { key: "Quarterly Results", en: "Quarterly Results", hi: "Timaahi Nateeje", hindi: "तिमाही नतीजे", gu: "ત્રિમાસિક પરિણામો" },
  { key: "Company Announcements", en: "Company Updates", hi: "Company Updates", hindi: "कंपनी अपडेट", gu: "કંપની અપડેટ" },
  { key: "New Contracts", en: "New Orders", hi: "Naye Orders", hindi: "नए ऑर्डर", gu: "નવા ઓર્ડર" },
  { key: "Dividend Announcements", en: "Dividend", hi: "Dividend", hindi: "डिविडेंड", gu: "ડિવિડન્ડ" },
  { key: "Mergers & Acquisitions", en: "Deals / M&A", hi: "Deals / M&A", hindi: "सौदे / M&A", gu: "સોદા / M&A" },
  { key: "Regulatory Updates", en: "Govt / SEBI", hi: "Regulatory", hindi: "सरकारी / SEBI", gu: "સરકારી / SEBI" },
  { key: "Industry News", en: "Market News", hi: "Market & Sector", hindi: "बाज़ार समाचार", gu: "બજાર સમાચાર" },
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
                <span>
                  {pick4(
                    lang,
                    "Market News — Simple Guide",
                    "Taaza Market News — Aasaan Bhasha Mein",
                    "ताज़ा बाज़ार समाचार — सरल भाषा में",
                    "તાજા બજાર સમાચાર — સરળ ભાષામાં"
                  )}
                </span>
              </h1>
              {isLive && (
                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-600 border border-emerald-500/30">
                  LIVE DAILY FEED
                </span>
              )}
            </div>
            <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "Each news card simply explains what happened, what effect it has on the share, and what you should do.",
                "Har news card mein sidha bataya gaya hai: kya hua, share par kya asar padega aur aapko kya karna chahiye.",
                "हर समाचार कार्ड में सरल शब्दों में बताया गया है: क्या हुआ, शेयर पर क्या असर पड़ेगा और आपको क्या करना चाहिए।",
                "દરેક ન્યૂઝ કાર્ડમાં સરળ શબ્દોમાં સમજાવ્યું છે: શું થયું, શેર પર શું અસર પડશે અને તમારે શું કરવું જોઈએ."
              )}
            </p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="w-full sm:w-72">
              <StockSearchInput
                compact
                onSelect={(s) => setFilterStock(s)}
                valueLabel={filterStock ? `Filter: ${filterStock.symbol}` : undefined}
                onClear={() => setFilterStock(null)}
                placeholder={pick4(
                  lang,
                  "Filter by company (e.g. TCS, VEDL)...",
                  "Company se filter karein (e.g. TCS, VEDL)...",
                  "कंपनी से फ़िल्टर करें (जैसे TCS, VEDL)...",
                  "કંપની મુજબ ફિલ્ટર કરો (જેમ કે TCS, VEDL)..."
                )}
              />
            </div>
            <button
              type="button"
              onClick={() => void loadNews(true)}
              disabled={loading}
              title={pick4(lang, "Refresh live news", "Taaza news refresh karein", "ताज़ा समाचार रीफ़्रेश करें", "તાજા સમાચાર રિફ્રેશ કરો")}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium border shrink-0 transition hover:opacity-90 disabled:opacity-50"
              style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden md:inline">{pick4(lang, "Refresh", "Refresh", "रीफ़्रेश", "રિફ્રેશ")}</span>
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
              {pickBi(lang, c)}
            </button>
          ))}
          {filterStock && (
            <button
              onClick={() => setFilterStock(null)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium border text-rose-500"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <X className="w-3.5 h-3.5" /> {filterStock.symbol}
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="rounded-xl border p-8 text-center text-sm animate-pulse" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
          {pick4(lang, "Loading live market news...", "Taaza live news load ho rahi hain...", "ताज़ा बाज़ार समाचार लोड हो रहे हैं...", "તાજા બજાર સમાચાર લોડ થઈ રહ્યા છે...")}
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl border p-8 text-center text-sm" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
          {pick4(lang, "No news matched your filter.", "Is filter ke liye koi news nahi mili.", "इस फ़िल्टर के लिए कोई समाचार नहीं मिला।", "આ ફિલ્ટર માટે કોઈ સમાચાર મળ્યા નથી.")}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {items.map((n) => (
            <div key={n.id} className="rounded-xl border p-5 space-y-3 flex flex-col justify-between" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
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
                      className={`px-2.5 py-0.5 rounded font-semibold ${
                        n.ai_interpretation.impact === "Positive"
                          ? "bg-emerald-500/15 text-emerald-600"
                          : n.ai_interpretation.impact === "Negative"
                          ? "bg-rose-500/15 text-rose-500"
                          : "bg-amber-500/15 text-amber-600"
                      }`}
                    >
                      {n.impact_bi ? pickBi(lang, n.impact_bi) : n.ai_interpretation.impact}
                    </span>
                  </div>
                  <span style={{ color: "var(--text-muted)" }}>
                    {n.source} · {n.published_at || n.date}
                  </span>
                </div>

                <h3 className="text-base sm:text-lg font-bold leading-snug">
                  {n.headline_bi ? pickBi(lang, n.headline_bi) : n.headline}
                </h3>

                <div className="space-y-3.5 text-sm leading-relaxed">
                  <div className="p-3 rounded-lg" style={{ background: "var(--bg-elevated)", color: "var(--text-primary)" }}>
                    <strong className="text-indigo-600">
                      {pick4(lang, "What Happened: ", "Kya Hua: ", "क्या हुआ: ", "શું થયું: ")}
                    </strong>
                    {n.simple_summary ? pickBi(lang, n.simple_summary) : (n.verified_facts_bi ? pickBi(lang, n.verified_facts_bi) : n.verified_facts)}
                  </div>
                  <div className="p-3 rounded-lg" style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)" }}>
                    <strong style={{ color: "var(--text-primary)" }}>
                      {pick4(lang, "Effect on Share: ", "Share Par Asar: ", "शेयर पर असर: ", "શેર પર અસર: ")}
                    </strong>
                    {pickBi(lang, n.ai_interpretation.why_it_matters)}
                  </div>
                  {n.what_to_do && (
                    <div className="p-3 rounded-lg border border-indigo-500/20 bg-indigo-500/5" style={{ color: "var(--text-primary)" }}>
                      <strong className="text-indigo-600">
                        {pick4(lang, "What To Do: ", "Kya Karein: ", "क्या करें: ", "શું કરવું: ")}
                      </strong>
                      {pickBi(lang, n.what_to_do)}
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-1 flex justify-end text-xs">
                <a href={n.url} target="_blank" rel="noreferrer" className="hover:underline inline-flex items-center gap-1 font-semibold text-indigo-600">
                  {pick4(lang, "Read Full Article", "Poori Khabar Padhein", "पूरा लेख पढ़ें", "સંપૂર્ણ સમાચાર વાંચો")} <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
