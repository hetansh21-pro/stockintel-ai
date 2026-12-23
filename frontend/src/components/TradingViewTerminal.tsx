"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createSeriesMarkers,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type ISeriesMarkersPluginApi,
  type Logical,
  type SeriesType,
  type Time,
} from "lightweight-charts";
import {
  Activity,
  ArrowUpRight,
  BarChart2,
  CandlestickChart,
  Crosshair,
  Eraser,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  SkipBack,
  SkipForward,
  Slash,
  Square,
  StepBack,
  StepForward,
  TrendingDown,
  TrendingUp,
  Undo2,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatINR } from "@/lib/api";
import { pick4 } from "@/lib/i18n";
import { StockSearchInput } from "./StockSearchInput";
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

type ChartStyle = "candles" | "heikin_ashi" | "bars" | "area";
type DrawTool = "cursor" | "trendline" | "hline" | "fib" | "rect";

interface DrawPoint {
  logical: number;
  price: number;
}

interface ChartDrawing {
  id: string;
  tool: Exclude<DrawTool, "cursor">;
  p1: DrawPoint;
  p2?: DrawPoint;
  color: string;
}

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
  { sym: "BANKNIFTY", label: "BANK NIFTY" },
  { sym: "TCS", label: "TCS" },
  { sym: "RELIANCE", label: "RELIANCE" },
  { sym: "HDFCBANK", label: "HDFC BANK" },
  { sym: "VEDL", label: "VEDL" },
  { sym: "TATAMOTORS", label: "TATAMOTORS" },
  { sym: "ZOMATO", label: "ETERNAL" },
];

const TIMEFRAMES: { id: string; label: string; range: string }[] = [
  { id: "5m", label: "5m", range: "1mo" },
  { id: "15m", label: "15m", range: "1mo" },
  { id: "1h", label: "1H", range: "6mo" },
  { id: "1d", label: "1D", range: "2y" },
  { id: "1wk", label: "1W", range: "max" },
  { id: "1mo", label: "1M", range: "max" },
];

const REPLAY_SPEEDS = [
  { label: "0.5x", ms: 1500 },
  { label: "1x", ms: 850 },
  { label: "2x", ms: 420 },
  { label: "5x", ms: 170 },
  { label: "10x", ms: 85 },
];

const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
const TRADES_STORAGE_KEY = "stockintel_replay_trades_v1";
const CASH_STORAGE_KEY = "stockintel_replay_cash_v1";

