"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, Clock, Star } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { RecentCommandsService } from "@/lib/keyboard/RecentCommandsService";

interface SymbolRow {
  symbol: string;
  name: string;
  exchange?: string;
  instrument_type?: string;
  sector?: string;
  price?: number | null;
  change_pct?: number | null;
  source?: "recent" | "watchlist" | "search";
}

interface SymbolSearchDialogProps {
  open: boolean;
  initialQuery?: string;
  onClose: () => void;
  onSelectSymbol: (symbol: string, name?: string, exchange?: string) => void;
}

const EXCHANGE_FILTERS = ["ALL", "NSE", "BSE", "INDEX"] as const;
const WATCHLIST_STORAGE_KEY = "stockintel_tv_watchlists_v1";

function loadWatchlistSymbols(): SymbolRow[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(WATCHLIST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: SymbolRow[] = [];
    for (const wl of parsed) {
      if (!Array.isArray(wl?.items)) continue;
      for (const item of wl.items) {
        if (item?.kind !== "symbol" || !item.symbol || seen.has(item.symbol)) continue;
        seen.add(item.symbol);
        out.push({
          symbol: String(item.symbol).toUpperCase(),
          name: String(item.name || item.symbol),
          exchange: String(item.symbol).includes("NIFTY") || String(item.symbol).includes("VIX") ? "INDEX" : "NSE",
          instrument_type: String(item.symbol).includes("NIFTY") || String(item.symbol).includes("VIX") ? "Index" : "Equity",
          source: "watchlist",
        });
      }
    }
    return out.slice(0, 12);
  } catch {
    return [];
  }
}

export function SymbolSearchDialog({
  open,
  initialQuery = "",
  onClose,
  onSelectSymbol,
}: SymbolSearchDialogProps) {
  const [query, setQuery] = useState(initialQuery);
  const [exchange, setExchange] = useState<(typeof EXCHANGE_FILTERS)[number]>("ALL");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [results, setResults] = useState<SymbolRow[]>([]);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setExchange("ALL");
      setSelectedIdx(0);
      setResults([]);
      return;
    }
    setQuery(initialQuery);
    const t = setTimeout(() => {
      inputRef.current?.focus();
      const len = initialQuery.length;
      inputRef.current?.setSelectionRange(len, len);
    }, 10);
    return () => clearTimeout(t);
  }, [open, initialQuery]);

  // Fetch real symbol search results from backend API
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (!q) {
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    const timer = setTimeout(() => {
      apiFetch<{ results: SymbolRow[] }>(
        `/api/stocks/search?q=${encodeURIComponent(q)}&include_live=true`
      )
        .then((res) => {
          if (cancelled) return;
          const items = Array.isArray(res?.results) ? res.results : [];
          setResults(
            items.map((item) => ({
              ...item,
              exchange:
                item.exchange ||
                (String(item.symbol).includes("NIFTY") || String(item.symbol).includes("VIX") ? "INDEX" : "NSE"),
              instrument_type:
                item.instrument_type ||
                (String(item.symbol).includes("NIFTY") || String(item.symbol).includes("VIX") ? "Index" : "Equity"),
              source: "search",
            }))
          );
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 140);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query]);

  const rows = useMemo<SymbolRow[]>(() => {
    const q = query.trim();
    let list: SymbolRow[];
    if (q) {
      list = results;
    } else {
      const recents: SymbolRow[] = RecentCommandsService.getRecentSymbols().map((r) => ({
        symbol: r.symbol,
        name: r.name,
        exchange: r.exchange || "NSE",
        instrument_type: r.type || "Equity",
        source: "recent",
      }));
      const seen = new Set(recents.map((x) => x.symbol));
      const watch = loadWatchlistSymbols().filter((w) => !seen.has(w.symbol));
      list = [...recents, ...watch];
    }

    if (exchange !== "ALL") {
      list = list.filter((item) => (item.exchange || "NSE").toUpperCase().includes(exchange));
    }
    return list;
  }, [query, results, exchange]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query, exchange, rows.length]);

  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-sym-idx="${selectedIdx}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [selectedIdx]);

  if (!open) return null;

  const commit = (row: SymbolRow) => {
    RecentCommandsService.recordSymbol({
      symbol: row.symbol,
      name: row.name,
      exchange: row.exchange || "NSE",
      type: row.instrument_type || "Equity",
    });
    onClose();
    onSelectSymbol(row.symbol, row.name, row.exchange);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => (rows.length > 0 ? (i + 1) % rows.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => (rows.length > 0 ? (i - 1 + rows.length) % rows.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (rows[selectedIdx]) commit(rows[selectedIdx]);
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[120] flex items-start justify-center pt-[10vh] px-3 bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Symbol Search"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-xl rounded-xl border shadow-2xl overflow-hidden flex flex-col max-h-[72vh]"
        style={{ background: "#131722", borderColor: "#2a2e39", color: "#d1d4dc" }}
        onKeyDown={handleKeyDown}
      >
        {/* Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b" style={{ borderColor: "#2a2e39" }}>
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbol or company (RELIANCE, TCS, INFY, NIFTY, BANKNIFTY...)"
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none uppercase"
            autoComplete="off"
            spellCheck={false}
          />
          {loading && <span className="text-[11px] text-slate-400">Loading...</span>}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close symbol search"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Exchange Filters */}
        <div className="flex items-center gap-1.5 px-4 py-2 border-b" style={{ borderColor: "#2a2e39" }}>
          {EXCHANGE_FILTERS.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => setExchange(ex)}
              className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold cursor-pointer transition"
              style={
                exchange === ex
                  ? { background: "#2962ff", color: "#ffffff" }
                  : { background: "#1e222d", color: "#94a3b8" }
              }
            >
              {ex}
            </button>
          ))}
        </div>

        {/* Results List */}
        <div ref={listRef} className="overflow-y-auto py-1 flex-1">
          {rows.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-400">
              {query.trim()
                ? loading
                  ? "Searching symbols..."
                  : `No matching symbols found for "${query.trim()}"`
                : "Start typing a ticker or company name"}
            </div>
          ) : (
            rows.map((row, idx) => {
              const isActive = idx === selectedIdx;
              return (
                <button
                  key={`${row.source}-${row.symbol}`}
                  type="button"
                  data-sym-idx={idx}
                  onMouseEnter={() => setSelectedIdx(idx)}
                  onClick={() => commit(row)}
                  className="w-full px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer transition-colors"
                  style={{ background: isActive ? "rgba(41,98,255,0.22)" : "transparent" }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      {row.source === "recent" && <Clock className="w-3 h-3 text-slate-400 shrink-0" />}
                      {row.source === "watchlist" && <Star className="w-3 h-3 text-amber-400 shrink-0" />}
                      <span className="text-sm font-bold text-white">{row.symbol}</span>
                      <span className="text-xs text-slate-400 truncate">— {row.name}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      {row.exchange || "NSE"} — {row.instrument_type || "Equity"}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    {typeof row.price === "number" && (
                      <div className="text-xs font-mono-num font-semibold text-white">
                        ₹{row.price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                    )}
                    {typeof row.change_pct === "number" && (
                      <div
                        className={`text-[10px] font-mono-num font-bold ${
                          row.change_pct >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {row.change_pct >= 0 ? "+" : ""}
                        {row.change_pct.toFixed(2)}%
                      </div>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
