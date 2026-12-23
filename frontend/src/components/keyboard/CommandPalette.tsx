"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Search, Clock, TrendingUp, BarChart2, PenTool, Compass, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { CommandCategory, CommandItem, commandRegistry } from "@/lib/keyboard/CommandRegistry";
import { RecentCommandsService } from "@/lib/keyboard/RecentCommandsService";

interface LiveSymbolResult {
  symbol: string;
  name: string;
  exchange?: string;
  sector?: string;
  instrument_type?: string;
  price?: number | null;
  change_pct?: number | null;
}

interface PaletteRow {
  key: string;
  kind: "recent" | "command" | "symbol";
  category: CommandCategory | "Recent";
  label: string;
  description?: string;
  shortcut?: string;
  price?: number | null;
  changePct?: number | null;
  execute: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSelectSymbol: (symbol: string, name?: string, exchange?: string) => void;
}

const CATEGORY_ORDER: (CommandCategory | "Recent")[] = ["Recent", "Symbols", "Chart", "Drawings", "Navigation"];

function CategoryIcon({ cat }: { cat: CommandCategory | "Recent" }) {
  if (cat === "Recent") return <Clock className="w-3.5 h-3.5 opacity-70" />;
  if (cat === "Symbols") return <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />;
  if (cat === "Chart") return <BarChart2 className="w-3.5 h-3.5 text-blue-500" />;
  if (cat === "Drawings") return <PenTool className="w-3.5 h-3.5 text-amber-500" />;
  return <Compass className="w-3.5 h-3.5 text-purple-500" />;
}

