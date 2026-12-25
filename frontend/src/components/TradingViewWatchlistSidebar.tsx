"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { getNseMarketStatus, getSymbolMarketStatus, isGlobalNonIndianSymbol, isNseMarketOpenNow } from "@/lib/nseMarketStatus";
import { CompanyLogo } from "@/components/CompanyLogo";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Bookmark,
  ChevronDown,
  ChevronRight,
  FolderPlus,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch, getApiBase } from "@/lib/api";

export type FlagColor = "red" | "blue" | "green" | "amber" | "purple" | "none";

export interface WatchlistRowItem {
  id: string;
  kind: "symbol" | "section";
  symbol?: string;
  name?: string;
  title?: string;
  flag?: FlagColor;
  collapsed?: boolean;
}

export interface WatchlistCollection {
  id: string;
  name: string;
  color: FlagColor;
  items: WatchlistRowItem[];
}

export interface LiveQuoteSnapshot {
  symbol: string;
  price: number | null;
  open?: number;
  high?: number;
  low?: number;
  prev_close?: number;
  volume?: number;
  change?: number;
  change_pct?: number;
  timestamp_ist?: string;
}

interface SidebarProps {
  activeSymbol: string;
  activeSymbolName: string;
  activeLiveTick: {
    price: number;
    open: number;
    high: number;
    low: number;
    volume: number;
    change: number;
    changePct: number;
  } | null;
  activeDayBar: {
    open: number;
    high: number;
    low: number;
    close: number;
    volume: number;
  } | null;
  technicalSummary: {
    rsi: number | null;
    macdBullish: boolean | null;
    pattern: string;
    ema20: number | null;
  };
  onSelectSymbol: (symbol: string, name?: string) => void;
  onClose?: () => void;
  isMarketOpen?: boolean;
}

const STORAGE_KEY = "stockintel_tv_watchlists_v1";

const FLAG_HEX: Record<FlagColor, string> = {
  red: "#f23645",
  blue: "#2962ff",
  green: "#089981",
  amber: "#f59e0b",
  purple: "#a855f7",
  none: "transparent",
};

const FLAG_ORDER: FlagColor[] = ["red", "blue", "green", "amber", "purple", "none"];

const DEFAULT_WATCHLISTS: WatchlistCollection[] = [
  {
    id: "wl-red",
    name: "Red list",
    color: "red",
    items: [
      { id: "r-cnxf", kind: "symbol", symbol: "CNXFIN", name: "Nifty Financial Services", flag: "red" },
      { id: "r-bank", kind: "symbol", symbol: "BANKNIFTY", name: "Nifty Bank Index", flag: "red" },
      { id: "r-n50", kind: "symbol", symbol: "NIFTY50", name: "Nifty 50 Index", flag: "red" },
      { id: "r-hdfc", kind: "symbol", symbol: "HDFCBANK", name: "HDFC Bank Limited", flag: "red" },
      { id: "r-sbin", kind: "symbol", symbol: "SBIN", name: "State Bank of India", flag: "red" },
      { id: "r-icici", kind: "symbol", symbol: "ICICIBANK", name: "ICICI Bank Limited", flag: "red" },
      { id: "r-axis", kind: "symbol", symbol: "AXISBANK", name: "Axis Bank Limited", flag: "red" },
      { id: "r-vix", kind: "symbol", symbol: "INDIAVIX", name: "India VIX Index", flag: "red" },
      { id: "sec-def", kind: "section", title: "DEFENCE SECTOR", collapsed: false },
      { id: "r-hal", kind: "symbol", symbol: "HAL", name: "Hindustan Aeronautics Ltd", flag: "red" },
      { id: "r-bel", kind: "symbol", symbol: "BEL", name: "Bharat Electronics Ltd", flag: "red" },
      { id: "r-data", kind: "symbol", symbol: "DATAPATTNS", name: "Data Patterns (India) Ltd", flag: "red" },
      { id: "r-maz", kind: "symbol", symbol: "MAZDOCK", name: "Mazagon Dock Shipbuilders", flag: "red" },
      { id: "r-coch", kind: "symbol", symbol: "COCHINSHIP", name: "Cochin Shipyard Limited", flag: "red" },
      { id: "r-bdl", kind: "symbol", symbol: "BDL", name: "Bharat Dynamics Limited", flag: "red" },
    ],
  },
  {
    id: "wl-blue",
    name: "Core Watchlist",
    color: "blue",
    items: [
      { id: "b-vedl", kind: "symbol", symbol: "VEDL", name: "Vedanta Limited", flag: "blue" },
      { id: "b-tcs", kind: "symbol", symbol: "TCS", name: "Tata Consultancy Services", flag: "blue" },
      { id: "b-rel", kind: "symbol", symbol: "RELIANCE", name: "Reliance Industries", flag: "blue" },
      { id: "b-infy", kind: "symbol", symbol: "INFY", name: "Infosys Limited", flag: "blue" },
      { id: "b-tatam", kind: "symbol", symbol: "TATAMOTORS", name: "Tata Motors Limited", flag: "blue" },
    ],
  },
];


