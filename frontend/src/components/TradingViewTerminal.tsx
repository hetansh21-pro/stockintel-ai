"use client";

import React, { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  PriceScaleMode,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import {
  Activity,
  ArrowUpRight,
  BarChart2,
  Briefcase,
  Camera,
  CandlestickChart,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Eraser,
  Eye,
  EyeOff,
  GripVertical,
  Keyboard,
  Layers,
  List,
  Lock,
  Magnet,
  Maximize2,
  Menu,
  Minimize2,
  Minus,
  Moon,
  MousePointer,
  Pause,
  PenTool,
  Pin,
  Play,
  Redo2,
  RotateCcw,
  Ruler,
  Save,
  Scissors,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  Slash,
  Square,
  Star,
  StepBack,
  StepForward,
  Sun,
  Trash2,
  TrendingDown,
  TrendingUp,
  Type,
  Undo2,
  Unlock,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatINR, getApiBase } from "@/lib/api";
import {
  OhlcvCandle,
  calcATR,
  calcBollingerBands,
  calcEMA,
  calcMACD,
  calcPivotLevels,
  calcRSI,
  calcSMA,
  calcSupertrend,
  calcVWAP,
  detectCandlePattern,
  toHeikinAshi,
} from "@/lib/technicalIndicators";
import {
  ChartDrawing,
  ChartStyle,
  DEFAULT_FAVORITE_TOOLS,
  DRAWING_TOOL_GROUPS,
  DrawTool,
  getToolLabel,
} from "@/lib/chartDrawingTypes";
import { ChartDrawingLayer } from "@/components/ChartDrawingLayer";
import { DirectChartTradingOverlay, ChartPendingOrder } from "@/components/charts/DirectChartTradingOverlay";
import { getNseMarketStatus, getSymbolMarketStatus, isCryptoSymbol, isGlobalNonIndianSymbol, isNseMarketOpenNow } from "@/lib/nseMarketStatus";
import { formatUSD, inrToUsd, usdToInr, useUsdInrRate } from "@/lib/fxRate";
import { LivePriceCountdownPrimitive } from "@/lib/LivePriceCountdownPrimitive";
import { TvToolIcon } from "@/components/TvToolIcons";
import { useDraggablePosition } from "@/lib/useDraggablePosition";
import { TradingViewWatchlistSidebar } from "@/components/TradingViewWatchlistSidebar";
import {
  ChartSettingsSheet,
  DrawingToolsSheet,
  IndicatorBottomSheet,
} from "@/components/charts/mobile/MobileChartSheets";
import { commandRegistry } from "@/lib/keyboard/CommandRegistry";
import { keyboardShortcutManager } from "@/lib/keyboard/KeyboardShortcutManager";
import { formatShortcutForPlatform } from "@/lib/keyboard/shortcuts";
import { useKeyboardShortcuts } from "@/components/keyboard/KeyboardShortcutProvider";

interface PaperTrade {
  id: string;
  symbol: string;
  interval: string;
  side: "LONG" | "SHORT";
  qty: number;
  entryPrice: number;
  entryDate: string;
  entryTime: Time;
  sl?: number;
  tp?: number;
  exitPrice?: number;
  exitDate?: string;
  exitTime?: Time;
  exitReason?: string;
  pnl?: number;
  returnPct?: number;
  status: "OPEN" | "CLOSED";
}

const QUICK_SYMBOLS = [
  { sym: "NIFTY50", label: "NIFTY 50" },
  { sym: "SENSEX", label: "SENSEX" },
  { sym: "BANKNIFTY", label: "BANKNIFTY" },
  { sym: "VEDL", label: "VEDL" },
  { sym: "TCS", label: "TCS" },
  { sym: "RELIANCE", label: "RELIANCE" },
  { sym: "HDFCBANK", label: "HDFCBANK" },
  { sym: "TATAMOTORS", label: "TATAMOTORS" },
  { sym: "ZOMATO", label: "ETERNAL" },
  { sym: "ADANIPOWER", label: "ADANIPOWER" },
];

const TIMEFRAMES: { id: string; label: string; range: string }[] = [
  { id: "1m", label: "1m", range: "7d" },
  { id: "5m", label: "5m", range: "1mo" },
  { id: "15m", label: "15m", range: "1mo" },
  { id: "1h", label: "1H", range: "6mo" },
  { id: "1d", label: "1D", range: "2y" },
  { id: "1wk", label: "1W", range: "max" },
  { id: "1mo", label: "1M", range: "max" },
];

const TIMEFRAME_GROUPS: { title: string; items: { id: string; label: string }[] }[] = [
  {
    title: "Minutes",
    items: [
      { id: "1m", label: "1m" },
      { id: "2m", label: "2m" },
      { id: "3m", label: "3m" },
      { id: "5m", label: "5m" },
      { id: "10m", label: "10m" },
      { id: "15m", label: "15m" },
      { id: "20m", label: "20m" },
      { id: "30m", label: "30m" },
      { id: "45m", label: "45m" },
    ],
  },
  {
    title: "Hours",
    items: [
      { id: "1h", label: "1H" },
      { id: "2h", label: "2H" },
      { id: "3h", label: "3H" },
      { id: "4h", label: "4H" },
    ],
  },
  {
    title: "Days, Weeks & Months",
    items: [
      { id: "1d", label: "1D" },
      { id: "2d", label: "2D" },
      { id: "3d", label: "3D" },
      { id: "1wk", label: "1W" },
      { id: "1mo", label: "1M" },
    ],
  },
];

function isValidTimeframe(tf: string): boolean {
  return /^\d+(m|h|d|wk|mo)$/i.test((tf || "").trim());
}

function snapIstBucketStart(marketTimeIstSec: number, tf: string): number {
  const m = (tf || "").trim().toLowerCase().match(/^(\d+)(m|h)$/);
  const bucketMin = m ? Number(m[1]) * (m[2] === "h" ? 60 : 1) : 1;
  const dayStart = Math.floor(marketTimeIstSec / 86400) * 86400;
  const minsInDay = Math.floor((marketTimeIstSec - dayStart) / 60);
  if (minsInDay >= 555) {
    const bIdx = Math.floor((minsInDay - 555) / bucketMin);
    return dayStart + (555 + bIdx * bucketMin) * 60;
  }
  const stepSec = bucketMin * 60;
  return Math.floor(marketTimeIstSec / stepSec) * stepSec;
}

function formatIstBucketDateStr(istSec: number): string {
  const d = new Date((istSec - 19800) * 1000);
  return d.toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 16);
}

function compareCandleTime(a: Time, b: Time): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a).localeCompare(String(b));
}

function ensureSortedUniqueCandles(bars: OhlcvCandle[]): OhlcvCandle[] {
  if (bars.length <= 1) return bars;
  let alreadyStrict = true;
  for (let i = 1; i < bars.length; i++) {
    if (compareCandleTime(bars[i - 1].time, bars[i].time) >= 0) {
      alreadyStrict = false;
      break;
    }
  }
  if (alreadyStrict) return bars;
  const byTime = new Map<string, OhlcvCandle>();
  for (const b of bars) {
    byTime.set(String(b.time), b);
  }
  return Array.from(byTime.values()).sort((x, y) => compareCandleTime(x.time, y.time));
}

function formatTimeframeLabel(tf: string): string {
  const clean = (tf || "1d").trim().toLowerCase();
  if (clean.endsWith("wk")) return clean.replace(/wk$/, "W");
  if (clean.endsWith("mo")) return clean.replace(/mo$/, "M");
  if (clean.endsWith("d")) return clean.replace(/d$/, "D");
  if (clean.endsWith("h")) return clean.replace(/h$/, "H");
  return clean;
}

function getTimeframeRange(tf: string): string {
  const clean = (tf || "1d").trim().toLowerCase();
  const preset = TIMEFRAMES.find((t) => t.id === clean);
  if (preset) return preset.range;
  const m = clean.match(/^(\d+)(m|h|d|wk|mo)$/);
  if (!m) return "2y";
  const qty = Number(m[1]);
  const unit = m[2];
  if (unit === "m") {
    if (qty === 1 || (qty % 5 !== 0 && (qty % 2 !== 0 || qty > 24))) return "7d";
    return qty >= 60 ? "6mo" : "1mo";
  }
  if (unit === "h") return "6mo";
  if (unit === "d") return qty === 1 ? "2y" : "5y";
  return "max";
}

const BOTTOM_RANGES: { label: string; barsBack: number; preferredTf?: string }[] = [
  { label: "1D", barsBack: 75, preferredTf: "5m" },
  { label: "5D", barsBack: 125, preferredTf: "15m" },
  { label: "1M", barsBack: 22 },
  { label: "3M", barsBack: 65 },
  { label: "6M", barsBack: 130 },
  { label: "YTD", barsBack: 200 },
  { label: "1Y", barsBack: 252 },
  { label: "5Y", barsBack: 260, preferredTf: "1wk" },
  { label: "ALL", barsBack: 99999 },
];

const REPLAY_SPEEDS = [
  { label: "0.5x", ms: 1400 },
  { label: "1x", ms: 800 },
  { label: "2x", ms: 400 },
  { label: "5x", ms: 160 },
  { label: "10x", ms: 80 },
  { label: "20x", ms: 40 },
];

const TRADES_STORAGE_KEY = "stockintel_replay_trades_v1";
const CASH_STORAGE_KEY = "stockintel_replay_cash_v1";
const CHART_STATE_KEY = "stockintel_chart_state_v1";
const CUSTOM_TFS_STORAGE_KEY = "stockintel_custom_tfs_v1";
const DRAWINGS_STORAGE_PREFIX = "stockintel_chart_drawings_v1";
const SAVED_ANALYSES_KEY = "stockintel_saved_analyses_v1";

interface SavedChartAnalysis {
  id: string;
  name: string;
  symbol: string;
  symbolName: string;
  interval: string;
  chartStyle: ChartStyle;
  indicators: {
    showEma9: boolean;
    showEma20: boolean;
    showSma50: boolean;
    showSma200: boolean;
    showBb: boolean;
    showVwap: boolean;
    showSupertrend: boolean;
    showPivots: boolean;
    showVolume: boolean;
    showRsi: boolean;
    showMacd: boolean;
  };
  drawings: ChartDrawing[];
  savedAt: string;
}

function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return localStorage.getItem("stockintel_token");
  } catch {
    return null;
  }
}