export function CommandPalette({ open, onClose, onSelectSymbol }: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [registryVersion, setRegistryVersion] = useState(0);
  const [symbolResults, setSymbolResults] = useState<LiveSymbolResult[]>([]);
  const [loadingSymbols, setLoadingSymbols] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return commandRegistry.subscribe(() => setRegistryVersion((v) => v + 1));
  }, []);

  useEffect(() => {
    if (!open) {
      setQuery("");
      setSelectedIdx(0);
      setSymbolResults([]);
      return;
    }
    const t = setTimeout(() => inputRef.current?.focus(), 10);
    return () => clearTimeout(t);
  }, [open]);

  // Real live symbol search from backend API (never fabricates symbols or prices)
  useEffect(() => {
    if (!open) return;
    const q = query.trim();
    if (q.length < 1) {
      setSymbolResults([]);
      setLoadingSymbols(false);
      return;
    }
    let cancelled = false;
    setLoadingSymbols(true);
    const timer = setTimeout(() => {
      apiFetch<{ results: LiveSymbolResult[] }>(
        `/api/stocks/search?q=${encodeURIComponent(q)}&include_live=true`
      )
        .then((res) => {
          if (cancelled) return;
          setSymbolResults(Array.isArray(res?.results) ? res.results.slice(0, 8) : []);
        })
        .catch(() => {
          if (!cancelled) setSymbolResults([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingSymbols(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, query]);

  const rows = useMemo<PaletteRow[]>(() => {
    // Depend on registryVersion so newly registered chart commands appear immediately
    void registryVersion;
    const q = query.trim();
    const out: PaletteRow[] = [];

    if (!q) {
      const recentIds = RecentCommandsService.getRecentCommandIds();
      for (const id of recentIds) {
        const cmd = commandRegistry.get(id);
        if (!cmd) continue;
        out.push({
          key: `recent-${cmd.id}`,
          kind: "recent",
          category: "Recent",
          label: cmd.label,
          description: cmd.description,
          shortcut: cmd.shortcut,
          execute: () => {
            RecentCommandsService.recordCommand(cmd.id);
            onClose();
            cmd.execute();
          },
        });
      }
      const recentSyms = RecentCommandsService.getRecentSymbols().slice(0, 4);
      for (const sym of recentSyms) {
        out.push({
          key: `sym-recent-${sym.symbol}`,
          kind: "symbol",
          category: "Symbols",
          label: sym.symbol,
          description: `${sym.name} · ${sym.exchange || "NSE"} · ${sym.type || "Equity"}`,
          execute: () => {
            RecentCommandsService.recordSymbol(sym);
            onClose();
            onSelectSymbol(sym.symbol, sym.name, sym.exchange);
          },
        });
      }
    } else {
      for (const s of symbolResults) {
        const ex = s.exchange || "NSE";
        const kind = s.instrument_type || (s.symbol.includes("NIFTY") ? "Index" : "Equity");
        out.push({
          key: `sym-${s.symbol}`,
          kind: "symbol",
          category: "Symbols",
          label: s.symbol,
          description: `${s.name} · ${ex} — ${kind}`,
          price: typeof s.price === "number" ? s.price : null,
          changePct: typeof s.change_pct === "number" ? s.change_pct : null,
          execute: () => {
            RecentCommandsService.recordSymbol({ symbol: s.symbol, name: s.name, exchange: ex, type: kind });
            onClose();
            onSelectSymbol(s.symbol, s.name, ex);
          },
        });
      }
    }

    const matchedCmds: CommandItem[] = commandRegistry.search(q);
    for (const cmd of matchedCmds) {
      out.push({
        key: `cmd-${cmd.id}`,
        kind: "command",
        category: cmd.category,
        label: cmd.label,
        description: cmd.description,
        shortcut: cmd.shortcut,
        execute: () => {
          RecentCommandsService.recordCommand(cmd.id);
          onClose();
          cmd.execute();
        },
      });
    }

    return out;
  }, [query, symbolResults, registryVersion, onClose, onSelectSymbol]);

  useEffect(() => {
    setSelectedIdx(0);
  }, [query, rows.length]);

  useEffect(() => {
    const activeEl = listRef.current?.querySelector(`[data-idx="${selectedIdx}"]`);
    activeEl?.scrollIntoView({ block: "nearest" });
  }, [selectedIdx]);

  if (!open) return null;

  const grouped = CATEGORY_ORDER.map((cat) => ({
    cat,
    items: rows
      .map((row, flatIdx) => ({ row, flatIdx }))
      .filter((entry) => entry.row.category === cat),
  })).filter((g) => g.items.length > 0);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIdx((i) => (rows.length > 0 ? (i + 1) % rows.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIdx((i) => (rows.length > 0 ? (i - 1 + rows.length) % rows.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      rows[selectedIdx]?.execute();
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
      aria-label="Command Palette"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="w-full max-w-2xl rounded-xl border shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
        style={{
          background: "#131722",
          borderColor: "#2a2e39",
          color: "#d1d4dc",
        }}
        onKeyDown={handleKeyDown}
      >
        {/* Search Input */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b" style={{ borderColor: "#2a2e39" }}>
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search symbols, timeframes, indicators, drawing tools or commands..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-500 focus:outline-none"
            autoComplete="off"
            spellCheck={false}
          />
          {loadingSymbols && <span className="text-[11px] text-slate-400">Searching...</span>}
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Results */}
        <div ref={listRef} className="overflow-y-auto py-1.5 flex-1">
          {grouped.length === 0 ? (
            <div className="px-4 py-10 text-center text-xs text-slate-400">
              No matching commands or symbols for &ldquo;{query}&rdquo;
            </div>
          ) : (
            grouped.map((group) => (
              <div key={group.cat} className="mb-1.5">
                <div className="px-4 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <CategoryIcon cat={group.cat} />
                  <span>{group.cat}</span>
                </div>
                {group.items.map(({ row, flatIdx }) => {
                  const isActive = flatIdx === selectedIdx;
                  return (
                    <button
                      key={row.key}
                      type="button"
                      data-idx={flatIdx}
                      onMouseEnter={() => setSelectedIdx(flatIdx)}
                      onClick={() => row.execute()}
                      className="w-full px-4 py-2 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                      style={{
                        background: isActive ? "rgba(41,98,255,0.22)" : "transparent",
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white truncate">{row.label}</span>
                          {typeof row.price === "number" && (
                            <span className="text-[11px] font-mono-num text-slate-300">
                              ₹{row.price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          )}
                          {typeof row.changePct === "number" && (
                            <span
                              className={`text-[10px] font-mono-num font-bold ${
                                row.changePct >= 0 ? "text-emerald-400" : "text-rose-400"
                              }`}
                            >
                              {row.changePct >= 0 ? "+" : ""}
                              {row.changePct.toFixed(2)}%
                            </span>
                          )}
                        </div>
                        {row.description && (
                          <div className="text-[11px] text-slate-400 truncate">{row.description}</div>
                        )}
                      </div>
                      {row.shortcut && (
                        <kbd
                          className="shrink-0 px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold text-slate-300"
                          style={{ borderColor: "#363a45", background: "#1e222d" }}
                        >
                          {row.shortcut}
                        </kbd>
                      )}
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Footer Hints */}
        <div
          className="px-4 py-2 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400"
          style={{ borderColor: "#2a2e39", background: "#0f131c" }}
        >
          <div className="flex items-center gap-3">
            <span>↑↓ Navigate</span>
            <span>↵ Execute</span>
            <span>Esc Close</span>
          </div>
          <span>StockIntel Command Palette</span>
        </div>
      </div>
    </div>
  );
}