function formatNum(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  return v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatVol(v: number | null | undefined): string {
  if (!v || v <= 0) return "—";
  if (v >= 1e7) return `${(v / 1e7).toFixed(2)} Cr`;
  if (v >= 1e5) return `${(v / 1e5).toFixed(2)} L`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)} K`;
  return String(Math.round(v));
}

function avatarColor(sym: string): string {
  const colors = ["#2962ff", "#089981", "#f23645", "#a855f7", "#ea580c", "#0284c7", "#0d9488", "#be123c"];
  let h = 0;
  for (let i = 0; i < sym.length; i++) h = (h * 31 + sym.charCodeAt(i)) % colors.length;
  return colors[h];
}

export function TradingViewWatchlistSidebar({
  activeSymbol,
  activeSymbolName,
  activeLiveTick,
  activeDayBar,
  technicalSummary,
  onSelectSymbol,
  onClose,
  isMarketOpen,
}: SidebarProps) {
  const [lists, setLists] = useState<WatchlistCollection[]>(DEFAULT_WATCHLISTS);
  const [activeListId, setActiveListId] = useState<string>("wl-red");
  const [hydrated, setHydrated] = useState(false);

  const [quotes, setQuotes] = useState<Record<string, LiveQuoteSnapshot>>({});
  const [showListDropdown, setShowListDropdown] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showAddSearch, setShowAddSearch] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [newListMode, setNewListMode] = useState(false);
  const [newListName, setNewListName] = useState("");
  const [newListColor, setNewListColor] = useState<FlagColor>("blue");
  const [newSectionMode, setNewSectionMode] = useState(false);
  const [newSectionTitle, setNewSectionTitle] = useState("");
  const [renamingList, setRenamingList] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [colorFilter, setColorFilter] = useState<FlagColor | "all">("all");
  const [addFlagColor, setAddFlagColor] = useState<FlagColor>("red");
  const [flagMenuRowId, setFlagMenuRowId] = useState<string | null>(null);

  const activeList = useMemo(
    () => lists.find((l) => l.id === activeListId) || lists[0],
    [lists, activeListId]
  );

  // Sync default addFlagColor whenever user switches list or picks a color filter
  useEffect(() => {
    if (colorFilter !== "all") {
      setAddFlagColor(colorFilter);
    } else if (activeList?.color) {
      setAddFlagColor(activeList.color);
    }
  }, [colorFilter, activeList]);

  // Tap/click anywhere outside watchlist popovers closes them immediately
  useEffect(() => {
    if (!showListDropdown && !showMoreMenu && !showAddSearch && !flagMenuRowId) return;
    const onOutside = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const keep = target?.closest("[data-wl-keep]")?.getAttribute("data-wl-keep");
      if (keep !== "lists") setShowListDropdown(false);
      if (keep !== "more") setShowMoreMenu(false);
      if (keep !== "add") setShowAddSearch(false);
      if (keep !== "rowflag") setFlagMenuRowId(null);
    };
    window.addEventListener("pointerdown", onOutside, true);
    return () => window.removeEventListener("pointerdown", onOutside, true);
  }, [showListDropdown, showMoreMenu, showAddSearch, flagMenuRowId]);

  // Hydrate custom watchlists cleanly from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed?.lists) && parsed.lists.length > 0) {
          setLists(parsed.lists);
          if (parsed.activeListId) setActiveListId(parsed.activeListId);
        }
      }
    } catch {}
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ lists, activeListId }));
    } catch {}
  }, [hydrated, lists, activeListId]);

  const activeSymbolsCsv = useMemo(() => {
    if (!activeList) return "";
    const syms = activeList.items
      .filter((i) => i.kind === "symbol" && i.symbol)
      .map((i) => i.symbol!.toUpperCase());
    return Array.from(new Set(syms)).join(",");
  }, [activeList]);

  // Batch poll live prices for all symbols in active watchlist every 2.5s
  useEffect(() => {
    if (!hydrated || !activeSymbolsCsv) return;
    let cancelled = false;
    let inFlight = false;

    const fetchBatch = async () => {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const res = await fetch(
          `${getApiBase()}/api/stocks/live-quotes?symbols=${encodeURIComponent(activeSymbolsCsv)}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data?.quotes && typeof data.quotes === "object") {
          setQuotes((prev) => ({ ...prev, ...data.quotes }));
        }
      } catch {
      } finally {
        inFlight = false;
      }
    };

    const marketOpen = isMarketOpen ?? isNseMarketOpenNow();
    fetchBatch();
    if (!marketOpen) {
      return () => {
        cancelled = true;
      };
    }
    const id = setInterval(fetchBatch, 2500);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [hydrated, activeSymbolsCsv, isMarketOpen]);

  // Live stock search inside + Add Symbol popup
  useEffect(() => {
    if (!showAddSearch) return;
    const t = setTimeout(() => {
      apiFetch<{ results: any[] }>(`/api/stocks/search?q=${encodeURIComponent(addQuery.trim())}&include_live=true`)
        .then((d) => setSearchResults(d.results || []))
        .catch(() => setSearchResults([]));
    }, 160);
    return () => clearTimeout(t);
  }, [showAddSearch, addQuery]);

  const updateActiveItems = useCallback(
    (updater: (items: WatchlistRowItem[]) => WatchlistRowItem[]) => {
      setLists((prev) =>
        prev.map((l) => (l.id === activeList.id ? { ...l, items: updater(l.items) } : l))
      );
    },
    [activeList]
  );

  const addSymbolToWatchlist = useCallback(
    (symRaw: string, name?: string) => {
      const clean = (symRaw || "").trim().toUpperCase();
      if (!clean) return;
      const chosenFlag = addFlagColor;
      updateActiveItems((items) => {
        const existing = items.find((x) => x.kind === "symbol" && x.symbol === clean);
        if (existing) {
          return items.map((x) => (x.id === existing.id ? { ...x, flag: chosenFlag } : x));
        }
        return [
          ...items,
          {
            id: `sym-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            kind: "symbol",
            symbol: clean,
            name: name || clean,
            flag: chosenFlag,
          },
        ];
      });
      setAddQuery("");
      setShowAddSearch(false);
    },
    [updateActiveItems, addFlagColor]
  );

  const removeItem = (id: string) => {
    updateActiveItems((items) => items.filter((x) => x.id !== id));
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    updateActiveItems((items) => {
      const target = idx + dir;
      if (target < 0 || target >= items.length) return items;
      const copy = [...items];
      const [moved] = copy.splice(idx, 1);
      copy.splice(target, 0, moved);
      return copy;
    });
  };

  const setItemFlag = (id: string, nextFlag: FlagColor) => {
    updateActiveItems((items) => items.map((x) => (x.id === id ? { ...x, flag: nextFlag } : x)));
    setFlagMenuRowId(null);
  };

  const toggleSectionCollapse = (id: string) => {
    updateActiveItems((items) =>
      items.map((x) => (x.id === id ? { ...x, collapsed: !x.collapsed } : x))
    );
  };

  const createNewList = () => {
    const clean = newListName.trim();
    if (!clean) return;
    const newId = `wl-${Date.now()}`;
    setLists((prev) => [
      ...prev,
      {
        id: newId,
        name: clean,
        color: newListColor,
        items: [{ id: `s-${Date.now()}`, kind: "symbol", symbol: activeSymbol, name: activeSymbolName, flag: newListColor }],
      },
    ]);
    setActiveListId(newId);
    setColorFilter("all");
    setNewListName("");
    setNewListMode(false);
    setShowListDropdown(false);
  };

  const addSectionHeader = () => {
    const clean = newSectionTitle.trim().toUpperCase();
    if (!clean) return;
    updateActiveItems((items) => [
      ...items,
      { id: `sec-${Date.now()}`, kind: "section", title: clean, collapsed: false },
    ]);
    setNewSectionTitle("");
    setNewSectionMode(false);
  };

  const activeQuote = quotes[activeSymbol.toUpperCase()];
  const detailPrice = activeLiveTick?.price ?? activeQuote?.price ?? activeDayBar?.close ?? null;
  const detailChg = activeLiveTick?.change ?? activeQuote?.change ?? 0;
  const detailChgPct = activeLiveTick?.changePct ?? activeQuote?.change_pct ?? 0;
  const detailVol = activeLiveTick?.volume || activeQuote?.volume || activeDayBar?.volume || 0;
  const detailHigh = activeLiveTick?.high || activeQuote?.high || activeDayBar?.high || detailPrice || 0;
  const detailLow = activeLiveTick?.low || activeQuote?.low || activeDayBar?.low || detailPrice || 0;
  const detailOpen = activeLiveTick?.open || activeQuote?.open || activeDayBar?.open || detailPrice || 0;
  const detailPrevClose = activeQuote?.prev_close ?? (detailPrice !== null ? +(detailPrice - detailChg).toFixed(2) : null);
  const rangePct =
    detailPrice !== null && detailHigh > detailLow
      ? Math.max(2, Math.min(98, ((detailPrice - detailLow) / (detailHigh - detailLow)) * 100))
      : 50;
  const marketOpen = isNseMarketOpenNow();

  // Track which section is currently collapsed while mapping rows
  let insideCollapsedSection = false;

  return (
    <aside
      className="w-full md:w-80 shrink-0 border-l flex flex-col overflow-hidden text-xs select-none"
      style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
    >
      {/* 1. WATCHLIST HEADER BAR */}
      <div
        className="h-10 px-2.5 border-b flex items-center justify-between gap-1 shrink-0 relative"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="relative flex items-center min-w-0">
          {renamingList ? (
            <div className="flex items-center gap-1">
              <input
                autoFocus
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && renameDraft.trim()) {
                    setLists((prev) => prev.map((l) => (l.id === activeList.id ? { ...l, name: renameDraft.trim() } : l)));
                    setRenamingList(false);
                  } else if (e.key === "Escape") {
                    setRenamingList(false);
                  }
                }}
                className="w-28 px-1.5 py-0.5 rounded border bg-transparent text-xs focus:outline-none"
                style={{ borderColor: "var(--border-strong)" }}
              />
            </div>
          ) : (
            <button
              type="button"
              data-wl-keep="lists"
              onClick={() => { setShowListDropdown((o) => !o); setShowMoreMenu(false); setShowAddSearch(false); }}
              className="inline-flex items-center gap-1.5 px-1.5 py-1 rounded font-bold hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer truncate"
            >
              <Bookmark className="w-3.5 h-3.5 shrink-0" fill={FLAG_HEX[activeList.color]} stroke={FLAG_HEX[activeList.color]} />
              <span className="truncate">{activeList.name}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            data-wl-keep="add"
            onClick={() => { setShowAddSearch((o) => !o); setShowListDropdown(false); setShowMoreMenu(false); }}
            className="p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            title="Add Stock / Index to Watchlist"
          >
            <Plus className="w-4 h-4" />
          </button>
          <button
            type="button"
            data-wl-keep="more"
            onClick={() => { setShowMoreMenu((o) => !o); setShowListDropdown(false); setShowAddSearch(false); }}
            className="p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            title="Watchlist Options (Sections, Rename, Delete)"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer lg:hidden"
              title="Close Sidebar"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Watchlists Switcher / Creator Dropdown */}
        {showListDropdown && (
          <div
            data-wl-keep="lists"
            className="absolute top-10 left-2 z-50 w-64 rounded-xl border p-2 shadow-2xl space-y-1"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
          >
            <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              My Watchlists
            </div>
            {lists.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => { setActiveListId(l.id); setColorFilter("all"); setShowListDropdown(false); }}
                className="w-full px-2 py-1.5 rounded-lg flex items-center justify-between text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                style={l.id === activeList.id ? { background: "rgba(41,98,255,0.12)", color: "#2962ff" } : undefined}
              >
                <span className="flex items-center gap-2 font-semibold truncate">
                  <Bookmark className="w-3.5 h-3.5" fill={FLAG_HEX[l.color]} stroke={FLAG_HEX[l.color]} />
                  <span className="truncate">{l.name}</span>
                </span>
                <span className="text-[10px] font-mono-num opacity-70">
                  {l.items.filter((i) => i.kind === "symbol").length}
                </span>
              </button>
            ))}

            <div className="pt-1 border-t" style={{ borderColor: "var(--border-subtle)" }}>
              {newListMode ? (
                <div className="p-1.5 space-y-2">
                  <div className="flex items-center gap-1.5">
                    {(["red", "blue", "green", "amber", "purple"] as FlagColor[]).map((fc) => (
                      <button
                        key={fc}
                        type="button"
                        onClick={() => setNewListColor(fc)}
                        className="p-1 rounded cursor-pointer"
                        style={newListColor === fc ? { outline: "2px solid var(--text-primary)" } : undefined}
                        title={`List Color: ${fc}`}
                      >
                        <Bookmark className="w-3.5 h-3.5" fill={FLAG_HEX[fc]} stroke={FLAG_HEX[fc]} />
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <input
                      autoFocus
                      value={newListName}
                      onChange={(e) => setNewListName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") createNewList();
                        else if (e.key === "Escape") setNewListMode(false);
                      }}
                      placeholder="New list name..."
                      className="flex-1 px-2 py-1 rounded border bg-transparent text-xs focus:outline-none"
                      style={{ borderColor: "var(--border-strong)" }}
                    />
                    <button type="button" onClick={createNewList} className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold cursor-pointer">
                      Add
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setNewListMode(true)}
                  className="w-full px-2 py-1.5 rounded-lg flex items-center gap-2 font-semibold text-blue-500 hover:bg-blue-500/10 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Create New Watchlist</span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* More Options Dropdown (Add Section, Rename List, Delete List) */}
        {showMoreMenu && (
          <div
            data-wl-keep="more"
            className="absolute top-10 right-2 z-50 w-56 rounded-xl border p-1.5 shadow-2xl space-y-1"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
          >
            {newSectionMode ? (
              <div className="p-1.5 flex items-center gap-1">
                <input
                  autoFocus
                  value={newSectionTitle}
                  onChange={(e) => setNewSectionTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") addSectionHeader();
                    else if (e.key === "Escape") setNewSectionMode(false);
                  }}
                  placeholder="Section e.g. IT SECTOR"
                  className="flex-1 px-2 py-1 rounded border bg-transparent text-xs focus:outline-none"
                  style={{ borderColor: "var(--border-strong)" }}
                />
                <button type="button" onClick={addSectionHeader} className="px-2 py-1 rounded bg-blue-600 text-white font-bold cursor-pointer">
                  Add
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setNewSectionMode(true)}
                className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer font-medium"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Add Section Header</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setRenameDraft(activeList.name);
                setRenamingList(true);
                setShowMoreMenu(false);
              }}
              className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer font-medium"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>Rename Watchlist</span>
            </button>
            {lists.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  const next = lists.filter((l) => l.id !== activeList.id);
                  setLists(next);
                  setActiveListId(next[0].id);
                  setShowMoreMenu(false);
                }}
                className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-rose-500 hover:bg-rose-500/10 cursor-pointer font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Watchlist</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Add Symbol Search Box Popup with Flag Color Picker */}
      {showAddSearch && (
        <div
          data-wl-keep="add"
          className="p-2 border-b space-y-2 shrink-0"
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
        >
          <div className="flex items-center justify-between gap-2 text-[10.5px]">
            <span className="font-semibold" style={{ color: "var(--text-muted)" }}>Tag Color:</span>
            <div className="flex items-center gap-1">
              {FLAG_ORDER.map((fc) => (
                <button
                  key={fc}
                  type="button"
                  onClick={() => setAddFlagColor(fc)}
                  className="p-1 rounded cursor-pointer flex items-center justify-center"
                  style={
                    addFlagColor === fc
                      ? { background: "rgba(41,98,255,0.16)", outline: "1.5px solid #2962ff" }
                      : undefined
                  }
                  title={fc === "none" ? "No Flag" : `Flag ${fc}`}
                >
                  <Bookmark
                    className="w-3 h-3"
                    fill={FLAG_HEX[fc]}
                    stroke={fc === "none" ? "var(--text-muted)" : FLAG_HEX[fc]}
                  />
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 px-2 py-1 rounded border" style={{ borderColor: "var(--border-strong)", background: "var(--bg-surface)" }}>
            <Search className="w-3.5 h-3.5 opacity-60" />
            <input
              autoFocus
              value={addQuery}
              onChange={(e) => setAddQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && addQuery.trim()) {
                  const qClean = addQuery.trim().toUpperCase();
                  const exact = searchResults.find((r) => String(r.symbol || "").toUpperCase() === qClean);
                  const picked = exact || (searchResults.length > 0 ? searchResults[0] : null);
                  if (picked?.symbol) {
                    addSymbolToWatchlist(picked.symbol, picked.short_name || picked.symbol);
                  } else {
                    addSymbolToWatchlist(qClean, qClean);
                  }
                } else if (e.key === "Escape") {
                  setShowAddSearch(false);
                }
              }}
              placeholder="Add stock/index (TCS, HAL, VEDL)..."
              className="flex-1 bg-transparent text-xs focus:outline-none"
            />
            <button type="button" onClick={() => setShowAddSearch(false)} className="cursor-pointer opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {searchResults.length > 0 && (
            <div className="max-h-40 overflow-y-auto divide-y rounded border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-card)" }}>
              {searchResults.slice(0, 8).map((s) => (
                <button
                  key={s.symbol}
                  type="button"
                  onClick={() => addSymbolToWatchlist(s.symbol, s.short_name || s.symbol)}
                  className="w-full px-2 py-1.5 flex items-center justify-between text-left hover:bg-blue-500/10 cursor-pointer"
                >
                  <div className="min-w-0 truncate pr-2">
                    <span className="font-bold mr-1.5">{s.symbol}</span>
                    <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>{s.company_name}</span>
                  </div>
                  <Plus className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* COLOR FLAG FILTER BAR (Select any color to show only that color, or All to show all) */}
      <div
        className="px-2.5 py-1.5 border-b flex items-center justify-between gap-1 shrink-0"
        style={{ borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setColorFilter("all")}
            className="px-2 py-0.5 rounded-full text-[10.5px] font-bold cursor-pointer transition"
            style={
              colorFilter === "all"
                ? { background: "#2962ff", color: "#ffffff" }
                : { background: "var(--bg-elevated)", color: "var(--text-secondary)" }
            }
          >
            All ({activeList.items.filter((i) => i.kind === "symbol").length})
          </button>
          {(["red", "blue", "green", "amber", "purple"] as FlagColor[]).map((fc) => {
            const cnt = activeList.items.filter((i) => i.kind === "symbol" && (i.flag || "none") === fc).length;
            const active = colorFilter === fc;
            return (
              <button
                key={fc}
                type="button"
                onClick={() => setColorFilter((cur) => (cur === fc ? "all" : fc))}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10.5px] font-semibold cursor-pointer transition"
                style={
                  active
                    ? { background: `${FLAG_HEX[fc]}22`, color: FLAG_HEX[fc], outline: `1.5px solid ${FLAG_HEX[fc]}` }
                    : { background: "var(--bg-elevated)", color: "var(--text-muted)", opacity: cnt === 0 ? 0.5 : 1 }
                }
                title={active ? `Showing ${fc} only (click for All)` : `Show only ${fc} tagged (${cnt})`}
              >
                <Bookmark className="w-2.5 h-2.5" fill={FLAG_HEX[fc]} stroke={FLAG_HEX[fc]} />
                {cnt > 0 && <span className="font-mono-num">{cnt}</span>}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. WATCHLIST TABLE COLUMNS HEADER */}
      <div
        className="grid grid-cols-[minmax(0,1.25fr)_72px_56px_54px] px-2.5 py-1.5 border-b text-[11px] font-medium shrink-0"
        style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
      >
        <span>Symbol</span>
        <span className="text-right">Last</span>
        <span className="text-right">Chg</span>
        <span className="text-right">Chg%</span>
      </div>

      {/* 3. SCROLLABLE WATCHLIST ROWS */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y" style={{ borderColor: "transparent" }}>
        {activeList.items.map((item, idx) => {
          if (item.kind === "section") {
            insideCollapsedSection = Boolean(item.collapsed);
            if (colorFilter !== "all") {
              // Hide empty sections when filtering by color
              let hasMatchingChild = false;
              for (let j = idx + 1; j < activeList.items.length; j++) {
                const nxt = activeList.items[j];
                if (nxt.kind === "section") break;
                if ((nxt.flag || "none") === colorFilter) {
                  hasMatchingChild = true;
                  break;
                }
              }
              if (!hasMatchingChild) return null;
            }
            return (
              <div
                key={item.id}
                onClick={() => toggleSectionCollapse(item.id)}
                className="group px-2.5 py-1.5 flex items-center justify-between text-[10.5px] font-bold tracking-wider uppercase cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
                style={{ color: "var(--text-muted)" }}
              >
                <span className="flex items-center gap-1">
                  {item.collapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  <span>{item.title}</span>
                </span>
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); removeItem(item.id); }}
                  className="opacity-0 group-hover:opacity-75 hover:!opacity-100 hover:text-rose-500 cursor-pointer"
                  title="Remove Section"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            );
          }

          if (insideCollapsedSection || !item.symbol) return null;
          if (colorFilter !== "all" && (item.flag || "none") !== colorFilter) return null;

          const sym = item.symbol.toUpperCase();
          const isCur = sym === activeSymbol.toUpperCase();
          const q = quotes[sym];
          const p = isCur && activeLiveTick?.price ? activeLiveTick.price : q?.price;
          const chg = isCur && activeLiveTick ? activeLiveTick.change : q?.change;
          const chgPct = isCur && activeLiveTick ? activeLiveTick.changePct : q?.change_pct;
          const isUp = (chg ?? 0) >= 0;
          const colClass = p === null || p === undefined ? "" : isUp ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500";

          return (
            <div
              key={item.id}
              onClick={() => onSelectSymbol(sym, item.name || sym)}
              className="group relative grid grid-cols-[minmax(0,1.25fr)_72px_56px_54px] items-center px-2 py-1.5 cursor-pointer transition hover:bg-black/5 dark:hover:bg-white/5 font-mono-num text-[11.5px]"
              style={
                isCur
                  ? {
                      outline: "1.5px solid var(--text-primary)",
                      outlineOffset: "-1.5px",
                      background: "rgba(41,98,255,0.07)",
                    }
                  : undefined
              }
            >
              {/* Flag + Mini Logo + Symbol */}
              <div className="flex items-center gap-1.5 min-w-0 pr-1 font-sans relative">
                <button
                  type="button"
                  data-wl-keep="rowflag"
                  onClick={(e) => {
                    e.stopPropagation();
                    setFlagMenuRowId((cur) => (cur === item.id ? null : item.id));
                  }}
                  className="shrink-0 cursor-pointer opacity-85 hover:opacity-100"
                  title="Pick flag color"
                >
                  <Bookmark
                    className="w-3 h-3"
                    fill={FLAG_HEX[item.flag || "none"]}
                    stroke={item.flag && item.flag !== "none" ? FLAG_HEX[item.flag] : "var(--text-muted)"}
                  />
                </button>

                {flagMenuRowId === item.id && (
                  <div
                    data-wl-keep="rowflag"
                    onClick={(e) => e.stopPropagation()}
                    className="absolute left-0 top-5 z-50 rounded-lg border px-1.5 py-1 shadow-xl flex items-center gap-1"
                    style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
                  >
                    {FLAG_ORDER.map((fc) => (
                      <button
                        key={fc}
                        type="button"
                        onClick={() => setItemFlag(item.id, fc)}
                        className="p-0.5 rounded hover:scale-110 cursor-pointer transition"
                        title={fc === "none" ? "Clear Flag" : `Set ${fc}`}
                      >
                        <Bookmark
                          className="w-3 h-3"
                          fill={FLAG_HEX[fc]}
                          stroke={fc === "none" ? "var(--text-muted)" : FLAG_HEX[fc]}
                        />
                      </button>
                    ))}
                  </div>
                )}

                <CompanyLogo
                  symbol={sym}
                  initials={sym.slice(0, 2)}
                  size="xs"
                  className="!h-4.5 !w-4.5 !rounded-full !p-0.5 !text-[8px]"
                />
                <span className="font-bold text-[11.5px] truncate">{sym}</span>
              </div>

              <span className={`text-right font-semibold ${colClass}`}>{formatNum(p)}</span>
              <span className={`text-right ${colClass}`}>
                {chg !== undefined && chg !== null ? `${chg > 0 ? "+" : ""}${chg.toFixed(2)}` : "—"}
              </span>
              <span className={`text-right ${colClass}`}>
                {chgPct !== undefined && chgPct !== null ? `${chgPct > 0 ? "+" : ""}${chgPct.toFixed(2)}%` : "—"}
              </span>

              {/* Hover Row Quick Actions (Move Up/Down, Remove) */}
              <div
                onClick={(e) => e.stopPropagation()}
                className="hidden group-hover:flex items-center gap-0.5 absolute right-1 bg-[var(--bg-card)] border rounded px-1 py-0.5 shadow"
                style={{ borderColor: "var(--border-strong)" }}
              >
                <button type="button" onClick={() => moveItem(idx, -1)} className="p-0.5 hover:text-blue-500 cursor-pointer" title="Move Up">
                  <ArrowUp className="w-3 h-3" />
                </button>
                <button type="button" onClick={() => moveItem(idx, 1)} className="p-0.5 hover:text-blue-500 cursor-pointer" title="Move Down">
                  <ArrowDown className="w-3 h-3" />
                </button>
                <button type="button" onClick={() => removeItem(item.id)} className="p-0.5 hover:text-rose-500 cursor-pointer" title="Remove">
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* 4. LOWER INSTRUMENT DETAILS CARD (Matches TradingView Watchlist Bottom Details!) */}
      <div
        className="border-t p-3 space-y-2.5 shrink-0"
        style={{ borderColor: "var(--border-strong)", background: "var(--bg-surface)" }}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <CompanyLogo
                symbol={activeSymbol}
                name={activeSymbolName}
                initials={activeSymbol.slice(0, 2)}
                size="xs"
                className="!h-5 !w-5 !rounded-full !p-0.5 !text-[9px]"
              />
              <span className="font-bold text-sm truncate">{activeSymbol}</span>
            </div>
            <div className="text-[11px] truncate mt-0.5" style={{ color: "var(--text-muted)" }}>
              {activeSymbolName} · NSE/BSE
            </div>
          </div>
          {!activeSymbol.startsWith("^") && !["NIFTY50", "SENSEX", "BANKNIFTY", "CNXFIN", "INDIAVIX"].includes(activeSymbol) && (
            <Link
              href={`/stocks/${activeSymbol}`}
              className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-500 hover:underline shrink-0"
            >
              <span>Details</span>
              <ArrowUpRight className="w-3 h-3" />
            </Link>
          )}
        </div>

        {/* Big Quote Readout + Market Status */}
        <div>
          <div className="flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono-num tracking-tight">
              {formatNum(detailPrice)}
            </span>
            <span className="text-[11px] font-semibold" style={{ color: "var(--text-muted)" }}>
              {isGlobalNonIndianSymbol(activeSymbol) ? "USD" : "INR"}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 mt-0.5">
            <span className={`font-mono-num font-bold text-xs ${detailChg >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500"}`}>
              {detailChg >= 0 ? "+" : ""}{detailChg.toFixed(2)} ({detailChgPct >= 0 ? "+" : ""}{detailChgPct.toFixed(2)}%)
            </span>
            {(() => {
              const st = getSymbolMarketStatus(activeSymbol);
              return (
                <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold" style={{ color: st.isOpen ? "#089981" : "var(--text-muted)" }}>
                  <span className={`w-1.5 h-1.5 rounded-full ${st.isOpen ? "bg-emerald-500 animate-pulse" : "bg-slate-400"}`} />
                  <span>
                    {st.isOpen
                      ? st.label
                      : st.reason === "HOLIDAY"
                      ? `Closed · ${st.holidayName}`
                      : "Market closed"}
                  </span>
                </span>
              );
            })()}
          </div>
        </div>

        {/* Day's Range Progress Bar */}
        <div className="space-y-1">
          <div className="flex justify-between text-[10.5px] font-mono-num" style={{ color: "var(--text-muted)" }}>
            <span>L: {formatNum(detailLow)}</span>
            <span>Day&apos;s Range</span>
            <span>H: {formatNum(detailHigh)}</span>
          </div>
          <div className="h-1.5 rounded-full overflow-hidden relative" style={{ background: "var(--bg-elevated)" }}>
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${rangePct}%`,
                background: detailChg >= 0 ? "#089981" : "#f23645",
              }}
            />
          </div>
        </div>

        {/* Key Stats Grid */}
        <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono-num border-t" style={{ borderColor: "var(--border-subtle)" }}>
          <div>
            <div className="font-sans text-[10px]" style={{ color: "var(--text-muted)" }}>Open</div>
            <div className="font-semibold">{formatNum(detailOpen)}</div>
          </div>
          <div>
            <div className="font-sans text-[10px]" style={{ color: "var(--text-muted)" }}>Prev Close</div>
            <div className="font-semibold">{formatNum(detailPrevClose)}</div>
          </div>
          <div>
            <div className="font-sans text-[10px]" style={{ color: "var(--text-muted)" }}>Volume</div>
            <div className="font-semibold">{formatVol(detailVol)}</div>
          </div>
        </div>

        {/* Quick Technical Pill */}
        <div className="flex items-center justify-between text-[10.5px] pt-1 border-t" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
          <span>
            RSI14:{" "}
            <strong className={technicalSummary.rsi && technicalSummary.rsi >= 70 ? "text-rose-500" : technicalSummary.rsi && technicalSummary.rsi <= 30 ? "text-emerald-500" : "text-[var(--text-primary)]"}>
              {technicalSummary.rsi ?? "—"}
            </strong>
          </span>
          <span>
            Trend:{" "}
            <strong className={technicalSummary.macdBullish ? "text-emerald-500" : technicalSummary.macdBullish === false ? "text-rose-500" : "text-[var(--text-primary)]"}>
              {technicalSummary.macdBullish === null ? "—" : technicalSummary.macdBullish ? "Bullish" : "Bearish"}
            </strong>
          </span>
        </div>
      </div>
    </aside>
  );
}