export function TradingViewTerminal({ initialSymbol = "" }: { initialSymbol?: string }) {
  const { theme, setTheme, token } = useApp();
  const [virtualAccounts, setVirtualAccounts] = useState<any[]>([]);
  const [activeVirtualAccId, setActiveVirtualAccId] = useState<number | null>(null);
  const [virtualPendingOrders, setVirtualPendingOrders] = useState<ChartPendingOrder[]>([]);
  const [virtualOpenPositions, setVirtualOpenPositions] = useState<any[]>([]);
  const [showTradeOverlays, setShowTradeOverlays] = useState<boolean>(true);
  const activeVirtualAcc = useMemo(
    () => virtualAccounts.find((a) => a.id === activeVirtualAccId) || null,
    [virtualAccounts, activeVirtualAccId]
  );
  const activeVirtualAccRef = useRef<any>(null);
  const tokenRef = useRef<string | null>(null);
  const replayActiveRef = useRef<boolean>(false);
  activeVirtualAccRef.current = activeVirtualAcc;
  tokenRef.current = token;
  const syncCloseToVirtualAccount = useCallback(
    (tr: PaperTrade, exitPrice: number, reason: string) => {
      const tk = tokenRef.current;
      const acc = activeVirtualAccRef.current;
      if (!tk || !acc) return;
      apiFetch<{ account?: any; closed_trade?: any }>(
        `/api/virtual-accounts/${acc.id}/orders`,
        {
          method: "POST",
          body: JSON.stringify({
            symbol: tr.symbol,
            exchange: "NSE",
            side: tr.side === "LONG" ? "SELL" : "BUY",
            order_type: "MARKET",
            quantity: tr.qty,
            price: exitPrice,
            is_replay: replayActiveRef.current,
          }),
        },
        tk
      )
        .then((res) => {
          if (res?.account) {
            setVirtualAccounts((prev) => prev.map((a) => (a.id === res.account.id ? res.account : a)));
            setPaperCash(Number(res.account.available_balance));
          }
          const ct = res?.closed_trade;
          if (ct && typeof ct.net_pnl === "number") {
            const netPnl = +ct.net_pnl.toFixed(2);
            const margin = tr.entryPrice * tr.qty;
            setTrades((prev) =>
              prev.map((x) =>
                x.id === tr.id
                  ? {
                      ...x,
                      pnl: netPnl,
                      returnPct: margin > 0 ? +((netPnl / margin) * 100).toFixed(2) : 0,
                    }
                  : x
              )
            );
            setPracticeMsg(
              `${reason} · Closed in "${res?.account?.name || acc.name}" @ ${formatINR(exitPrice)} (Net ${netPnl >= 0 ? "+" : ""}${formatINR(netPnl)}, Charges ${formatINR(ct.total_charges ?? 0)})`
            );
          }
        })
        .catch((e: any) => {
          setPracticeMsg(e?.message || `Failed to sync close to ${acc.name}`);
        });
    },
    []
  );
  const isDark = theme === "dark";

  const [hydrated, setHydrated] = useState(false);
  const [symbol, setSymbol] = useState(initialSymbol ? initialSymbol.toUpperCase() : "VEDL");
  const [symbolName, setSymbolName] = useState(initialSymbol ? initialSymbol.toUpperCase() : "VEDL");
  const [interval, setIntervalKey] = useState("1d");
  const [chartStyle, setChartStyle] = useState<ChartStyle>("candles");
  const [allCandles, setAllCandles] = useState<OhlcvCandle[]>([]);
  const [dataSource, setDataSource] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Popovers & Drawers
  const [symbolSearchOpen, setSymbolSearchOpen] = useState(false);
  const [symbolQuery, setSymbolQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showTfMenu, setShowTfMenu] = useState(false);
  const [customTfNum, setCustomTfNum] = useState("10");
  const [customTfUnit, setCustomTfUnit] = useState<"m" | "h" | "d" | "wk" | "mo">("m");
  const [customTfs, setCustomTfs] = useState<string[]>([]);
  const [showIndMenu, setShowIndMenu] = useState(false);
  const [showStyleMenu, setShowStyleMenu] = useState(false);
  const [showSaveMenu, setShowSaveMenu] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [savedAnalyses, setSavedAnalyses] = useState<SavedChartAnalysis[]>([]);
  const [analysisNameDraft, setAnalysisNameDraft] = useState("");
  const [rightPanel, setRightPanel] = useState<"watchlist" | "trade" | null>(null);
  const tradeDrawerOpen = rightPanel === "trade";
  const setTradeDrawerOpen = useCallback((val: boolean | ((prev: boolean) => boolean)) => {
    setRightPanel((cur) => {
      const nextBool = typeof val === "function" ? val(cur === "trade") : val;
      return nextBool ? "trade" : cur === "trade" ? null : cur;
    });
  }, []);
  const [showObjectTree, setShowObjectTree] = useState(false);
  const [mobileDrawOpen, setMobileDrawOpen] = useState(false);
  const [mobileSheet, setMobileSheet] = useState<"indicators" | "drawings" | "settings" | null>(null);
  const [openToolGroup, setOpenToolGroup] = useState<string | null>(null);
  const [flyoutTop, setFlyoutTop] = useState<number>(8);
  const [favoriteTools, setFavoriteTools] = useState<Exclude<DrawTool, "cursor">[]>(DEFAULT_FAVORITE_TOOLS);
  const [groupActiveTool, setGroupActiveTool] = useState<Record<string, DrawTool>>({
    lines_channels: "trendline",
    fib_gann: "fib",
    forecasting: "long_pos",
    shapes_brushes: "rect",
    annotations: "text",
  });

  // Indicators
  const [showEma9, setShowEma9] = useState(false);
  const [showEma20, setShowEma20] = useState(true);
  const [showSma50, setShowSma50] = useState(false);
  const [showSma200, setShowSma200] = useState(false);
  const [showBb, setShowBb] = useState(false);
  const [showVwap, setShowVwap] = useState(false);
  const [showSupertrend, setShowSupertrend] = useState(false);
  const [showPivots, setShowPivots] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showRsi, setShowRsi] = useState(false);
  const [showMacd, setShowMacd] = useState(false);

  // Interactive Drawing System + History
  const [drawTool, setDrawTool] = useState<DrawTool>("cursor");
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [undoStack, setUndoStack] = useState<ChartDrawing[][]>([]);
  const [redoStack, setRedoStack] = useState<ChartDrawing[][]>([]);
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [hideDrawings, setHideDrawings] = useState(false);
  const [lockAllDrawings, setLockAllDrawings] = useState(false);
  const [magnetEnabled, setMagnetEnabled] = useState(false);
  const [stayInDrawMode, setStayInDrawMode] = useState(false);

  // Bar Replay
  const [replayActive, setReplayActive] = useState(false);
  replayActiveRef.current = replayActive;
  const [selectingCut, setSelectingCut] = useState(false);
  const [replayStartIdx, setReplayStartIdx] = useState(0);
  const [replayIdx, setReplayIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(800);

  // Paper Trading Practice
  const [paperCash, setPaperCash] = useState<number>(100000);
  const [qtyInput, setQtyInput] = useState<string>("10");
  const [slInput, setSlInput] = useState<string>("");
  const [tpInput, setTpInput] = useState<string>("");
  const [trades, setTrades] = useState<PaperTrade[]>([]);
  const [practiceMsg, setPracticeMsg] = useState("");

  // Live Crosshair Readout, Live Streaming & Clock
  const [hoverBar, setHoverBar] = useState<OhlcvCandle | null>(null);
  const [clockStr, setClockStr] = useState("");
  const [candleCountdown, setCandleCountdown] = useState("");
  const [chartEpoch, setChartEpoch] = useState(0);
  const [priceScaleMode, setPriceScaleMode] = useState<PriceScaleMode>(PriceScaleMode.Normal);
  const [showGoToDate, setShowGoToDate] = useState(false);
  const [goToDateDraft, setGoToDateDraft] = useState("");
  const [isMarketOpen, setIsMarketOpen] = useState<boolean>(false);
  const usdInrRate = useUsdInrRate();
  const isUsdMarket = isGlobalNonIndianSymbol(symbol);
  // Convert any USD-quoted trade amount (Crypto/Global Stocks) into INR for Virtual Capital & P&L ledger
  const toAccountInr = useCallback(
    (amount: number, sym: string = symbol) =>
      isGlobalNonIndianSymbol(sym) ? +(amount * usdInrRate).toFixed(2) : amount,
    [symbol, usdInrRate]
  );
  useEffect(() => {
    setIsMarketOpen(getSymbolMarketStatus(symbol).isOpen);
  }, [symbol]);
  const [liveFeedOn, setLiveFeedOn] = useState(true);
  const { openCommandPalette, openShortcutHelp, registerChartHandlers } = useKeyboardShortcuts();
  const [liveTick, setLiveTick] = useState<{
    price: number;
    open: number;
    high: number;
    low: number;
    volume: number;
    change: number;
    changePct: number;
    flash: "up" | "down" | null;
  } | null>(null);
  const shouldFitRef = useRef<boolean>(false);
  const savedRangeRef = useRef<any>(null);
  const dataKeyRef = useRef<string>("");

  // Chart & Series Refs
  const rootRef = useRef<HTMLDivElement | null>(null);
  const chartStageRef = useRef<HTMLDivElement | null>(null);
  const chartContainerRef = useRef<HTMLDivElement | null>(null);

  // Draggable positions for floating toolbars & popovers
  const favBarDrag = useDraggablePosition(null, "stockintel_fav_pos_v1", chartStageRef);
  const replayDockDrag = useDraggablePosition(null, "stockintel_replay_pos_v1", chartStageRef);
  const tfMenuDrag = useDraggablePosition(null, undefined, rootRef);
  const styleMenuDrag = useDraggablePosition(null, undefined, rootRef);
  const indMenuDrag = useDraggablePosition(null, undefined, rootRef);
  const saveMenuDrag = useDraggablePosition(null, undefined, rootRef);
  const chartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<ISeriesApi<SeriesType, Time> | null>(null);
  const markersApiRef = useRef<ISeriesMarkersPluginApi<Time> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<"Histogram", Time> | null>(null);
  const ema9Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const ema20Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const sma50Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const sma200Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const bbUpperRef = useRef<ISeriesApi<"Line", Time> | null>(null);
  const bbLowerRef = useRef<ISeriesApi<"Line", Time> | null>(null);
  const vwapRef = useRef<ISeriesApi<"Line", Time> | null>(null);
  const supertrendRef = useRef<ISeriesApi<"Line", Time> | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<"Line", Time> | null>(null);
  const rsi70Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const rsi30Ref = useRef<ISeriesApi<"Line", Time> | null>(null);
  const macdLineRef = useRef<ISeriesApi<"Line", Time> | null>(null);
  const macdSigRef = useRef<ISeriesApi<"Line", Time> | null>(null);
  const macdHistRef = useRef<ISeriesApi<"Histogram", Time> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const livePriceBadgeRef = useRef<LivePriceCountdownPrimitive | null>(null);
  const syncListenersRef = useRef<Set<() => void>>(new Set());

  const selectingCutRef = useRef(selectingCut);
  const showVolumeRef = useRef(showVolume);
  const allCandlesRef = useRef(allCandles);
  const displayCandlesRef = useRef<OhlcvCandle[]>([]);
  const liveWorkingBarRef = useRef<OhlcvCandle | null>(null);
  const liveWorkingKeyRef = useRef<string>("");
  const preservedReplayRangeRef = useRef<{ from: number; to: number } | null>(null);
  selectingCutRef.current = selectingCut;
  showVolumeRef.current = showVolume;
  allCandlesRef.current = allCandles;

  const subscribeSync = useCallback((cb: () => void) => {
    syncListenersRef.current.add(cb);
    return () => {
      syncListenersRef.current.delete(cb);
    };
  }, []);

  const notifyOverlaySync = useCallback(() => {
    syncListenersRef.current.forEach((cb) => cb());
  }, []);

  const selectChartSymbol = useCallback((nextSymRaw: string, nextLabel?: string) => {
    const cleanSym = (nextSymRaw || "").trim().toUpperCase();
    if (!cleanSym) return;
    setSymbolSearchOpen(false);
    setSymbolQuery("");
    setShowTfMenu(false);
    setShowIndMenu(false);
    setShowStyleMenu(false);
    setSymbol(cleanSym);
    setSymbolName((nextLabel || cleanSym).trim());
  }, []);

  const selectTimeframe = useCallback((tfRaw: string) => {
    const clean = (tfRaw || "").trim().toLowerCase();
    if (!isValidTimeframe(clean)) return;
    setIntervalKey(clean);
    setShowTfMenu(false);
  }, []);

  const applyCustomTimeframe = useCallback(() => {
    const n = Math.max(1, Math.min(240, Math.floor(Number(customTfNum) || 0)));
    if (!n) return;
    const tf = `${n}${customTfUnit}`.toLowerCase();
    if (!isValidTimeframe(tf)) return;
    const isBuiltIn = TIMEFRAME_GROUPS.some((g) => g.items.some((i) => i.id === tf));
    if (!isBuiltIn) {
      setCustomTfs((prev) => {
        const next = [tf, ...prev.filter((x) => x !== tf)].slice(0, 8);
        try {
          localStorage.setItem(CUSTOM_TFS_STORAGE_KEY, JSON.stringify(next));
        } catch {}
        return next;
      });
    }
    setIntervalKey(tf);
    setShowTfMenu(false);
  }, [customTfNum, customTfUnit]);

  useEffect(() => {
    let saved: any = null;
    try {
      const raw = localStorage.getItem(CHART_STATE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch {}
    try {
      const rawCustom = localStorage.getItem(CUSTOM_TFS_STORAGE_KEY);
      if (rawCustom) {
        const parsed = JSON.parse(rawCustom);
        if (Array.isArray(parsed)) {
          setCustomTfs(parsed.filter((t) => typeof t === "string" && isValidTimeframe(t)));
        }
      }
    } catch {}

    const urlSym = (initialSymbol || "").trim().toUpperCase();
    const nextSym = urlSym || (saved?.symbol ? String(saved.symbol).toUpperCase() : "VEDL");
    const nextName =
      urlSym && saved?.symbol === urlSym
        ? saved?.symbolName || urlSym
        : urlSym || saved?.symbolName || nextSym;

    setSymbol(nextSym);
    setSymbolName(nextName);
    if (saved?.interval && isValidTimeframe(saved.interval)) {
      setIntervalKey(String(saved.interval).toLowerCase());
    }
    if (
      saved?.chartStyle &&
      ["candles", "hollow_candles", "heikin_ashi", "bars", "line", "area", "baseline"].includes(saved.chartStyle)
    ) {
      setChartStyle(saved.chartStyle);
    }
    if (saved?.indicators && typeof saved.indicators === "object") {
      const ind = saved.indicators;
      if (typeof ind.showEma9 === "boolean") setShowEma9(ind.showEma9);
      if (typeof ind.showEma20 === "boolean") setShowEma20(ind.showEma20);
      if (typeof ind.showSma50 === "boolean") setShowSma50(ind.showSma50);
      if (typeof ind.showSma200 === "boolean") setShowSma200(ind.showSma200);
      if (typeof ind.showBb === "boolean") setShowBb(ind.showBb);
      if (typeof ind.showVwap === "boolean") setShowVwap(ind.showVwap);
      if (typeof ind.showSupertrend === "boolean") setShowSupertrend(ind.showSupertrend);
      if (typeof ind.showPivots === "boolean") setShowPivots(ind.showPivots);
      if (typeof ind.showVolume === "boolean") setShowVolume(ind.showVolume);
      if (typeof ind.showRsi === "boolean") setShowRsi(ind.showRsi);
      if (typeof ind.showMacd === "boolean") setShowMacd(ind.showMacd);
    }
    if (saved?.toolPrefs && typeof saved.toolPrefs === "object") {
      const tp = saved.toolPrefs;
      if (typeof tp.hideDrawings === "boolean") setHideDrawings(tp.hideDrawings);
      if (typeof tp.lockAllDrawings === "boolean") setLockAllDrawings(tp.lockAllDrawings);
      if (typeof tp.magnetEnabled === "boolean") setMagnetEnabled(tp.magnetEnabled);
      if (typeof tp.stayInDrawMode === "boolean") setStayInDrawMode(tp.stayInDrawMode);
    }
    try {
      const rawLayouts = localStorage.getItem(SAVED_ANALYSES_KEY);
      if (rawLayouts) {
        const parsedLayouts = JSON.parse(rawLayouts);
        if (Array.isArray(parsedLayouts)) setSavedAnalyses(parsedLayouts);
      }
    } catch {}
    setHydrated(true);
  }, [initialSymbol]);

  const commitDrawings = useCallback((updater: (prev: ChartDrawing[]) => ChartDrawing[]) => {
    setDrawings((prev) => {
      const next = updater(prev);
      setUndoStack((u) => [...u.slice(-39), prev]);
      setRedoStack([]);
      return next;
    });
  }, []);

  const handleAddDrawing = useCallback(
    (d: ChartDrawing) => commitDrawings((prev) => [...prev, d]),
    [commitDrawings]
  );

  const handleUpdateDrawing = useCallback(
    (d: ChartDrawing) => commitDrawings((prev) => prev.map((x) => (x.id === d.id ? d : x))),
    [commitDrawings]
  );

  const handleDeleteDrawing = useCallback(
    (id: string) => {
      commitDrawings((prev) => prev.filter((x) => x.id !== id));
      setSelectedDrawingId((cur) => (cur === id ? null : cur));
    },
    [commitDrawings]
  );

  const handleDuplicateDrawing = useCallback(
    (id: string) => {
      commitDrawings((prev) => {
        const src = prev.find((x) => x.id === id);
        if (!src) return prev;
        const shiftP = (p: { logical: number; price: number }) => ({
          logical: +(p.logical + 3).toFixed(2),
          price: +(p.price * 1.004).toFixed(2),
        });
        const copy: ChartDrawing = {
          ...JSON.parse(JSON.stringify(src)),
          id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          p1: shiftP(src.p1),
          p2: src.p2 ? shiftP(src.p2) : undefined,
          p3: src.p3 ? shiftP(src.p3) : undefined,
          points: src.points ? src.points.map(shiftP) : undefined,
        };
        setSelectedDrawingId(copy.id);
        return [...prev, copy];
      });
    },
    [commitDrawings]
  );

  const undoDrawings = useCallback(() => {
    setUndoStack((u) => {
      if (u.length === 0) return u;
      const previous = u[u.length - 1];
      setDrawings((cur) => {
        setRedoStack((r) => [...r.slice(-39), cur]);
        return previous;
      });
      return u.slice(0, -1);
    });
  }, []);

  const redoDrawings = useCallback(() => {
    setRedoStack((r) => {
      if (r.length === 0) return r;
      const nextState = r[r.length - 1];
      setDrawings((cur) => {
        setUndoStack((u) => [...u.slice(-39), cur]);
        return nextState;
      });
      return r.slice(0, -1);
    });
  }, []);

  const takeChartScreenshot = useCallback(() => {
    const chart = chartRef.current;
    if (!chart) return;
    try {
      const canvas = chart.takeScreenshot();
      const link = document.createElement("a");
      link.download = `${symbol}-${interval}-${new Date().toISOString().slice(0, 10)}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch {}
  }, [symbol, interval]);

  const toggleFavoriteTool = useCallback((toolId: Exclude<DrawTool, "cursor">) => {
    setFavoriteTools((prev) => {
      const next = prev.includes(toolId)
        ? prev.filter((t) => t !== toolId)
        : [...prev, toolId].slice(0, 10);
      try {
        localStorage.setItem("stockintel_fav_tools_v1", JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const zoomChart = useCallback((factor: number) => {
    const ts = chartRef.current?.timeScale();
    if (!ts) return;
    try {
      const range = ts.getVisibleLogicalRange();
      if (!range) return;
      const span = range.to - range.from;
      const newSpan = Math.max(10, Math.min(800, span * factor));
      const nextFrom = range.to - newSpan;
      ts.setVisibleLogicalRange({ from: nextFrom, to: range.to });
    } catch {}
  }, []);

  useEffect(() => {
    try {
      const rawFav = localStorage.getItem("stockintel_fav_tools_v1");
      if (rawFav) {
        const parsed = JSON.parse(rawFav);
        if (Array.isArray(parsed)) setFavoriteTools(parsed);
      }
      const savedRp = localStorage.getItem("stockintel_right_panel_v1");
      if (savedRp === "watchlist" || savedRp === "trade" || savedRp === "closed") {
        setRightPanel(savedRp === "closed" ? null : savedRp);
      } else if (typeof window !== "undefined" && window.innerWidth >= 1024) {
        setRightPanel("watchlist");
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("stockintel_right_panel_v1", rightPanel === null ? "closed" : rightPanel);
    } catch {}
  }, [rightPanel]);

  const saveCurrentAnalysis = useCallback(
    (customName?: string) => {
      const snapshotIndicators = {
        showEma9,
        showEma20,
        showSma50,
        showSma200,
        showBb,
        showVwap,
        showSupertrend,
        showPivots,
        showVolume,
        showRsi,
        showMacd,
      };
      const snapshotPrefs = {
        hideDrawings,
        lockAllDrawings,
        magnetEnabled,
        stayInDrawMode,
      };
      try {
        localStorage.setItem(
          CHART_STATE_KEY,
          JSON.stringify({
            symbol,
            symbolName,
            interval,
            chartStyle,
            indicators: snapshotIndicators,
            toolPrefs: snapshotPrefs,
          })
        );
        localStorage.setItem(`${DRAWINGS_STORAGE_PREFIX}:all:${symbol}`, JSON.stringify(drawings));
      } catch {}

      const token = getAuthToken();
      if (token) {
        fetch(`${getApiBase()}/api/charts/drawings`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ symbol, timeframe: "all", drawings }),
        }).catch(() => {});
      }

      if (customName && customName.trim()) {
        const entry: SavedChartAnalysis = {
          id: `an-${Date.now()}`,
          name: customName.trim(),
          symbol,
          symbolName,
          interval,
          chartStyle,
          indicators: snapshotIndicators,
          drawings: JSON.parse(JSON.stringify(drawings)),
          savedAt: new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", hour12: true }),
        };
        setSavedAnalyses((prev) => {
          const next = [entry, ...prev.filter((x) => x.name !== entry.name)].slice(0, 20);
          try {
            localStorage.setItem(SAVED_ANALYSES_KEY, JSON.stringify(next));
          } catch {}
          return next;
        });
        setAnalysisNameDraft("");
      }

      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 2000);
    },
    [
      symbol,
      symbolName,
      interval,
      chartStyle,
      drawings,
      showEma9,
      showEma20,
      showSma50,
      showSma200,
      showBb,
      showVwap,
      showSupertrend,
      showPivots,
      showVolume,
      showRsi,
      showMacd,
      hideDrawings,
      lockAllDrawings,
      magnetEnabled,
      stayInDrawMode,
    ]
  );

  const loadSavedAnalysis = useCallback((entry: SavedChartAnalysis) => {
    setSymbol(entry.symbol);
    setSymbolName(entry.symbolName || entry.symbol);
    setIntervalKey(entry.interval);
    setChartStyle(entry.chartStyle);
    const ind = entry.indicators;
    setShowEma9(ind.showEma9);
    setShowEma20(ind.showEma20);
    setShowSma50(ind.showSma50);
    setShowSma200(ind.showSma200);
    setShowBb(ind.showBb);
    setShowVwap(ind.showVwap);
    setShowSupertrend(ind.showSupertrend);
    setShowPivots(ind.showPivots);
    setShowVolume(ind.showVolume);
    setShowRsi(ind.showRsi);
    setShowMacd(ind.showMacd);
    try {
      localStorage.setItem(
        `${DRAWINGS_STORAGE_PREFIX}:all:${entry.symbol}`,
        JSON.stringify(entry.drawings || [])
      );
    } catch {}
    setDrawings(entry.drawings || []);
    setShowSaveMenu(false);
  }, []);

  const deleteSavedAnalysis = useCallback((id: string) => {
    setSavedAnalyses((prev) => {
      const next = prev.filter((x) => x.id !== id);
      try {
        localStorage.setItem(SAVED_ANALYSES_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const resetChartView = useCallback(() => {
    setPriceScaleMode(PriceScaleMode.Normal);
    try {
      const ch = chartRef.current;
      if (!ch) return;
      ch.priceScale("right").applyOptions({ autoScale: true, mode: PriceScaleMode.Normal });
      ch.timeScale().fitContent();
      notifyOverlaySync();
    } catch {}
  }, [notifyOverlaySync]);

  const toggleLogScale = useCallback(() => {
    setPriceScaleMode((prev) =>
      prev === PriceScaleMode.Logarithmic ? PriceScaleMode.Normal : PriceScaleMode.Logarithmic
    );
  }, []);

  const togglePercentScale = useCallback(() => {
    setPriceScaleMode((prev) =>
      prev === PriceScaleMode.Percentage ? PriceScaleMode.Normal : PriceScaleMode.Percentage
    );
  }, []);

  const jumpToDate = useCallback(
    (dateStr: string) => {
      const clean = dateStr.trim();
      if (!clean) return;
      const bars = allCandlesRef.current;
      if (bars.length === 0) return;
      const idx = bars.findIndex((b) => String(b.date || "").slice(0, 10) >= clean);
      const targetIdx = idx >= 0 ? idx : bars.length - 1;
      try {
        chartRef.current?.timeScale().setVisibleLogicalRange({
          from: Math.max(0, targetIdx - 40),
          to: Math.min(bars.length - 1 + 10, targetIdx + 40),
        });
        notifyOverlaySync();
      } catch {}
      setShowGoToDate(false);
    },
    [notifyOverlaySync]
  );

  // Sync right price scale mode (Normal / Log / Percentage) in-place without rebuilding chart
  useEffect(() => {
    try {
      chartRef.current?.priceScale("right").applyOptions({ mode: priceScaleMode });
    } catch {}
  }, [priceScaleMode, chartEpoch]);

  // Register live chart handlers with global KeyboardShortcutProvider (symbol/timeframe/indicator search)
  useEffect(() => {
    return registerChartHandlers({
      onSelectSymbol: (sym, name) => selectChartSymbol(sym, name),
      onSelectTimeframe: (tf) => selectTimeframe(tf),
      onOpenIndicators: () => {
        setShowIndMenu(true);
        setShowTfMenu(false);
        setShowStyleMenu(false);
        setShowSaveMenu(false);
        setSymbolSearchOpen(false);
      },
    });
  }, [registerChartHandlers, selectChartSymbol, selectTimeframe]);

  // Register chart, indicator, drawing, and layout commands in the central CommandRegistry
  useEffect(() => {
    return commandRegistry.registerMany([
      {
        id: "chart.tf.1m",
        label: "Timeframe: 1 minute",
        category: "Chart",
        shortcut: "1",
        aliases: ["1m", "1 min"],
        execute: () => selectTimeframe("1m"),
      },
      {
        id: "chart.tf.5m",
        label: "Timeframe: 5 minutes",
        category: "Chart",
        shortcut: "5",
        aliases: ["5m", "5 min"],
        execute: () => selectTimeframe("5m"),
      },
      {
        id: "chart.tf.15m",
        label: "Timeframe: 15 minutes",
        category: "Chart",
        shortcut: "15",
        aliases: ["15m", "15 min"],
        execute: () => selectTimeframe("15m"),
      },
      {
        id: "chart.tf.1h",
        label: "Timeframe: 1 hour",
        category: "Chart",
        shortcut: "60",
        aliases: ["1h", "60m", "hour"],
        execute: () => selectTimeframe("1h"),
      },
      {
        id: "chart.tf.1d",
        label: "Timeframe: 1 day",
        category: "Chart",
        shortcut: "D",
        aliases: ["1d", "daily"],
        execute: () => selectTimeframe("1d"),
      },
      {
        id: "chart.tf.1wk",
        label: "Timeframe: 1 week",
        category: "Chart",
        shortcut: "W",
        aliases: ["1w", "1wk", "weekly"],
        execute: () => selectTimeframe("1wk"),
      },
      {
        id: "chart.tf.1mo",
        label: "Timeframe: 1 month",
        category: "Chart",
        shortcut: "M",
        aliases: ["1mo", "monthly"],
        execute: () => selectTimeframe("1mo"),
      },
      {
        id: "chart.style.candles",
        label: "Chart Type: Candlesticks",
        category: "Chart",
        aliases: ["candles", "ohlc"],
        execute: () => setChartStyle("candles"),
      },
      {
        id: "chart.style.heikin_ashi",
        label: "Chart Type: Heikin Ashi",
        category: "Chart",
        aliases: ["ha", "heikin"],
        execute: () => setChartStyle("heikin_ashi"),
      },
      {
        id: "chart.style.bars",
        label: "Chart Type: Bars",
        category: "Chart",
        aliases: ["bars"],
        execute: () => setChartStyle("bars"),
      },
      {
        id: "chart.style.line",
        label: "Chart Type: Line",
        category: "Chart",
        aliases: ["line"],
        execute: () => setChartStyle("line"),
      },
      {
        id: "chart.style.area",
        label: "Chart Type: Area",
        category: "Chart",
        aliases: ["area"],
        execute: () => setChartStyle("area"),
      },
      {
        id: "chart.ind.open",
        label: "Add / Remove Indicators",
        description: "Open chart indicators selector",
        category: "Chart",
        shortcut: formatShortcutForPlatform("indicators.search"),
        aliases: ["indicator", "ema", "sma", "rsi", "macd", "vwap", "bollinger"],
        execute: () => setShowIndMenu(true),
      },
      {
        id: "chart.ind.ema20",
        label: `${showEma20 ? "Remove" : "Add"} Indicator: EMA 20`,
        category: "Chart",
        aliases: ["ema", "ema20"],
        execute: () => setShowEma20((v) => !v),
      },
      {
        id: "chart.ind.sma50",
        label: `${showSma50 ? "Remove" : "Add"} Indicator: SMA 50`,
        category: "Chart",
        aliases: ["sma", "sma50"],
        execute: () => setShowSma50((v) => !v),
      },
      {
        id: "chart.ind.bb",
        label: `${showBb ? "Remove" : "Add"} Indicator: Bollinger Bands`,
        category: "Chart",
        aliases: ["bb", "bollinger"],
        execute: () => setShowBb((v) => !v),
      },
      {
        id: "chart.ind.vwap",
        label: `${showVwap ? "Remove" : "Add"} Indicator: VWAP`,
        category: "Chart",
        aliases: ["vwap"],
        execute: () => setShowVwap((v) => !v),
      },
      {
        id: "chart.ind.rsi",
        label: `${showRsi ? "Remove" : "Add"} Indicator: RSI (14)`,
        category: "Chart",
        aliases: ["rsi"],
        execute: () => setShowRsi((v) => !v),
      },
      {
        id: "chart.ind.macd",
        label: `${showMacd ? "Remove" : "Add"} Indicator: MACD`,
        category: "Chart",
        aliases: ["macd"],
        execute: () => setShowMacd((v) => !v),
      },
      {
        id: "chart.save",
        label: "Save Chart Layout",
        description: "Save symbol, timeframe, indicators & drawings",
        category: "Chart",
        shortcut: formatShortcutForPlatform("layout.save"),
        aliases: ["save", "layout"],
        execute: () => saveCurrentAnalysis(),
      },
      {
        id: "chart.load_layout",
        label: "Load Chart Layout",
        description: "Open saved chart analyses menu",
        category: "Chart",
        aliases: ["load", "saved layouts"],
        execute: () => setShowSaveMenu(true),
      },
      {
        id: "chart.reset",
        label: "Reset Chart View",
        category: "Chart",
        shortcut: formatShortcutForPlatform("chart.reset"),
        aliases: ["reset", "fit", "zoom"],
        execute: resetChartView,
      },
      {
        id: "chart.log_scale",
        label: "Toggle Logarithmic Scale",
        category: "Chart",
        shortcut: formatShortcutForPlatform("chart.toggle_log"),
        aliases: ["log", "scale"],
        execute: toggleLogScale,
      },
      {
        id: "chart.percent_scale",
        label: "Toggle Percentage Scale",
        category: "Chart",
        shortcut: formatShortcutForPlatform("chart.toggle_percent"),
        aliases: ["percent", "%", "scale"],
        execute: togglePercentScale,
      },
      {
        id: "chart.goto_date",
        label: "Go to Date",
        category: "Chart",
        shortcut: formatShortcutForPlatform("chart.goto_date"),
        aliases: ["date", "jump", "calendar"],
        execute: () => setShowGoToDate(true),
      },
      {
        id: "chart.settings",
        label: "Open Chart Settings",
        category: "Chart",
        aliases: ["settings", "theme", "preferences"],
        execute: () => setTheme(theme === "dark" ? "light" : "dark"),
      },
      // Drawing tools
      {
        id: "draw.trendline",
        label: "Trend Line",
        category: "Drawings",
        shortcut: formatShortcutForPlatform("draw.trendline"),
        aliases: ["trend"],
        execute: () => setDrawTool("trendline"),
      },
      {
        id: "draw.hline",
        label: "Horizontal Line",
        category: "Drawings",
        shortcut: formatShortcutForPlatform("draw.hline"),
        aliases: ["horizontal", "support", "resistance"],
        execute: () => setDrawTool("hline"),
      },
      {
        id: "draw.vline",
        label: "Vertical Line",
        category: "Drawings",
        shortcut: formatShortcutForPlatform("draw.vline"),
        aliases: ["vertical"],
        execute: () => setDrawTool("vline"),
      },
      {
        id: "draw.fib",
        label: "Fibonacci Retracement",
        category: "Drawings",
        shortcut: formatShortcutForPlatform("draw.fib"),
        aliases: ["fib", "fibonacci"],
        execute: () => setDrawTool("fib"),
      },
      {
        id: "draw.rect",
        label: "Rectangle",
        category: "Drawings",
        shortcut: formatShortcutForPlatform("draw.rect"),
        aliases: ["box", "zone"],
        execute: () => setDrawTool("rect"),
      },
      {
        id: "draw.circle",
        label: "Circle",
        category: "Drawings",
        aliases: ["ellipse", "shape"],
        execute: () => setDrawTool("circle"),
      },
      {
        id: "draw.text",
        label: "Text Annotation",
        category: "Drawings",
        aliases: ["note", "label", "comment"],
        execute: () => setDrawTool("text"),
      },
      {
        id: "draw.measure",
        label: "Measure Tool",
        category: "Drawings",
        aliases: ["ruler", "range", "price range"],
        execute: () => setDrawTool("measure"),
      },
    ]);
  }, [
    selectTimeframe,
    saveCurrentAnalysis,
    resetChartView,
    toggleLogScale,
    togglePercentScale,
    showEma20,
    showSma50,
    showBb,
    showVwap,
    showRsi,
    showMacd,
    theme,
    setTheme,
  ]);

  // Register chart-scoped shortcuts in the single global KeyboardShortcutManager (no duplicate listeners)
  useEffect(() => {
    const cleanups = [
      keyboardShortcutManager.register({
        id: "chart.esc",
        combo: "Escape",
        priority: 40,
        allowWhenModalOpen: false,
        handler: () => {
          setDrawTool("cursor");
          setSelectedDrawingId(null);
          setOpenToolGroup(null);
          setShowTfMenu(false);
          setShowStyleMenu(false);
          setShowIndMenu(false);
          setShowSaveMenu(false);
          setSymbolSearchOpen(false);
          setShowGoToDate(false);
          return false;
        },
      }),
      keyboardShortcutManager.register({
        id: "chart.save",
        combo: "Mod+S",
        priority: 85,
        handler: (e) => {
          e.preventDefault();
          saveCurrentAnalysis();
        },
      }),
      keyboardShortcutManager.register({
        id: "chart.undo",
        combo: "Mod+Z",
        priority: 80,
        handler: (e) => {
          e.preventDefault();
          undoDrawings();
        },
      }),
      keyboardShortcutManager.register({
        id: "chart.redo_y",
        combo: "Mod+Y",
        priority: 80,
        handler: (e) => {
          e.preventDefault();
          redoDrawings();
        },
      }),
      keyboardShortcutManager.register({
        id: "chart.redo_z",
        combo: "Mod+Shift+Z",
        priority: 82,
        handler: (e) => {
          e.preventDefault();
          redoDrawings();
        },
      }),
      keyboardShortcutManager.register({
        id: "chart.del_drawing",
        combo: "Delete",
        priority: 65,
        handler: (e) => {
          if (!selectedDrawingId) return false;
          e.preventDefault();
          handleDeleteDrawing(selectedDrawingId);
        },
      }),
      keyboardShortcutManager.register({
        id: "chart.backspace_drawing",
        combo: "Backspace",
        priority: 65,
        handler: (e) => {
          if (!selectedDrawingId) return false;
          e.preventDefault();
          handleDeleteDrawing(selectedDrawingId);
        },
      }),
      keyboardShortcutManager.register({
        id: "chart.alt_g",
        combo: "Alt+G",
        priority: 70,
        handler: (e) => {
          e.preventDefault();
          setShowGoToDate(true);
        },
      }),
      keyboardShortcutManager.register({
        id: "chart.alt_r",
        combo: "Alt+R",
        priority: 70,
        handler: (e) => {
          e.preventDefault();
          resetChartView();
        },
      }),
      keyboardShortcutManager.register({
        id: "chart.alt_l",
        combo: "Alt+L",
        priority: 70,
        handler: (e) => {
          e.preventDefault();
          toggleLogScale();
        },
      }),
      keyboardShortcutManager.register({
        id: "chart.alt_p",
        combo: "Alt+P",
        priority: 70,
        handler: (e) => {
          e.preventDefault();
          togglePercentScale();
        },
      }),
      keyboardShortcutManager.register({
        id: "draw.alt_t",
        combo: "Alt+T",
        priority: 70,
        handler: (e) => {
          e.preventDefault();
          setDrawTool("trendline");
        },
      }),
      keyboardShortcutManager.register({
        id: "draw.alt_h",
        combo: "Alt+H",
        priority: 70,
        handler: (e) => {
          e.preventDefault();
          setDrawTool("hline");
        },
      }),
      keyboardShortcutManager.register({
        id: "draw.alt_j",
        combo: "Alt+J",
        priority: 70,
        handler: (e) => {
          e.preventDefault();
          setDrawTool("hray");
        },
      }),
      keyboardShortcutManager.register({
        id: "draw.alt_v",
        combo: "Alt+V",
        priority: 70,
        handler: (e) => {
          e.preventDefault();
          setDrawTool("vline");
        },
      }),
      keyboardShortcutManager.register({
        id: "draw.alt_c",
        combo: "Alt+C",
        priority: 70,
        handler: (e) => {
          e.preventDefault();
          setDrawTool("crossline");
        },
      }),
      keyboardShortcutManager.register({
        id: "draw.alt_f",
        combo: "Alt+F",
        priority: 70,
        handler: (e) => {
          e.preventDefault();
          setDrawTool("fib");
        },
      }),
      keyboardShortcutManager.register({
        id: "draw.alt_shift_r",
        combo: "Alt+Shift+R",
        priority: 72,
        handler: (e) => {
          e.preventDefault();
          setDrawTool("rect");
        },
      }),
    ];
    return () => cleanups.forEach((fn) => fn());
  }, [
    selectedDrawingId,
    handleDeleteDrawing,
    undoDrawings,
    redoDrawings,
    saveCurrentAnalysis,
    resetChartView,
    toggleLogScale,
    togglePercentScale,
  ]);

  // Tap / click anywhere outside an open menu/flyout/panel closes it immediately (works over canvas & mobile!)
  useEffect(() => {
    const anyOpen = Boolean(openToolGroup || showTfMenu || showStyleMenu || showIndMenu || showSaveMenu);
    if (!anyOpen) return;

    const handleGlobalPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      const keepZone = target?.closest("[data-popover-keep]")?.getAttribute("data-popover-keep");
      if (keepZone !== "rail-flyout") setOpenToolGroup(null);
      if (keepZone !== "tf") setShowTfMenu(false);
      if (keepZone !== "style") setShowStyleMenu(false);
      if (keepZone !== "ind") setShowIndMenu(false);
      if (keepZone !== "save") setShowSaveMenu(false);
    };

    window.addEventListener("pointerdown", handleGlobalPointerDown, true);
    return () => window.removeEventListener("pointerdown", handleGlobalPointerDown, true);
  }, [openToolGroup, showTfMenu, showStyleMenu, showIndMenu, showSaveMenu]);

  useEffect(() => {
    if (!hydrated || !symbol) return;
    try {
      localStorage.setItem(
        CHART_STATE_KEY,
        JSON.stringify({
          symbol,
          symbolName,
          interval,
          chartStyle,
          indicators: {
            showEma9,
            showEma20,
            showSma50,
            showSma200,
            showBb,
            showVwap,
            showSupertrend,
            showPivots,
            showVolume,
            showRsi,
            showMacd,
          },
          toolPrefs: {
            hideDrawings,
            lockAllDrawings,
            magnetEnabled,
            stayInDrawMode,
          },
        })
      );
      if (typeof window !== "undefined" && window.location.pathname === "/charts") {
        window.history.replaceState(null, "", `/charts?symbol=${encodeURIComponent(symbol)}`);
      }
    } catch {}
  }, [
    hydrated,
    symbol,
    symbolName,
    interval,
    chartStyle,
    showEma9,
    showEma20,
    showSma50,
    showSma200,
    showBb,
    showVwap,
    showSupertrend,
    showPivots,
    showVolume,
    showRsi,
    showMacd,
    hideDrawings,
    lockAllDrawings,
    magnetEnabled,
    stayInDrawMode,
  ]);

  // Restore & persist drawings per symbol across ALL timeframes (localStorage + authenticated cloud sync)
  useEffect(() => {
    if (!hydrated || !symbol) return;
    setSelectedDrawingId(null);
    setUndoStack([]);
    setRedoStack([]);
    const allKey = `${DRAWINGS_STORAGE_PREFIX}:all:${symbol}`;
    let localLoaded: ChartDrawing[] = [];
    try {
      const rawAll = localStorage.getItem(allKey);
      if (rawAll) {
        const parsed = JSON.parse(rawAll);
        if (Array.isArray(parsed)) localLoaded = parsed;
      }
      if (localLoaded.length === 0) {
        // Safe migration: only import legacy drawings that already carry timestamps (cross-TF safe)
        // or belong to the currently active interval so untimestamped drawings never drift onto wrong bars.
        const legacyPrefix = `${DRAWINGS_STORAGE_PREFIX}:${symbol}:`;
        const curLegacyKey = `${DRAWINGS_STORAGE_PREFIX}:${symbol}:${interval}`;
        const seen = new Set<string>();
        const merged: ChartDrawing[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (!k || !k.startsWith(legacyPrefix)) continue;
          try {
            const arr = JSON.parse(localStorage.getItem(k) || "[]");
            if (Array.isArray(arr)) {
              for (const item of arr) {
                const hasTs = typeof item?.p1?.ts === "number" && Number.isFinite(item.p1.ts);
                if (!item || !item.id || seen.has(item.id)) continue;
                if (!hasTs && k !== curLegacyKey) continue;
                seen.add(item.id);
                merged.push(item);
              }
            }
          } catch {}
        }
        if (merged.length > 0) {
          localLoaded = merged;
          localStorage.setItem(allKey, JSON.stringify(merged));
        }
      }
    } catch {}
    setDrawings([...localLoaded]);

    const token = getAuthToken();
    if (!token) return;
    let cancelled = false;
    fetch(
      `${getApiBase()}/api/charts/drawings?symbol=${encodeURIComponent(symbol)}&timeframe=all`,
      { headers: { Authorization: `Bearer ${token}` } }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.drawings)) return;
        if (data.drawings.length > 0) {
          const sameAsLocal =
            data.drawings.length === localLoaded.length &&
            JSON.stringify(data.drawings) === JSON.stringify(localLoaded);
          if (!sameAsLocal) {
            setDrawings(data.drawings);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hydrated, symbol]);

  const persistDrawingSymRef = useRef<string>("");

  useEffect(() => {
    if (!hydrated || !symbol) return;
    if (persistDrawingSymRef.current !== symbol) {
      persistDrawingSymRef.current = symbol;
      return;
    }
    try {
      localStorage.setItem(`${DRAWINGS_STORAGE_PREFIX}:all:${symbol}`, JSON.stringify(drawings));
    } catch {}
    const token = getAuthToken();
    if (!token) return;
    const t = setTimeout(() => {
      fetch(`${getApiBase()}/api/charts/drawings`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ symbol, timeframe: "all", drawings }),
      }).catch(() => {});
    }, 650);
    return () => clearTimeout(t);
  }, [hydrated, symbol, drawings]);

  useEffect(() => {
    const updateClock = () => {
      const now = new Date();
      setClockStr(
        now.toLocaleTimeString("en-IN", {
          timeZone: "Asia/Kolkata",
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }) + " UTC+5:30"
      );

      const marketOpenNow = getSymbolMarketStatus(symbol).isOpen;
      setIsMarketOpen((prev) => (prev === marketOpenNow ? prev : marketOpenNow));

      const m = (interval || "").trim().toLowerCase().match(/^(\d+)(m|h)$/);
      if (m && marketOpenNow) {
        const bucketMin = Number(m[1]) * (m[2] === "h" ? 60 : 1);
        const nowIstSec = Math.floor(now.getTime() / 1000) + 19800;
        const dayStart = Math.floor(nowIstSec / 86400) * 86400;
        const minsInDay = Math.floor((nowIstSec - dayStart) / 60);
        // Active NSE session: 09:15–15:30 IST, or 24/7 for Crypto/FX
        if (isCryptoSymbol(symbol) || (minsInDay >= 555 && minsInDay < 930)) {
          const bStart = snapIstBucketStart(nowIstSec, interval);
          const remSec = Math.max(0, bStart + bucketMin * 60 - nowIstSec);
          const hrs = Math.floor(remSec / 3600);
          const mins = Math.floor((remSec % 3600) / 60);
          const secs = remSec % 60;
          setCandleCountdown(
            hrs > 0
              ? `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
              : `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
          );
        } else {
          setCandleCountdown("");
        }
      } else {
        setCandleCountdown("");
      }
    };
    updateClock();
    const id = setInterval(updateClock, 1000);
    return () => clearInterval(id);
  }, [interval, symbol]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    try {
      const savedCash = localStorage.getItem(CASH_STORAGE_KEY);
      if (savedCash && !Number.isNaN(Number(savedCash))) setPaperCash(Number(savedCash));
      const savedTrades = localStorage.getItem(TRADES_STORAGE_KEY);
      if (savedTrades) {
        const parsed = JSON.parse(savedTrades);
        if (Array.isArray(parsed)) setTrades(parsed);
      }
    } catch {}
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CASH_STORAGE_KEY, String(paperCash));
      localStorage.setItem(TRADES_STORAGE_KEY, JSON.stringify(trades.slice(0, 60)));
    } catch {}
  }, [paperCash, trades]);

  // Live Symbol Search inside top popover
  useEffect(() => {
    if (!symbolSearchOpen) return;
    const t = setTimeout(() => {
      apiFetch<{ results: any[] }>(`/api/stocks/search?q=${encodeURIComponent(symbolQuery.trim())}&include_live=true`)
        .then((d) => setSearchResults(d.results || []))
        .catch(() => setSearchResults([]));
    }, 180);
    return () => clearTimeout(t);
  }, [symbolQuery, symbolSearchOpen]);

  // Fetch OHLCV candles from backend (only after restoring saved symbol/timeframe so refresh doesn't flash default)
  useEffect(() => {
    if (!hydrated || !symbol) return;
    let active = true;
    const reqKey = `${symbol}::${interval}`;
    const tfRange = getTimeframeRange(interval);
    dataKeyRef.current = "";
    shouldFitRef.current = false;
    savedRangeRef.current = null;
    liveWorkingBarRef.current = null;
    liveWorkingKeyRef.current = "";
    setAllCandles([]);
    setDataSource("");
    setLiveTick(null);
    setHoverBar(null);
    setLoading(true);
    setLoadError("");
    setIsPlaying(false);
    setReplayActive(false);
    setSelectingCut(false);

    const isIntradayFetch = /^\d+(m|h)$/i.test(interval);
    const cryptoPairMatch = symbol.toUpperCase().match(/^([A-Z0-9]+)-(USD|USDT)$/);

    const loadBackendOhlcv = () =>
      apiFetch<any>(`/api/stocks/${encodeURIComponent(symbol)}/ohlcv?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(tfRange)}${isIntradayFetch ? "&fresh=1" : ""}`)
        .then((res) => {
          if (!active) return;
          const bars: OhlcvCandle[] = Array.isArray(res?.candles) ? res.candles : [];
          dataKeyRef.current = reqKey;
          savedRangeRef.current = null;
          shouldFitRef.current = true;
          setAllCandles(bars);
          setDataSource(res?.source || "");
          if (bars.length > 0) {
            const defStart = Math.max(20, Math.floor(bars.length * 0.65));
            setReplayStartIdx(defStart);
            setReplayIdx(bars.length - 1);
            setHoverBar(null);
          } else {
            setLoadError(`No candlestick bars returned for ${symbol} (${formatTimeframeLabel(interval)}).`);
          }
        });

    const loadCryptoFromBinance = async (): Promise<boolean> => {
      if (!cryptoPairMatch) return false;
      const bnMap: Record<string, string> = {
        "1m": "1m",
        "3m": "3m",
        "5m": "5m",
        "15m": "15m",
        "30m": "30m",
        "1h": "1h",
        "4h": "4h",
        "1d": "1d",
        "1w": "1w",
        "1mo": "1M",
      };
      const bnIv = bnMap[interval.toLowerCase()];
      if (!bnIv) return false;
      // Prefer USDC (1:1 real USD, matches TradingView/Google/Yahoo BTC-USD) over USDT (trades at a premium)
      const bnCandidates =
        cryptoPairMatch[2] === "USDT"
          ? [`${cryptoPairMatch[1]}USDT`]
          : [`${cryptoPairMatch[1]}USDC`, `${cryptoPairMatch[1]}USDT`];
      try {
        let raw: any[] | null = null;
        let bnSym = bnCandidates[0];
        for (const cand of bnCandidates) {
          const resp = await fetch(`https://api.binance.com/api/v3/klines?symbol=${cand}&interval=${bnIv}&limit=500`);
          if (!resp.ok) continue;
          const j = (await resp.json()) as any[];
          if (Array.isArray(j) && j.length > 0) {
            raw = j;
            bnSym = cand;
            break;
          }
        }
        if (!raw || raw.length === 0) return false;
        const bars: OhlcvCandle[] = raw.map((k) => {
          const openSec = Math.floor(Number(k[0]) / 1000);
          const istSec = openSec + 19800;
          const dateStr = isIntradayFetch
            ? formatIstBucketDateStr(istSec)
            : new Date(openSec * 1000).toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 10);
          return {
            time: (isIntradayFetch ? istSec : dateStr) as Time,
            date: dateStr,
            open: Number(k[1]),
            high: Number(k[2]),
            low: Number(k[3]),
            close: Number(k[4]),
            volume: Number(k[5] || 0),
          };
        });
        if (!active) return true;
        dataKeyRef.current = reqKey;
        savedRangeRef.current = null;
        shouldFitRef.current = true;
        setAllCandles(bars);
        setDataSource(`Binance Live (${bnSym})`);
        const defStart = Math.max(20, Math.floor(bars.length * 0.65));
        setReplayStartIdx(defStart);
        setReplayIdx(bars.length - 1);
        setHoverBar(null);
        return true;
      } catch {
        return false;
      }
    };

    (async () => {
      try {
        const loadedBn = await loadCryptoFromBinance();
        if (!loadedBn && active) {
          await loadBackendOhlcv();
        }
      } catch (err: any) {
        if (!active) return;
        dataKeyRef.current = "";
        setAllCandles([]);
        setLoadError(err?.message || "Failed to load chart candles.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [hydrated, symbol, interval]);

  // Clipped slice for Replay mode
  const visibleCandles = useMemo(() => {
    if (allCandles.length === 0) return [];
    if (!replayActive) return allCandles;
    const end = Math.min(allCandles.length - 1, Math.max(0, replayIdx));
    return allCandles.slice(0, end + 1);
  }, [allCandles, replayActive, replayIdx]);

  const displayCandles = useMemo(() => {
    const base = chartStyle === "heikin_ashi" ? toHeikinAshi(visibleCandles) : visibleCandles;
    return ensureSortedUniqueCandles(base);
  }, [visibleCandles, chartStyle]);
  displayCandlesRef.current = displayCandles;
  const activeChartKey = `${symbol}::${interval}`;
  if (!replayActive && allCandles.length > 0 && dataKeyRef.current === activeChartKey) {
    const tail = allCandles[allCandles.length - 1];
    if (
      liveWorkingKeyRef.current !== activeChartKey ||
      !liveWorkingBarRef.current ||
      compareCandleTime(liveWorkingBarRef.current.time, tail.time) < 0
    ) {
      liveWorkingBarRef.current = { ...tail };
      liveWorkingKeyRef.current = activeChartKey;
    }
  } else if (allCandles.length === 0) {
    liveWorkingBarRef.current = null;
    liveWorkingKeyRef.current = "";
  }

  const currentCandleRaw = visibleCandles[visibleCandles.length - 1] || null;
  const currentCandle = useMemo(() => {
    if (!currentCandleRaw) return null;
    if (!replayActive && liveTick && liveTick.price > 0) {
      const work = liveWorkingKeyRef.current === activeChartKey ? liveWorkingBarRef.current : null;
      const base = work && work.time === currentCandleRaw.time ? work : currentCandleRaw;
      return {
        ...base,
        close: liveTick.price,
        high: Math.max(base.high, liveTick.price),
        low: Math.min(base.low, liveTick.price),
        volume: liveTick.volume > 0 && interval === "1d" ? liveTick.volume : base.volume,
      };
    }
    return currentCandleRaw;
  }, [currentCandleRaw, replayActive, liveTick, interval, activeChartKey]);
  const prevCandle = visibleCandles.length >= 2 ? visibleCandles[visibleCandles.length - 2] : currentCandle;
  const activeReadout = hoverBar || currentCandle;

  // Live indicators computed strictly on visibleCandles
  const indicators = useMemo(() => {
    if (visibleCandles.length === 0) {
      return {
        ema9: [],
        ema20: [],
        sma50: [],
        sma200: [],
        bb: { upper: [], middle: [], lower: [] },
        vwap: [],
        supertrend: { values: [], directions: [] as (1 | -1)[] },
        rsi: [],
        macd: { macd: [], signal: [], histogram: [] },
        atr: [],
        pivots: null,
        pattern: { name: "—", bias: "neutral" as const },
      };
    }
    return {
      ema9: calcEMA(visibleCandles, 9),
      ema20: calcEMA(visibleCandles, 20),
      sma50: calcSMA(visibleCandles, 50),
      sma200: calcSMA(visibleCandles, 200),
      bb: calcBollingerBands(visibleCandles, 20, 2),
      vwap: calcVWAP(visibleCandles),
      supertrend: calcSupertrend(visibleCandles, 10, 3),
      rsi: calcRSI(visibleCandles, 14),
      macd: calcMACD(visibleCandles, 12, 26, 9),
      atr: calcATR(visibleCandles, 14),
      pivots: calcPivotLevels(visibleCandles),
      pattern: detectCandlePattern(visibleCandles),
    };
  }, [visibleCandles]);

  const lastIdx = visibleCandles.length - 1;
  const latestRsi = lastIdx >= 0 ? indicators.rsi[lastIdx] : null;
  const latestAtr = lastIdx >= 0 ? indicators.atr[lastIdx] : null;
  const latestMacd = lastIdx >= 0 ? indicators.macd.macd[lastIdx] : null;
  const latestMacdSig = lastIdx >= 0 ? indicators.macd.signal[lastIdx] : null;
  const latestStDir = lastIdx >= 0 ? indicators.supertrend.directions[lastIdx] : 1;
  const latestEma20 = lastIdx >= 0 ? indicators.ema20[lastIdx] : null;
  const latestSma50 = lastIdx >= 0 ? indicators.sma50[lastIdx] : null;

  // Build / rebuild chart engine once per theme/style/sub-pane configuration
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const bg = isDark ? "#0d1017" : "#ffffff";
    const textCol = isDark ? "#b2b5be" : "#131722";
    const gridCol = isDark ? "rgba(148,163,184,0.07)" : "#f0f3fa";
    const borderCol = isDark ? "#242836" : "#e0e3eb";
    const isIntraday = /^\d+(m|h)$/i.test(interval);

    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: textCol,
        fontSize: 12,
        attributionLogo: false,
        panes: {
          separatorColor: borderCol,
          separatorHoverColor: "#2962ff",
          enableResize: true,
        },
      },
      grid: {
        vertLines: { color: gridCol },
        horzLines: { color: gridCol },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: isDark ? "#5d606b" : "#9598a1", width: 1, style: LineStyle.Dashed },
        horzLine: { color: isDark ? "#5d606b" : "#9598a1", width: 1, style: LineStyle.Dashed },
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
      kineticScroll: {
        touch: true,
        mouse: true,
      },
      rightPriceScale: {
        borderColor: borderCol,
        minimumWidth: 76,
        scaleMargins: { top: 0.08, bottom: showVolume ? 0.2 : 0.08 },
      },
      timeScale: {
        borderColor: borderCol,
        timeVisible: isIntraday,
        secondsVisible: false,
        rightOffset: 10,
        barSpacing: 8,
      },
    });

    let mainSeries: ISeriesApi<SeriesType, Time>;
    if (chartStyle === "bars") {
      mainSeries = chart.addSeries(BarSeries, { upColor: "#089981", downColor: "#f23645", lastValueVisible: false, priceLineVisible: true }, 0);
    } else if (chartStyle === "line") {
      mainSeries = chart.addSeries(
        LineSeries,
        {
          color: "#2962ff",
          lineWidth: 2,
          lastValueVisible: false,
          priceLineVisible: true,
        },
        0
      );
    } else if (chartStyle === "area") {
      mainSeries = chart.addSeries(
        AreaSeries,
        {
          lineColor: "#2962ff",
          topColor: "rgba(41,98,255,0.25)",
          bottomColor: "rgba(41,98,255,0.01)",
          lineWidth: 2,
          lastValueVisible: false,
          priceLineVisible: true,
        },
        0
      );
    } else if (chartStyle === "baseline") {
      const refVal = allCandlesRef.current[0]?.close || 0;
      mainSeries = chart.addSeries(
        BaselineSeries,
        {
          baseValue: { type: "price", price: refVal },
          topLineColor: "#089981",
          topFillColor1: "rgba(8,153,129,0.26)",
          topFillColor2: "rgba(8,153,129,0.02)",
          bottomLineColor: "#f23645",
          bottomFillColor1: "rgba(242,54,69,0.02)",
          bottomFillColor2: "rgba(242,54,69,0.26)",
          lineWidth: 2,
          lastValueVisible: false,
          priceLineVisible: true,
        },
        0
      );
    } else if (chartStyle === "hollow_candles") {
      mainSeries = chart.addSeries(
        CandlestickSeries,
        {
          upColor: "transparent",
          downColor: "#f23645",
          borderUpColor: "#089981",
          borderDownColor: "#f23645",
          wickUpColor: "#089981",
          wickDownColor: "#f23645",
          lastValueVisible: false,
          priceLineVisible: true,
        },
        0
      );
    } else {
      mainSeries = chart.addSeries(
        CandlestickSeries,
        {
          upColor: "#089981",
          downColor: "#f23645",
          borderUpColor: "#089981",
          borderDownColor: "#f23645",
          wickUpColor: "#089981",
          wickDownColor: "#f23645",
          lastValueVisible: false,
          priceLineVisible: true,
        },
        0
      );
    }

    const livePriceBadge = new LivePriceCountdownPrimitive();
    try {
      mainSeries.attachPrimitive(livePriceBadge);
    } catch {}
    livePriceBadgeRef.current = livePriceBadge;

    const markersApi = createSeriesMarkers(mainSeries, []);

    const volSeries = chart.addSeries(
      HistogramSeries,
      {
        priceFormat: { type: "volume" },
        priceScaleId: "volume",
        lastValueVisible: false,
        priceLineVisible: false,
      },
      0
    );
    chart.priceScale("volume").applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    const ema9S = chart.addSeries(LineSeries, { color: "#06b6d4", lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, 0);
    const ema20S = chart.addSeries(LineSeries, { color: "#f59e0b", lineWidth: 2, priceLineVisible: false, lastValueVisible: true }, 0);
    const sma50S = chart.addSeries(LineSeries, { color: "#2962ff", lineWidth: 2, priceLineVisible: false, lastValueVisible: true }, 0);
    const sma200S = chart.addSeries(LineSeries, { color: "#ec4899", lineWidth: 2, priceLineVisible: false, lastValueVisible: true }, 0);
    const bbUS = chart.addSeries(LineSeries, { color: "rgba(14,165,233,0.7)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false }, 0);
    const bbLS = chart.addSeries(LineSeries, { color: "rgba(14,165,233,0.7)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false }, 0);
    const vwapS = chart.addSeries(LineSeries, { color: "#eab308", lineWidth: 2, priceLineVisible: false, lastValueVisible: true }, 0);
    const stS = chart.addSeries(LineSeries, { color: "#089981", lineWidth: 2, priceLineVisible: false, lastValueVisible: false }, 0);

    let nextPane = 1;
    let rsiS: ISeriesApi<"Line", Time> | null = null;
    let r70S: ISeriesApi<"Line", Time> | null = null;
    let r30S: ISeriesApi<"Line", Time> | null = null;
    if (showRsi) {
      const pIdx = nextPane++;
      r70S = chart.addSeries(LineSeries, { color: "rgba(242,54,69,0.45)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false }, pIdx);
      r30S = chart.addSeries(LineSeries, { color: "rgba(8,153,129,0.45)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false }, pIdx);
      rsiS = chart.addSeries(LineSeries, { color: "#a855f7", lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: "RSI" }, pIdx);
      try { chart.panes()[pIdx]?.setHeight(110); } catch {}
    }

    let macdH: ISeriesApi<"Histogram", Time> | null = null;
    let macdL: ISeriesApi<"Line", Time> | null = null;
    let macdSig: ISeriesApi<"Line", Time> | null = null;
    if (showMacd) {
      const pIdx = nextPane++;
      macdH = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pIdx);
      macdL = chart.addSeries(LineSeries, { color: "#2962ff", lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: "MACD" }, pIdx);
      macdSig = chart.addSeries(LineSeries, { color: "#ff6d00", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, title: "Sig" }, pIdx);
      try { chart.panes()[pIdx]?.setHeight(115); } catch {}
    }

    chartRef.current = chart;
    mainSeriesRef.current = mainSeries;
    markersApiRef.current = markersApi;
    volumeSeriesRef.current = volSeries;
    ema9Ref.current = ema9S;
    ema20Ref.current = ema20S;
    sma50Ref.current = sma50S;
    sma200Ref.current = sma200S;
    bbUpperRef.current = bbUS;
    bbLowerRef.current = bbLS;
    vwapRef.current = vwapS;
    supertrendRef.current = stS;
    rsiSeriesRef.current = rsiS;
    rsi70Ref.current = r70S;
    rsi30Ref.current = r30S;
    macdLineRef.current = macdL;
    macdSigRef.current = macdSig;
    macdHistRef.current = macdH;
    priceLinesRef.current = [];

    chart.subscribeCrosshairMove((param) => {
      if (!param || !param.time) {
        setHoverBar(null);
        return;
      }
      const match = allCandlesRef.current.find((c) => c.time === param.time);
      setHoverBar(match || null);
    });

    chart.subscribeClick((param) => {
      if (!selectingCutRef.current || !param?.time) return;
      const idx = allCandlesRef.current.findIndex((c) => c.time === param.time);
      if (idx >= 5) {
        // Capture exact current viewport so cutting ONLY hides future candles without jumping the chart!
        try {
          const rng = chart.timeScale().getVisibleLogicalRange();
          if (rng) preservedReplayRangeRef.current = { from: rng.from, to: rng.to };
        } catch {}
        setReplayStartIdx(idx);
        setReplayIdx(idx);
        setReplayActive(true);
        setSelectingCut(false);
        setIsPlaying(false);
        setPracticeMsg(`Replay active from ${allCandlesRef.current[idx].date}`);
      }
    });

    chart.timeScale().subscribeVisibleLogicalRangeChange(notifyOverlaySync);

    const ro = new ResizeObserver(() => {
      if (!chartContainerRef.current || !chartRef.current) return;
      chartRef.current.resize(chartContainerRef.current.clientWidth, chartContainerRef.current.clientHeight);
      notifyOverlaySync();
    });
    ro.observe(el);

    setChartEpoch((e) => e + 1);

    return () => {
      try {
        savedRangeRef.current = chart.timeScale().getVisibleLogicalRange();
      } catch {}
      ro.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(notifyOverlaySync);
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      markersApiRef.current = null;
      livePriceBadgeRef.current = null;
      priceLinesRef.current = [];
    };
  }, [chartStyle, showRsi, showMacd, showVolume, interval, notifyOverlaySync]);

  // Apply Black / White theme smoothly in-place (zero chart rebuild, zero blank flash!)
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const bg = isDark ? "#0d1017" : "#ffffff";
    const textCol = isDark ? "#b2b5be" : "#131722";
    const gridCol = isDark ? "rgba(148,163,184,0.07)" : "#f0f3fa";
    const borderCol = isDark ? "#242836" : "#e0e3eb";
    chart.applyOptions({
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: textCol,
        panes: { separatorColor: borderCol, separatorHoverColor: "#2962ff", enableResize: true },
      },
      grid: { vertLines: { color: gridCol }, horzLines: { color: gridCol } },
      crosshair: {
        vertLine: { color: isDark ? "#5d606b" : "#9598a1" },
        horzLine: { color: isDark ? "#5d606b" : "#9598a1" },
      },
      rightPriceScale: { borderColor: borderCol },
      timeScale: { borderColor: borderCol },
    });
  }, [isDark]);

  // Synchronous zero-flash chart update transaction (captures viewport BEFORE setData, restores BEFORE paint)
  useLayoutEffect(() => {
    const mainS = mainSeriesRef.current;
    const volS = volumeSeriesRef.current;
    if (!mainS || !volS) return;

    // 1. Capture pre-transaction viewport range synchronously during Replay
    let preTxRange: { from: number; to: number } | null = null;
    if (preservedReplayRangeRef.current) {
      preTxRange = preservedReplayRangeRef.current;
      preservedReplayRangeRef.current = null;
    } else if (replayActive) {
      try {
        const curRng = chartRef.current?.timeScale().getVisibleLogicalRange();
        if (curRng && Number.isFinite(curRng.from) && Number.isFinite(curRng.to)) {
          preTxRange = { from: curRng.from, to: curRng.to };
        }
      } catch {}
    }

    if (displayCandles.length === 0) {
      try {
        mainS.setData([]);
        volS.setData([]);
        ema9Ref.current?.setData([]);
        ema20Ref.current?.setData([]);
        sma50Ref.current?.setData([]);
        sma200Ref.current?.setData([]);
        bbUpperRef.current?.setData([]);
        bbLowerRef.current?.setData([]);
        vwapRef.current?.setData([]);
        supertrendRef.current?.setData([]);
        rsiSeriesRef.current?.setData([]);
        rsi70Ref.current?.setData([]);
        rsi30Ref.current?.setData([]);
        macdLineRef.current?.setData([]);
        macdSigRef.current?.setData([]);
        macdHistRef.current?.setData([]);
        markersApiRef.current?.setMarkers([]);
        for (const pl of priceLinesRef.current) {
          try { mainS.removePriceLine(pl); } catch {}
        }
        priceLinesRef.current = [];
      } catch {}
      return;
    }

    const liveSeriesData = (() => {
      const work = liveWorkingKeyRef.current === activeChartKey ? liveWorkingBarRef.current : null;
      if (replayActive || !work || displayCandles.length === 0) return displayCandles;
      const tail = displayCandles[displayCandles.length - 1];
      if (compareCandleTime(work.time, tail.time) !== 0) return displayCandles;
      if (chartStyle === "heikin_ashi") {
        const prevHa = displayCandles.length >= 2 ? displayCandles[displayCandles.length - 2] : null;
        const haClose = +((work.open + work.high + work.low + work.close) / 4).toFixed(2);
        const haOpen = prevHa ? +((prevHa.open + prevHa.close) / 2).toFixed(2) : +((work.open + work.close) / 2).toFixed(2);
        return [
          ...displayCandles.slice(0, -1),
          {
            ...tail,
            open: haOpen,
            high: Math.max(work.high, haOpen, haClose),
            low: Math.min(work.low, haOpen, haClose),
            close: haClose,
          },
        ];
      }
      return [...displayCandles.slice(0, -1), { ...work }];
    })();

    try {
      if (chartStyle === "area" || chartStyle === "line" || chartStyle === "baseline") {
        if (chartStyle === "baseline") {
          try {
            mainS.applyOptions({
              baseValue: { type: "price", price: liveSeriesData[0].close },
            } as any);
          } catch {}
        }
        mainS.setData(liveSeriesData.map((c) => ({ time: c.time, value: c.close })) as any);
      } else {
        mainS.setData(
          liveSeriesData.map((c) => ({
            time: c.time,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          })) as any
        );
      }
    } catch {
      return;
    }

    // 2. Restore captured viewport SYNCHRONOUSLY right after mainS.setData (before browser paint — zero flash/jump)
    if (preTxRange) {
      try {
        chartRef.current?.priceScale("right").applyOptions({ autoScale: true });
        chartRef.current?.timeScale().setVisibleLogicalRange(preTxRange);
      } catch {}
    }

    volS.setData(
      showVolume
        ? displayCandles.map((c) => ({
            time: c.time,
            value: c.volume,
            color: c.close >= c.open ? "rgba(8,153,129,0.38)" : "rgba(242,54,69,0.38)",
          }))
        : []
    );

    const mapLine = (vals: (number | null)[]) =>
      visibleCandles
        .map((c, i) => (vals[i] !== null ? { time: c.time, value: vals[i]! } : null))
        .filter(Boolean) as { time: Time; value: number }[];

    ema9Ref.current?.setData(showEma9 ? mapLine(indicators.ema9) : []);
    ema20Ref.current?.setData(showEma20 ? mapLine(indicators.ema20) : []);
    sma50Ref.current?.setData(showSma50 ? mapLine(indicators.sma50) : []);
    sma200Ref.current?.setData(showSma200 ? mapLine(indicators.sma200) : []);
    bbUpperRef.current?.setData(showBb ? mapLine(indicators.bb.upper) : []);
    bbLowerRef.current?.setData(showBb ? mapLine(indicators.bb.lower) : []);
    vwapRef.current?.setData(showVwap ? mapLine(indicators.vwap) : []);

    if (supertrendRef.current) {
      if (showSupertrend) {
        supertrendRef.current.setData(
          visibleCandles
            .map((c, i) =>
              indicators.supertrend.values[i] !== null
                ? {
                    time: c.time,
                    value: indicators.supertrend.values[i]!,
                    color: indicators.supertrend.directions[i] === 1 ? "#089981" : "#f23645",
                  }
                : null
            )
            .filter(Boolean) as any
        );
      } else {
        supertrendRef.current.setData([]);
      }
    }

    if (rsiSeriesRef.current) {
      rsiSeriesRef.current.setData(mapLine(indicators.rsi));
      rsi70Ref.current?.setData(visibleCandles.map((c) => ({ time: c.time, value: 70 })));
      rsi30Ref.current?.setData(visibleCandles.map((c) => ({ time: c.time, value: 30 })));
    }

    if (macdLineRef.current && macdSigRef.current && macdHistRef.current) {
      macdLineRef.current.setData(mapLine(indicators.macd.macd));
      macdSigRef.current.setData(mapLine(indicators.macd.signal));
      macdHistRef.current.setData(
        visibleCandles
          .map((c, i) =>
            indicators.macd.histogram[i] !== null
              ? {
                  time: c.time,
                  value: indicators.macd.histogram[i]!,
                  color: indicators.macd.histogram[i]! >= 0 ? "rgba(8,153,129,0.6)" : "rgba(242,54,69,0.6)",
                }
              : null
          )
          .filter(Boolean) as any
      );
    }

    for (const pl of priceLinesRef.current) {
      try { mainS.removePriceLine(pl); } catch {}
    }
    priceLinesRef.current = [];

    if (showPivots && indicators.pivots) {
      const p = indicators.pivots;
      const specs = [
        { price: p.r2, color: "rgba(242,54,69,0.7)", title: "R2" },
        { price: p.r1, color: "rgba(255,109,0,0.75)", title: "R1" },
        { price: p.pp, color: "rgba(148,163,184,0.8)", title: "PP" },
        { price: p.s1, color: "rgba(8,153,129,0.75)", title: "S1" },
        { price: p.s2, color: "rgba(6,182,212,0.7)", title: "S2" },
      ];
      for (const sp of specs) {
        priceLinesRef.current.push(
          mainS.createPriceLine({
            price: sp.price,
            color: sp.color,
            lineWidth: 1,
            lineStyle: LineStyle.Dotted,
            axisLabelVisible: true,
            title: sp.title,
          })
        );
      }
    }

    const symTrades = trades.filter((t) => t.symbol === symbol);

    if (markersApiRef.current) {
      if (!showTradeOverlays) {
        markersApiRef.current.setMarkers([]);
      } else {
        const visibleTimes = new Set(visibleCandles.map((c) => c.time));
        const mList: any[] = [];
        for (const tr of symTrades) {
          if (visibleTimes.has(tr.entryTime)) {
            mList.push({
              time: tr.entryTime,
              position: tr.side === "LONG" ? "belowBar" : "aboveBar",
              color: tr.side === "LONG" ? "#089981" : "#f23645",
              shape: tr.side === "LONG" ? "arrowUp" : "arrowDown",
              text: `${tr.side} ${tr.qty}`,
            });
          }
          if (tr.exitTime && visibleTimes.has(tr.exitTime)) {
            mList.push({
              time: tr.exitTime,
              position: tr.side === "LONG" ? "aboveBar" : "belowBar",
              color: (tr.pnl || 0) >= 0 ? "#089981" : "#f23645",
              shape: "circle",
              text: `${tr.exitReason || "EXIT"}`,
            });
          }
        }
        mList.sort((a, b) => {
          if (typeof a.time === "number" && typeof b.time === "number") return a.time - b.time;
          return String(a.time).localeCompare(String(b.time));
        });
        markersApiRef.current.setMarkers(mList);
      }
    }

    if (shouldFitRef.current) {
      shouldFitRef.current = false;
      const applyTvViewport = () => {
        try {
          const chart = chartRef.current;
          if (!chart) return;
          chart.priceScale("right").applyOptions({ autoScale: true });
          const ts = chart.timeScale();
          if (displayCandles.length > 135) {
            ts.setVisibleLogicalRange({
              from: displayCandles.length - 120,
              to: displayCandles.length - 1 + 10,
            });
          } else {
            ts.fitContent();
          }
          notifyOverlaySync();
        } catch {}
      };
      applyTvViewport();
      requestAnimationFrame(applyTvViewport);
    } else if (savedRangeRef.current) {
      try {
        chartRef.current?.timeScale().setVisibleLogicalRange(savedRangeRef.current);
      } catch {}
      savedRangeRef.current = null;
    }

    notifyOverlaySync();
  }, [
    chartEpoch,
    displayCandles,
    visibleCandles,
    chartStyle,
    indicators,
    showVolume,
    showTradeOverlays,
    showEma9,
    showEma20,
    showSma50,
    showSma200,
    showBb,
    showVwap,
    showSupertrend,
    showPivots,
    trades,
    symbol,
    replayActive,
    notifyOverlaySync,
  ]);

  // Keep right-axis TradingView-style Price + Countdown pill synchronized in real time (zero latency)
  useEffect(() => {
    const badge = livePriceBadgeRef.current;
    const mainS = mainSeriesRef.current;
    if (!badge) return;
    if (!currentCandle) {
      badge.setState({ price: null, isBullish: true, countdown: "", visible: false });
      return;
    }
    const isBullish = currentCandle.close >= currentCandle.open;
    badge.setState({
      price: currentCandle.close,
      isBullish,
      countdown: replayActive ? "" : candleCountdown,
      visible: true,
    });
    if (mainS) {
      try {
        mainS.applyOptions({
          priceLineColor: isBullish ? "#089981" : "#f23645",
        });
      } catch {}
    }
  }, [currentCandle, candleCountdown, replayActive, chartEpoch]);

  const hasLoadedCandles = allCandles.length > 0;

  // Real-time sub-second live streaming with automatic bar rollover, exact Heikin Ashi math, and OHLC reconciliation
  useEffect(() => {
    const expectedKey = `${symbol}::${interval}`;
    if (
      !hydrated ||
      replayActive ||
      !isMarketOpen ||
      !liveFeedOn ||
      !symbol ||
      !hasLoadedCandles ||
      dataKeyRef.current !== expectedKey
    ) {
      return;
    }
    let cancelled = false;
    let inFlight = false;
    let fallbackTimer: ReturnType<typeof setInterval> | null = null;
    let reconcileTimer: ReturnType<typeof setTimeout> | null = null;
    let es: EventSource | null = null;
    let binanceWs: WebSocket | null = null;
    let pendingBarRaf = 0;
    let queuedLiveBar: OhlcvCandle | null = null;
    // Smooth 2–3s micro-tick price queue: interpolates between real prices so bars glide instead of jumping
    const priceQueue: number[] = [];
    let queueTimer: ReturnType<typeof setInterval> | null = null;
    let lastVisualPrice: number | null = null;

    const drainPriceQueue = () => {
      if (cancelled || priceQueue.length === 0) {
        if (queueTimer) {
          clearInterval(queueTimer);
          queueTimer = null;
        }
        return;
      }
      const stepPrice = priceQueue.shift()!;
      const curWork = liveWorkingKeyRef.current === expectedKey ? liveWorkingBarRef.current : null;
      if (!curWork) return;
      lastVisualPrice = stepPrice;
      const steppedBar: OhlcvCandle = {
        ...curWork,
        high: Math.max(curWork.high, stepPrice),
        low: Math.min(curWork.low, stepPrice),
        close: stepPrice,
      };
      queuedLiveBar = steppedBar;
      if (!pendingBarRaf) {
        pendingBarRaf = requestAnimationFrame(() => {
          pendingBarRaf = 0;
          if (!cancelled && queuedLiveBar) {
            pushBarToChart(queuedLiveBar);
          }
        });
      }
    };

    const enqueueSmoothPrice = (targetPrice: number, targetBar: OhlcvCandle, flushNow = false) => {
      if (flushNow || lastVisualPrice === null || !Number.isFinite(lastVisualPrice)) {
        priceQueue.length = 0;
        lastVisualPrice = targetPrice;
        queuedLiveBar = targetBar;
        if (!pendingBarRaf) {
          pendingBarRaf = requestAnimationFrame(() => {
            pendingBarRaf = 0;
            if (!cancelled && queuedLiveBar) pushBarToChart(queuedLiveBar);
          });
        }
        return;
      }
      const from = lastVisualPrice;
      const diff = targetPrice - from;
      if (Math.abs(diff) < 1e-6) return;
      // Keep queue bounded to ~2.2 seconds (max 10 steps * ~220ms) so live price never lags behind reality
      priceQueue.length = 0;
      const steps = 10;
      for (let i = 1; i <= steps; i++) {
        // Ease-out step so movement starts responsive and settles gently
        const t = 1 - Math.pow(1 - i / steps, 2);
        priceQueue.push(from + diff * t);
      }
      if (!queueTimer) {
        drainPriceQueue();
        queueTimer = setInterval(drainPriceQueue, 220);
      }
    };
    const reconciledBuckets = new Set<string>();
    const isIntraday = /^\d+(m|h)$/i.test(interval);
    const tfRange = getTimeframeRange(interval);

    const scheduleClosedBarReconcile = (bucketKey: string) => {
      if (reconciledBuckets.has(bucketKey)) return;
      reconciledBuckets.add(bucketKey);
      if (reconcileTimer) clearTimeout(reconcileTimer);

      // Crypto: reconcile the last 3 official Binance klines (~80ms) so the just-closed candle settles to its exact O/H/L/C/V shape with ZERO refresh!
      const cMatch = symbol.toUpperCase().match(/^([A-Z0-9]+)-(USD|USDT)$/);
      if (cMatch) {
        const bnMap: Record<string, string> = {
          "1m": "1m",
          "3m": "3m",
          "5m": "5m",
          "15m": "15m",
          "30m": "30m",
          "1h": "1h",
          "4h": "4h",
          "1d": "1d",
          "1w": "1w",
          "1mo": "1M",
        };
        const bnIv = bnMap[interval.toLowerCase()];
        const bnSym = `${cMatch[1]}${cMatch[2] === "USDT" ? "USDT" : "USDC"}`;
        if (bnIv) {
          reconcileTimer = setTimeout(async () => {
            if (cancelled || dataKeyRef.current !== expectedKey) return;
            try {
              const resp = await fetch(`https://api.binance.com/api/v3/klines?symbol=${bnSym}&interval=${bnIv}&limit=4`);
              if (!resp.ok) return;
              const raw = (await resp.json()) as any[];
              if (!Array.isArray(raw) || raw.length === 0 || cancelled || dataKeyRef.current !== expectedKey) return;
              const official: OhlcvCandle[] = raw.map((k) => {
                const openSec = Math.floor(Number(k[0]) / 1000);
                const istSec = openSec + 19800;
                const dateStr = isIntraday
                  ? formatIstBucketDateStr(istSec)
                  : new Date(openSec * 1000).toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 10);
                return {
                  time: (isIntraday ? istSec : dateStr) as Time,
                  date: dateStr,
                  open: Number(k[1]),
                  high: Number(k[2]),
                  low: Number(k[3]),
                  close: Number(k[4]),
                  volume: Number(k[5] || 0),
                };
              });
              // Push exact settled closed bar(s) directly to the canvas series without flickering
              const tailOfficial = official[official.length - 1];
              if (tailOfficial) {
                const curWork = liveWorkingKeyRef.current === expectedKey ? liveWorkingBarRef.current : null;
                if (curWork && compareCandleTime(curWork.time, tailOfficial.time) === 0) {
                  liveWorkingBarRef.current = {
                    ...tailOfficial,
                    high: Math.max(tailOfficial.high, curWork.high),
                    low: Math.min(tailOfficial.low, curWork.low),
                    close: curWork.close,
                    volume: Math.max(tailOfficial.volume, curWork.volume),
                  };
                } else {
                  liveWorkingBarRef.current = { ...tailOfficial };
                }
                liveWorkingKeyRef.current = expectedKey;
              }
              React.startTransition(() => {
                setAllCandles((prev) => {
                  if (prev.length === 0) return prev;
                  const map = new Map<string, OhlcvCandle>();
                  for (const b of prev) map.set(String(b.time), b);
                  for (const ob of official) map.set(String(ob.time), ob);
                  const curWork = liveWorkingKeyRef.current === expectedKey ? liveWorkingBarRef.current : null;
                  if (curWork) map.set(String(curWork.time), { ...curWork });
                  shouldFitRef.current = false;
                  try {
                    const tsApi = chartRef.current?.timeScale();
                    if (tsApi) savedRangeRef.current = tsApi.getVisibleLogicalRange();
                  } catch {}
                  return ensureSortedUniqueCandles(Array.from(map.values()));
                });
              });
            } catch {}
          }, 1200);
        }
        return;
      }

      reconcileTimer = setTimeout(() => {
        if (cancelled || dataKeyRef.current !== expectedKey) return;
        apiFetch<any>(
          `/api/stocks/${encodeURIComponent(symbol)}/ohlcv?interval=${encodeURIComponent(interval)}&range=${encodeURIComponent(tfRange)}&fresh=1`
        )
          .then((res) => {
            if (cancelled || dataKeyRef.current !== expectedKey) return;
            const freshBarsRaw: OhlcvCandle[] = Array.isArray(res?.candles) ? res.candles : [];
            const freshBars = ensureSortedUniqueCandles(freshBarsRaw);
            if (freshBars.length === 0) return;
            const freshTail = freshBars[freshBars.length - 1];

            React.startTransition(() => {
              setAllCandles((prev) => {
                const newerLiveBars = prev.filter((b) => compareCandleTime(b.time, freshTail.time) > 0);
                const merged = [...freshBars, ...newerLiveBars];
                const curWork = liveWorkingKeyRef.current === expectedKey ? liveWorkingBarRef.current : null;
                if (curWork && merged.length > 0) {
                  const tailIdx = merged.length - 1;
                  const mergedTail = merged[tailIdx];
                  if (compareCandleTime(curWork.time, mergedTail.time) === 0) {
                    merged[tailIdx] = {
                      ...mergedTail,
                      high: Math.max(mergedTail.high, curWork.high),
                      low: Math.min(mergedTail.low, curWork.low),
                      close: curWork.close,
                      volume: Math.max(mergedTail.volume, curWork.volume),
                    };
                  } else if (compareCandleTime(curWork.time, mergedTail.time) > 0) {
                    merged.push({ ...curWork });
                  }
                  liveWorkingBarRef.current = { ...merged[merged.length - 1] };
                  liveWorkingKeyRef.current = expectedKey;
                }
                // Only skip state update when both the closed bar (O/H/L/C/V) and active tail match exactly
                if (
                  prev.length === merged.length &&
                  prev.length >= 2 &&
                  prev[prev.length - 1].close === merged[merged.length - 1].close &&
                  prev[prev.length - 2].open === merged[merged.length - 2].open &&
                  prev[prev.length - 2].high === merged[merged.length - 2].high &&
                  prev[prev.length - 2].low === merged[merged.length - 2].low &&
                  prev[prev.length - 2].close === merged[merged.length - 2].close &&
                  prev[prev.length - 2].volume === merged[merged.length - 2].volume
                ) {
                  return prev;
                }
                shouldFitRef.current = false;
                try {
                  const tsApi = chartRef.current?.timeScale();
                  if (tsApi) savedRangeRef.current = tsApi.getVisibleLogicalRange();
                } catch {}
                return ensureSortedUniqueCandles(merged);
              });
            });
          })
          .catch(() => {});
      }, 1200);
    };

    const pushBarToChart = (bar: OhlcvCandle) => {
      const mainS = mainSeriesRef.current;
      if (!mainS) return;
      const disp = displayCandlesRef.current;
      const dispTail = disp[disp.length - 1];
      if (dispTail && compareCandleTime(bar.time, dispTail.time) < 0) {
        return;
      }
      try {
        if (chartStyle === "area" || chartStyle === "line" || chartStyle === "baseline") {
          mainS.update({ time: bar.time, value: bar.close } as any);
        } else if (chartStyle === "heikin_ashi") {
          const prevHa =
            disp.length >= 2 && disp[disp.length - 1]?.time === bar.time
              ? disp[disp.length - 2]
              : disp[disp.length - 1];
          const haClose = +((bar.open + bar.high + bar.low + bar.close) / 4).toFixed(2);
          const haOpen = prevHa
            ? +((prevHa.open + prevHa.close) / 2).toFixed(2)
            : +((bar.open + bar.close) / 2).toFixed(2);
          const haHigh = Math.max(bar.high, haOpen, haClose);
          const haLow = Math.min(bar.low, haOpen, haClose);
          mainS.update({ time: bar.time, open: haOpen, high: haHigh, low: haLow, close: haClose } as any);
        } else {
          mainS.update({
            time: bar.time,
            open: bar.open,
            high: bar.high,
            low: bar.low,
            close: bar.close,
          } as any);
        }
        if (showVolumeRef.current && volumeSeriesRef.current) {
          volumeSeriesRef.current.update({
            time: bar.time,
            value: bar.volume,
            color: bar.close >= bar.open ? "rgba(8,153,129,0.38)" : "rgba(242,54,69,0.38)",
          } as any);
        }
      } catch {}
    };

    const applyIncomingTick = (d: any) => {
      if (cancelled || dataKeyRef.current !== expectedKey) return;
      if (!getSymbolMarketStatus(symbol).isOpen) return;
      const price = Number(d?.price);
      if (!price || Number.isNaN(price)) return;

      const curCandles = allCandlesRef.current;
      if (curCandles.length === 0) return;
      const prevTail =
        (liveWorkingKeyRef.current === expectedKey ? liveWorkingBarRef.current : null) ||
        curCandles[curCandles.length - 1];

      setLiveTick((prev) => {
        const prevP = prev?.price ?? prevTail.close ?? price;
        const flash = price > prevP ? "up" : price < prevP ? "down" : prev?.flash ?? null;
        return {
          price,
          open: Number(d.open || price),
          high: Number(d.high || price),
          low: Number(d.low || price),
          volume: Number(d.volume || 0),
          change: Number(d.change || 0),
          changePct: Number(d.change_pct || 0),
          flash,
        };
      });

      // Compute exact target candle bucket time
      let rolled = false;
      let updatedBar: OhlcvCandle = { ...prevTail };

      if (isIntraday && ((typeof d.market_time_ist === "number" && d.market_time_ist > 0) || isCryptoSymbol(symbol) || symbol.endsWith("=X") || symbol.endsWith("=F"))) {
        const nowIstSec = Math.floor(Date.now() / 1000) + 19800;
        const incomingIstSec =
          typeof d.market_time_ist === "number" && d.market_time_ist > 0
            ? Number(d.market_time_ist)
            : typeof d.timestamp === "number" && d.timestamp > 0
            ? Math.floor(Number(d.timestamp)) + 19800
            : nowIstSec;
        const nowIstDate = new Date((nowIstSec - 19800) * 1000).toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 10);
        const isGlobalContinuous = isCryptoSymbol(symbol) || symbol.endsWith("=X") || symbol.endsWith("=F");
        const symStatus = getSymbolMarketStatus(symbol);
        const isAfterClose = !isGlobalContinuous && !symStatus.isOpen;
        const inTodaySession =
          isGlobalContinuous || (String(prevTail.date || "").startsWith(nowIstDate) && symStatus.isOpen);
        const effectiveIstSec = inTodaySession
          ? Math.max(incomingIstSec, nowIstSec)
          : incomingIstSec;
        const targetBucket = snapIstBucketStart(effectiveIstSec, interval);
        const curBucket = Number(prevTail.time);
        if (targetBucket > curBucket && !isAfterClose) {
          rolled = true;
          updatedBar = {
            time: targetBucket as Time,
            date: formatIstBucketDateStr(targetBucket),
            open: price,
            high: price,
            low: price,
            close: price,
            volume: 0,
          };
        } else {
          updatedBar = {
            ...prevTail,
            high: Math.max(prevTail.high, price),
            low: Math.min(prevTail.low, price),
            close: price,
          };
        }
      } else if (interval === "1d" && typeof d.market_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.market_date)) {
        const targetDate = d.market_date;
        const curDate = String(prevTail.time);
        if (targetDate > curDate) {
          rolled = true;
          const dOpen = Number(d.open || price);
          const dHigh = Math.max(dOpen, price, Number(d.high || price));
          const dLow = Math.min(dOpen, price, Number(d.low || price));
          updatedBar = {
            time: targetDate as Time,
            date: targetDate,
            open: dOpen,
            high: dHigh,
            low: dLow,
            close: price,
            volume: Number(d.volume || 0),
          };
        } else {
          updatedBar = {
            ...prevTail,
            high: Math.max(prevTail.high, Number(d.high || price), price),
            low: Math.min(prevTail.low, Number(d.low || price), price),
            close: price,
            volume: Number(d.volume || prevTail.volume || 0),
          };
        }
      } else {
        updatedBar = {
          ...prevTail,
          high: Math.max(prevTail.high, price),
          low: Math.min(prevTail.low, price),
          close: price,
        };
      }

      liveWorkingBarRef.current = updatedBar;
      liveWorkingKeyRef.current = expectedKey;
      // Smooth 2–3s queued glide for ticks within the active candle; instant exact render on candle roll
      enqueueSmoothPrice(updatedBar.close, updatedBar, rolled);

      if (rolled) {
        shouldFitRef.current = false;
        try {
          const tsApi = chartRef.current?.timeScale();
          const rng = tsApi?.getVisibleLogicalRange();
          if (rng) {
            const atRightEdge = rng.to >= curCandles.length - 3;
            savedRangeRef.current = atRightEdge ? { from: rng.from + 1, to: rng.to + 1 } : rng;
          }
        } catch {}
        // Non-blocking transition so new candle creation NEVER freezes the chart UI
        React.startTransition(() => {
          setAllCandles((prev) => {
            if (prev.length === 0) return prev;
            const lastIdx = prev.length - 1;
            const cmp = compareCandleTime(updatedBar.time, prev[lastIdx].time);
            if (cmp < 0) return prev;
            if (cmp === 0) return [...prev.slice(0, -1), updatedBar];
            return [...prev, updatedBar];
          });
        });
        scheduleClosedBarReconcile(String(updatedBar.time));
      }
    };

    const pollLiveTick = async () => {
      if (cancelled || inFlight || dataKeyRef.current !== expectedKey) return;
      inFlight = true;
      try {
        const res = await fetch(`${getApiBase()}/api/stocks/${encodeURIComponent(symbol)}/live-tick`, {
          cache: "no-store",
        });
        if (res.ok) {
          applyIncomingTick(await res.json());
        }
      } catch {
      } finally {
        inFlight = false;
      }
    };

    const startFallbackPolling = () => {
      if (fallbackTimer || cancelled) return;
      pollLiveTick();
      fallbackTimer = setInterval(pollLiveTick, 750);
    };

    const startSseOrPolling = () => {
      if (cancelled || es) return;
      if (typeof EventSource !== "undefined") {
        try {
          es = new EventSource(`${getApiBase()}/api/stocks/${encodeURIComponent(symbol)}/live-stream`);
          es.onmessage = (ev) => {
            try {
              applyIncomingTick(JSON.parse(ev.data));
            } catch {}
          };
          es.onerror = () => {
            try {
              es?.close();
            } catch {}
            es = null;
            startFallbackPolling();
          };
        } catch {
          startFallbackPolling();
        }
      } else {
        startFallbackPolling();
      }
    };

    // Real-time direct Binance WebSocket for Crypto pairs (*-USD uses USDC 1:1 real USD; *-USDT uses USDT)
    const cryptoMatch = symbol.toUpperCase().match(/^([A-Z0-9]+)-(USD|USDT)$/);
    if (cryptoMatch && typeof WebSocket !== "undefined") {
      const wsQuote = cryptoMatch[2] === "USDT" ? "usdt" : "usdc";
      const wsSym = `${cryptoMatch[1].toLowerCase()}${wsQuote}`;
      let gotWsTick = false;
      try {
        binanceWs = new WebSocket(`wss://stream.binance.com:9443/ws/${wsSym}@trade`);
        const guardTimer = setTimeout(() => {
          if (!cancelled && !gotWsTick) startSseOrPolling();
        }, 2500);
        binanceWs.onmessage = (ev) => {
          if (cancelled) return;
          try {
            const msg = JSON.parse(ev.data);
            const p = Number(msg?.p);
            if (Number.isFinite(p) && p > 0) {
              gotWsTick = true;
              clearTimeout(guardTimer);
              const utcSec = msg?.T ? msg.T / 1000 : Date.now() / 1000;
              const istSec = Math.floor(utcSec) + 19800;
              const istDate = new Date(utcSec * 1000).toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 10);
              applyIncomingTick({
                symbol,
                price: p,
                timestamp: utcSec,
                market_time_ist: istSec,
                market_date: istDate,
                market_open: true,
              });
            }
          } catch {}
        };
        binanceWs.onerror = () => {
          clearTimeout(guardTimer);
          startSseOrPolling();
        };
        binanceWs.onclose = () => {
          clearTimeout(guardTimer);
          if (!cancelled) startSseOrPolling();
        };
      } catch {
        startSseOrPolling();
      }
    } else {
      startSseOrPolling();
    }

    return () => {
      cancelled = true;
      priceQueue.length = 0;
      if (queueTimer) clearInterval(queueTimer);
      if (pendingBarRaf) cancelAnimationFrame(pendingBarRaf);
      if (binanceWs) {
        try {
          binanceWs.close();
        } catch {}
      }
      if (es) {
        try {
          es.close();
        } catch {}
      }
      if (fallbackTimer) clearInterval(fallbackTimer);
      if (reconcileTimer) clearTimeout(reconcileTimer);
    };
  }, [hydrated, replayActive, isMarketOpen, liveFeedOn, symbol, interval, chartStyle, hasLoadedCandles]);

  // Evaluate Stop-Loss / Target hits during Replay
  const evaluateCandleOnOpenTrades = useCallback(
    (bar: OhlcvCandle) => {
      const toSync: { tr: PaperTrade; hitPrice: number; hitReason: string }[] = [];
      setTrades((prev) => {
        let changed = false;
        let cashDelta = 0;
        let notice = "";
        const next = prev.map((tr) => {
          if (tr.symbol !== symbol || tr.status !== "OPEN") return tr;
          if (tr.entryTime === bar.time) return tr;

          let hitPrice: number | null = null;
          let hitReason = "";
          if (tr.side === "LONG") {
            if (tr.sl && bar.low <= tr.sl) {
              hitPrice = tr.sl;
              hitReason = "SL Hit";
            } else if (tr.tp && bar.high >= tr.tp) {
              hitPrice = tr.tp;
              hitReason = "TP Hit";
            }
          } else {
            if (tr.sl && bar.high >= tr.sl) {
              hitPrice = tr.sl;
              hitReason = "SL Hit";
            } else if (tr.tp && bar.low <= tr.tp) {
              hitPrice = tr.tp;
              hitReason = "TP Hit";
            }
          }
          if (hitPrice === null) return tr;

          changed = true;
          toSync.push({ tr, hitPrice, hitReason });
          const rawPnl =
            tr.side === "LONG" ? (hitPrice - tr.entryPrice) * tr.qty : (tr.entryPrice - hitPrice) * tr.qty;
          const pnl = +rawPnl.toFixed(2);
          const margin = tr.entryPrice * tr.qty;
          cashDelta += toAccountInr(margin + pnl, tr.symbol);
          const retPct = margin > 0 ? +((pnl / margin) * 100).toFixed(2) : 0;
          const fmtMoney = (v: number) => (isUsdMarket ? formatUSD(v) : formatINR(v));
          notice = `${hitReason} on ${symbol} @ ${fmtMoney(hitPrice)} (${pnl >= 0 ? "+" : "-"}${fmtMoney(Math.abs(pnl))})`;
          return {
            ...tr,
            status: "CLOSED" as const,
            exitPrice: hitPrice,
            exitDate: bar.date,
            exitTime: bar.time,
            exitReason: hitReason,
            pnl,
            returnPct: retPct,
          };
        });
        if (changed) {
          setPaperCash((c) => +(c + cashDelta).toFixed(2));
          if (notice) setPracticeMsg(notice);
          queueMicrotask(() => {
            for (const item of toSync) {
              syncCloseToVirtualAccount(item.tr, item.hitPrice, item.hitReason);
            }
          });
          return next;
        }
        return prev;
      });
    },
    [symbol, isUsdMarket, syncCloseToVirtualAccount]
  );

  // Auto-close OPEN trades in real time when live price touches Stop-Loss or Target (same candle or later!)
  useEffect(() => {
    if (replayActive) return;
    const price = liveTick?.price;
    if (!price || !Number.isFinite(price) || price <= 0) return;

    const toSync: { tr: PaperTrade; hitPrice: number; hitReason: string }[] = [];
    setTrades((prev) => {
      let changed = false;
      let cashDelta = 0;
      let notice = "";
      const nowDateStr = new Date().toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }).slice(0, 16);
      const next = prev.map((tr) => {
        if (tr.symbol !== symbol || tr.status !== "OPEN") return tr;

        let hitPrice: number | null = null;
        let hitReason = "";
        if (tr.side === "LONG") {
          if (tr.sl && price <= tr.sl) {
            hitPrice = tr.sl;
            hitReason = "SL Hit";
          } else if (tr.tp && price >= tr.tp) {
            hitPrice = tr.tp;
            hitReason = "TP Hit";
          }
        } else {
          if (tr.sl && price >= tr.sl) {
            hitPrice = tr.sl;
            hitReason = "SL Hit";
          } else if (tr.tp && price <= tr.tp) {
            hitPrice = tr.tp;
            hitReason = "TP Hit";
          }
        }
        if (hitPrice === null) return tr;

        changed = true;
        toSync.push({ tr, hitPrice, hitReason });
        const rawPnl =
          tr.side === "LONG" ? (hitPrice - tr.entryPrice) * tr.qty : (tr.entryPrice - hitPrice) * tr.qty;
        const pnl = +rawPnl.toFixed(2);
        const margin = tr.entryPrice * tr.qty;
        cashDelta += toAccountInr(margin + pnl, tr.symbol);
        const retPct = margin > 0 ? +((pnl / margin) * 100).toFixed(2) : 0;
        const fmtMoney = (v: number) => (isUsdMarket ? formatUSD(v) : formatINR(v));
        notice = `${hitReason} on ${symbol} @ ${fmtMoney(hitPrice)} (${pnl >= 0 ? "+" : "-"}${fmtMoney(Math.abs(pnl))})`;
        return {
          ...tr,
          status: "CLOSED" as const,
          exitPrice: hitPrice,
          exitDate: nowDateStr,
          exitTime: Math.floor(Date.now() / 1000) as Time,
          exitReason: hitReason,
          pnl,
          returnPct: retPct,
        };
      });
      if (!changed) return prev;
      setPaperCash((c) => +(c + cashDelta).toFixed(2));
      if (notice) setPracticeMsg(notice);
      queueMicrotask(() => {
        for (const item of toSync) {
          syncCloseToVirtualAccount(item.tr, item.hitPrice, item.hitReason);
        }
      });
      return next;
    });
  }, [liveTick?.price, replayActive, symbol, isUsdMarket, syncCloseToVirtualAccount]);

  const scrollReplayCandleIntoView = useCallback((targetIdx: number) => {
    const ch = chartRef.current;
    const ts = ch?.timeScale();
    if (!ch || !ts) return;
    try {
      ch.priceScale("right").applyOptions({ autoScale: true });
      const rng = ts.getVisibleLogicalRange();
      if (!rng) return;
      const span = Math.max(12, rng.to - rng.from);
      const rightEdgePad = Math.max(4, Math.min(12, Math.round(span * 0.08)));
      const leftEdgePad = Math.max(2, Math.min(8, Math.round(span * 0.05)));
      // Only shift smoothly by the exact delta needed (never jump 15-20 bars forward during Play!)
      if (targetIdx > rng.to - rightEdgePad) {
        const delta = targetIdx - (rng.to - rightEdgePad);
        ts.setVisibleLogicalRange({
          from: rng.from + delta,
          to: rng.to + delta,
        });
      } else if (targetIdx < rng.from + leftEdgePad) {
        const delta = (rng.from + leftEdgePad) - targetIdx;
        ts.setVisibleLogicalRange({
          from: rng.from - delta,
          to: rng.to - delta,
        });
      }
      notifyOverlaySync();
    } catch {}
  }, [notifyOverlaySync]);

  // Smoothly follow replay candle on slider drag, Play, +1/-1, and +10/-10 whenever it leaves the visible area
  useEffect(() => {
    if (!replayActive || preservedReplayRangeRef.current) return;
    scrollReplayCandleIntoView(replayIdx);
  }, [replayActive, replayIdx, scrollReplayCandleIntoView]);

  const stepForward = useCallback(() => {
    setReplayIdx((prev) => {
      if (prev >= allCandles.length - 1) {
        setIsPlaying(false);
        return prev;
      }
      const next = prev + 1;
      const bar = allCandles[next];
      if (bar) evaluateCandleOnOpenTrades(bar);
      return next;
    });
  }, [allCandles, evaluateCandleOnOpenTrades]);

  const stepBack = useCallback(() => {
    setIsPlaying(false);
    setReplayIdx((prev) => Math.max(replayStartIdx, prev - 1));
  }, [replayStartIdx]);

  useEffect(() => {
    if (!replayActive || !isPlaying) return;
    const id = setInterval(stepForward, speedMs);
    return () => clearInterval(id);
  }, [replayActive, isPlaying, speedMs, stepForward]);

  useEffect(() => {
    if (!replayActive) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.code === "Space") {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setIsPlaying(false);
        stepForward();
      } else if (e.key === "ArrowLeft") {
        stepBack();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [replayActive, stepForward, stepBack]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await (rootRef.current || document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setIsFullscreen((f) => !f);
    }
  };

  const applyBottomRange = (r: { label: string; barsBack: number; preferredTf?: string }) => {
    if (r.preferredTf && r.preferredTf !== interval) {
      setIntervalKey(r.preferredTf);
      return;
    }
    const ts = chartRef.current?.timeScale();
    if (!ts || visibleCandles.length === 0) return;
    if (r.barsBack >= visibleCandles.length) {
      ts.fitContent();
    } else {
      const to = visibleCandles.length - 1 + 4;
      const from = Math.max(0, visibleCandles.length - r.barsBack);
      ts.setVisibleLogicalRange({ from, to });
    }
  };

  // Load user's server-side Virtual Trading Accounts so every created account appears on the chart
  useEffect(() => {
    if (!token) {
      setVirtualAccounts([]);
      setActiveVirtualAccId(null);
      return;
    }
    let alive = true;
    apiFetch<{ accounts: any[] }>("/api/virtual-accounts", {}, token)
      .then((res) => {
        if (!alive) return;
        const list = Array.isArray(res?.accounts) ? res.accounts : [];
        setVirtualAccounts(list);
        if (list.length > 0) {
          let savedId: number | null = null;
          try {
            const raw = localStorage.getItem("stockintel_active_va_id");
            if (raw) savedId = Number(raw);
          } catch {}
          const found = list.find((a) => a.id === savedId);
          setActiveVirtualAccId(found ? found.id : list[0].id);
        } else {
          setActiveVirtualAccId(null);
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [token]);

  // Paper Trade Orders
  const openPaperTrade = (side: "LONG" | "SHORT") => {
    if (!currentCandle) return;
    const rawQty = Number(qtyInput);
    const qty = isUsdMarket
      ? rawQty > 0 && Number.isFinite(rawQty)
        ? +rawQty.toFixed(6)
        : 0
      : Math.max(1, Math.floor(rawQty || 0));
    if (qty <= 0) {
      setPracticeMsg("Enter a valid quantity greater than 0.");
      return;
    }
    const entry = currentCandle.close;
    const cost = +(qty * entry).toFixed(2);
    const costInrCheck = toAccountInr(cost, symbol);
    const availableToCheck = activeVirtualAcc ? Number(activeVirtualAcc.available_balance) : paperCash;
    if (costInrCheck > availableToCheck + 0.01) {
      const maxQty = isUsdMarket
        ? Math.floor((availableToCheck / (entry * usdInrRate)) * 10000) / 10000
        : Math.floor(availableToCheck / entry);
      setTradeDrawerOpen(true);
      setPracticeMsg(
        `Insufficient balance (${formatINR(availableToCheck, 0)}${activeVirtualAcc ? ` in ${activeVirtualAcc.name}` : ""}) for ${qty} qty (${formatINR(costInrCheck, 0)}). Max qty: ${maxQty}`
      );
      return;
    }
    const existingOpen = trades.find((t) => t.symbol === symbol && t.status === "OPEN");
    if (existingOpen) {
      setTradeDrawerOpen(true);
      setPracticeMsg(`Close active ${existingOpen.side} trade on ${symbol} first.`);
      return;
    }
    const sl = slInput.trim() ? Number(slInput) : undefined;
    const tp = tpInput.trim() ? Number(tpInput) : undefined;
    if (token && activeVirtualAcc) {
      apiFetch<{ account: any }>(
        `/api/virtual-accounts/${activeVirtualAcc.id}/orders`,
        {
          method: "POST",
          body: JSON.stringify({
            symbol,
            exchange: "NSE",
            side: side === "LONG" ? "BUY" : "SELL",
            order_type: "MARKET",
            quantity: qty,
            price: entry,
            stop_loss: sl && sl > 0 ? sl : undefined,
            target: tp && tp > 0 ? tp : undefined,
            is_replay: replayActive,
          }),
        },
        token
      )
        .then((res) => {
          if (res?.account) {
            setVirtualAccounts((prev) => prev.map((a) => (a.id === res.account.id ? res.account : a)));
            setPaperCash(Number(res.account.available_balance));
            setPracticeMsg(
              `Invested in "${res.account.name}" · ${side === "LONG" ? "BUY" : "SELL"} ${qty} ${symbol} @ ${formatINR(entry)} · Avail: ${formatINR(res.account.available_balance, 0)}`
            );
          }
        })
        .catch((e: any) => {
          setPracticeMsg(e?.message || `Failed to save order in ${activeVirtualAcc.name}`);
        });
    }
    const costInr = toAccountInr(cost, symbol);
    const availInr = activeVirtualAcc ? Number(activeVirtualAcc.available_balance) : paperCash;
    if (!activeVirtualAcc && costInr > availInr + 0.01) {
      const maxQty = isUsdMarket
        ? Math.floor((availInr / (entry * usdInrRate)) * 10000) / 10000
        : Math.floor(availInr / entry);
      setPracticeMsg(
        `Insufficient balance: need ${formatINR(costInr, 0)}, have ${formatINR(availInr, 0)}. Max qty: ${maxQty}`
      );
      return;
    }
    const newTrade: PaperTrade = {
      id: `${Date.now()}`,
      symbol,
      interval,
      side,
      qty,
      entryPrice: entry,
      entryDate: currentCandle.date,
      entryTime: currentCandle.time,
      sl: sl && sl > 0 ? sl : undefined,
      tp: tp && tp > 0 ? tp : undefined,
      status: "OPEN",
    };
    setPaperCash((c) => +(c - costInr).toFixed(2));
    setTrades((prev) => [newTrade, ...prev]);
    setPracticeMsg(`${side} ${qty} ${symbol} @ ${isUsdMarket ? formatUSD(entry) : formatINR(entry)}`);
  };

  const closeOpenTrade = (tradeId: string) => {
    if (!currentCandle) return;
    const exitPrice = currentCandle.close;
    const targetTrade = trades.find((t) => t.id === tradeId && t.status === "OPEN");
    setTrades((prev) =>
      prev.map((t) => {
        if (t.id !== tradeId || t.status !== "OPEN") return t;
        const rawPnl = t.side === "LONG" ? (exitPrice - t.entryPrice) * t.qty : (t.entryPrice - exitPrice) * t.qty;
        const pnl = +rawPnl.toFixed(2);
        const margin = t.entryPrice * t.qty;
        setPaperCash((c) => +(c + toAccountInr(margin + pnl, t.symbol)).toFixed(2));
        const fmtT = (v: number) => (isGlobalNonIndianSymbol(t.symbol) ? formatUSD(v) : formatINR(v));
        setPracticeMsg(`Closed ${t.side} @ ${fmtT(exitPrice)} (${pnl >= 0 ? "+" : "-"}${fmtT(Math.abs(pnl))})`);
        return {
          ...t,
          status: "CLOSED",
          exitPrice,
          exitDate: currentCandle.date,
          exitTime: currentCandle.time,
          exitReason: "Manual Exit",
          pnl,
          returnPct: margin > 0 ? +((pnl / margin) * 100).toFixed(2) : 0,
        };
      })
    );
    if (targetTrade) {
      syncCloseToVirtualAccount(targetTrade, exitPrice, "Manual Exit");
    }
  };

  const autoFillAtrSlTp = (side: "LONG" | "SHORT") => {
    if (!currentCandle) return;
    const atr = latestAtr || Math.max(1, currentCandle.close * 0.015);
    const sl = side === "LONG" ? currentCandle.close - 1.5 * atr : currentCandle.close + 1.5 * atr;
    const tp = side === "LONG" ? currentCandle.close + 3.0 * atr : currentCandle.close - 3.0 * atr;
    setSlInput(sl.toFixed(2));
    setTpInput(tp.toFixed(2));
  };

  const resetPracticeAccount = () => {
    setPaperCash(100000);
    setTrades([]);
    setPracticeMsg("Virtual balance reset to ₹1,00,000.");
  };

  // Load pending orders & open positions for the active virtual account so chart overlays stay synced
  const refreshVirtualAccountState = useCallback(
    (accId?: number | null) => {
      const targetId = accId ?? activeVirtualAccId;
      if (!token || !targetId) {
        setVirtualPendingOrders([]);
        setVirtualOpenPositions([]);
        return;
      }
      apiFetch<{ account?: any; orders?: any[]; positions?: any[]; trades?: any[] }>(
        `/api/virtual-accounts/${targetId}`,
        {},
        token
      )
        .then((res) => {
          if (res?.account) {
            setVirtualAccounts((prev) => prev.map((a) => (a.id === res.account.id ? res.account : a)));
            setPaperCash(Number(res.account.available_balance));
          }
          const serverPending = Array.isArray(res?.orders)
            ? res.orders.filter((o: any) => o.status === "PENDING")
            : [];
          const serverOpen = Array.isArray(res?.positions) ? res.positions : [];
          const serverClosedTrades = Array.isArray(res?.trades) ? res.trades : [];
          setVirtualPendingOrders(serverPending);
          setVirtualOpenPositions(serverOpen);

          // Two-way sync: if a position was closed from My Trading Account tab, close it on the chart too!
          setTrades((prev) => {
            let changed = false;
            const next = prev.map((tr) => {
              if (tr.status !== "OPEN") return tr;
              const stillOpen = serverOpen.some(
                (p: any) =>
                  String(p.symbol).toUpperCase() === String(tr.symbol).toUpperCase() &&
                  String(p.side).toUpperCase() === String(tr.side).toUpperCase()
              );
              if (stillOpen) return tr;
              changed = true;
              const matched = serverClosedTrades.find(
                (ct: any) =>
                  String(ct.symbol).toUpperCase() === String(tr.symbol).toUpperCase() &&
                  String(ct.side).toUpperCase() === String(tr.side).toUpperCase()
              );
              const exitP = matched ? Number(matched.exit_price) : tr.entryPrice;
              const netPnl = matched ? Number(matched.net_pnl) : 0;
              const margin = tr.entryPrice * tr.qty;
              return {
                ...tr,
                status: "CLOSED" as const,
                exitPrice: exitP,
                exitReason: "Closed in Account",
                pnl: netPnl,
                returnPct: margin > 0 ? +((netPnl / margin) * 100).toFixed(2) : 0,
              };
            });
            return changed ? next : prev;
          });
        })
        .catch(() => {});
    },
    [token, activeVirtualAccId]
  );

  useEffect(() => {
    refreshVirtualAccountState(activeVirtualAccId);
  }, [activeVirtualAccId, token, refreshVirtualAccountState]);

  // Also re-sync when returning to this browser tab (e.g. after closing a position in My Trading Account)
  useEffect(() => {
    if (!token || !activeVirtualAccId) return;
    const onFocus = () => refreshVirtualAccountState(activeVirtualAccId);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [token, activeVirtualAccId, refreshVirtualAccountState]);

  const handleDirectChartOrder = (payload: {
    side: "BUY" | "SELL";
    orderType: "MARKET" | "LIMIT" | "SL";
    qty: number;
    price: number;
    sl?: number;
    tp?: number;
  }) => {
    const rawQ = Number(payload.qty);
    const qty = isUsdMarket
      ? (Number.isFinite(rawQ) && rawQ > 0 ? +rawQ.toFixed(6) : 0.1)
      : Math.max(1, Math.floor(rawQ));
    const price = +payload.price.toFixed(2);
    const fx = isUsdMarket ? usdInrRate : 1;
    const priceInr = +(price * fx).toFixed(2);
    const cost = +(qty * priceInr).toFixed(2);
    const availableToCheck = activeVirtualAcc ? Number(activeVirtualAcc.available_balance) : paperCash;

    if (payload.orderType === "MARKET") {
      if (cost > availableToCheck) {
        setPracticeMsg(
          isUsdMarket
            ? `Insufficient balance (${formatUSD(inrToUsd(availableToCheck, usdInrRate))} / ${formatINR(availableToCheck, 0)}) for ${qty} ${symbol} (${formatUSD(qty * price)} / ${formatINR(cost, 0)}).`
            : `Insufficient balance (${formatINR(availableToCheck)}) for ${qty} ${symbol} (${formatINR(cost)}).`
        );
        return;
      }
      const existingOpen = trades.find((t) => t.symbol === symbol && t.status === "OPEN");
      if (existingOpen && existingOpen.side === (payload.side === "BUY" ? "LONG" : "SHORT")) {
        setPracticeMsg(`You already have an open ${existingOpen.side} trade on ${symbol}.`);
        return;
      }
      if (token && activeVirtualAcc) {
        apiFetch<{ account?: any }>(
          `/api/virtual-accounts/${activeVirtualAcc.id}/orders`,
          {
            method: "POST",
            body: JSON.stringify({
              symbol,
              exchange: isUsdMarket ? "GLOBAL" : "NSE",
              side: payload.side,
              order_type: "MARKET",
              quantity: qty,
              price: priceInr,
              stop_loss: payload.sl ? +(payload.sl * fx).toFixed(2) : undefined,
              target: payload.tp ? +(payload.tp * fx).toFixed(2) : undefined,
              is_replay: replayActive,
            }),
          },
          token
        )
          .then((res) => {
            if (res?.account) {
              setVirtualAccounts((prev) => prev.map((a) => (a.id === res.account.id ? res.account : a)));
              setPaperCash(Number(res.account.available_balance));
            }
            refreshVirtualAccountState(activeVirtualAcc.id);
          })
          .catch((e: any) => setPracticeMsg(e?.message || "Order failed."));
      }
      const side: "LONG" | "SHORT" = payload.side === "BUY" ? "LONG" : "SHORT";
      const newTrade: PaperTrade = {
        id: `${Date.now()}`,
        symbol,
        interval,
        side,
        qty,
        entryPrice: price,
        entryDate: currentCandle?.date || new Date().toISOString().slice(0, 10),
        entryTime: currentCandle?.time || (Math.floor(Date.now() / 1000) as Time),
        sl: payload.sl,
        tp: payload.tp,
        status: "OPEN",
      };
      setPaperCash((c) => +(c - toAccountInr(cost, symbol)).toFixed(2));
      setTrades((prev) => [newTrade, ...prev]);
      setPracticeMsg(`${payload.side} ${qty} ${symbol} @ ${formatINR(price)}`);
      return;
    }

    // Pending LIMIT / SL order (saved in Virtual Trading Account)
    if (!token || !activeVirtualAcc) {
      setPracticeMsg("Sign in and select a Virtual Trading Account to place pending Limit/Stop orders.");
      return;
    }
    apiFetch<{ account?: any; order_id?: number }>(
      `/api/virtual-accounts/${activeVirtualAcc.id}/orders`,
      {
        method: "POST",
        body: JSON.stringify({
          symbol,
          exchange: "NSE",
          side: payload.side,
          order_type: payload.orderType,
          quantity: qty,
          price,
          stop_loss: payload.sl,
          target: payload.tp,
          is_replay: replayActive,
        }),
      },
      token
    )
      .then((res) => {
        setPracticeMsg(
          `Pending ${payload.side} ${payload.orderType} placed: ${qty} ${symbol} @ ${formatINR(price)}`
        );
        if (res?.account) {
          setVirtualAccounts((prev) => prev.map((a) => (a.id === res.account.id ? res.account : a)));
          setPaperCash(Number(res.account.available_balance));
        }
        refreshVirtualAccountState(activeVirtualAcc.id);
      })
      .catch((e: any) => setPracticeMsg(e?.message || "Failed to place pending order."));
  };

  const handlePartialCloseTrade = (tradeId: string, closeQty: number, exitPrice: number) => {
    const tr = trades.find((t) => t.id === tradeId && t.status === "OPEN");
    if (!tr) return;
    const qty = Math.max(1, Math.min(tr.qty, Math.floor(closeQty)));
    const isFull = qty >= tr.qty;
    const rawPnl = tr.side === "LONG" ? (exitPrice - tr.entryPrice) * qty : (tr.entryPrice - exitPrice) * qty;
    const pnl = +rawPnl.toFixed(2);
    const margin = tr.entryPrice * qty;

    setPaperCash((c) => +(c + toAccountInr(margin + pnl, tr.symbol)).toFixed(2));
    if (isFull) {
      setTrades((prev) =>
        prev.map((x) =>
          x.id === tradeId
            ? {
                ...x,
                status: "CLOSED" as const,
                exitPrice,
                exitDate: currentCandle?.date,
                exitTime: currentCandle?.time,
                exitReason: "Manual Exit",
                pnl,
                returnPct: margin > 0 ? +((pnl / margin) * 100).toFixed(2) : 0,
              }
            : x
        )
      );
    } else {
      const closedPart: PaperTrade = {
        ...tr,
        id: `${Date.now()}-part`,
        qty,
        status: "CLOSED",
        exitPrice,
        exitDate: currentCandle?.date,
        exitTime: currentCandle?.time,
        exitReason: `Partial (${qty} sh)`,
        pnl,
        returnPct: margin > 0 ? +((pnl / margin) * 100).toFixed(2) : 0,
      };
      setTrades((prev) => [
        closedPart,
        ...prev.map((x) => (x.id === tradeId ? { ...x, qty: x.qty - qty } : x)),
      ]);
    }
    setPracticeMsg(`Closed ${qty} ${tr.symbol} @ ${formatINR(exitPrice)} (${pnl >= 0 ? "+" : ""}${formatINR(pnl)})`);

    if (token && activeVirtualAcc) {
      const closeFx = isGlobalNonIndianSymbol(tr.symbol) ? usdInrRate : 1;
      apiFetch<{ account?: any; closed_trade?: any }>(
        `/api/virtual-accounts/${activeVirtualAcc.id}/orders`,
        {
          method: "POST",
          body: JSON.stringify({
            symbol: tr.symbol,
            exchange: closeFx > 1 ? "GLOBAL" : "NSE",
            side: tr.side === "LONG" ? "SELL" : "BUY",
            order_type: "MARKET",
            quantity: qty,
            price: +(exitPrice * closeFx).toFixed(2),
            is_replay: replayActive,
          }),
        },
        token
      )
        .then((res) => {
          if (res?.account) {
            setVirtualAccounts((prev) => prev.map((a) => (a.id === res.account.id ? res.account : a)));
            setPaperCash(Number(res.account.available_balance));
          }
          if (res?.closed_trade && typeof res.closed_trade.net_pnl === "number") {
            const net = +res.closed_trade.net_pnl.toFixed(2);
            setPracticeMsg(
              `Closed ${qty} ${tr.symbol} in "${res?.account?.name || activeVirtualAcc.name}" @ ${formatINR(exitPrice)} (Net ${net >= 0 ? "+" : ""}${formatINR(net)})`
            );
          }
          refreshVirtualAccountState(activeVirtualAcc.id);
        })
        .catch((e: any) => setPracticeMsg(e?.message || "Failed to sync close."));
    }
  };

  const handleUpdateTradeSlTp = (tradeId: string, sl?: number, tp?: number) => {
    setTrades((prev) => prev.map((t) => (t.id === tradeId ? { ...t, sl, tp } : t)));
    const tr = trades.find((t) => t.id === tradeId);
    if (tr && token && activeVirtualAcc) {
      const matchPos = virtualOpenPositions.find(
        (p) => p.symbol === tr.symbol && p.side === tr.side && p.status === "OPEN"
      );
      if (matchPos) {
        apiFetch(
          `/api/virtual-accounts/${activeVirtualAcc.id}/positions/${matchPos.id}`,
          { method: "PATCH", body: JSON.stringify({ stop_loss: sl ?? null, target: tp ?? null }) },
          token
        ).catch(() => {});
      }
    }
    setPracticeMsg(`Updated SL/Target on ${tr?.symbol || symbol}`);
  };

  const handleModifyPendingOrder = (orderId: number, newPrice: number) => {
    if (!token || !activeVirtualAcc) return;
    apiFetch<{ account?: any }>(
      `/api/virtual-accounts/${activeVirtualAcc.id}/orders/${orderId}`,
      { method: "PATCH", body: JSON.stringify({ order_price: newPrice }) },
      token
    )
      .then((res) => {
        setPracticeMsg(`Pending order #${orderId} moved to ${formatINR(newPrice)}`);
        if (res?.account) {
          setVirtualAccounts((prev) => prev.map((a) => (a.id === res.account.id ? res.account : a)));
          setPaperCash(Number(res.account.available_balance));
        }
        refreshVirtualAccountState(activeVirtualAcc.id);
      })
      .catch((e: any) => setPracticeMsg(e?.message || "Could not modify order price."));
  };

  const handleCancelPendingOrder = (orderId: number) => {
    if (!token || !activeVirtualAcc) return;
    apiFetch<{ account?: any }>(
      `/api/virtual-accounts/${activeVirtualAcc.id}/orders/${orderId}`,
      { method: "DELETE" },
      token
    )
      .then((res) => {
        setPracticeMsg(`Cancelled pending order #${orderId}.`);
        if (res?.account) {
          setVirtualAccounts((prev) => prev.map((a) => (a.id === res.account.id ? res.account : a)));
          setPaperCash(Number(res.account.available_balance));
        }
        refreshVirtualAccountState(activeVirtualAcc.id);
      })
      .catch((e: any) => setPracticeMsg(e?.message || "Could not cancel order."));
  };

  const handleAddHorizontalLineAtPrice = (price: number) => {
    handleAddDrawing({
      id: `hl-${Date.now()}`,
      type: "horizontal",
      color: "#3b82f6",
      width: 2,
      p1: { time: currentCandle?.time || Math.floor(Date.now() / 1000), price },
    } as any);
  };

  const activeOpenTrade = trades.find((t) => t.symbol === symbol && t.status === "OPEN") || null;
  const openUnrealized =
    activeOpenTrade && currentCandle
      ? +(
          (activeOpenTrade.side === "LONG"
            ? currentCandle.close - activeOpenTrade.entryPrice
            : activeOpenTrade.entryPrice - currentCandle.close) * activeOpenTrade.qty
        ).toFixed(2)
      : 0;
  const closedTrades = trades.filter((t) => t.status === "CLOSED");
  const openUnrealizedInr = toAccountInr(openUnrealized, symbol);
  const tradePnlInr = (t: PaperTrade) => toAccountInr(t.pnl || 0, t.symbol);
  const totalRealizedPnl = +closedTrades.reduce((acc, t) => acc + tradePnlInr(t), 0).toFixed(2);
  const wins = closedTrades.filter((t) => (t.pnl || 0) > 0).length;
  const losses = closedTrades.filter((t) => (t.pnl || 0) < 0).length;
  const winRate = closedTrades.length > 0 ? Math.round((wins / closedTrades.length) * 100) : 0;
  const grossProfit = +closedTrades.filter((t) => (t.pnl || 0) > 0).reduce((a, t) => a + tradePnlInr(t), 0).toFixed(2);
  const grossLoss = +Math.abs(closedTrades.filter((t) => (t.pnl || 0) < 0).reduce((a, t) => a + tradePnlInr(t), 0)).toFixed(2);
  const profitFactor = grossLoss > 0 ? +(grossProfit / grossLoss).toFixed(2) : grossProfit > 0 ? Infinity : 0;
  let peakEq = 0;
  let runEq = 0;
  let maxDrawdown = 0;
  for (const t of [...closedTrades].reverse()) {
    runEq += tradePnlInr(t);
    if (runEq > peakEq) peakEq = runEq;
    const dd = peakEq - runEq;
    if (dd > maxDrawdown) maxDrawdown = dd;
  }
  maxDrawdown = +maxDrawdown.toFixed(2);

  const readoutChange =
    activeReadout && activeReadout.open > 0
      ? +(activeReadout.close - activeReadout.open).toFixed(2)
      : prevCandle && currentCandle
      ? +(currentCandle.close - prevCandle.close).toFixed(2)
      : 0;
  const readoutPct =
    activeReadout && activeReadout.open > 0 ? +((readoutChange / activeReadout.open) * 100).toFixed(2) : 0;
  const isUpReadout = readoutChange >= 0;

  return (
    <div
      ref={rootRef}
      className={
        isFullscreen
          ? "fixed inset-0 z-50 flex flex-col overflow-hidden select-none"
          : "flex flex-col h-full w-full overflow-hidden select-none"
      }
      style={{ background: "var(--bg-surface)", color: "var(--text-primary)" }}
    >
      {/* 1. SLEEK TRADINGVIEW SINGLE-ROW TOP TOOLBAR */}
      <div
        className="h-11 shrink-0 border-b px-2 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-1 shrink-0">
          {/* App Nav Drawer Toggle */}
          <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("stockintel:open-nav"))}
            className="p-1.5 rounded hover:opacity-80 cursor-pointer"
            title="Open Navigation Menu"
          >
            <Menu className="w-4 h-4" />
          </button>

          {/* Symbol Selector Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => { setSymbolSearchOpen((o) => !o); setShowTfMenu(false); setShowIndMenu(false); setShowStyleMenu(false); }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-bold hover:opacity-85 cursor-pointer"
              style={{ background: "var(--bg-elevated)" }}
            >
              <Search className="w-3.5 h-3.5" style={{ color: "var(--text-muted)" }} />
              <span>{symbol}</span>
            </button>
          </div>

          <div className="h-4 w-px mx-1" style={{ background: "var(--border-subtle)" }} />

          {/* Mobile Single-Button Timeframe Dropdown (< md) — never clips on narrow screens */}
          <button
            type="button"
            data-popover-keep="tf"
            onClick={() => { setShowTfMenu((o) => !o); setShowStyleMenu(false); setShowIndMenu(false); setSymbolSearchOpen(false); }}
            className="md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap"
            style={{ color: "#2962ff", background: "rgba(41,98,255,0.12)" }}
            title="Switch Timeframe"
          >
            <span>{TIMEFRAMES.find((t) => t.id === interval)?.label || formatTimeframeLabel(interval)}</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>

          {/* Desktop Timeframes + Custom Timeframe Selector (md+) */}
          <div className="hidden md:flex items-center gap-0.5">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.id}
                type="button"
                onClick={() => selectTimeframe(tf.id)}
                className="px-2 py-1 rounded text-xs font-semibold cursor-pointer transition whitespace-nowrap"
                style={
                  interval === tf.id
                    ? { color: "#2962ff", background: "rgba(41,98,255,0.12)" }
                    : { color: "var(--text-secondary)" }
                }
              >
                {tf.label}
              </button>
            ))}
            {!TIMEFRAMES.some((t) => t.id === interval) && (
              <span
                className="px-2 py-1 rounded text-xs font-bold"
                style={{ color: "#2962ff", background: "rgba(41,98,255,0.14)" }}
              >
                {formatTimeframeLabel(interval)}
              </span>
            )}
            <button
              type="button"
              data-popover-keep="tf"
              onClick={() => { setShowTfMenu((o) => !o); setShowStyleMenu(false); setShowIndMenu(false); setSymbolSearchOpen(false); }}
              className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded text-xs font-semibold hover:opacity-85 cursor-pointer"
              style={
                showTfMenu
                  ? { color: "#2962ff", background: "rgba(41,98,255,0.12)" }
                  : { color: "var(--text-secondary)" }
              }
              title="All Timeframes & Custom Minutes/Hours"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-4 w-px mx-1" style={{ background: "var(--border-subtle)" }} />

          {/* Chart Style */}
          <div className="relative">
            <button
              type="button"
              data-popover-keep="style"
              onClick={() => { setShowStyleMenu((o) => !o); setShowTfMenu(false); setShowIndMenu(false); setSymbolSearchOpen(false); }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium hover:opacity-85 cursor-pointer"
              style={{ color: "var(--text-secondary)" }}
            >
              <CandlestickChart className="w-4 h-4" />
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>

          {/* Indicators */}
          <button
            type="button"
            data-popover-keep="ind"
            onClick={() => { setShowIndMenu((o) => !o); setShowTfMenu(false); setShowStyleMenu(false); setSymbolSearchOpen(false); }}
            className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold hover:opacity-85 cursor-pointer whitespace-nowrap"
            style={{ color: "var(--text-primary)" }}
          >
            <Activity className="w-3.5 h-3.5 text-indigo-500" />
            <span>Indicators</span>
            <ChevronDown className="w-3 h-3" />
          </button>

          <div className="hidden md:block h-4 w-px mx-1" style={{ background: "var(--border-subtle)" }} />

          {/* Replay Triggers (Desktop top bar; mobile uses bottom quick bar) */}
          {!replayActive ? (
            <button
              type="button"
              disabled={allCandles.length < 15}
              onClick={() => {
                setSelectingCut((s) => !s);
                setDrawTool("cursor");
              }}
              className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold cursor-pointer transition whitespace-nowrap disabled:opacity-40"
              style={
                selectingCut
                  ? { background: "#2962ff", color: "#ffffff" }
                  : { color: "var(--text-primary)" }
              }
            >
              <Scissors className="w-3.5 h-3.5" />
              <span>{selectingCut ? "Click Candle..." : "Replay"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setReplayActive(false);
                setReplayIdx(allCandles.length - 1);
              }}
              className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded text-xs font-semibold bg-rose-600 text-white cursor-pointer whitespace-nowrap"
            >
              <SkipForward className="w-3.5 h-3.5" />
              <span>Exit Replay</span>
            </button>
          )}

          {!replayActive && allCandles.length >= 15 && (
            <button
              type="button"
              onClick={() => {
                const start = Math.max(20, Math.floor(allCandles.length * 0.65));
                setReplayStartIdx(start);
                setReplayIdx(start);
                setReplayActive(true);
                setSelectingCut(false);
                setIsPlaying(false);
                setTradeDrawerOpen(true);
              }}
              className="px-2 py-1 rounded text-xs font-semibold text-indigo-500 hover:opacity-85 cursor-pointer whitespace-nowrap hidden sm:inline-flex items-center gap-1"
              title="Instant Replay from 65% point"
            >
              <Play className="w-3 h-3" />
              <span>Quick Replay</span>
            </button>
          )}

          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={undoDrawings}
            className="p-1.5 rounded hover:opacity-80 cursor-pointer disabled:opacity-35"
            style={{ color: "var(--text-muted)" }}
            title="Undo Drawing (Ctrl+Z)"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={redoDrawings}
            className="p-1.5 rounded hover:opacity-80 cursor-pointer disabled:opacity-35"
            style={{ color: "var(--text-muted)" }}
            title="Redo Drawing (Ctrl+Y)"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {!replayActive && (
            <button
              type="button"
              onClick={() => {
                if (isMarketOpen) setLiveFeedOn((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-bold transition ${
                isMarketOpen ? "cursor-pointer" : "cursor-default"
              }`}
              style={
                !isMarketOpen
                  ? { background: "var(--bg-elevated)", color: "var(--text-muted)" }
                  : liveFeedOn
                  ? { background: "rgba(8,153,129,0.12)", color: "#089981" }
                  : { background: "var(--bg-elevated)", color: "var(--text-muted)" }
              }
              title={
                !isMarketOpen
                  ? `${getSymbolMarketStatus(symbol).label} · Live updates paused`
                  : liveFeedOn
                  ? "Live Streaming Active (~0.5s SSE · Click to pause)"
                  : "Live Streaming Paused (Click to resume)"
              }
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  isMarketOpen && liveFeedOn ? "bg-emerald-500 animate-pulse" : "bg-slate-400"
                }`}
              />
              <span>{!isMarketOpen ? "CLOSED" : liveFeedOn ? "LIVE" : "PAUSED"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => resetChartView()}
            className="px-2 py-1 rounded text-xs font-medium hover:opacity-85 cursor-pointer hidden sm:inline-block"
            style={{ color: "var(--text-secondary)" }}
            title="Reset Chart View (Alt+R)"
          >
            Auto Fit
          </button>

          <button
            type="button"
            onClick={openCommandPalette}
            className="hidden md:inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-medium hover:opacity-85 cursor-pointer"
            style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
            title="Open Command Palette (Ctrl+K / Cmd+K)"
          >
            <Search className="w-3 h-3" />
            <span className="font-mono text-[10px]">Ctrl K</span>
          </button>

          <button
            type="button"
            onClick={openShortcutHelp}
            className="p-1.5 rounded hover:opacity-85 cursor-pointer hidden sm:inline-flex items-center justify-center"
            style={{ color: "var(--text-secondary)" }}
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard shortcuts help"
          >
            <Keyboard className="w-4 h-4" />
          </button>

          {/* Save Chart Analysis & Drawings Button + Saved Layouts Menu */}
          <div data-popover-keep="save" className="inline-flex items-center rounded border overflow-hidden" style={{ borderColor: savedFlag ? "#089981" : "var(--border-subtle)" }}>
            <button
              type="button"
              onClick={() => saveCurrentAnalysis()}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold cursor-pointer transition hover:opacity-85"
              style={
                savedFlag
                  ? { background: "rgba(8,153,129,0.14)", color: "#089981" }
                  : { background: "var(--bg-elevated)", color: "var(--text-primary)" }
              }
              title="Save all Indicators, Drawings & Analysis (Ctrl+S)"
            >
              {savedFlag ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5 text-blue-500" />}
              <span>{savedFlag ? "Saved" : "Save"}</span>
            </button>
            <button
              type="button"
              onClick={() => { setShowSaveMenu((o) => !o); setShowTfMenu(false); setShowStyleMenu(false); setShowIndMenu(false); setSymbolSearchOpen(false); }}
              className="px-1 py-1 border-l hover:opacity-85 cursor-pointer"
              style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
              title="Save Named Analysis & Load Previous Charts"
            >
              <ChevronDown className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={takeChartScreenshot}
            className="p-1.5 rounded hover:opacity-80 cursor-pointer"
            style={{ color: "var(--text-secondary)" }}
            title="Download Chart Snapshot PNG"
          >
            <Camera className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setTheme(isDark ? "light" : "dark")}
            className="p-1.5 rounded hover:opacity-80 cursor-pointer"
            style={{ color: "var(--text-secondary)" }}
            title="Switch Light / Dark Chart"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => setTradeDrawerOpen((o) => !o)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-bold cursor-pointer transition"
            style={
              tradeDrawerOpen
                ? { background: "#2962ff", color: "#ffffff" }
                : { background: "var(--bg-elevated)", color: "var(--text-primary)", border: "1px solid var(--border-subtle)" }
            }
          >
            <Briefcase className="w-3.5 h-3.5" />
            <span>Trade</span>
            {activeOpenTrade && <span className="w-2 h-2 rounded-full bg-emerald-400" />}
          </button>

          {!symbol.startsWith("^") && !["NIFTY50", "SENSEX", "BANKNIFTY"].includes(symbol) && (
            <Link
              href={`/stocks/${symbol}`}
              className="hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded border text-xs font-semibold hover:opacity-85"
              style={{ borderColor: "var(--border-subtle)", color: "var(--accent)" }}
            >
              <span>Analysis</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded hover:opacity-80 cursor-pointer"
            style={{ color: "var(--text-secondary)" }}
            title="Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* FLOATING POPOVER PANELS (Anchored cleanly outside overflow-x-auto toolbar so never clipped!) */}
      {symbolSearchOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-14 bg-black/40 px-3"
          onClick={() => setSymbolSearchOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-xl border p-3.5 shadow-2xl space-y-3"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b pb-2" style={{ borderColor: "var(--border-subtle)" }}>
              <Search className="w-4 h-4" style={{ color: "var(--text-muted)" }} />
              <input
                autoFocus
                value={symbolQuery}
                onChange={(e) => setSymbolQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && symbolQuery.trim()) {
                    const qClean = symbolQuery.trim().toUpperCase();
                    const exact = searchResults.find((r) => String(r.symbol || "").toUpperCase() === qClean);
                    const picked = exact || (searchResults.length > 0 ? searchResults[0] : null);
                    if (picked?.symbol) {
                      selectChartSymbol(picked.symbol, picked.short_name || picked.symbol);
                    } else {
                      selectChartSymbol(qClean, qClean);
                    }
                  }
                }}
                placeholder="Search any NSE / BSE symbol or Index (VEDL, TCS, NIFTY50)..."
                className="flex-1 bg-transparent text-sm focus:outline-none"
              />
              <button type="button" onClick={() => setSymbolSearchOpen(false)} className="p-1 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {QUICK_SYMBOLS.map((q) => (
                <button
                  key={q.sym}
                  type="button"
                  onClick={() => selectChartSymbol(q.sym, q.label)}
                  className="px-2.5 py-1 rounded text-xs font-semibold cursor-pointer"
                  style={
                    symbol === q.sym
                      ? { background: "#2962ff", color: "#fff" }
                      : { background: "var(--bg-elevated)", color: "var(--text-secondary)" }
                  }
                >
                  {q.label}
                </button>
              ))}
            </div>
            <div className="max-h-64 overflow-y-auto divide-y" style={{ borderColor: "var(--border-subtle)" }}>
              {searchResults.map((s) => (
                <button
                  key={s.symbol}
                  type="button"
                  onClick={() => selectChartSymbol(s.symbol, s.short_name || s.symbol)}
                  className="w-full py-2 px-2 flex items-center justify-between text-left hover:opacity-80 cursor-pointer text-xs"
                >
                  <div>
                    <span className="font-bold mr-2">{s.symbol}</span>
                    <span style={{ color: "var(--text-muted)" }}>{s.company_name}</span>
                  </div>
                  <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>{s.exchange}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showTfMenu && (
        <div
          data-floating-box="true"
          data-popover-keep="tf"
          className={`fixed z-50 w-72 sm:w-80 rounded-xl border p-3 shadow-2xl space-y-3 text-xs ${
            tfMenuDrag.pos ? "" : "top-12 left-24"
          }`}
          style={{
            ...(tfMenuDrag.pos ? { left: tfMenuDrag.pos.x, top: tfMenuDrag.pos.y } : {}),
            background: "var(--bg-card)",
            borderColor: "var(--border-strong)",
          }}
        >
          <div
            onPointerDown={(e) => tfMenuDrag.startDrag(e)}
            className="flex items-center justify-between font-bold pb-1.5 border-b cursor-grab active:cursor-grabbing touch-none"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Drag to move window"
          >
            <span className="flex items-center gap-1">
              <GripVertical className="w-3.5 h-3.5 opacity-60" />
              <span>Select Timeframe</span>
            </span>
            <button type="button" onClick={() => setShowTfMenu(false)} className="text-indigo-500 cursor-pointer">
              Close
            </button>
          </div>

          {TIMEFRAME_GROUPS.map((grp) => (
            <div key={grp.title} className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                {grp.title}
              </div>
              <div className="grid grid-cols-5 gap-1">
                {grp.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTimeframe(item.id)}
                    className="py-1.5 rounded text-center font-semibold cursor-pointer transition"
                    style={
                      interval === item.id
                        ? { background: "#2962ff", color: "#fff" }
                        : { background: "var(--bg-elevated)", color: "var(--text-secondary)" }
                    }
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          ))}

          {customTfs.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                Saved Custom
              </div>
              <div className="flex flex-wrap gap-1.5">
                {customTfs.map((ctf) => (
                  <div
                    key={ctf}
                    className="inline-flex items-center rounded overflow-hidden"
                    style={
                      interval === ctf
                        ? { background: "#2962ff", color: "#fff" }
                        : { background: "var(--bg-elevated)", color: "var(--text-secondary)" }
                    }
                  >
                    <button
                      type="button"
                      onClick={() => selectTimeframe(ctf)}
                      className="px-2 py-1 font-semibold cursor-pointer"
                    >
                      {formatTimeframeLabel(ctf)}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = customTfs.filter((x) => x !== ctf);
                        setCustomTfs(next);
                        try {
                          localStorage.setItem(CUSTOM_TFS_STORAGE_KEY, JSON.stringify(next));
                        } catch {}
                      }}
                      className="px-1.5 py-1 opacity-75 hover:opacity-100 cursor-pointer"
                      title="Remove"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="pt-2 border-t space-y-1.5" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Custom Timeframe
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min={1}
                max={240}
                value={customTfNum}
                onChange={(e) => setCustomTfNum(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyCustomTimeframe();
                }}
                className="w-16 px-2 py-1 rounded border bg-transparent text-xs font-mono-num"
                style={{ borderColor: "var(--border-strong)" }}
              />
              <select
                value={customTfUnit}
                onChange={(e) => setCustomTfUnit(e.target.value as any)}
                className="flex-1 px-2 py-1 rounded border bg-transparent text-xs font-medium"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-card)" }}
              >
                <option value="m">Minutes</option>
                <option value="h">Hours</option>
                <option value="d">Days</option>
                <option value="wk">Weeks</option>
                <option value="mo">Months</option>
              </select>
              <button
                type="button"
                onClick={applyCustomTimeframe}
                className="px-3 py-1 rounded bg-blue-600 text-white font-bold cursor-pointer hover:opacity-90"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}

      {showStyleMenu && (
        <div
          data-floating-box="true"
          data-popover-keep="style"
          className={`fixed z-50 w-44 rounded-lg border p-1.5 shadow-xl text-xs space-y-0.5 ${
            styleMenuDrag.pos ? "" : "top-12 left-44"
          }`}
          style={{
            ...(styleMenuDrag.pos ? { left: styleMenuDrag.pos.x, top: styleMenuDrag.pos.y } : {}),
            background: "var(--bg-card)",
            borderColor: "var(--border-strong)",
          }}
        >
          <div
            onPointerDown={(e) => styleMenuDrag.startDrag(e)}
            className="flex items-center gap-1 px-2 py-1 mb-0.5 border-b text-[11px] font-bold cursor-grab active:cursor-grabbing touch-none opacity-75"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Drag to move window"
          >
            <GripVertical className="w-3 h-3" />
            <span>Chart Style</span>
          </div>
          {[
            { key: "candles", label: "Candles" },
            { key: "hollow_candles", label: "Hollow Candles" },
            { key: "heikin_ashi", label: "Heikin Ashi" },
            { key: "bars", label: "OHLC Bars" },
            { key: "line", label: "Line" },
            { key: "area", label: "Area" },
            { key: "baseline", label: "Baseline" },
          ].map((st) => (
            <button
              key={st.key}
              type="button"
              onClick={() => { setChartStyle(st.key as ChartStyle); setShowStyleMenu(false); }}
              className="w-full text-left px-2.5 py-1.5 rounded cursor-pointer font-medium"
              style={chartStyle === st.key ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" } : undefined}
            >
              {st.label}
            </button>
          ))}
        </div>
      )}

      {showIndMenu && (
        <div
          data-floating-box="true"
          data-popover-keep="ind"
          className={`fixed z-50 w-64 rounded-lg border p-3 shadow-xl space-y-2 text-xs ${
            indMenuDrag.pos ? "" : "top-12 left-48"
          }`}
          style={{
            ...(indMenuDrag.pos ? { left: indMenuDrag.pos.x, top: indMenuDrag.pos.y } : {}),
            background: "var(--bg-card)",
            borderColor: "var(--border-strong)",
          }}
        >
          <div
            onPointerDown={(e) => indMenuDrag.startDrag(e)}
            className="flex items-center justify-between font-bold pb-1 border-b cursor-grab active:cursor-grabbing touch-none"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Drag to move window"
          >
            <span className="flex items-center gap-1">
              <GripVertical className="w-3.5 h-3.5 opacity-60" />
              <span>Technical Indicators</span>
            </span>
            <button type="button" onClick={() => setShowIndMenu(false)} className="text-indigo-500 cursor-pointer">Done</button>
          </div>
          {[
            ["EMA 9 (Fast Scalping)", showEma9, setShowEma9],
            ["EMA 20 (Swing Trend)", showEma20, setShowEma20],
            ["SMA 50 (Medium Trend)", showSma50, setShowSma50],
            ["SMA 200 (Long Trend)", showSma200, setShowSma200],
            ["Bollinger Bands (20, 2)", showBb, setShowBb],
            ["VWAP (Session Avg Price)", showVwap, setShowVwap],
            ["Supertrend (10, 3)", showSupertrend, setShowSupertrend],
            ["Pivot Levels (R1/R2/S1/S2)", showPivots, setShowPivots],
            ["Volume Bars", showVolume, setShowVolume],
            ["RSI (14) Sub-Pane", showRsi, setShowRsi],
            ["MACD (12, 26, 9) Sub-Pane", showMacd, setShowMacd],
          ].map(([lbl, stateVal, setter]: any) => (
            <label key={lbl} className="flex items-center justify-between cursor-pointer py-0.5">
              <span>{lbl}</span>
              <input type="checkbox" checked={stateVal} onChange={(e) => setter(e.target.checked)} className="accent-blue-600" />
            </label>
          ))}
        </div>
      )}

      {showSaveMenu && (
        <div
          data-floating-box="true"
          data-popover-keep="save"
          className={`fixed z-50 w-72 sm:w-80 rounded-xl border p-3 shadow-2xl space-y-3 text-xs ${
            saveMenuDrag.pos ? "" : "top-12 right-6"
          }`}
          style={{
            ...(saveMenuDrag.pos ? { left: saveMenuDrag.pos.x, top: saveMenuDrag.pos.y } : {}),
            background: "var(--bg-card)",
            borderColor: "var(--border-strong)",
          }}
        >
          <div
            onPointerDown={(e) => saveMenuDrag.startDrag(e)}
            className="flex items-center justify-between font-bold pb-1.5 border-b cursor-grab active:cursor-grabbing touch-none"
            style={{ borderColor: "var(--border-subtle)" }}
            title="Drag to move window"
          >
            <span className="flex items-center gap-1">
              <GripVertical className="w-3.5 h-3.5 opacity-60" />
              <span>Save &amp; Restore Chart Analysis</span>
            </span>
            <button type="button" onClick={() => setShowSaveMenu(false)} className="text-indigo-500 cursor-pointer">
              Close
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="text-[10.5px] font-semibold" style={{ color: "var(--text-muted)" }}>
              Save Snapshot ({symbol} · {formatTimeframeLabel(interval)} · {drawings.length} drawings)
            </div>
            <div className="flex items-center gap-1.5">
              <input
                value={analysisNameDraft}
                onChange={(e) => setAnalysisNameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && analysisNameDraft.trim()) {
                    saveCurrentAnalysis(analysisNameDraft);
                  }
                }}
                placeholder={`Name (e.g. ${symbol} Setup)`}
                className="flex-1 px-2 py-1 rounded border bg-transparent text-xs focus:outline-none"
                style={{ borderColor: "var(--border-strong)" }}
              />
              <button
                type="button"
                onClick={() => saveCurrentAnalysis(analysisNameDraft.trim() || `${symbol} ${formatTimeframeLabel(interval)}`)}
                className="px-2.5 py-1 rounded bg-blue-600 text-white font-bold cursor-pointer hover:opacity-90"
              >
                Save As
              </button>
            </div>
          </div>

          <div className="border-t pt-2 space-y-1.5" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="text-[10.5px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Saved Analyses ({savedAnalyses.length})
            </div>
            {savedAnalyses.length === 0 ? (
              <div className="py-2 text-[11px]" style={{ color: "var(--text-muted)" }}>
                Your indicators, drawings, symbol &amp; style are always auto-saved. Use &ldquo;Save As&rdquo; above to keep multiple named setups.
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto space-y-1">
                {savedAnalyses.map((an) => (
                  <div
                    key={an.id}
                    className="p-2 rounded-lg border flex items-center justify-between gap-2 hover:bg-black/5 dark:hover:bg-white/5"
                    style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
                  >
                    <button
                      type="button"
                      onClick={() => loadSavedAnalysis(an)}
                      className="flex-1 text-left cursor-pointer min-w-0"
                    >
                      <div className="font-bold truncate">{an.name}</div>
                      <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                        {an.symbol} · {formatTimeframeLabel(an.interval)} · {an.drawings?.length || 0} drawings
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavedAnalysis(an.id)}
                      className="p-1 text-rose-500 opacity-75 hover:opacity-100 cursor-pointer"
                      title="Delete Saved Analysis"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 2. MAIN WORKSPACE ROW: TRADINGVIEW LEFT DRAWING RAIL + FLYOUT + FULL-BLEED CANVAS + OBJECT TREE + TRADE DRAWER */}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        {/* Mobile tap-outside backdrop for drawing drawer */}
        {mobileDrawOpen && (
          <div
            className="fixed inset-0 z-20 bg-black/30 md:hidden"
            onClick={() => {
              setMobileDrawOpen(false);
              setOpenToolGroup(null);
            }}
          />
        )}

        {/* TradingView-Matched Left Drawing Toolbar (Pinned on md+ desktop, slide-over on mobile) */}
        <div
          className={
            mobileDrawOpen
              ? "fixed left-0 top-11 bottom-20 w-[48px] border-r py-2 flex flex-col items-center gap-0.5 overflow-y-auto no-scrollbar z-30 shadow-2xl md:static md:w-[46px] md:shadow-none md:z-20"
              : "hidden md:flex w-[46px] shrink-0 border-r py-2 flex-col items-center gap-0.5 overflow-y-auto no-scrollbar z-20"
          }
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-surface)" }}
        >
          {/* Crosshair / Select */}
          <button
            type="button"
            title="Crosshair / Select & Edit (Esc)"
            onClick={() => {
              setDrawTool("cursor");
              setSelectingCut(false);
              setOpenToolGroup(null);
            }}
            className="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition"
            style={
              drawTool === "cursor"
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
          >
            <TvToolIcon tool="cursor" />
          </button>

          <div className="w-6 border-t my-0.5" style={{ borderColor: "var(--border-subtle)" }} />

          {/* Grouped Categories with Custom TradingView Glyphs & Submenu Arrows */}
          {DRAWING_TOOL_GROUPS.map((grp) => {
            const activeToolInGrp = (groupActiveTool[grp.id] || grp.defaultTool) as Exclude<DrawTool, "cursor">;
            const isGroupSelected = grp.sections.some((sec) => sec.items.some((i) => i.id === drawTool));

            return (
              <div key={grp.id} data-popover-keep="rail-flyout" className="relative flex items-center">
                <button
                  type="button"
                  title={`${grp.label} (${getToolLabel(activeToolInGrp)}) — click arrow or active tool for menu`}
                  onClick={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    const parentRect = e.currentTarget.closest(".flex-1")?.getBoundingClientRect();
                    const relTop = parentRect ? Math.max(6, Math.min(rect.top - parentRect.top - 12, parentRect.height - 320)) : 8;
                    if (isGroupSelected) {
                      setFlyoutTop(relTop);
                      setOpenToolGroup((cur) => (cur === grp.id ? null : grp.id));
                    } else {
                      setDrawTool(activeToolInGrp);
                      setSelectingCut(false);
                      setOpenToolGroup(null);
                    }
                  }}
                  className="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition hover:bg-black/5 dark:hover:bg-white/5"
                  style={
                    isGroupSelected
                      ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  <TvToolIcon tool={activeToolInGrp} />
                </button>
                <button
                  type="button"
                  title={`Open ${grp.label} Menu`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    const parentRect = e.currentTarget.closest(".flex-1")?.getBoundingClientRect();
                    const relTop = parentRect ? Math.max(6, Math.min(rect.top - parentRect.top - 24, parentRect.height - 320)) : 8;
                    setFlyoutTop(relTop);
                    setOpenToolGroup((cur) => (cur === grp.id ? null : grp.id));
                  }}
                  className="absolute -right-1 inset-y-1.5 w-3 flex items-center justify-center rounded opacity-65 hover:opacity-100 cursor-pointer"
                  style={{ color: openToolGroup === grp.id || isGroupSelected ? "#2962ff" : "var(--text-muted)" }}
                >
                  <ChevronRight className={`w-2.5 h-2.5 transition-transform ${openToolGroup === grp.id ? "rotate-180" : ""}`} />
                </button>
              </div>
            );
          })}

          {/* Direct Ruler Quick Measurer + Zoom In/Out on Rail */}
          <button
            type="button"
            title="Measure Price & Date Range"
            onClick={() => {
              setDrawTool("measure");
              setSelectingCut(false);
              setOpenToolGroup(null);
            }}
            className="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition"
            style={
              drawTool === "measure"
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
          >
            <Ruler className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            title="Zoom In Chart"
            onClick={() => zoomChart(0.75)}
            className="w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ color: "var(--text-secondary)" }}
          >
            <ZoomIn className="w-[17px] h-[17px]" />
          </button>

          <button
            type="button"
            title="Zoom Out Chart"
            onClick={() => zoomChart(1.33)}
            className="w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer hover:bg-black/5 dark:hover:bg-white/5"
            style={{ color: "var(--text-secondary)" }}
          >
            <ZoomOut className="w-[17px] h-[17px]" />
          </button>

          <div className="w-6 border-t my-1" style={{ borderColor: "var(--border-subtle)" }} />

          {/* Magnet OHLC Snap */}
          <button
            type="button"
            title={magnetEnabled ? "Magnet Snap ON (OHLC)" : "Magnet Snap OFF"}
            onClick={() => setMagnetEnabled((m) => !m)}
            className="w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer transition"
            style={
              magnetEnabled
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
          >
            <Magnet className="w-[17px] h-[17px]" />
          </button>

          {/* Stay in Drawing Mode */}
          <button
            type="button"
            title={stayInDrawMode ? "Stay in Drawing Mode ON" : "Stay in Drawing Mode OFF"}
            onClick={() => setStayInDrawMode((s) => !s)}
            className="w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer transition"
            style={
              stayInDrawMode
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
          >
            <Pin className="w-[17px] h-[17px]" />
          </button>

          {/* Lock All Drawings */}
          <button
            type="button"
            title={lockAllDrawings ? "Unlock All Drawings" : "Lock All Drawings"}
            onClick={() => setLockAllDrawings((l) => !l)}
            className="w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer transition"
            style={
              lockAllDrawings
                ? { background: "rgba(245,158,11,0.18)", color: "#f59e0b" }
                : { color: "var(--text-secondary)" }
            }
          >
            {lockAllDrawings ? <Lock className="w-[17px] h-[17px]" /> : <Unlock className="w-[17px] h-[17px]" />}
          </button>

          {/* Hide / Show Drawings */}
          <button
            type="button"
            title={hideDrawings ? "Show Drawings" : "Hide All Drawings"}
            onClick={() => setHideDrawings((h) => !h)}
            className="w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer"
            style={{ color: hideDrawings ? "#2962ff" : "var(--text-secondary)" }}
          >
            {hideDrawings ? <EyeOff className="w-[17px] h-[17px]" /> : <Eye className="w-[17px] h-[17px]" />}
          </button>

          {/* Object Tree Manager */}
          <button
            type="button"
            title={`Object Tree (${drawings.length} drawings)`}
            onClick={() => setShowObjectTree((o) => !o)}
            className="relative w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer transition"
            style={
              showObjectTree
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
          >
            <Layers className="w-[17px] h-[17px]" />
            {drawings.length > 0 && (
              <span className="absolute top-0.5 right-0.5 px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold leading-tight">
                {drawings.length}
              </span>
            )}
          </button>

          {/* Delete Selected or Clear All */}
          <button
            type="button"
            title={selectedDrawingId ? "Delete Selected Drawing (Del)" : "Remove All Drawings"}
            onClick={() => {
              if (selectedDrawingId) {
                handleDeleteDrawing(selectedDrawingId);
              } else if (drawings.length > 0) {
                commitDrawings(() => []);
              }
            }}
            className="w-9 h-8 rounded-lg flex items-center justify-center cursor-pointer hover:text-rose-500"
            style={{ color: "var(--text-secondary)" }}
          >
            <Trash2 className="w-[17px] h-[17px]" />
          </button>
        </div>

        {/* TradingView-Style Sectioned Flyout Popover with Vector Icons, Shortcuts & Favorite Stars */}
        {openToolGroup && (
          <div
            data-popover-keep="rail-flyout"
            className="absolute left-[50px] z-50 w-72 max-h-[calc(100%-16px)] overflow-y-auto rounded-xl border py-2 shadow-2xl text-xs"
            style={{
              top: flyoutTop,
              background: "var(--bg-card)",
              borderColor: "var(--border-strong)",
            }}
          >
            {(() => {
              const grp = DRAWING_TOOL_GROUPS.find((g) => g.id === openToolGroup);
              if (!grp) return null;
              return grp.sections.map((sec, sIdx) => (
                <div
                  key={sec.title}
                  className={sIdx > 0 ? "mt-1.5 pt-1.5 border-t" : ""}
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div className="px-3.5 py-1 text-[10px] font-bold tracking-wider uppercase" style={{ color: "var(--text-muted)" }}>
                    {sec.title}
                  </div>
                  {sec.items.map((item) => {
                    const isActive = drawTool === item.id;
                    const isFav = favoriteTools.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        className="group/row mx-1.5 rounded-lg flex items-center justify-between px-2 py-1.5 cursor-pointer transition hover:bg-black/5 dark:hover:bg-white/5"
                        style={isActive ? { background: "rgba(41,98,255,0.12)", color: "#2962ff" } : undefined}
                        onClick={() => {
                          setGroupActiveTool((prev) => ({ ...prev, [grp.id]: item.id }));
                          setDrawTool(item.id);
                          setSelectingCut(false);
                          setOpenToolGroup(null);
                        }}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="shrink-0" style={{ color: isActive ? "#2962ff" : "var(--text-primary)" }}>
                            <TvToolIcon tool={item.id} />
                          </span>
                          <span className="font-medium truncate">{item.label}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {item.shortcut && (
                            <span className="text-[10.5px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                              {item.shortcut}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavoriteTool(item.id);
                            }}
                            className={`p-0.5 cursor-pointer transition ${
                              isFav ? "opacity-100 text-amber-400" : "opacity-0 group-hover/row:opacity-60 hover:!opacity-100"
                            }`}
                            title={isFav ? "Remove from Favorites Bar" : "Star to Favorites Bar"}
                          >
                            <Star className="w-3.5 h-3.5" fill={isFav ? "currentColor" : "none"} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ));
            })()}
          </div>
        )}

        {/* Object Tree Drawer (Manage, Edit, Lock, Hide, Duplicate or Delete any Chart Object) */}
        {showObjectTree && (
          <div
            className="w-64 shrink-0 border-r flex flex-col overflow-hidden z-20 text-xs"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <div className="px-3 py-2.5 border-b flex items-center justify-between font-bold" style={{ borderColor: "var(--border-subtle)" }}>
              <span className="flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-500" />
                <span>Object Tree ({drawings.length})</span>
              </span>
              <button type="button" onClick={() => setShowObjectTree(false)} className="cursor-pointer opacity-70 hover:opacity-100">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-2 space-y-1">
              {drawings.length === 0 ? (
                <div className="p-4 text-center text-[11px]" style={{ color: "var(--text-muted)" }}>
                  No drawings on {symbol} ({formatTimeframeLabel(interval)}). Pick any tool from the left bar to draw — then click on the chart to move, resize, or customize.
                </div>
              ) : (
                drawings.map((d) => {
                  const isSel = selectedDrawingId === d.id;
                  return (
                    <div
                      key={d.id}
                      onClick={() => {
                        setSelectedDrawingId(d.id);
                        setDrawTool("cursor");
                      }}
                      className="p-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition"
                      style={{
                        borderColor: isSel ? "#2962ff" : "var(--border-subtle)",
                        background: isSel ? "rgba(41,98,255,0.1)" : "var(--bg-elevated)",
                      }}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-semibold truncate">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: d.color }} />
                          <span className="truncate">{getToolLabel(d.tool)}</span>
                        </div>
                        <div className="text-[10px] font-mono-num truncate" style={{ color: "var(--text-muted)" }}>
                          {d.text ? `"${d.text}" · ` : ""}₹{d.p1.price.toFixed(2)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleUpdateDrawing({ ...d, visible: d.visible === false })}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                          title="Show / Hide"
                        >
                          {d.visible === false ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateDrawing({ ...d, locked: !d.locked })}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                          title="Lock / Unlock"
                        >
                          {d.locked ? <Lock className="w-3 h-3 text-amber-500" /> : <Unlock className="w-3 h-3" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicateDrawing(d.id)}
                          className="p-1 rounded hover:opacity-80 cursor-pointer"
                          title="Duplicate"
                        >
                          <Copy className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDrawing(d.id)}
                          className="p-1 rounded hover:text-rose-500 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {/* Full-Bleed Chart Stage */}
        <div ref={chartStageRef} className="relative flex-1 min-w-0 h-full overflow-hidden">
          {/* TradingView Floating Top-Left OHLC + BUY/SELL + Indicators Legend */}
          <div className="absolute top-2.5 left-3 z-20 pointer-events-none space-y-1.5 max-w-[85%]">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-sm">{symbolName}</span>
              <span style={{ color: "var(--text-muted)" }}>
                · {formatTimeframeLabel(interval)} · NSE/BSE
              </span>
              <span
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold"
                style={
                  isMarketOpen && liveFeedOn && !replayActive
                    ? { background: "rgba(8,153,129,0.12)", color: "#089981" }
                    : { background: "rgba(148,163,184,0.14)", color: "var(--text-muted)" }
                }
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    loading
                      ? "bg-amber-400 animate-pulse"
                      : isMarketOpen && liveFeedOn && !replayActive
                      ? "bg-emerald-500"
                      : "bg-slate-400"
                  }`}
                />
                <span>
                  {replayActive
                    ? "Replay"
                    : !isMarketOpen
                    ? "Market Closed"
                    : liveFeedOn
                    ? "Real-Time"
                    : "Paused"}
                </span>
              </span>
              {candleCountdown && !replayActive && (
                <span
                  className="px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold"
                  style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
                  title="Time remaining until current candle closes"
                >
                  {candleCountdown}
                </span>
              )}
              {activeReadout && (
                <div className="flex flex-wrap items-center gap-2 font-mono-num text-xs">
                  <span>O<strong className={isUpReadout ? "text-emerald-600 ml-0.5" : "text-rose-500 ml-0.5"}>{activeReadout.open}</strong></span>
                  <span>H<strong className={isUpReadout ? "text-emerald-600 ml-0.5" : "text-rose-500 ml-0.5"}>{activeReadout.high}</strong></span>
                  <span>L<strong className={isUpReadout ? "text-emerald-600 ml-0.5" : "text-rose-500 ml-0.5"}>{activeReadout.low}</strong></span>
                  <span>C<strong className={isUpReadout ? "text-emerald-600 ml-0.5" : "text-rose-500 ml-0.5"}>{activeReadout.close}</strong></span>
                  <span className={`font-semibold ${isUpReadout ? "text-emerald-600" : "text-rose-500"}`}>
                    {readoutChange >= 0 ? "+" : ""}{readoutChange} ({readoutPct >= 0 ? "+" : ""}{readoutPct}%)
                  </span>
                </div>
              )}
            </div>

            {/* Instant TradingView SELL / BUY Pills (shown only when overlay bar is hidden to avoid duplicate overlap) */}
            {currentCandle && (
              <div className="flex md:hidden items-center gap-1.5 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => openPaperTrade("SHORT")}
                  className="px-2 py-0.5 rounded border text-[11px] font-mono-num font-bold transition hover:opacity-85 cursor-pointer"
                  style={{ borderColor: "#f23645", color: "#f23645", background: isDark ? "rgba(242,54,69,0.12)" : "rgba(255,255,255,0.92)" }}
                  title="Instant Paper SELL (Short)"
                >
                  {currentCandle.close.toFixed(2)} SELL
                </button>
                <button
                  type="button"
                  onClick={() => openPaperTrade("LONG")}
                  className="px-2 py-0.5 rounded border text-[11px] font-mono-num font-bold transition hover:opacity-85 cursor-pointer"
                  style={{
                    borderColor: "#2962ff",
                    color: liveTick?.flash === "up" ? "#089981" : liveTick?.flash === "down" ? "#f23645" : "#2962ff",
                    background: isDark ? "rgba(41,98,255,0.12)" : "rgba(255,255,255,0.92)",
                  }}
                  title="Instant Paper BUY (Long)"
                >
                  {currentCandle.close.toFixed(2)} BUY
                </button>
                {activeReadout && activeReadout.volume > 0 && (
                  <span className="text-[11px] font-mono-num ml-1" style={{ color: "var(--text-muted)" }}>
                    Vol {(activeReadout.volume / 1e6).toFixed(2)}M
                  </span>
                )}
              </div>
            )}

            {/* Active Indicator Badges */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num">
              {showEma20 && latestEma20 !== null && <span className="text-amber-500">EMA20 {latestEma20}</span>}
              {showSma50 && latestSma50 !== null && <span className="text-blue-500">SMA50 {latestSma50}</span>}
              {latestRsi !== null && (
                <span className={latestRsi >= 70 ? "text-rose-500" : latestRsi <= 30 ? "text-emerald-500" : "text-purple-500"}>
                  RSI14 {latestRsi}
                </span>
              )}
              {showSupertrend && visibleCandles.length > 10 && (
                <span className={latestStDir === 1 ? "text-emerald-500 font-semibold" : "text-rose-500 font-semibold"}>
                  ST {latestStDir === 1 ? "BUY" : "SELL"}
                </span>
              )}
              <span style={{ color: "var(--text-muted)" }}>{indicators.pattern.name}</span>
            </div>
          </div>

          {loading && (
            <div className="absolute inset-0 z-20 flex items-center justify-center text-sm bg-black/25 text-white pointer-events-none">
              Loading {symbol} ({interval.toUpperCase()}) candles...
            </div>
          )}
          {loadError && !loading && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center text-sm text-rose-500">
              <CandlestickChart className="w-8 h-8 mb-2 opacity-70" />
              <span>{loadError}</span>
            </div>
          )}
          {selectingCut && (
            <div className="absolute top-3 right-3 z-20 px-3 py-1 rounded-full bg-blue-600 text-white text-xs font-semibold shadow pointer-events-none">
              Click any candle on the chart to cut &amp; start Replay
            </div>
          )}

          {/* Chart Canvas */}
          <div ref={chartContainerRef} className="w-full h-full" />

          {/* Zero-Jank Synchronized Interactive SVG Drawing & Editing Layer */}
          <ChartDrawingLayer
            chartRef={chartRef}
            mainSeriesRef={mainSeriesRef}
            chartContainerRef={chartContainerRef}
            chartEpoch={chartEpoch}
            candles={displayCandles}
            drawTool={drawTool}
            drawings={drawings}
            selectedId={selectedDrawingId}
            onSelectDrawing={setSelectedDrawingId}
            hideDrawings={hideDrawings}
            lockAllDrawings={lockAllDrawings}
            magnetEnabled={magnetEnabled}
            stayInDrawingMode={stayInDrawMode}
            onAddDrawing={handleAddDrawing}
            onUpdateDrawing={handleUpdateDrawing}
            onDeleteDrawing={handleDeleteDrawing}
            onDuplicateDrawing={handleDuplicateDrawing}
            onFinishTool={() => setDrawTool("cursor")}
            subscribeSync={subscribeSync}
          />

          {/* Interactive Direct Chart Trading Overlay (Quick BUY/SELL, Draggable SL/TP/Orders, Context Menu, Partial Close) */}
          <DirectChartTradingOverlay
            chartRef={chartRef}
            seriesRef={mainSeriesRef}
            containerRef={chartContainerRef}
            symbol={symbol}
            currentPrice={currentCandle?.close ?? null}
            availableBalance={activeVirtualAcc ? Number(activeVirtualAcc.available_balance) : paperCash}
            accountName={activeVirtualAcc?.name || null}
            activeOpenTrade={activeOpenTrade}
            pendingOrders={virtualPendingOrders.filter((o) => o.symbol === symbol)}
            defaultQty={activeVirtualAcc?.default_qty ?? 10}
            showOverlays={showTradeOverlays}
            onToggleOverlays={() => setShowTradeOverlays((v) => !v)}
            replayActive={replayActive}
            isDark={isDark}
            isUsdMarket={isUsdMarket}
            usdInrRate={usdInrRate}
            onPlaceOrder={handleDirectChartOrder}
            onPartialClose={handlePartialCloseTrade}
            onUpdateSlTp={handleUpdateTradeSlTp}
            onModifyPendingOrder={handleModifyPendingOrder}
            onCancelPendingOrder={handleCancelPendingOrder}
            onAddHorizontalLine={handleAddHorizontalLineAtPrice}
          />

          {/* Draggable Floating Starred Favorites Drawing Dock (Drag anywhere on desktop & mobile!) */}
          {favoriteTools.length > 0 && !replayActive && (
            <div
              data-floating-box="true"
              className={`flex absolute z-20 rounded-xl border px-1.5 py-1 shadow-xl items-center gap-0.5 ${
                favBarDrag.pos ? "" : "bottom-3 left-3"
              }`}
              style={{
                ...(favBarDrag.pos ? { left: favBarDrag.pos.x, top: favBarDrag.pos.y } : {}),
                background: isDark ? "rgba(19,23,34,0.92)" : "rgba(255,255,255,0.96)",
                borderColor: "var(--border-strong)",
              }}
            >
              <button
                type="button"
                onPointerDown={(e) => favBarDrag.startDrag(e)}
                className="p-1 cursor-grab active:cursor-grabbing opacity-60 hover:opacity-100 touch-none"
                title="Drag to move Favorites Toolbar anywhere"
              >
                <GripVertical className="w-3.5 h-3.5" />
              </button>
              <div className="h-4 w-px mx-0.5" style={{ background: "var(--border-subtle)" }} />
              {favoriteTools.map((ft) => (
                <button
                  key={ft}
                  type="button"
                  title={getToolLabel(ft)}
                  onClick={() => {
                    setDrawTool(ft);
                    setSelectingCut(false);
                    setOpenToolGroup(null);
                  }}
                  className="w-7 h-7 rounded-lg flex items-center justify-center cursor-pointer transition hover:bg-black/5 dark:hover:bg-white/5"
                  style={
                    drawTool === ft
                      ? { background: "rgba(41,98,255,0.16)", color: "#2962ff" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  <TvToolIcon tool={ft} className="w-[15px] h-[15px]" />
                </button>
              ))}
            </div>
          )}

          {/* Mobile Active Drawing Mode Pill (< md) — clear tool name, instruction, Undo/Redo, Done */}
          {drawTool !== "cursor" && (
            <div
              className="md:hidden absolute top-2 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-3 py-1.5 rounded-full border shadow-xl text-[11px] font-semibold max-w-[calc(100%-16px)]"
              style={{
                background: isDark ? "rgba(19,23,34,0.96)" : "rgba(255,255,255,0.97)",
                borderColor: "#2962ff",
              }}
            >
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-pulse shrink-0" />
              <span className="text-blue-500 capitalize whitespace-nowrap truncate">{drawTool.replace(/_/g, " ")}</span>
              <span className="hidden min-[390px]:inline whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                · {["hline", "vline", "text"].includes(drawTool) ? "tap chart" : "tap & drag"}
              </span>
              {undoStack.length > 0 && (
                <button
                  type="button"
                  onClick={undoDrawings}
                  className="p-1 rounded-full border cursor-pointer shrink-0"
                  style={{ borderColor: "var(--border-subtle)" }}
                  title="Undo"
                >
                  <Undo2 className="w-3 h-3" />
                </button>
              )}
              {redoStack.length > 0 && (
                <button
                  type="button"
                  onClick={redoDrawings}
                  className="p-1 rounded-full border cursor-pointer shrink-0"
                  style={{ borderColor: "var(--border-subtle)" }}
                  title="Redo"
                >
                  <Redo2 className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrawTool("cursor")}
                className="px-2.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-bold cursor-pointer shrink-0"
              >
                Done
              </button>
            </div>
          )}

          {/* Floating Draggable Replay Control Dock (compact rounded-2xl bar on mobile, pill on md+ desktop) */}
          {replayActive && allCandles.length > 0 && (
            <div
              data-floating-box="true"
              className={`absolute z-30 rounded-2xl md:rounded-full border px-2.5 py-2 md:px-3 md:py-1.5 shadow-xl flex flex-col gap-1.5 md:flex-row md:flex-nowrap md:items-center md:gap-2 ${
                replayDockDrag.pos
                  ? "max-w-[calc(100%-16px)]"
                  : "bottom-2 left-2 right-2 md:bottom-3 md:left-1/2 md:right-auto md:-translate-x-1/2 md:max-w-[95%]"
              }`}
              style={{
                ...(replayDockDrag.pos ? { left: replayDockDrag.pos.x, top: replayDockDrag.pos.y } : {}),
                background: isDark ? "rgba(19,23,34,0.96)" : "rgba(255,255,255,0.97)",
                borderColor: "rgba(41,98,255,0.65)",
              }}
            >
              <div className="flex items-center justify-between gap-1.5 md:gap-2">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onPointerDown={(e) => replayDockDrag.startDrag(e)}
                    className="p-0.5 cursor-grab active:cursor-grabbing opacity-65 hover:opacity-100 touch-none"
                    title="Drag to move Replay Bar anywhere"
                  >
                    <GripVertical className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[10px] font-bold text-blue-500 uppercase tracking-wider px-0.5">Replay</span>
                  <button type="button" onClick={() => { setIsPlaying(false); setReplayIdx(replayStartIdx); }} className="p-1 hover:opacity-75 cursor-pointer" title="Reset Start">
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={stepBack} className="p-1 hover:opacity-75 cursor-pointer" title="Step Back">
                    <StepBack className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold text-white cursor-pointer"
                    style={{ background: isPlaying ? "#f59e0b" : "#089981" }}
                  >
                    {isPlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                    <span>{isPlaying ? "Pause" : "Play"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setReplayIdx((prev) => Math.max(replayStartIdx, prev - 10));
                    }}
                    className="px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer hover:opacity-80"
                    style={{ borderColor: "var(--border-subtle)" }}
                    title="Fast Backward 10 candles"
                  >
                    -10
                  </button>
                  <button
                    type="button"
                    onClick={() => { setIsPlaying(false); stepForward(); }}
                    className="inline-flex items-center gap-0.5 px-2 py-1 rounded-full border text-xs font-semibold cursor-pointer"
                    style={{ borderColor: "var(--border-strong)" }}
                  >
                    <StepForward className="w-3 h-3" />
                    <span>+1</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPlaying(false);
                      setReplayIdx((prev) => {
                        const target = Math.min(allCandles.length - 1, prev + 10);
                        for (let i = prev + 1; i <= target; i++) {
                          if (allCandles[i]) evaluateCandleOnOpenTrades(allCandles[i]);
                        }
                        return target;
                      });
                    }}
                    className="px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer hover:opacity-80"
                    style={{ borderColor: "var(--border-subtle)" }}
                    title="Fast Forward 10 candles"
                  >
                    +10
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => { setIsPlaying(false); setReplayActive(false); setReplayIdx(allCandles.length - 1); }}
                  className="p-1 text-rose-500 hover:opacity-80 cursor-pointer shrink-0 md:hidden"
                  title="Exit Replay"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center gap-2 min-w-0">
                <div className="flex items-center gap-0.5 shrink-0">
                  {REPLAY_SPEEDS.map((sp) => (
                    <button
                      key={sp.label}
                      type="button"
                      onClick={() => setSpeedMs(sp.ms)}
                      className="px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer"
                      style={speedMs === sp.ms ? { background: "#2962ff", color: "#fff" } : { color: "var(--text-muted)" }}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
                <input
                  type="range"
                  min={10}
                  max={allCandles.length - 1}
                  value={replayIdx}
                  onChange={(e) => {
                    const nextIdx = Number(e.target.value);
                    setIsPlaying(false);
                    setReplayIdx(nextIdx);
                  }}
                  className="flex-1 min-w-[60px] md:w-32 accent-blue-600 cursor-pointer"
                />
                <span className="text-[10px] font-mono-num whitespace-nowrap shrink-0" style={{ color: "var(--text-muted)" }}>
                  {replayIdx + 1}/{allCandles.length}
                  {currentCandle?.date ? ` · ${currentCandle.date.slice(5, 16)}` : ""}
                </span>
                <button
                  type="button"
                  onClick={() => { setIsPlaying(false); setReplayActive(false); setReplayIdx(allCandles.length - 1); }}
                  className="hidden md:inline-flex p-1 text-rose-500 hover:opacity-80 cursor-pointer shrink-0"
                  title="Exit Replay"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* TradingView Watchlist (Bottom sheet on mobile < md, side panel on md+) */}
        {rightPanel === "watchlist" && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/45 md:hidden"
              onClick={() => setRightPanel(null)}
            />
            <div className="fixed inset-x-0 bottom-0 h-[68vh] rounded-t-3xl overflow-hidden z-40 shadow-2xl border-t md:border-t-0 md:rounded-none md:inset-x-auto md:right-[42px] md:top-11 md:bottom-8 md:h-auto md:w-80 lg:static lg:w-80 lg:flex lg:h-full lg:shadow-none shrink-0 flex flex-col" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="md:hidden flex justify-center pt-2 pb-1 shrink-0" onClick={() => setRightPanel(null)}>
                <div className="w-10 h-1 rounded-full bg-slate-500/40" />
              </div>
              <div className="flex-1 min-h-0 flex w-full [&>*]:w-full [&>*]:h-full">
                <TradingViewWatchlistSidebar
                  activeSymbol={symbol}
                  activeSymbolName={symbolName}
                  activeLiveTick={liveTick}
                  activeDayBar={currentCandle}
                  isMarketOpen={isMarketOpen}
                  technicalSummary={{
                    rsi: latestRsi,
                    macdBullish: latestMacd !== null && latestMacdSig !== null ? latestMacd >= latestMacdSig : null,
                    pattern: indicators.pattern.name,
                    ema20: latestEma20,
                  }}
                  onSelectSymbol={(sym, name) => {
                    selectChartSymbol(sym, name);
                    if (typeof window !== "undefined" && window.innerWidth < 768) {
                      setRightPanel(null);
                    }
                  }}
                  onClose={() => setRightPanel(null)}
                />
              </div>
            </div>
          </>
        )}

        {/* Paper Trade & Practice Drawer (Bottom sheet on mobile < md, right sidebar on md+) */}
        {tradeDrawerOpen && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/45 md:hidden"
              onClick={() => setTradeDrawerOpen(false)}
            />
            <aside
              className="fixed inset-x-0 bottom-0 max-h-[75vh] rounded-t-3xl border-t z-40 shadow-2xl overflow-y-auto p-4 pt-2 space-y-4 md:static md:w-80 lg:w-80 md:max-h-none md:rounded-none md:border-t-0 md:border-l md:shadow-none md:p-3.5 shrink-0"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <div className="md:hidden flex justify-center pb-1" onClick={() => setTradeDrawerOpen(false)}>
                <div className="w-10 h-1 rounded-full bg-slate-500/40" />
              </div>
            <div className="flex items-center justify-between pb-2 border-b" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="flex items-center gap-1.5 font-bold text-sm">
                <Briefcase className="w-4 h-4 text-blue-600" />
                <span>Paper Trading &amp; Replay Lab</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={resetPracticeAccount}
                  className="text-[11px] font-semibold hover:text-rose-500 cursor-pointer flex items-center gap-1"
                  style={{ color: "var(--text-muted)" }}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset</span>
                </button>
                <button type="button" onClick={() => setTradeDrawerOpen(false)} className="p-1 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Virtual Trading Account Switcher (synced with /trading-account) */}
            <div className="rounded-xl border p-2.5 space-y-1.5 text-xs" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                  Virtual Account
                </span>
                <Link href="/trading-account" className="text-[10px] font-bold text-blue-500 hover:underline whitespace-nowrap">
                  {virtualAccounts.length > 0 ? "+ Add Money / Manage" : "+ Create Account"}
                </Link>
              </div>
              {virtualAccounts.length > 0 ? (
                <select
                  value={activeVirtualAccId ?? ""}
                  onChange={(e) => {
                    const nextId = Number(e.target.value);
                    setActiveVirtualAccId(nextId);
                    try {
                      localStorage.setItem("stockintel_active_va_id", String(nextId));
                    } catch {}
                    const picked = virtualAccounts.find((a) => a.id === nextId);
                    if (picked) setPaperCash(Number(picked.available_balance));
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border text-xs font-semibold bg-transparent focus:outline-none"
                  style={{ borderColor: "var(--border-strong)" }}
                >
                  {virtualAccounts.map((a) => (
                    <option key={a.id} value={a.id} style={{ background: "var(--bg-surface)", color: "var(--text-primary)" }}>
                      {a.name} · {formatINR(a.available_balance, 0)}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {token ? "No saved account yet — create one to track your ledger & top-ups." : "Sign in to link your Virtual Trading Accounts."}
                </div>
              )}
            </div>

            {(() => {
              const openLockedMarginInr = trades
                .filter((t) => t.status === "OPEN")
                .reduce((acc, t) => acc + toAccountInr(t.entryPrice * t.qty, t.symbol), 0);
              const displayCash = activeVirtualAcc ? Number(activeVirtualAcc.available_balance) : paperCash;
              const displayRealized = activeVirtualAcc ? Number(activeVirtualAcc.realized_pnl) : totalRealizedPnl;
              const displayEquity = activeVirtualAcc
                ? Number(activeVirtualAcc.account_equity) + openUnrealizedInr
                : paperCash + openLockedMarginInr + openUnrealizedInr;
              return (
                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
                  <div className="rounded-lg p-2.5 border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {activeVirtualAcc ? `Avail · ${activeVirtualAcc.name}` : "Virtual Capital"}
                    </div>
                    <div className="font-bold mt-0.5 text-sm">
                      {formatINR(displayCash, 0)}
                    </div>
                  </div>
                  <div className="rounded-lg p-2.5 border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {activeVirtualAcc ? "Realized P&L" : `Realized (${winRate}% Win)`}
                    </div>
                    <div className={`font-bold mt-0.5 text-sm ${displayRealized >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                      {displayRealized >= 0 ? "+" : ""}{formatINR(displayRealized, 0)}
                    </div>
                  </div>
                  <div className="rounded-lg p-2 border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Account Equity</div>
                    <div className="font-bold font-mono-num text-xs mt-0.5">{formatINR(displayEquity, 0)}</div>
                  </div>
                  <div className="rounded-lg p-2 border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                    <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Unrealised P&amp;L</div>
                    <div className={`font-bold font-mono-num text-xs mt-0.5 ${openUnrealizedInr > 0 ? "text-emerald-500" : openUnrealizedInr < 0 ? "text-rose-500" : ""}`}>
                      {openUnrealizedInr > 0 ? "+" : ""}{formatINR(openUnrealizedInr, 0)}
                    </div>
                  </div>
                </div>
              );
            })()}

            {closedTrades.length > 0 && (
              <div className="rounded-lg border p-2.5 grid grid-cols-3 gap-2 text-[11px] font-mono-num" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                <div>
                  <div className="font-sans text-[10px]" style={{ color: "var(--text-muted)" }}>Trades (W/L)</div>
                  <div className="font-bold">{closedTrades.length} ({wins}/{losses})</div>
                </div>
                <div>
                  <div className="font-sans text-[10px]" style={{ color: "var(--text-muted)" }}>Profit Factor</div>
                  <div className="font-bold">{Number.isFinite(profitFactor) ? profitFactor.toFixed(2) : "∞"}</div>
                </div>
                <div>
                  <div className="font-sans text-[10px]" style={{ color: "var(--text-muted)" }}>Max DD</div>
                  <div className="font-bold text-rose-500">₹{maxDrawdown.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</div>
                </div>
                <div>
                  <div className="font-sans text-[10px]" style={{ color: "var(--text-muted)" }}>Gross Profit</div>
                  <div className="font-bold text-emerald-500">+₹{grossProfit.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</div>
                </div>
                <div>
                  <div className="font-sans text-[10px]" style={{ color: "var(--text-muted)" }}>Gross Loss</div>
                  <div className="font-bold text-rose-500">-₹{grossLoss.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</div>
                </div>
                <div>
                  <div className="font-sans text-[10px]" style={{ color: "var(--text-muted)" }}>Mode</div>
                  <div className="font-sans font-bold text-blue-500">Simulated</div>
                </div>
              </div>
            )}

            {activeOpenTrade ? (
              <div className="rounded-md border p-3 space-y-2 text-xs" style={{ borderColor: "#2962ff", background: "rgba(41,98,255,0.06)" }}>
                <div className="flex items-center justify-between font-bold">
                  <span className={activeOpenTrade.side === "LONG" ? "text-emerald-500" : "text-rose-500"}>
                    OPEN {activeOpenTrade.side} · {activeOpenTrade.qty} {symbol}
                  </span>
                  <span className={openUnrealized >= 0 ? "text-emerald-500" : "text-rose-500"}>
                    {isUsdMarket
                      ? `${openUnrealized >= 0 ? "+" : "-"}${formatUSD(Math.abs(openUnrealized))} (${openUnrealized >= 0 ? "+" : "-"}${formatINR(usdToInr(Math.abs(openUnrealized), usdInrRate), 0)})`
                      : `${openUnrealized >= 0 ? "+" : ""}${formatINR(openUnrealized)}`}
                  </span>
                </div>
                <div className="text-[11px] font-mono-num space-y-0.5" style={{ color: "var(--text-secondary)" }}>
                  <div>Entry: {isUsdMarket ? formatUSD(activeOpenTrade.entryPrice) : formatINR(activeOpenTrade.entryPrice)} ({activeOpenTrade.entryDate})</div>
                  <div>Now: {currentCandle ? (isUsdMarket ? formatUSD(currentCandle.close) : formatINR(currentCandle.close)) : "—"} {activeOpenTrade.sl ? `· SL ${activeOpenTrade.sl}` : ""} {activeOpenTrade.tp ? `· TP ${activeOpenTrade.tp}` : ""}</div>
                </div>
                <button
                  type="button"
                  onClick={() => closeOpenTrade(activeOpenTrade.id)}
                  className="w-full py-2 rounded text-xs font-bold bg-amber-500 text-white hover:opacity-90 cursor-pointer"
                >
                  Close Position @ {currentCandle ? (isUsdMarket ? formatUSD(currentCandle.close) : formatINR(currentCandle.close)) : "Market"}
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span style={{ color: "var(--text-muted)" }}>Order Price ({symbol}):</span>
                  <strong className="font-mono-num">
                    {currentCandle
                      ? isUsdMarket
                        ? `${formatUSD(currentCandle.close)} (~${formatINR(usdToInr(currentCandle.close, usdInrRate), 0)})`
                        : formatINR(currentCandle.close)
                      : "—"}
                  </strong>
                </div>
                {isUsdMarket && (
                  <div className="flex items-center justify-between text-[10px]" style={{ color: "var(--text-muted)" }}>
                    <span>Live FX Conversion:</span>
                    <span className="font-mono-num font-semibold">$1 = ₹{usdInrRate.toFixed(2)}</span>
                  </div>
                )}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span style={{ color: "var(--text-muted)" }}>Quantity</span>
                    {currentCandle && currentCandle.close > 0 && (
                      <div className="flex gap-1">
                        {[0.25, 0.5, 0.75, 1].map((pct) => {
                          const effCash = activeVirtualAcc ? Number(activeVirtualAcc.available_balance) : paperCash;
                          const unitInr = isUsdMarket ? usdToInr(currentCandle.close, usdInrRate) : currentCandle.close;
                          return (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => {
                                const raw = (effCash * pct) / unitInr;
                                const q = isUsdMarket ? Math.max(0.001, +raw.toFixed(4)) : Math.max(1, Math.floor(raw));
                                setQtyInput(String(q));
                              }}
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer hover:opacity-85"
                              style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
                            >
                              {pct * 100}%
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                  <input
                    type="number"
                    min={isUsdMarket ? 0.0001 : 1}
                    step={isUsdMarket ? "any" : 1}
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    className="w-full rounded border px-2.5 py-1.5 text-xs font-mono-num bg-transparent focus:outline-none"
                    style={{ borderColor: "var(--border-strong)" }}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>Stop-Loss</span>
                    <input
                      type="number"
                      step="0.05"
                      placeholder="Optional"
                      value={slInput}
                      onChange={(e) => setSlInput(e.target.value)}
                      className="w-full mt-1 rounded border px-2 py-1 text-xs font-mono-num bg-transparent focus:outline-none"
                      style={{ borderColor: "var(--border-strong)" }}
                    />
                  </div>
                  <div>
                    <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>Target</span>
                    <input
                      type="number"
                      step="0.05"
                      placeholder="Optional"
                      value={tpInput}
                      onChange={(e) => setTpInput(e.target.value)}
                      className="w-full mt-1 rounded border px-2 py-1 text-xs font-mono-num bg-transparent focus:outline-none"
                      style={{ borderColor: "var(--border-strong)" }}
                    />
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => autoFillAtrSlTp("LONG")}
                    className="flex-1 py-1 rounded border text-[11px] font-medium cursor-pointer"
                    style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
                  >
                    Auto 1:2 Long
                  </button>
                  <button
                    type="button"
                    onClick={() => autoFillAtrSlTp("SHORT")}
                    className="flex-1 py-1 rounded border text-[11px] font-medium cursor-pointer"
                    style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
                  >
                    Auto 1:2 Short
                  </button>
                </div>
                {(() => {
                  const qtyNum = Math.max(0, Number(qtyInput) || 0);
                  const entryNum = currentCandle?.close || 0;
                  const slNum = slInput ? Number(slInput) : 0;
                  const tpNum = tpInput ? Number(tpInput) : 0;
                  const fx = isUsdMarket ? usdInrRate : 1;
                  const orderValNative = qtyNum * entryNum;
                  const orderValInr = orderValNative * fx;
                  const effCash = activeVirtualAcc ? Number(activeVirtualAcc.available_balance) : paperCash;
                  const afterCash = effCash - orderValInr;
                  const riskNative = slNum > 0 && entryNum > 0 ? Math.abs(entryNum - slNum) * qtyNum : 0;
                  const rewardNative = tpNum > 0 && entryNum > 0 ? Math.abs(tpNum - entryNum) * qtyNum : 0;
                  const riskAmt = riskNative * fx;
                  const rewardAmt = rewardNative * fx;
                  const rrRatio = riskNative > 0 && rewardNative > 0 ? (rewardNative / riskNative).toFixed(2) : null;
                  return orderValNative > 0 ? (
                    <div className="rounded-lg border p-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[10px] font-mono-num" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                      <div className="flex justify-between">
                        <span className="font-sans" style={{ color: "var(--text-muted)" }}>Order Val</span>
                        <span className="font-bold">
                          {isUsdMarket ? formatUSD(orderValNative, 2) : formatINR(orderValInr, 0)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="font-sans" style={{ color: "var(--text-muted)" }}>After</span>
                        <span className={afterCash < 0 ? "text-rose-500 font-bold" : "font-semibold"}>
                          {formatINR(afterCash, 0)}
                        </span>
                      </div>
                      {isUsdMarket && (
                        <div className="col-span-2 flex justify-between pt-0.5 border-t text-[9.5px]" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                          <span className="font-sans">In INR (@ ₹{usdInrRate.toFixed(2)}/$)</span>
                          <span className="font-semibold">{formatINR(orderValInr, 0)}</span>
                        </div>
                      )}
                      {riskAmt > 0 && (
                        <div className="col-span-2 flex justify-between">
                          <span className="font-sans" style={{ color: "var(--text-muted)" }}>Est. Risk</span>
                          <span className="text-rose-500 font-bold">
                            {isUsdMarket
                              ? `-${formatUSD(riskNative, 2)} (-${formatINR(riskAmt, 0)})`
                              : `-${formatINR(riskAmt, 0)}`}
                          </span>
                        </div>
                      )}
                      {rewardAmt > 0 && (
                        <div className="col-span-2 flex justify-between">
                          <span className="font-sans" style={{ color: "var(--text-muted)" }}>
                            Est. Reward{rrRatio ? ` (1:${rrRatio})` : ""}
                          </span>
                          <span className="text-emerald-500 font-bold">
                            {isUsdMarket
                              ? `+${formatUSD(rewardNative, 2)} (+${formatINR(rewardAmt, 0)})`
                              : `+${formatINR(rewardAmt, 0)}`}
                          </span>
                        </div>
                      )}
                    </div>
                  ) : null;
                })()}
                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    disabled={!currentCandle}
                    onClick={() => openPaperTrade("LONG")}
                    className="py-3 rounded-xl text-sm font-bold text-white hover:opacity-95 active:scale-[0.98] transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-40 shadow-sm"
                    style={{ background: "#089981" }}
                  >
                    <TrendingUp className="w-4 h-4" />
                    <span>BUY</span>
                  </button>
                  <button
                    type="button"
                    disabled={!currentCandle}
                    onClick={() => openPaperTrade("SHORT")}
                    className="py-3 rounded-xl text-sm font-bold text-white hover:opacity-95 active:scale-[0.98] transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-40 shadow-sm"
                    style={{ background: "#f23645" }}
                  >
                    <TrendingDown className="w-4 h-4" />
                    <span>SELL</span>
                  </button>
                </div>
              </div>
            )}

            {practiceMsg && (
              <div className="text-[11px] p-2 rounded border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}>
                {practiceMsg}
              </div>
            )}

            {/* Technical Readout */}
            <div className="border-t pt-3 space-y-1.5 text-xs font-mono-num" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="font-sans font-bold text-[11px] uppercase tracking-wider" style={{ color: "var(--accent)" }}>
                Technical Summary
              </div>
              <div className="flex justify-between"><span className="font-sans" style={{ color: "var(--text-muted)" }}>ATR (14)</span><span>{latestAtr ? `${isUsdMarket ? "$" : "₹"}${latestAtr}` : "—"}</span></div>
              <div className="flex justify-between"><span className="font-sans" style={{ color: "var(--text-muted)" }}>RSI (14)</span><span>{latestRsi ?? "—"}</span></div>
              <div className="flex justify-between"><span className="font-sans" style={{ color: "var(--text-muted)" }}>MACD</span><span>{latestMacd !== null && latestMacdSig !== null ? (latestMacd >= latestMacdSig ? "Bullish" : "Bearish") : "—"}</span></div>
              <div className="flex justify-between"><span className="font-sans" style={{ color: "var(--text-muted)" }}>Pattern</span><span className="font-sans">{indicators.pattern.name}</span></div>
            </div>

            {/* Recent Practice Trades */}
            {trades.length > 0 && (
              <div className="border-t pt-3 space-y-2 text-xs" style={{ borderColor: "var(--border-subtle)" }}>
                <div className="font-bold">Recent Practice Trades ({trades.length})</div>
                <div className="space-y-1.5">
                  {trades.slice(0, 12).map((tr) => {
                    const trIsUsd = isGlobalNonIndianSymbol(tr.symbol);
                    const fmtTr = (v: number) => (trIsUsd ? formatUSD(v) : formatINR(v));
                    return (
                      <div key={tr.id} className="p-2 rounded border flex items-center justify-between gap-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                        <div>
                          <div className="font-bold">
                            <span className={tr.side === "LONG" ? "text-emerald-500" : "text-rose-500"}>{tr.side}</span> · {tr.symbol} ({tr.qty})
                          </div>
                          <div className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                            {fmtTr(tr.entryPrice)} → {tr.exitPrice ? fmtTr(tr.exitPrice) : "Open"}
                          </div>
                        </div>
                        <div className={`font-mono-num font-bold text-right ${tr.pnl !== undefined ? ((tr.pnl >= 0) ? "text-emerald-500" : "text-rose-500") : ""}`}>
                          {tr.pnl !== undefined
                            ? trIsUsd
                              ? (
                                  <>
                                    <div>{tr.pnl >= 0 ? "+" : "-"}{formatUSD(Math.abs(tr.pnl))}</div>
                                    <div className="text-[10px] opacity-80">
                                      {tr.pnl >= 0 ? "+" : "-"}{formatINR(usdToInr(Math.abs(tr.pnl), usdInrRate), 0)}
                                    </div>
                                  </>
                                )
                              : `${tr.pnl >= 0 ? "+" : ""}${formatINR(tr.pnl)}`
                            : "OPEN"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </aside>
          </>
        )}

        {/* Slim Far-Right TradingView Utility Icon Rail (Desktop md+ only; mobile uses bottom quick bar) */}
        <div
          className="hidden md:flex w-[42px] shrink-0 border-l py-2 flex-col items-center gap-1.5 z-30"
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-surface)" }}
        >
          <button
            type="button"
            onClick={() => setRightPanel((p) => (p === "watchlist" ? null : "watchlist"))}
            className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition hover:bg-black/5 dark:hover:bg-white/5"
            style={
              rightPanel === "watchlist"
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
            title="Watchlist & Instrument Details"
          >
            <List className="w-[18px] h-[18px]" />
          </button>

          <button
            type="button"
            onClick={() => setRightPanel((p) => (p === "trade" ? null : "trade"))}
            className="relative w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition hover:bg-black/5 dark:hover:bg-white/5"
            style={
              rightPanel === "trade"
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
            title="Paper Trading & Replay Lab"
          >
            <Briefcase className="w-[17px] h-[17px]" />
            {activeOpenTrade && <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-500" />}
          </button>

          <button
            type="button"
            onClick={() => setShowObjectTree((o) => !o)}
            className="relative w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer transition hover:bg-black/5 dark:hover:bg-white/5"
            style={
              showObjectTree
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
            title={`Object Tree (${drawings.length})`}
          >
            <Layers className="w-[17px] h-[17px]" />
            {drawings.length > 0 && (
              <span className="absolute top-0.5 right-0.5 px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold leading-tight">
                {drawings.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* 3. TRADINGVIEW BOTTOM RANGE & LIVE IST CLOCK STRIP */}
      <div
        className="h-8 shrink-0 border-t px-3 flex items-center justify-between gap-2 text-xs"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {BOTTOM_RANGES.map((r) => (
            <button
              key={r.label}
              type="button"
              onClick={() => applyBottomRange(r)}
              className="px-2 py-0.5 rounded font-semibold hover:opacity-80 cursor-pointer whitespace-nowrap"
              style={{ color: "var(--text-secondary)" }}
            >
              {r.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2 font-mono-num text-[11px] shrink-0" style={{ color: "var(--text-muted)" }}>
          <button
            type="button"
            onClick={togglePercentScale}
            className="px-1.5 py-0.5 rounded font-bold cursor-pointer hover:opacity-80"
            style={
              priceScaleMode === PriceScaleMode.Percentage
                ? { background: "rgba(41,98,255,0.2)", color: "#2962ff" }
                : { color: "var(--text-muted)" }
            }
            title="Toggle Percentage Scale (Alt+P)"
          >
            %
          </button>
          <button
            type="button"
            onClick={toggleLogScale}
            className="px-1.5 py-0.5 rounded font-bold cursor-pointer hover:opacity-80"
            style={
              priceScaleMode === PriceScaleMode.Logarithmic
                ? { background: "rgba(41,98,255,0.2)", color: "#2962ff" }
                : { color: "var(--text-muted)" }
            }
            title="Toggle Logarithmic Scale (Alt+L)"
          >
            log
          </button>
          {dataSource && <span className="hidden sm:inline">{dataSource}</span>}
          <span>{clockStr}</span>
        </div>
      </div>

      {/* 4. GROWW-INSPIRED MOBILE CHART QUICK BAR (< md) — Bottom Sheets + Sticky Paper SELL/BUY */}
      <div
        className="md:hidden shrink-0 border-t px-2 py-1.5 flex items-center gap-1.5"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        aria-label="Mobile Chart Tools"
      >
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMobileSheet((s) => (s === "drawings" ? null : "drawings"));
              setRightPanel(null);
              setShowObjectTree(false);
            }}
            className="flex flex-col items-center justify-center px-2 py-1 rounded-xl text-[9px] font-semibold cursor-pointer"
            style={
              mobileSheet === "drawings" || drawTool !== "cursor"
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
          >
            <TvToolIcon tool={drawTool === "cursor" ? "trendline" : drawTool} className="w-4 h-4" />
            <span>Draw</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileSheet((s) => (s === "indicators" ? null : "indicators"));
              setRightPanel(null);
              setShowObjectTree(false);
            }}
            className="flex flex-col items-center justify-center px-2 py-1 rounded-xl text-[9px] font-semibold cursor-pointer"
            style={
              mobileSheet === "indicators"
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
          >
            <span className="text-xs font-serif italic font-bold leading-4">fx</span>
            <span>fx</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setRightPanel((p) => (p === "watchlist" ? null : "watchlist"));
              setMobileSheet(null);
              setShowObjectTree(false);
            }}
            className="flex flex-col items-center justify-center px-2 py-1 rounded-xl text-[9px] font-semibold cursor-pointer"
            style={
              rightPanel === "watchlist"
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
          >
            <List className="w-4 h-4" />
            <span>Watch</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setMobileSheet((s) => (s === "settings" ? null : "settings"));
              setRightPanel(null);
              setShowObjectTree(false);
            }}
            className="flex flex-col items-center justify-center px-2 py-1 rounded-xl text-[9px] font-semibold cursor-pointer"
            style={
              mobileSheet === "settings" || replayActive
                ? { background: "rgba(41,98,255,0.14)", color: "#2962ff" }
                : { color: "var(--text-secondary)" }
            }
          >
            <Settings className="w-4 h-4" />
            <span>More</span>
          </button>
        </div>

        {/* Sticky Paper Trade SELL / BUY (opens review drawer — never executes on 1 accidental tap) */}
        <div className="flex-1 grid grid-cols-2 gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => {
              setMobileSheet(null);
              setShowObjectTree(false);
              setRightPanel("trade");
            }}
            className="h-9 rounded-xl bg-rose-600 hover:bg-rose-700 active:scale-[0.98] text-white text-xs font-bold tracking-wide cursor-pointer transition shadow-sm"
            title="Open Paper Trade panel (no real broker order)"
          >
            SELL
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileSheet(null);
              setShowObjectTree(false);
              setRightPanel("trade");
            }}
            className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white text-xs font-bold tracking-wide cursor-pointer transition shadow-sm"
            title="Open Paper Trade panel (no real broker order)"
          >
            BUY
          </button>
        </div>
      </div>

      {/* Dedicated Mobile Bottom Sheets (Indicators, Drawing Tools, Chart Settings) */}
      <IndicatorBottomSheet
        open={mobileSheet === "indicators"}
        onClose={() => setMobileSheet(null)}
        indicators={[
          { id: "ema9", label: "EMA 9", category: "Trend", desc: "Fast exponential moving average", active: showEma9, toggle: () => setShowEma9((v) => !v) },
          { id: "ema20", label: "EMA 20", category: "Trend", desc: "Short-term trend EMA", active: showEma20, toggle: () => setShowEma20((v) => !v) },
          { id: "sma50", label: "SMA 50", category: "Trend", desc: "Medium-term simple moving average", active: showSma50, toggle: () => setShowSma50((v) => !v) },
          { id: "sma200", label: "SMA 200", category: "Trend", desc: "Long-term institutional trend line", active: showSma200, toggle: () => setShowSma200((v) => !v) },
          { id: "supertrend", label: "Supertrend", category: "Trend", desc: "ATR-based dynamic trend indicator", active: showSupertrend, toggle: () => setShowSupertrend((v) => !v) },
          { id: "pivots", label: "Pivot Points", category: "Trend", desc: "Standard support & resistance levels", active: showPivots, toggle: () => setShowPivots((v) => !v) },
          { id: "rsi", label: "RSI (14)", category: "Momentum", desc: "Relative strength oscillator panel", active: showRsi, toggle: () => setShowRsi((v) => !v) },
          { id: "macd", label: "MACD", category: "Momentum", desc: "Moving average convergence divergence", active: showMacd, toggle: () => setShowMacd((v) => !v) },
          { id: "bb", label: "Bollinger Bands", category: "Volatility", desc: "20-period volatility bands", active: showBb, toggle: () => setShowBb((v) => !v) },
          { id: "volume", label: "Volume", category: "Volume", desc: "Trading volume histogram", active: showVolume, toggle: () => setShowVolume((v) => !v) },
          { id: "vwap", label: "VWAP", category: "Volume", desc: "Volume weighted average price", active: showVwap, toggle: () => setShowVwap((v) => !v) },
        ]}
      />

      <DrawingToolsSheet
        open={mobileSheet === "drawings"}
        onClose={() => setMobileSheet(null)}
        activeTool={drawTool}
        onSelectTool={(t) => {
          setDrawTool(t);
          setSelectingCut(false);
        }}
        drawingsCount={drawings.length}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={undoDrawings}
        onRedo={redoDrawings}
        locked={lockAllDrawings}
        onToggleLock={() => setLockAllDrawings((v) => !v)}
        hidden={hideDrawings}
        onToggleHide={() => setHideDrawings((v) => !v)}
        onClearAll={() => {
          setUndoStack((s) => [...s, drawings]);
          setDrawings([]);
          setSelectedDrawingId(null);
        }}
      />

      <ChartSettingsSheet
        open={mobileSheet === "settings"}
        onClose={() => setMobileSheet(null)}
        chartStyle={chartStyle}
        onChangeStyle={(s) => setChartStyle(s)}
        isLogScale={priceScaleMode === PriceScaleMode.Logarithmic}
        isPercentScale={priceScaleMode === PriceScaleMode.Percentage}
        onToggleLog={toggleLogScale}
        onTogglePercent={togglePercentScale}
        showVolume={showVolume}
        onToggleVolume={() => setShowVolume((v) => !v)}
        onResetView={() => resetChartView()}
        replayActive={replayActive}
        canReplay={allCandles.length >= 15}
        minCandleDate={allCandles[0]?.date?.slice(0, 10)}
        maxCandleDate={allCandles[allCandles.length - 1]?.date?.slice(0, 10)}
        onSelectCutMode={() => {
          setDrawTool("cursor");
          setReplayActive(false);
          setIsPlaying(false);
          setSelectingCut(true);
        }}
        onCutByDate={(isoDate) => {
          const foundIdx = allCandles.findIndex((c) => (c.date || "").slice(0, 10) >= isoDate);
          const idx = foundIdx >= 10 ? foundIdx : foundIdx >= 0 ? Math.min(allCandles.length - 1, Math.max(10, foundIdx)) : Math.floor(allCandles.length * 0.65);
          setReplayStartIdx(idx);
          setReplayIdx(idx);
          setReplayActive(true);
          setSelectingCut(false);
          setIsPlaying(false);
        }}
        onStartReplay={() => {
          if (replayActive) {
            setIsPlaying(false);
            setReplayActive(false);
            setReplayIdx(allCandles.length - 1);
          } else {
            const start = Math.max(20, Math.floor(allCandles.length * 0.65));
            setReplayStartIdx(start);
            setReplayIdx(start);
            setReplayActive(true);
            setSelectingCut(false);
            setIsPlaying(false);
          }
        }}
      />

      {/* Go to Date Modal (Alt+G) */}
      {showGoToDate && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center px-3 bg-black/60 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Go to Date"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowGoToDate(false);
          }}
        >
          <div
            className="w-full max-w-xs rounded-xl border shadow-2xl p-4 space-y-3"
            style={{ background: "#131722", borderColor: "#2a2e39", color: "#d1d4dc" }}
          >
            <div className="text-sm font-bold text-white">Go to Date</div>
            <input
              type="date"
              autoFocus
              value={goToDateDraft}
              onChange={(e) => setGoToDateDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  jumpToDate(goToDateDraft);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  setShowGoToDate(false);
                }
              }}
              className="w-full px-3 py-2 rounded-lg border bg-[#0d1017] text-sm text-white focus:outline-none"
              style={{ borderColor: "#2a2e39" }}
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowGoToDate(false)}
                className="px-3 py-1.5 rounded text-xs font-medium text-slate-300 hover:bg-white/10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => jumpToDate(goToDateDraft)}
                className="px-3 py-1.5 rounded text-xs font-bold bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
              >
                Go
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
