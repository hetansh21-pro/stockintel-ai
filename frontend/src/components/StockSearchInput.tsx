"use client";

import React, { useEffect, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { fastSearchStocks, getInstantCachedSearch } from "@/lib/fastSearch";
import { CompanyLogo } from "@/components/CompanyLogo";

export interface StockSearchResult {
  symbol: string;
  company_name: string;
  short_name?: string;
  exchange: string;
  sector?: string;
  industry?: string;
  website?: string | null;
  logo_initials?: string;
  current_price?: number;
  daily_change_pct?: number;
  market_cap_cr?: number;
  data_mode?: string;
  provider?: string;
}

export function StockSearchInput({
  onSelect,
  placeholder,
  valueLabel,
  onClear,
  excludeSymbols = [],
  compact = false,
  autoClearOnSelect = false,
  className = "",
}: {
  onSelect: (stock: StockSearchResult) => void;
  placeholder?: string;
  valueLabel?: string;
  onClear?: () => void;
  excludeSymbols?: string[];
  compact?: boolean;
  autoClearOnSelect?: boolean;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<StockSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  const excludeKey = excludeSymbols.map((s) => s.toUpperCase()).join(",");

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults((prev) => (prev.length === 0 ? prev : []));
      setLoading(false);
      return;
    }
    const excluded = new Set(excludeKey ? excludeKey.split(",") : []);
    let cancelled = false;
    // Instant 0ms cached / prefix results while refreshing live matches
    const instant = getInstantCachedSearch(trimmed, true);
    if (instant) {
      setResults(instant.filter((r) => !excluded.has(r.symbol.toUpperCase())));
      setLoading(false);
    } else {
      setLoading(true);
    }
    const timer = setTimeout(() => {
      fastSearchStocks(trimmed, true)
        .then((rows) => {
          if (!cancelled) {
            setResults(rows.filter((r) => !excluded.has(r.symbol.toUpperCase())));
          }
        })
        .catch(() => {
          if (!cancelled && !instant) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 90);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, excludeKey]);

  const handlePick = (item: StockSearchResult) => {
    onSelect(item);
    setOpen(false);
    setResults([]);
    setQuery("");
  };

  if (valueLabel && !autoClearOnSelect) {
    return (
      <div
        className={`flex items-center justify-between gap-2 rounded-lg border px-3 ${
          compact ? "py-2" : "py-2.5"
        } ${className}`}
        style={{
          borderColor: "var(--accent)",
          background: "var(--bg-elevated)",
        }}
      >
        <span className="text-sm font-semibold truncate" style={{ color: "var(--accent)" }}>
          {valueLabel}
        </span>
        {onClear && (
          <button
            type="button"
            onClick={onClear}
            className="hover:opacity-75 p-0.5 rounded"
            style={{ color: "var(--accent)" }}
            title="Change company"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <div className="relative">
        <Search
          className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
          style={{ color: "var(--text-muted)" }}
        />
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (query.trim()) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results.length > 0) {
              e.preventDefault();
              handlePick(results[0]);
            }
          }}
          placeholder={placeholder || "Search any NSE/BSE stock (e.g. TCS, VEDL, SBIN, ZOMATO)..."}
          className={`w-full pl-9 pr-8 rounded-lg border text-sm outline-none focus:ring-2 focus:ring-indigo-500/30 transition ${
            compact ? "py-2" : "py-2.5"
          }`}
          style={{
            background: "var(--bg-elevated)",
            borderColor: "var(--border-strong)",
            color: "var(--text-primary)",
          }}
        />
        {loading && (
          <Loader2 className="w-4 h-4 text-indigo-500 animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        )}
      </div>

      {open && query.trim().length > 0 && (
        <div
          className="absolute left-0 right-0 mt-1.5 z-50 rounded-xl border shadow-xl max-h-72 overflow-y-auto divide-y"
          style={{
            background: "var(--bg-card)",
            borderColor: "var(--border-strong)",
          }}
        >
          {results.length > 0 ? (
            results.map((r) => (
              <button
                key={`${r.symbol}-${r.exchange}`}
                type="button"
                onClick={() => handlePick(r)}
                className="w-full text-left px-3.5 py-2.5 hover:opacity-90 transition flex items-center justify-between gap-3 border-b last:border-b-0"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CompanyLogo
                    symbol={r.symbol}
                    name={r.company_name}
                    website={r.website}
                    initials={r.logo_initials}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-sm" style={{ color: "var(--text-primary)" }}>
                        {r.symbol}
                      </span>
                      <span
                        className="text-xs px-1.5 py-0.5 rounded border"
                        style={{
                          background: "var(--bg-elevated)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-muted)",
                        }}
                      >
                        {r.exchange}
                      </span>
                      {r.provider && (
                        <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 font-medium">
                          {r.provider}
                        </span>
                      )}
                    </div>
                    <p className="text-xs truncate" style={{ color: "var(--text-muted)" }}>
                      {r.company_name} {r.sector ? `· ${r.sector}` : ""}
                    </p>
                  </div>
                </div>
                {typeof r.current_price === "number" && r.current_price > 0 && (
                  <div className="text-right shrink-0">
                    <div className="font-mono text-sm font-semibold tabular-nums">
                      ₹{r.current_price.toLocaleString("en-IN")}
                    </div>
                    {typeof r.daily_change_pct === "number" && (
                      <div
                        className={`text-xs font-mono tabular-nums ${
                          r.daily_change_pct >= 0 ? "text-emerald-600" : "text-rose-600"
                        }`}
                      >
                        {r.daily_change_pct >= 0 ? "+" : ""}
                        {r.daily_change_pct.toFixed(2)}%
                      </div>
                    )}
                  </div>
                )}
              </button>
            ))
          ) : (
            <div className="px-4 py-3 text-sm" style={{ color: "var(--text-muted)" }}>
              {loading ? "Searching NSE/BSE equities..." : `No matches found for "${query.trim()}"`}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