export function TradingViewTerminal({ initialSymbol = "TCS" }: { initialSymbol?: string }) {
  const { lang, theme } = useApp();
  const isDark = theme === "dark";

  const [symbol, setSymbol] = useState(initialSymbol.toUpperCase());
  const [interval, setIntervalKey] = useState("1d");
  const [chartStyle, setChartStyle] = useState<ChartStyle>("candles");
  const [allCandles, setAllCandles] = useState<OhlcvCandle[]>([]);
  const [dataSource, setDataSource] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Indicator toggles
  const [showEma9, setShowEma9] = useState(false);
  const [showEma20, setShowEma20] = useState(true);
  const [showSma50, setShowSma50] = useState(true);
  const [showSma200, setShowSma200] = useState(false);
  const [showBb, setShowBb] = useState(false);
  const [showVwap, setShowVwap] = useState(false);
  const [showSupertrend, setShowSupertrend] = useState(false);
  const [showPivots, setShowPivots] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [showRsi, setShowRsi] = useState(true);
  const [showMacd, setShowMacd] = useState(false);
  const [showIndMenu, setShowIndMenu] = useState(false);

  // Drawing tools state
  const [drawTool, setDrawTool] = useState<DrawTool>("cursor");
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [pendingPoint, setPendingPoint] = useState<DrawPoint | null>(null);
  const [hoverPoint, setHoverPoint] = useState<DrawPoint | null>(null);
  const [, setOverlayTick] = useState(0);

  // Bar Replay state
  const [replayActive, setReplayActive] = useState(false);
  const [selectingCut, setSelectingCut] = useState(false);
  const [replayStartIdx, setReplayStartIdx] = useState(0);
  const [replayIdx, setReplayIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speedMs, setSpeedMs] = useState(850);

  // Paper Trading Practice state
  const [paperCash, setPaperCash] = useState<number>(100000);
  const [qtyInput, setQtyInput] = useState<string>("10");
  const [slInput, setSlInput] = useState<string>("");
  const [tpInput, setTpInput] = useState<string>("");
  const [trades, setTrades] = useState<PaperTrade[]>([]);
  const [practiceMsg, setPracticeMsg] = useState("");

  // Hover OHLCV readout
  const [hoverBar, setHoverBar] = useState<OhlcvCandle | null>(null);

  // Chart & Series Refs
  const chartWrapRef = useRef<HTMLDivElement | null>(null);
  const chartContainerRef = useRef<HTMLDivElement | null>(null);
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

  // Live refs for click/replay handlers
  const selectingCutRef = useRef(selectingCut);
  const replayActiveRef = useRef(replayActive);
  const allCandlesRef = useRef(allCandles);
  selectingCutRef.current = selectingCut;
  replayActiveRef.current = replayActive;
  allCandlesRef.current = allCandles;

  useEffect(() => {
    setSymbol(initialSymbol.toUpperCase());
  }, [initialSymbol]);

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

  // Fetch OHLCV candles from backend
  useEffect(() => {
    let active = true;
    const tfCfg = TIMEFRAMES.find((t) => t.id === interval) || TIMEFRAMES[3];
    setLoading(true);
    setLoadError("");
    setIsPlaying(false);
    setReplayActive(false);
    setSelectingCut(false);
    setDrawings([]);
    setPendingPoint(null);

    apiFetch<any>(`/api/stocks/${encodeURIComponent(symbol)}/ohlcv?interval=${interval}&range=${tfCfg.range}`)
      .then((res) => {
        if (!active) return;
        const bars: OhlcvCandle[] = res?.candles || [];
        setAllCandles(bars);
        setDataSource(res?.source || "");
        if (bars.length > 0) {
          const defStart = Math.max(20, Math.floor(bars.length * 0.65));
          setReplayStartIdx(defStart);
          setReplayIdx(bars.length - 1);
          setHoverBar(null);
        } else {
          setLoadError(`No candlestick bars returned for ${symbol} (${interval}).`);
        }
      })
      .catch((err) => {
        if (!active) return;
        setAllCandles([]);
        setLoadError(err?.message || "Failed to load chart candles.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [symbol, interval]);

  // Active visible slice (strictly clipped to replayIdx in Replay Mode — zero lookahead!)
  const visibleCandles = useMemo(() => {
    if (allCandles.length === 0) return [];
    if (!replayActive) return allCandles;
    const end = Math.min(allCandles.length - 1, Math.max(0, replayIdx));
    return allCandles.slice(0, end + 1);
  }, [allCandles, replayActive, replayIdx]);

  const displayCandles = useMemo(() => {
    if (chartStyle === "heikin_ashi") return toHeikinAshi(visibleCandles);
    return visibleCandles;
  }, [visibleCandles, chartStyle]);

  const currentCandle = visibleCandles[visibleCandles.length - 1] || null;
  const activeReadout = hoverBar || currentCandle;

  // Compute all indicators cleanly on visibleCandles only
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

  // Latest indicator telemetry
  const lastIdx = visibleCandles.length - 1;
  const latestRsi = lastIdx >= 0 ? indicators.rsi[lastIdx] : null;
  const latestAtr = lastIdx >= 0 ? indicators.atr[lastIdx] : null;
  const latestMacd = lastIdx >= 0 ? indicators.macd.macd[lastIdx] : null;
  const latestMacdSig = lastIdx >= 0 ? indicators.macd.signal[lastIdx] : null;
  const latestStDir = lastIdx >= 0 ? indicators.supertrend.directions[lastIdx] : 1;
  const latestEma20 = lastIdx >= 0 ? indicators.ema20[lastIdx] : null;
  const latestSma50 = lastIdx >= 0 ? indicators.sma50[lastIdx] : null;

  // Build / rebuild chart canvas when theme, chartStyle, or sub-pane toggles change
  useEffect(() => {
    const el = chartContainerRef.current;
    if (!el) return;

    const bg = isDark ? "#0d1017" : "#ffffff";
    const textCol = isDark ? "#cbd5e1" : "#334155";
    const gridCol = isDark ? "rgba(148,163,184,0.08)" : "rgba(15,23,42,0.06)";
    const borderCol = isDark ? "#1e293b" : "#e2e8f0";
    const isIntraday = interval === "5m" || interval === "15m" || interval === "1h";

    const chart = createChart(el, {
      width: el.clientWidth,
      height: el.clientHeight,
      layout: {
        background: { type: ColorType.Solid, color: bg },
        textColor: textCol,
        fontSize: 12,
        panes: {
          separatorColor: borderCol,
          separatorHoverColor: "#4f46e5",
          enableResize: true,
        },
      },
      grid: {
        vertLines: { color: gridCol },
        horzLines: { color: gridCol },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: isDark ? "#475569" : "#94a3b8", width: 1, style: LineStyle.Dashed },
        horzLine: { color: isDark ? "#475569" : "#94a3b8", width: 1, style: LineStyle.Dashed },
      },
      rightPriceScale: {
        borderColor: borderCol,
        scaleMargins: { top: 0.08, bottom: showVolume ? 0.22 : 0.08 },
      },
      timeScale: {
        borderColor: borderCol,
        timeVisible: isIntraday,
        secondsVisible: false,
        rightOffset: 6,
      },
    });

    // Main Price Series (Pane 0)
    let mainSeries: ISeriesApi<SeriesType, Time>;
    if (chartStyle === "bars") {
      mainSeries = chart.addSeries(BarSeries, {
        upColor: "#10b981",
        downColor: "#ef4444",
      }, 0);
    } else if (chartStyle === "area") {
      mainSeries = chart.addSeries(AreaSeries, {
        lineColor: "#4f46e5",
        topColor: "rgba(79,70,229,0.28)",
        bottomColor: "rgba(79,70,229,0.02)",
        lineWidth: 2,
      }, 0);
    } else {
      mainSeries = chart.addSeries(CandlestickSeries, {
        upColor: "#10b981",
        downColor: "#ef4444",
        borderUpColor: "#10b981",
        borderDownColor: "#ef4444",
        wickUpColor: "#10b981",
        wickDownColor: "#ef4444",
      }, 0);
    }

    const markersApi = createSeriesMarkers(mainSeries, []);

    // Overlay Series (Pane 0)
    const volSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "volume",
      lastValueVisible: false,
      priceLineVisible: false,
    }, 0);
    chart.priceScale("volume").applyOptions({
      scaleMargins: { top: 0.82, bottom: 0 },
    });

    const ema9S = chart.addSeries(LineSeries, { color: "#06b6d4", lineWidth: 1, priceLineVisible: false, lastValueVisible: false }, 0);
    const ema20S = chart.addSeries(LineSeries, { color: "#f59e0b", lineWidth: 2, priceLineVisible: false, lastValueVisible: true }, 0);
    const sma50S = chart.addSeries(LineSeries, { color: "#6366f1", lineWidth: 2, priceLineVisible: false, lastValueVisible: true }, 0);
    const sma200S = chart.addSeries(LineSeries, { color: "#ec4899", lineWidth: 2, priceLineVisible: false, lastValueVisible: true }, 0);
    const bbUS = chart.addSeries(LineSeries, { color: "rgba(14,165,233,0.7)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false }, 0);
    const bbLS = chart.addSeries(LineSeries, { color: "rgba(14,165,233,0.7)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false }, 0);
    const vwapS = chart.addSeries(LineSeries, { color: "#eab308", lineWidth: 2, priceLineVisible: false, lastValueVisible: true }, 0);
    const stS = chart.addSeries(LineSeries, { color: "#10b981", lineWidth: 2, priceLineVisible: false, lastValueVisible: false }, 0);

    // Optional Sub-Pane 1: RSI (14)
    let nextPane = 1;
    let rsiS: ISeriesApi<"Line", Time> | null = null;
    let r70S: ISeriesApi<"Line", Time> | null = null;
    let r30S: ISeriesApi<"Line", Time> | null = null;
    if (showRsi) {
      const pIdx = nextPane++;
      r70S = chart.addSeries(LineSeries, { color: "rgba(239,68,68,0.45)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false }, pIdx);
      r30S = chart.addSeries(LineSeries, { color: "rgba(16,185,129,0.45)", lineWidth: 1, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false }, pIdx);
      rsiS = chart.addSeries(LineSeries, { color: "#a855f7", lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: "RSI 14" }, pIdx);
      try { chart.panes()[pIdx]?.setHeight(110); } catch {}
    }

    // Optional Sub-Pane: MACD (12, 26, 9)
    let macdH: ISeriesApi<"Histogram", Time> | null = null;
    let macdL: ISeriesApi<"Line", Time> | null = null;
    let macdSig: ISeriesApi<"Line", Time> | null = null;
    if (showMacd) {
      const pIdx = nextPane++;
      macdH = chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false }, pIdx);
      macdL = chart.addSeries(LineSeries, { color: "#3b82f6", lineWidth: 2, priceLineVisible: false, lastValueVisible: true, title: "MACD" }, pIdx);
      macdSig = chart.addSeries(LineSeries, { color: "#f97316", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, title: "Sig" }, pIdx);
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

    // Crosshair OHLCV hover handler
    chart.subscribeCrosshairMove((param) => {
      if (!param || !param.time) {
        setHoverBar(null);
        return;
      }
      const match = allCandlesRef.current.find((c) => c.time === param.time);
      setHoverBar(match || null);
    });

    // Click handler for Replay "Cut Here" mode
    chart.subscribeClick((param) => {
      if (!selectingCutRef.current || !param?.time) return;
      const idx = allCandlesRef.current.findIndex((c) => c.time === param.time);
      if (idx >= 5) {
        setReplayStartIdx(idx);
        setReplayIdx(idx);
        setReplayActive(true);
        setSelectingCut(false);
        setIsPlaying(false);
        setPracticeMsg(`Replay started at ${allCandlesRef.current[idx].date} — press Play or +1 Candle to practice!`);
      }
    });

    // Keep custom SVG drawing overlay synchronized when panning/zooming
    const syncOverlay = () => setOverlayTick((t) => t + 1);
    chart.timeScale().subscribeVisibleLogicalRangeChange(syncOverlay);

    const ro = new ResizeObserver(() => {
      if (!chartContainerRef.current || !chartRef.current) return;
      chartRef.current.applyOptions({
        width: chartContainerRef.current.clientWidth,
        height: chartContainerRef.current.clientHeight,
      });
      syncOverlay();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(syncOverlay);
      chart.remove();
      chartRef.current = null;
      mainSeriesRef.current = null;
      markersApiRef.current = null;
      priceLinesRef.current = [];
    };
  }, [isDark, chartStyle, showRsi, showMacd, showVolume, interval]);

  // Push candle + indicator + trade marker + priceLine updates seamlessly (zero flicker in Replay!)
  useEffect(() => {
    const mainS = mainSeriesRef.current;
    const volS = volumeSeriesRef.current;
    if (!mainS || !volS) return;

    if (displayCandles.length === 0) {
      mainS.setData([]);
      volS.setData([]);
      return;
    }

    if (chartStyle === "area") {
      mainS.setData(displayCandles.map((c) => ({ time: c.time, value: c.close })) as any);
    } else {
      mainS.setData(
        displayCandles.map((c) => ({
          time: c.time,
          open: c.open,
          high: c.high,
          low: c.low,
          close: c.close,
        })) as any
      );
    }

    volS.setData(
      showVolume
        ? displayCandles.map((c) => ({
            time: c.time,
            value: c.volume,
            color: c.close >= c.open ? "rgba(16,185,129,0.42)" : "rgba(239,68,68,0.42)",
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
                    color: indicators.supertrend.directions[i] === 1 ? "#10b981" : "#ef4444",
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
                  color: indicators.macd.histogram[i]! >= 0 ? "rgba(16,185,129,0.65)" : "rgba(239,68,68,0.65)",
                }
              : null
          )
          .filter(Boolean) as any
      );
    }

    // Price lines: Pivot levels + Active Paper Trade Entry / SL / TP lines
    for (const pl of priceLinesRef.current) {
      try {
        mainS.removePriceLine(pl);
      } catch {}
    }
    priceLinesRef.current = [];

    if (showPivots && indicators.pivots) {
      const p = indicators.pivots;
      const specs = [
        { price: p.r2, color: "rgba(239,68,68,0.7)", title: "R2" },
        { price: p.r1, color: "rgba(249,115,22,0.75)", title: "R1" },
        { price: p.pp, color: "rgba(148,163,184,0.8)", title: "PP" },
        { price: p.s1, color: "rgba(16,185,129,0.75)", title: "S1" },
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

    // Horizontal line drawings (full-width price lines)
    for (const d of drawings) {
      if (d.tool === "hline") {
        priceLinesRef.current.push(
          mainS.createPriceLine({
            price: d.p1.price,
            color: d.color,
            lineWidth: 2,
            lineStyle: LineStyle.Solid,
            axisLabelVisible: true,
            title: "S/R",
          })
        );
      }
    }

    // Open paper trades Entry / SL / TP lines on chart
    const symTrades = trades.filter((t) => t.symbol === symbol);
    const openTrade = symTrades.find((t) => t.status === "OPEN");
    if (openTrade) {
      priceLinesRef.current.push(
        mainS.createPriceLine({
          price: openTrade.entryPrice,
          color: openTrade.side === "LONG" ? "#4f46e5" : "#f59e0b",
          lineWidth: 2,
          lineStyle: LineStyle.Solid,
          axisLabelVisible: true,
          title: `${openTrade.side} @ ${openTrade.entryPrice}`,
        })
      );
      if (openTrade.sl) {
        priceLinesRef.current.push(
          mainS.createPriceLine({
            price: openTrade.sl,
            color: "#ef4444",
            lineWidth: 2,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: "SL",
          })
        );
      }
      if (openTrade.tp) {
        priceLinesRef.current.push(
          mainS.createPriceLine({
            price: openTrade.tp,
            color: "#10b981",
            lineWidth: 2,
            lineStyle: LineStyle.Dashed,
            axisLabelVisible: true,
            title: "TARGET",
          })
        );
      }
    }

    // Trade Buy/Sell markers on visible bars
    if (markersApiRef.current) {
      const visibleTimes = new Set(visibleCandles.map((c) => c.time));
      const mList: any[] = [];
      for (const tr of symTrades) {
        if (visibleTimes.has(tr.entryTime)) {
          mList.push({
            time: tr.entryTime,
            position: tr.side === "LONG" ? "belowBar" : "aboveBar",
            color: tr.side === "LONG" ? "#10b981" : "#ef4444",
            shape: tr.side === "LONG" ? "arrowUp" : "arrowDown",
            text: `${tr.side} ${tr.qty}`,
          });
        }
        if (tr.exitTime && visibleTimes.has(tr.exitTime)) {
          mList.push({
            time: tr.exitTime,
            position: tr.side === "LONG" ? "aboveBar" : "belowBar",
            color: (tr.pnl || 0) >= 0 ? "#22c55e" : "#f43f5e",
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

    setOverlayTick((t) => t + 1);
  }, [
    displayCandles,
    visibleCandles,
    chartStyle,
    indicators,
    showVolume,
    showEma9,
    showEma20,
    showSma50,
    showSma200,
    showBb,
    showVwap,
    showSupertrend,
    showPivots,
    drawings,
    trades,
    symbol,
  ]);

  // Auto-evaluate Stop-Loss / Target hits when stepping forward in Bar Replay!
  const evaluateCandleOnOpenTrades = useCallback(
    (bar: OhlcvCandle) => {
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
              hitReason = "Target Hit";
            }
          } else {
            if (tr.sl && bar.high >= tr.sl) {
              hitPrice = tr.sl;
              hitReason = "SL Hit";
            } else if (tr.tp && bar.low <= tr.tp) {
              hitPrice = tr.tp;
              hitReason = "Target Hit";
            }
          }
          if (hitPrice === null) return tr;

          changed = true;
          const rawPnl =
            tr.side === "LONG" ? (hitPrice - tr.entryPrice) * tr.qty : (tr.entryPrice - hitPrice) * tr.qty;
          const pnl = +rawPnl.toFixed(2);
          const margin = tr.entryPrice * tr.qty;
          cashDelta += margin + pnl;
          const retPct = margin > 0 ? +((pnl / margin) * 100).toFixed(2) : 0;
          notice = `${hitReason} on ${symbol} @ ${formatINR(hitPrice)} (${pnl >= 0 ? "+" : ""}${formatINR(pnl)})`;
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
          return next;
        }
        return prev;
      });
    },
    [symbol]
  );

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

  // Replay Playback Timer
  useEffect(() => {
    if (!replayActive || !isPlaying) return;
    const id = setInterval(stepForward, speedMs);
    return () => clearInterval(id);
  }, [replayActive, isPlaying, speedMs, stepForward]);

  // Keyboard shortcuts during Replay (Space = Play/Pause, ArrowRight = +1 bar, ArrowLeft = -1 bar)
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
        e.preventDefault();
        stepBack();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [replayActive, stepForward, stepBack]);

  // Paper Trading Actions
  const openPaperTrade = (side: "LONG" | "SHORT") => {
    if (!currentCandle) return;
    const qty = Math.max(1, Math.floor(Number(qtyInput) || 0));
    const entry = currentCandle.close;
    const cost = +(qty * entry).toFixed(2);
    if (cost > paperCash) {
      setPracticeMsg(`Insufficient virtual balance (${formatINR(paperCash)}) for ${qty} shares (${formatINR(cost)}).`);
      return;
    }
    const existingOpen = trades.find((t) => t.symbol === symbol && t.status === "OPEN");
    if (existingOpen) {
      setPracticeMsg(`Close current open ${existingOpen.side} position on ${symbol} before opening another.`);
      return;
    }
    const sl = slInput.trim() ? Number(slInput) : undefined;
    const tp = tpInput.trim() ? Number(tpInput) : undefined;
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
    setPaperCash((c) => +(c - cost).toFixed(2));
    setTrades((prev) => [newTrade, ...prev]);
    setPracticeMsg(`${side} ${qty} ${symbol} @ ${formatINR(entry)} placed! Now click +1 Bar or Play to test.`);
  };

  const closeOpenTrade = (tradeId: string) => {
    if (!currentCandle) return;
    const exitPrice = currentCandle.close;
    setTrades((prev) =>
      prev.map((t) => {
        if (t.id !== tradeId || t.status !== "OPEN") return t;
        const rawPnl = t.side === "LONG" ? (exitPrice - t.entryPrice) * t.qty : (t.entryPrice - exitPrice) * t.qty;
        const pnl = +rawPnl.toFixed(2);
        const margin = t.entryPrice * t.qty;
        setPaperCash((c) => +(c + margin + pnl).toFixed(2));
        setPracticeMsg(`Closed ${t.side} ${t.symbol} @ ${formatINR(exitPrice)} (${pnl >= 0 ? "+" : ""}${formatINR(pnl)})`);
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
    setPracticeMsg("Virtual practice account reset to ₹1,00,000.");
  };

  // Pointer drawing handlers mapped cleanly to chart logical coordinates & prices
  const coordFromPointer = (clientX: number, clientY: number): DrawPoint | null => {
    const el = chartContainerRef.current;
    const chart = chartRef.current;
    const mainS = mainSeriesRef.current;
    if (!el || !chart || !mainS) return null;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const logical = chart.timeScale().coordinateToLogical(x);
    const price = mainS.coordinateToPrice(y);
    if (logical === null || price === null) return null;
    return { logical: Number(logical), price: +Number(price).toFixed(2) };
  };

  const handleOverlayPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawTool === "cursor") return;
    const pt = coordFromPointer(e.clientX, e.clientY);
    if (!pt) return;

    if (drawTool === "hline") {
      setDrawings((prev) => [
        ...prev,
        { id: `d-${Date.now()}`, tool: "hline", p1: pt, color: "#f59e0b" },
      ]);
      setDrawTool("cursor");
      return;
    }

    if (!pendingPoint) {
      setPendingPoint(pt);
      setHoverPoint(pt);
    } else {
      const col = drawTool === "trendline" ? "#38bdf8" : drawTool === "fib" ? "#a855f7" : "#4f46e5";
      setDrawings((prev) => [
        ...prev,
        { id: `d-${Date.now()}`, tool: drawTool, p1: pendingPoint, p2: pt, color: col },
      ]);
      setPendingPoint(null);
      setHoverPoint(null);
      setDrawTool("cursor");
    }
  };

  const handleOverlayPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawTool === "cursor" || !pendingPoint) return;
    const pt = coordFromPointer(e.clientX, e.clientY);
    if (pt) setHoverPoint(pt);
  };

  // Convert logical drawings -> current SVG pixels
  const renderedDrawings = (() => {
    const chart = chartRef.current;
    const mainS = mainSeriesRef.current;
    const el = chartContainerRef.current;
    if (!chart || !mainS || !el) return [];
    const items = pendingPoint && hoverPoint && drawTool !== "cursor" && drawTool !== "hline"
      ? [...drawings, { id: "preview", tool: drawTool, p1: pendingPoint, p2: hoverPoint, color: "#38bdf8", isPreview: true }]
      : drawings;

    return items
      .filter((d) => d.tool !== "hline")
      .map((d) => {
        const x1 = chart.timeScale().logicalToCoordinate(d.p1.logical as Logical);
        const y1 = mainS.priceToCoordinate(d.p1.price);
        const x2 = d.p2 ? chart.timeScale().logicalToCoordinate(d.p2.logical as Logical) : x1;
        const y2 = d.p2 ? mainS.priceToCoordinate(d.p2.price) : y1;
        return { ...d, x1, y1, x2, y2 };
      })
      .filter((d) => d.x1 !== null && d.y1 !== null && d.x2 !== null && d.y2 !== null);
  })();

  // Paper Trade Stats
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
  const totalRealizedPnl = +closedTrades.reduce((acc, t) => acc + (t.pnl || 0), 0).toFixed(2);
  const wins = closedTrades.filter((t) => (t.pnl || 0) > 0).length;
  const winRate = closedTrades.length > 0 ? Math.round((wins / closedTrades.length) * 100) : 0;

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-50 flex flex-col overflow-y-auto p-3 sm:p-4 space-y-3"
          : "space-y-4"
      }
      style={{ background: isFullscreen ? "var(--bg-app)" : undefined }}
    >
      {/* 1. TOP TOOLBAR: SYMBOL SEARCH, QUICK SYMBOLS, TIMEFRAMES, CHART STYLE, INDICATORS, REPLAY */}
      <div
        className="rounded-lg border p-3 space-y-2.5"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
            <div className="w-48 sm:w-64 shrink-0">
              <StockSearchInput
                onSelect={(s) => setSymbol(s.symbol)}
                placeholder={pick4(lang, "Search symbol (TCS, VEDL)...", "Symbol search karein...", "कंपनी खोजें...", "કંપની શોધો...")}
              />
            </div>
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
              {QUICK_SYMBOLS.map((q) => (
                <button
                  key={q.sym}
                  type="button"
                  onClick={() => setSymbol(q.sym)}
                  className="px-2.5 py-1 rounded text-xs font-semibold whitespace-nowrap transition cursor-pointer"
                  style={
                    symbol === q.sym
                      ? { background: "var(--accent)", color: "#ffffff" }
                      : { background: "var(--bg-elevated)", color: "var(--text-secondary)" }
                  }
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!symbol.startsWith("^") && !["NIFTY50", "SENSEX", "BANKNIFTY"].includes(symbol) && (
              <Link
                href={`/stocks/${symbol}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-semibold hover:opacity-85"
                style={{ borderColor: "var(--border-strong)", color: "var(--accent)" }}
              >
                <span>Fundamentals</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => setIsFullscreen((f) => !f)}
              className="p-1.5 rounded border transition hover:opacity-85 cursor-pointer"
              style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
              title={isFullscreen ? "Exit Fullscreen" : "Fullscreen Chart"}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Timeframe + Style + Indicators + Bar Replay Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t" style={{ borderColor: "var(--border-subtle)" }}>
          <div className="flex flex-wrap items-center gap-2">
            {/* Timeframes */}
            <div className="inline-flex items-center rounded-md border p-0.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              {TIMEFRAMES.map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setIntervalKey(tf.id)}
                  className="px-2.5 py-1 rounded text-xs font-semibold cursor-pointer transition"
                  style={
                    interval === tf.id
                      ? { background: "var(--accent)", color: "#ffffff" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  {tf.label}
                </button>
              ))}
            </div>

            {/* Chart Style */}
            <div className="inline-flex items-center rounded-md border p-0.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              {[
                { key: "candles", label: "Candles" },
                { key: "heikin_ashi", label: "Heikin Ashi" },
                { key: "bars", label: "OHLC" },
                { key: "area", label: "Line" },
              ].map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setChartStyle(st.key as ChartStyle)}
                  className="px-2 py-1 rounded text-xs font-medium cursor-pointer transition whitespace-nowrap"
                  style={
                    chartStyle === st.key
                      ? { background: "var(--bg-card)", color: "var(--text-primary)", boxShadow: "0 1px 2px rgba(0,0,0,0.08)" }
                      : { color: "var(--text-muted)" }
                  }
                >
                  {st.label}
                </button>
              ))}
            </div>

            {/* Indicators Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowIndMenu((o) => !o)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-semibold cursor-pointer hover:opacity-90"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
              >
                <Activity className="w-3.5 h-3.5 text-indigo-500" />
                <span>Indicators ({[showEma9, showEma20, showSma50, showSma200, showBb, showVwap, showSupertrend, showPivots, showRsi, showMacd].filter(Boolean).length})</span>
              </button>
              {showIndMenu && (
                <div
                  className="absolute left-0 mt-1.5 w-64 rounded-lg border p-3 shadow-xl z-40 space-y-2 text-xs"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
                >
                  <div className="flex items-center justify-between font-bold pb-1 border-b" style={{ borderColor: "var(--border-subtle)" }}>
                    <span>Technical Indicators</span>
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
                      <input type="checkbox" checked={stateVal} onChange={(e) => setter(e.target.checked)} className="accent-indigo-600" />
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Bar Replay Triggers */}
          <div className="flex flex-wrap items-center gap-2">
            {!replayActive ? (
              <>
                <button
                  type="button"
                  disabled={allCandles.length < 15}
                  onClick={() => {
                    setSelectingCut((s) => !s);
                    setDrawTool("cursor");
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border cursor-pointer transition disabled:opacity-40"
                  style={
                    selectingCut
                      ? { background: "#2563eb", borderColor: "#2563eb", color: "#ffffff" }
                      : { background: "var(--bg-elevated)", borderColor: "var(--border-strong)", color: "var(--text-primary)" }
                  }
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>{selectingCut ? "Click Any Candle To Cut..." : "Replay: Pick Candle"}</span>
                </button>
                <button
                  type="button"
                  disabled={allCandles.length < 15}
                  onClick={() => {
                    const start = Math.max(20, Math.floor(allCandles.length * 0.65));
                    setReplayStartIdx(start);
                    setReplayIdx(start);
                    setReplayActive(true);
                    setSelectingCut(false);
                    setIsPlaying(false);
                    setPracticeMsg(`Replay mode ON from ${allCandles[start]?.date} — trade & step candle-by-candle!`);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition hover:opacity-90 disabled:opacity-40"
                  style={{ background: "var(--accent)", color: "#ffffff" }}
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>Start Bar Replay</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setReplayActive(false);
                  setReplayIdx(allCandles.length - 1);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-rose-600 text-white cursor-pointer hover:opacity-90"
              >
                <SkipForward className="w-3.5 h-3.5" />
                <span>Exit Replay (Go Live)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => chartRef.current?.timeScale().fitContent()}
              className="px-2.5 py-1.5 rounded-md border text-xs font-medium cursor-pointer"
              style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
            >
              Fit Chart
            </button>
          </div>
        </div>
      </div>

      {/* 2. BAR REPLAY PLAYBACK CONTROL BAR (When Replay Active) */}
      {replayActive && allCandles.length > 0 && (
        <div
          className="rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
          style={{ background: "var(--bg-card)", borderColor: "#4f46e5" }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-500 text-xs font-bold uppercase tracking-wide mr-1">
              REPLAY ON
            </span>
            <button
              type="button"
              onClick={() => { setIsPlaying(false); setReplayIdx(replayStartIdx); }}
              className="p-1.5 rounded border hover:opacity-80 cursor-pointer"
              style={{ borderColor: "var(--border-subtle)" }}
              title="Reset to Replay Start"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={stepBack}
              className="p-1.5 rounded border hover:opacity-80 cursor-pointer"
              style={{ borderColor: "var(--border-subtle)" }}
              title="Previous Candle (Left Arrow)"
            >
              <StepBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-bold text-white cursor-pointer"
              style={{ background: isPlaying ? "#f59e0b" : "#10b981" }}
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{isPlaying ? "Pause" : "Play"}</span>
            </button>
            <button
              type="button"
              onClick={() => { setIsPlaying(false); stepForward(); }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border text-xs font-semibold hover:opacity-85 cursor-pointer"
              style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
              title="Next Candle (Right Arrow)"
            >
              <StepForward className="w-3.5 h-3.5" />
              <span>+1 Bar</span>
            </button>

            <div className="inline-flex items-center rounded border p-0.5 ml-1" style={{ borderColor: "var(--border-subtle)" }}>
              {REPLAY_SPEEDS.map((sp) => (
                <button
                  key={sp.label}
                  type="button"
                  onClick={() => setSpeedMs(sp.ms)}
                  className="px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer"
                  style={speedMs === sp.ms ? { background: "var(--accent)", color: "#fff" } : { color: "var(--text-muted)" }}
                >
                  {sp.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 flex-1 min-w-[220px] max-w-md">
            <input
              type="range"
              min={10}
              max={allCandles.length - 1}
              value={replayIdx}
              onChange={(e) => {
                setIsPlaying(false);
                const val = Number(e.target.value);
                setReplayIdx(val);
              }}
              className="w-full accent-indigo-600 cursor-pointer"
            />
            <span className="text-xs font-mono-num whitespace-nowrap" style={{ color: "var(--text-secondary)" }}>
              Bar {replayIdx + 1}/{allCandles.length} ({currentCandle?.date})
            </span>
          </div>
        </div>
      )}

      {/* 3. MAIN WORKSPACE: DRAWING PALETTE + TRADINGVIEW CANVAS + LIVE OHLCV TELEMETRY */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left+Center Chart Canvas (9 cols on xl) */}
        <div
          className="xl:col-span-9 rounded-lg border overflow-hidden flex flex-col"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
        >
          {/* OHLCV + Technical Signal Readout Header */}
          <div className="px-3.5 py-2 border-b flex flex-wrap items-center justify-between gap-2 text-xs font-mono-num" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-bold text-sm font-sans">{symbol} · {interval.toUpperCase()}</span>
              {activeReadout && (
                <>
                  <span style={{ color: "var(--text-muted)" }}>{activeReadout.date}</span>
                  <span>O <strong className={activeReadout.close >= activeReadout.open ? "text-emerald-500" : "text-rose-500"}>{activeReadout.open}</strong></span>
                  <span>H <strong className="text-emerald-500">{activeReadout.high}</strong></span>
                  <span>L <strong className="text-rose-500">{activeReadout.low}</strong></span>
                  <span>C <strong className={activeReadout.close >= activeReadout.open ? "text-emerald-500" : "text-rose-500"}>{activeReadout.close}</strong></span>
                  {activeReadout.volume > 0 && (
                    <span style={{ color: "var(--text-muted)" }}>Vol {(activeReadout.volume / 1000).toFixed(0)}K</span>
                  )}
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 font-sans text-[11px]">
              {latestRsi !== null && (
                <span className={`px-2 py-0.5 rounded font-semibold ${latestRsi >= 70 ? "bg-rose-500/15 text-rose-500" : latestRsi <= 30 ? "bg-emerald-500/15 text-emerald-500" : "bg-indigo-500/10 text-indigo-500"}`}>
                  RSI: {latestRsi}
                </span>
              )}
              {latestMacd !== null && latestMacdSig !== null && (
                <span className={`px-2 py-0.5 rounded font-semibold ${latestMacd >= latestMacdSig ? "bg-emerald-500/15 text-emerald-500" : "bg-rose-500/15 text-rose-500"}`}>
                  MACD: {latestMacd >= latestMacdSig ? "Bullish" : "Bearish"}
                </span>
              )}
              {visibleCandles.length > 10 && (
                <span className={`px-2 py-0.5 rounded font-semibold ${latestStDir === 1 ? "bg-emerald-500/15 text-emerald-500" : "bg-rose-500/15 text-rose-500"}`}>
                  Supertrend: {latestStDir === 1 ? "BUY" : "SELL"}
                </span>
              )}
              <span className={`px-2 py-0.5 rounded font-semibold ${indicators.pattern.bias === "bullish" ? "bg-emerald-500/15 text-emerald-500" : indicators.pattern.bias === "bearish" ? "bg-rose-500/15 text-rose-500" : "bg-slate-500/15 text-slate-400"}`}>
                {indicators.pattern.name}
              </span>
              {dataSource && <span style={{ color: "var(--text-muted)" }}>{dataSource}</span>}
            </div>
          </div>

          {/* Drawing Tools Row + Chart Area */}
          <div className="flex flex-1 min-h-[460px] sm:min-h-[540px]">
            {/* Left Vertical Drawing Bar (Desktop) / Compact Toolbar */}
            <div
              className="w-11 shrink-0 border-r py-2 flex flex-col items-center gap-1.5"
              style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
            >
              {[
                { id: "cursor", icon: MousePointer, title: "Crosshair / Pan / Zoom" },
                { id: "trendline", icon: Slash, title: "Trendline (2 clicks)" },
                { id: "hline", icon: Minus, title: "Horizontal Support/Resistance Line (1 click)" },
                { id: "fib", icon: BarChart2, title: "Fibonacci Retracement (2 clicks)" },
                { id: "rect", icon: Square, title: "Demand/Supply Zone Box (2 clicks)" },
              ].map((t) => {
                const Icon = t.icon;
                const active = drawTool === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    title={t.title}
                    onClick={() => {
                      setDrawTool(t.id as DrawTool);
                      setPendingPoint(null);
                      setSelectingCut(false);
                    }}
                    className="w-8 h-8 rounded flex items-center justify-center cursor-pointer transition"
                    style={
                      active
                        ? { background: "var(--accent)", color: "#ffffff" }
                        : { color: "var(--text-secondary)" }
                    }
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                );
              })}

              <div className="w-6 border-t my-1" style={{ borderColor: "var(--border-subtle)" }} />

              <button
                type="button"
                title="Undo Last Drawing"
                onClick={() => setDrawings((d) => d.slice(0, -1))}
                className="w-8 h-8 rounded flex items-center justify-center cursor-pointer hover:opacity-80"
                style={{ color: "var(--text-secondary)" }}
              >
                <Undo2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                title="Clear All Drawings"
                onClick={() => { setDrawings([]); setPendingPoint(null); }}
                className="w-8 h-8 rounded flex items-center justify-center cursor-pointer hover:text-rose-500"
                style={{ color: "var(--text-secondary)" }}
              >
                <Eraser className="w-4 h-4" />
              </button>
            </div>

            {/* Chart + Interactive SVG Overlay Container */}
            <div ref={chartWrapRef} className="relative flex-1 min-w-0">
              {loading && (
                <div className="absolute inset-0 z-20 flex items-center justify-center text-sm" style={{ background: "rgba(15,23,42,0.35)", color: "#fff" }}>
                  Loading {symbol} {interval.toUpperCase()} OHLCV candles...
                </div>
              )}
              {loadError && !loading && (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center p-6 text-center text-sm text-rose-500">
                  <CandlestickChart className="w-8 h-8 mb-2 opacity-70" />
                  <span>{loadError}</span>
                </div>
              )}
              {selectingCut && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-blue-600 text-white text-xs font-semibold shadow-lg pointer-events-none">
                  Click any candle on the chart to start Bar Replay from there
                </div>
              )}
              {drawTool !== "cursor" && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full bg-indigo-600 text-white text-xs font-semibold shadow-lg pointer-events-none">
                  {drawTool === "hline"
                    ? "Click at desired price level for Support/Resistance line"
                    : pendingPoint
                    ? "Click second point to finish drawing"
                    : `Click first point to place ${drawTool.toUpperCase()}`}
                </div>
              )}

              <div
                ref={chartContainerRef}
                className="w-full h-full min-h-[460px] sm:min-h-[540px]"
              />

              {/* Coordinate-Synced SVG Overlay for Trendlines, Rectangles & Fibonacci Retracements */}
              <svg
                onPointerDown={handleOverlayPointerDown}
                onPointerMove={handleOverlayPointerMove}
                className={`absolute inset-0 w-full h-full z-10 ${drawTool === "cursor" ? "pointer-events-none" : "pointer-events-auto cursor-crosshair"}`}
              >
                {renderedDrawings.map((d: any) => {
                  if (d.tool === "trendline") {
                    return (
                      <g key={d.id}>
                        <line x1={d.x1} y1={d.y1} x2={d.x2} y2={d.y2} stroke={d.color} strokeWidth={2} strokeDasharray={d.isPreview ? "4 3" : undefined} />
                        <circle cx={d.x1} cy={d.y1} r={3.5} fill={d.color} />
                        <circle cx={d.x2} cy={d.y2} r={3.5} fill={d.color} />
                      </g>
                    );
                  }
                  if (d.tool === "rect") {
                    const rx = Math.min(d.x1, d.x2);
                    const ry = Math.min(d.y1, d.y2);
                    const rw = Math.max(4, Math.abs(d.x2 - d.x1));
                    const rh = Math.max(4, Math.abs(d.y2 - d.y1));
                    return (
                      <rect
                        key={d.id}
                        x={rx}
                        y={ry}
                        width={rw}
                        height={rh}
                        fill="rgba(79,70,229,0.14)"
                        stroke="#4f46e5"
                        strokeWidth={1.5}
                      />
                    );
                  }
                  if (d.tool === "fib") {
                    const leftX = Math.min(d.x1, d.x2);
                    const rightX = Math.max(d.x1, d.x2);
                    const dy = d.y2 - d.y1;
                    const dp = d.p2.price - d.p1.price;
                    return (
                      <g key={d.id}>
                        {FIB_LEVELS.map((lvl) => {
                          const ly = d.y1 + dy * lvl;
                          const lp = (d.p1.price + dp * lvl).toFixed(1);
                          return (
                            <g key={lvl}>
                              <line
                                x1={leftX}
                                y1={ly}
                                x2={Math.max(rightX, leftX + 120)}
                                y2={ly}
                                stroke={lvl === 0.5 || lvl === 0.618 ? "#f59e0b" : "#a855f7"}
                                strokeWidth={lvl === 0.618 ? 1.8 : 1}
                                strokeDasharray={lvl === 0 || lvl === 1 ? undefined : "3 3"}
                              />
                              <text
                                x={leftX + 4}
                                y={ly - 3}
                                fontSize="10"
                                fill={lvl === 0.5 || lvl === 0.618 ? "#f59e0b" : "#a855f7"}
                                fontWeight="600"
                              >
                                {(lvl * 100).toFixed(1)}% (₹{lp})
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    );
                  }
                  return null;
                })}
              </svg>
            </div>
          </div>
        </div>

        {/* 4. RIGHT SIDEBAR: PRACTICAL PAPER TRADING SIMULATOR + TECHNICAL SIGNAL SUMMARY (3 cols on xl) */}
        <div className="xl:col-span-3 space-y-4">
          <div
            className="rounded-lg border p-4 space-y-3"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Crosshair className="w-4 h-4 text-indigo-500" />
                <h2 className="text-sm font-bold">
                  {pick4(lang, "Replay Paper Trading", "Paper Trading Practice", "पेपर ट्रेडिंग अभ्यास", "પેપર ટ્રેડિંગ પ્રેક્ટિસ")}
                </h2>
              </div>
              <button
                type="button"
                onClick={resetPracticeAccount}
                className="inline-flex items-center gap-1 text-[11px] font-semibold hover:text-rose-500 cursor-pointer"
                style={{ color: "var(--text-muted)" }}
                title="Reset Virtual Capital to ₹1,00,000"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs tabular-nums">
              <div className="rounded p-2 border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Virtual Cash</div>
                <div className="font-bold mt-0.5">{formatINR(paperCash, 0)}</div>
              </div>
              <div className="rounded p-2 border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Realized P&amp;L ({winRate}% Win)</div>
                <div className={`font-bold mt-0.5 ${totalRealizedPnl >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                  {totalRealizedPnl >= 0 ? "+" : ""}{formatINR(totalRealizedPnl, 0)}
                </div>
              </div>
            </div>

            {/* Active Open Position */}
            {activeOpenTrade ? (
              <div className="rounded-md border p-3 space-y-2 text-xs" style={{ borderColor: "#4f46e5", background: "rgba(79,70,229,0.06)" }}>
                <div className="flex items-center justify-between font-bold">
                  <span className={activeOpenTrade.side === "LONG" ? "text-emerald-500" : "text-rose-500"}>
                    OPEN {activeOpenTrade.side} · {activeOpenTrade.qty} {symbol}
                  </span>
                  <span className={openUnrealized >= 0 ? "text-emerald-500" : "text-rose-500"}>
                    {openUnrealized >= 0 ? "+" : ""}{formatINR(openUnrealized)}
                  </span>
                </div>
                <div className="text-[11px] font-mono-num space-y-0.5" style={{ color: "var(--text-secondary)" }}>
                  <div>Entry: {formatINR(activeOpenTrade.entryPrice)} ({activeOpenTrade.entryDate})</div>
                  <div>Now: {currentCandle ? formatINR(currentCandle.close) : "—"} {activeOpenTrade.sl ? `· SL ${activeOpenTrade.sl}` : ""} {activeOpenTrade.tp ? `· TP ${activeOpenTrade.tp}` : ""}</div>
                </div>
                <button
                  type="button"
                  onClick={() => closeOpenTrade(activeOpenTrade.id)}
                  className="w-full py-2 rounded text-xs font-bold bg-amber-500 text-white hover:opacity-90 cursor-pointer"
                >
                  Close Position @ {currentCandle ? formatINR(currentCandle.close) : "Market"}
                </button>
              </div>
            ) : (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span style={{ color: "var(--text-muted)" }}>Execution Price:</span>
                  <strong className="font-mono-num">{currentCandle ? formatINR(currentCandle.close) : "—"}</strong>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span style={{ color: "var(--text-muted)" }}>Quantity</span>
                    {currentCandle && currentCandle.close > 0 && (
                      <div className="flex gap-1">
                        {[0.25, 0.5, 1].map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            onClick={() => setQtyInput(String(Math.max(1, Math.floor((paperCash * pct) / currentCandle.close))))}
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold cursor-pointer"
                            style={{ background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
                          >
                            {pct * 100}%
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <input
                    type="number"
                    min={1}
                    value={qtyInput}
                    onChange={(e) => setQtyInput(e.target.value)}
                    className="w-full rounded border px-2.5 py-1.5 text-xs font-mono-num bg-transparent focus:outline-none"
                    style={{ borderColor: "var(--border-strong)" }}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>Stop-Loss (SL)</span>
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
                    <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>Target (TP)</span>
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
                    className="flex-1 py-1 rounded border text-[11px] font-medium cursor-pointer hover:opacity-85"
                    style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
                  >
                    Auto 1:2 Long SL/TP
                  </button>
                  <button
                    type="button"
                    onClick={() => autoFillAtrSlTp("SHORT")}
                    className="flex-1 py-1 rounded border text-[11px] font-medium cursor-pointer hover:opacity-85"
                    style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
                  >
                    Auto 1:2 Short SL/TP
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    disabled={!currentCandle}
                    onClick={() => openPaperTrade("LONG")}
                    className="py-2 rounded text-xs font-bold bg-emerald-600 text-white hover:opacity-90 cursor-pointer flex items-center justify-center gap-1 disabled:opacity-40"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>BUY (Long)</span>
                  </button>
                  <button
                    type="button"
                    disabled={!currentCandle}
                    onClick={() => openPaperTrade("SHORT")}
                    className="py-2 rounded text-xs font-bold bg-rose-600 text-white hover:opacity-90 cursor-pointer flex items-center justify-center gap-1 disabled:opacity-40"
                  >
                    <TrendingDown className="w-3.5 h-3.5" />
                    <span>SELL (Short)</span>
                  </button>
                </div>
              </div>
            )}

            {practiceMsg && (
              <div className="text-[11px] p-2 rounded border leading-snug" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}>
                {practiceMsg}
              </div>
            )}
          </div>

          {/* Live Technical Indicator Meter (No future lookahead) */}
          <div
            className="rounded-lg border p-4 space-y-2.5 text-xs"
            style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
          >
            <div className="font-bold uppercase tracking-wider text-[11px]" style={{ color: "var(--accent)" }}>
              Technical Snapshot ({replayActive ? "At Replay Bar" : "Live"})
            </div>
            <div className="space-y-1.5 font-mono-num">
              <div className="flex justify-between">
                <span className="font-sans" style={{ color: "var(--text-muted)" }}>EMA 20 / SMA 50</span>
                <span className="font-semibold">
                  {latestEma20 ?? "—"} / {latestSma50 ?? "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans" style={{ color: "var(--text-muted)" }}>RSI (14)</span>
                <span className={`font-semibold ${latestRsi !== null && latestRsi >= 70 ? "text-rose-500" : latestRsi !== null && latestRsi <= 30 ? "text-emerald-500" : ""}`}>
                  {latestRsi ?? "—"} {latestRsi !== null ? (latestRsi >= 70 ? "(Overbought)" : latestRsi <= 30 ? "(Oversold)" : "(Neutral)") : ""}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="font-sans" style={{ color: "var(--text-muted)" }}>ATR (14 Volatility)</span>
                <span className="font-semibold">{latestAtr !== null ? `₹${latestAtr}` : "—"}</span>
              </div>
              {indicators.pivots && (
                <div className="flex justify-between">
                  <span className="font-sans" style={{ color: "var(--text-muted)" }}>Pivot S1 / R1</span>
                  <span className="font-semibold">
                    {indicators.pivots.s1} / {indicators.pivots.r1}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="font-sans" style={{ color: "var(--text-muted)" }}>Candle Pattern</span>
                <span className="font-sans font-semibold">{indicators.pattern.name}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5. PRACTICE TRADE JOURNAL TABLE */}
      {trades.length > 0 && (
        <div
          className="rounded-lg border p-4 space-y-3"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Replay Practice Trade Log ({trades.length})</h3>
            <span className="text-xs" style={{ color: "var(--text-muted)" }}>
              Tip: Press <kbd className="px-1.5 py-0.5 rounded border text-[10px]">Space</kbd> Play/Pause · <kbd className="px-1.5 py-0.5 rounded border text-[10px]">→</kbd> Next Candle
            </span>
          </div>
          <div className="overflow-x-auto border rounded-md" style={{ borderColor: "var(--border-subtle)" }}>
            <table className="w-full text-xs font-mono-num border-collapse">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                  <th className="sticky left-0 z-10 py-2 px-3 font-semibold border-r" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>Symbol</th>
                  <th className="py-2 px-3 font-semibold">Side</th>
                  <th className="py-2 px-3 text-right font-semibold">Qty</th>
                  <th className="py-2 px-3 font-semibold">Entry</th>
                  <th className="py-2 px-3 font-semibold">Exit</th>
                  <th className="py-2 px-3 text-right font-semibold">P&amp;L</th>
                  <th className="py-2 px-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody>
                {trades.map((tr) => (
                  <tr key={tr.id} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                    <td className="sticky left-0 z-10 py-2 px-3 font-bold border-r whitespace-nowrap" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
                      {tr.symbol} ({tr.interval})
                    </td>
                    <td className={`py-2 px-3 font-bold ${tr.side === "LONG" ? "text-emerald-500" : "text-rose-500"}`}>{tr.side}</td>
                    <td className="py-2 px-3 text-right">{tr.qty}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{formatINR(tr.entryPrice)} · {tr.entryDate}</td>
                    <td className="py-2 px-3 whitespace-nowrap">{tr.exitPrice ? `${formatINR(tr.exitPrice)} · ${tr.exitDate}` : "—"}</td>
                    <td className={`py-2 px-3 text-right font-bold whitespace-nowrap ${(tr.pnl ?? 0) >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                      {tr.pnl !== undefined ? `${tr.pnl >= 0 ? "+" : ""}${formatINR(tr.pnl)} (${tr.returnPct}%)` : "Open"}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">{tr.exitReason || "OPEN"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
