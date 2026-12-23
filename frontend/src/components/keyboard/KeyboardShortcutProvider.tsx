"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { commandRegistry } from "@/lib/keyboard/CommandRegistry";
import { keyboardShortcutManager } from "@/lib/keyboard/KeyboardShortcutManager";
import { formatShortcutForPlatform } from "@/lib/keyboard/shortcuts";
import { isTimeframeStartKey, parseTimeframeInput } from "@/lib/keyboard/timeframeParser";
import { CommandPalette } from "@/components/keyboard/CommandPalette";
import { SymbolSearchDialog } from "@/components/keyboard/SymbolSearchDialog";
import { TimeframeInput } from "@/components/keyboard/TimeframeInput";
import { ShortcutHelpDialog } from "@/components/keyboard/ShortcutHelpDialog";

interface ChartHandlers {
  onSelectSymbol?: (symbol: string, name?: string) => void;
  onSelectTimeframe?: (interval: string) => void;
  onOpenIndicators?: () => void;
}

interface KeyboardShortcutContextValue {
  openCommandPalette: () => void;
  openSymbolSearch: (initialQuery?: string) => void;
  openShortcutHelp: () => void;
  closeAllModals: () => void;
  registerChartHandlers: (handlers: ChartHandlers) => () => void;
  isAnyModalOpen: boolean;
}

const KeyboardShortcutContext = createContext<KeyboardShortcutContextValue | null>(null);

export function useKeyboardShortcuts(): KeyboardShortcutContextValue {
  const ctx = useContext(KeyboardShortcutContext);
  if (!ctx) {
    throw new Error("useKeyboardShortcuts must be used within KeyboardShortcutProvider");
  }
  return ctx;
}

export function KeyboardShortcutProvider({
  children,
  onGlobalSlash,
}: {
  children: React.ReactNode;
  onGlobalSlash?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const isChartPage = pathname?.startsWith("/charts") ?? false;

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [symbolOpen, setSymbolOpen] = useState(false);
  const [symbolInitQuery, setSymbolInitQuery] = useState("");
  const [helpOpen, setHelpOpen] = useState(false);
  const [tfOpen, setTfOpen] = useState(false);
  const [tfValue, setTfValue] = useState("");
  const [tfError, setTfError] = useState("");

  const chartHandlersRef = useRef<ChartHandlers>({});
  const onGlobalSlashRef = useRef(onGlobalSlash);
  onGlobalSlashRef.current = onGlobalSlash;

  const isAnyModalOpen = paletteOpen || symbolOpen || helpOpen || tfOpen;
  const modalOpenRef = useRef(isAnyModalOpen);
  modalOpenRef.current = isAnyModalOpen;

  const isChartPageRef = useRef(isChartPage);
  isChartPageRef.current = isChartPage;

  const closeAllModals = useCallback(() => {
    setPaletteOpen(false);
    setSymbolOpen(false);
    setSymbolInitQuery("");
    setHelpOpen(false);
    setTfOpen(false);
    setTfValue("");
    setTfError("");
  }, []);

  const openCommandPalette = useCallback(() => {
    setSymbolOpen(false);
    setHelpOpen(false);
    setTfOpen(false);
    setPaletteOpen(true);
  }, []);

  const openSymbolSearch = useCallback((initialQuery = "") => {
    setPaletteOpen(false);
    setHelpOpen(false);
    setTfOpen(false);
    setSymbolInitQuery(initialQuery);
    setSymbolOpen(true);
  }, []);

  const openShortcutHelp = useCallback(() => {
    setPaletteOpen(false);
    setSymbolOpen(false);
    setTfOpen(false);
    setHelpOpen(true);
  }, []);

  const registerChartHandlers = useCallback((handlers: ChartHandlers) => {
    chartHandlersRef.current = handlers;
    return () => {
      if (chartHandlersRef.current === handlers) {
        chartHandlersRef.current = {};
      }
    };
  }, []);

  const handleSelectSymbol = useCallback(
    (sym: string, name?: string) => {
      const clean = (sym || "").trim().toUpperCase();
      if (!clean) return;
      if (isChartPageRef.current && chartHandlersRef.current.onSelectSymbol) {
        chartHandlersRef.current.onSelectSymbol(clean, name);
      } else {
        router.push(`/charts?symbol=${encodeURIComponent(clean)}`);
      }
    },
    [router]
  );

  const submitTimeframe = useCallback(() => {
    const parsed = parseTimeframeInput(tfValue);
    if (!parsed.ok || !parsed.interval) {
      setTfError(parsed.error || "Unsupported interval");
      return;
    }
    setTfOpen(false);
    setTfValue("");
    setTfError("");
    chartHandlersRef.current.onSelectTimeframe?.(parsed.interval);
  }, [tfValue]);

  // Register global navigation commands
  useEffect(() => {
    return commandRegistry.registerMany([
      {
        id: "nav.market_overview",
        label: "Open Market Overview",
        description: "Go to home market overview dashboard",
        category: "Navigation",
        aliases: ["home", "dashboard", "market"],
        execute: () => router.push("/"),
      },
      {
        id: "nav.charts",
        label: "Open Charts Terminal",
        description: "Go to full TradingView-style charting terminal",
        category: "Navigation",
        aliases: ["supercharts", "chart", "terminal"],
        execute: () => router.push("/charts"),
      },
      {
        id: "nav.watchlist",
        label: "Open Watchlist",
        description: "View your saved stock watchlists",
        category: "Navigation",
        aliases: ["favorites", "stocks"],
        execute: () => router.push("/watchlist"),
      },
      {
        id: "nav.screener",
        label: "Open Screener",
        description: "Filter NSE/BSE stocks by fundamental metrics",
        category: "Navigation",
        aliases: ["filter", "scanner"],
        execute: () => router.push("/screener"),
      },
      {
        id: "nav.portfolio",
        label: "Open Portfolio",
        description: "View holdings and allocation",
        category: "Navigation",
        aliases: ["holdings", "positions"],
        execute: () => router.push("/portfolio"),
      },
      {
        id: "nav.ipo",
        label: "Open IPO Calendar",
        description: "Open Indian IPO Research & Analytics terminal",
        category: "Navigation",
        aliases: ["ipo", "ipo calendar", "mainboard", "sme"],
        execute: () => router.push("/ipo"),
      },
      {
        id: "nav.alerts",
        label: "Open News & Alerts",
        description: "Check latest market news and updates",
        category: "Navigation",
        aliases: ["alerts", "news"],
        execute: () => router.push("/news"),
      },
      {
        id: "nav.ai_research",
        label: "Open AI Research",
        description: "Run AI-assisted equity research analysis",
        category: "Navigation",
        aliases: ["ai", "assistant", "research"],
        execute: () => router.push("/ai-research"),
      },
      {
        id: "nav.settings",
        label: "Open Settings",
        description: "Configure application preferences & language",
        category: "Navigation",
        aliases: ["preferences", "config", "theme"],
        execute: () => router.push("/settings"),
      },
      {
        id: "global.help",
        label: "Keyboard Shortcuts Help",
        description: "Open searchable keyboard shortcuts reference window",
        category: "Chart",
        shortcut: formatShortcutForPlatform("global.help"),
        aliases: ["help", "shortcuts", "hotkeys", "keys"],
        execute: openShortcutHelp,
      },
      {
        id: "global.symbol_search",
        label: "Search Symbol",
        description: "Open quick symbol search dialog",
        category: "Symbols",
        shortcut: "Type A–Z",
        aliases: ["ticker", "stock", "switch symbol"],
        execute: () => openSymbolSearch(""),
      },
    ]);
  }, [router, openShortcutHelp, openSymbolSearch]);

  // Attach single global KeyboardShortcutManager once
  useEffect(() => {
    keyboardShortcutManager.setModalStateGetter(() => modalOpenRef.current);
    keyboardShortcutManager.attach();

    const unregPalette = keyboardShortcutManager.register({
      id: "global.command_palette",
      combo: "Mod+K",
      priority: 100,
      allowInInput: true,
      allowWhenModalOpen: true,
      handler: (e) => {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
        setSymbolOpen(false);
        setHelpOpen(false);
        setTfOpen(false);
        return true;
      },
    });

    const unregEsc = keyboardShortcutManager.register({
      id: "global.escape",
      combo: "Escape",
      priority: 95,
      allowInInput: true,
      allowWhenModalOpen: true,
      handler: () => {
        if (!modalOpenRef.current) return false;
        closeAllModals();
        return true;
      },
    });

    const unregHelp = keyboardShortcutManager.register({
      id: "global.help",
      combo: "Shift+/",
      priority: 80,
      handler: (e) => {
        e.preventDefault();
        openShortcutHelp();
        return true;
      },
    });

    const unregSlash = keyboardShortcutManager.register({
      id: "global.slash",
      combo: "/",
      priority: 75,
      handler: (e) => {
        e.preventDefault();
        if (isChartPageRef.current && chartHandlersRef.current.onOpenIndicators) {
          chartHandlersRef.current.onOpenIndicators();
        } else if (onGlobalSlashRef.current) {
          onGlobalSlashRef.current();
        } else {
          openCommandPalette();
        }
        return true;
      },
    });

    // Direct chart typing: digits or D/W/M open TimeframeInput; other letters open SymbolSearchDialog
    keyboardShortcutManager.setFallbackListener((e) => {
      if (!isChartPageRef.current) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key.length !== 1) return;

      const upper = e.key.toUpperCase();
      if (isTimeframeStartKey(e.key)) {
        e.preventDefault();
        setTfValue(upper);
        setTfError("");
        setTfOpen(true);
        return;
      }

      if (/^[A-Za-z]$/.test(e.key)) {
        e.preventDefault();
        openSymbolSearch(upper);
      }
    });

    return () => {
      unregPalette();
      unregEsc();
      unregHelp();
      unregSlash();
      keyboardShortcutManager.setFallbackListener(undefined);
      keyboardShortcutManager.detach();
    };
  }, [closeAllModals, openCommandPalette, openShortcutHelp, openSymbolSearch]);

  return (
    <KeyboardShortcutContext.Provider
      value={{
        openCommandPalette,
        openSymbolSearch,
        openShortcutHelp,
        closeAllModals,
        registerChartHandlers,
        isAnyModalOpen,
      }}
    >
      {children}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onSelectSymbol={handleSelectSymbol}
      />

      <SymbolSearchDialog
        open={symbolOpen}
        initialQuery={symbolInitQuery}
        onClose={() => {
          setSymbolOpen(false);
          setSymbolInitQuery("");
        }}
        onSelectSymbol={handleSelectSymbol}
      />

      <TimeframeInput
        open={tfOpen}
        value={tfValue}
        error={tfError}
        onChange={(v) => {
          setTfValue(v);
          if (tfError) setTfError("");
        }}
        onSubmit={submitTimeframe}
        onCancel={() => {
          setTfOpen(false);
          setTfValue("");
          setTfError("");
        }}
      />

      <ShortcutHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </KeyboardShortcutContext.Provider>
  );
}
