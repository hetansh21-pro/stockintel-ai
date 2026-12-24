"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { IChartApi, ISeriesApi, Logical, SeriesType, Time } from "lightweight-charts";
import { Check, Copy, Edit3, Eye, EyeOff, GripVertical, Lock, Trash2, Unlock } from "lucide-react";
import type { OhlcvCandle } from "@/lib/technicalIndicators";
import { useDraggablePosition } from "@/lib/useDraggablePosition";
import {
  ChartDrawingPrimitive,
  calcRegressionChannel,
  extendLineToBounds,
} from "@/lib/ChartDrawingPrimitive";
import {
  ChartDrawing,
  DEFAULT_FIB_LEVELS,
  DRAWING_COLORS,
  DrawPoint,
  DrawTool,
  DrawingLineStyle,
  getDefaultToolColor,
  logicalToTimestampSec,
  resolvePointLogical,
} from "@/lib/chartDrawingTypes";

interface ChartDrawingLayerProps {
  chartRef: React.RefObject<IChartApi | null>;
  mainSeriesRef: React.RefObject<ISeriesApi<SeriesType, Time> | null>;
  chartContainerRef: React.RefObject<HTMLDivElement | null>;
  chartEpoch: number;
  candles: OhlcvCandle[];
  drawTool: DrawTool;
  drawings: ChartDrawing[];
  selectedId: string | null;
  onSelectDrawing: (id: string | null) => void;
  hideDrawings: boolean;
  lockAllDrawings: boolean;
  magnetEnabled: boolean;
  stayInDrawingMode: boolean;
  onAddDrawing: (d: ChartDrawing) => void;
  onUpdateDrawing: (d: ChartDrawing) => void;
  onDeleteDrawing: (id: string) => void;
  onDuplicateDrawing: (id: string) => void;
  onFinishTool: () => void;
  subscribeSync: (cb: () => void) => () => void;
}

type RectHandle = "tl" | "tr" | "bl" | "br" | "t" | "b" | "l" | "r";

type DragTarget =
  | { kind: "anchor"; anchorKey: "p1" | "p2" | "p3" }
  | { kind: "rect_handle"; handle: RectHandle }
  | { kind: "move" };

interface ActiveDrag {
  drawing: ChartDrawing;
  target: DragTarget;
  startPointer: DrawPoint;
  base: ChartDrawing;
}

const SINGLE_CLICK_TOOLS = new Set<DrawTool>([
  "hline",
  "hray",
  "vline",
  "crossline",
  "text",
  "note",
  "comment",
  "price_label",
  "arrow_up",
  "arrow_down",
  "flag_mark",
]);

const THREE_CLICK_TOOLS = new Set<DrawTool>([
  "channel",
  "flat_channel",
  "pitchfork",
  "fib_extension",
  "fib_channel",
  "triangle",
  "rotated_rect",
  "arc",
]);

const MULTI_POINT_TOOLS = new Set<DrawTool>(["path", "polyline"]);
const FREEHAND_TOOLS = new Set<DrawTool>(["brush", "highlighter"]);

export const ChartDrawingLayer = memo(function ChartDrawingLayer({
  chartRef,
  mainSeriesRef,
  chartContainerRef,
  chartEpoch,
  candles,
  drawTool,
  drawings,
  selectedId,
  onSelectDrawing,
  hideDrawings,
  lockAllDrawings,
  magnetEnabled,
  stayInDrawingMode,
  onAddDrawing,
  onUpdateDrawing,
  onDeleteDrawing,
  onDuplicateDrawing,
  onFinishTool,
  subscribeSync,
}: ChartDrawingLayerProps) {
  const [stepPoints, setStepPoints] = useState<DrawPoint[]>([]);
  const [hoverPoint, setHoverPoint] = useState<DrawPoint | null>(null);
  const [freehandPts, setFreehandPts] = useState<DrawPoint[] | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveDrag | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [textDraft, setTextDraft] = useState("");
  const [, setTick] = useState(0);

  const styleBarDrag = useDraggablePosition(null, "stockintel_stylebar_pos_v1", chartContainerRef);
  const textEditorDrag = useDraggablePosition(null, undefined, chartContainerRef);

  const activeDragRef = useRef<ActiveDrag | null>(null);
  activeDragRef.current = activeDrag;
  // Tracks where a touch-and-drag 2-point drawing began so releasing places p2 automatically
  const dragDrawStartPxRef = useRef<{ x: number; y: number } | null>(null);

  const primitiveRef = useRef<ChartDrawingPrimitive | null>(null);
  const latestPrimitiveStateRef = useRef({
    items: [] as ChartDrawing[],
    candles,
    selectedId,
    hideDrawings,
    lockAllDrawings,
  });

  useEffect(() => {
    setStepPoints([]);
    setHoverPoint(null);
    setFreehandPts(null);
  }, [drawTool]);

  useEffect(() => {
    if (!editingTextId && !selectedId) return;
    const onOutsideTap = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (editingTextId && !target?.closest('[data-popover-keep="texteditor"]')) {
        setEditingTextId(null);
      }
      if (drawTool === "cursor" && selectedId && target?.tagName === "CANVAS") {
        onSelectDrawing(null);
      }
    };
    window.addEventListener("pointerdown", onOutsideTap, true);
    return () => window.removeEventListener("pointerdown", onOutsideTap, true);
  }, [editingTextId, selectedId, drawTool, onSelectDrawing]);

  useEffect(() => {
    let rafId = 0;
    let lastViewportSig = "";
    const getViewportSig = () => {
      const ch = chartRef.current;
      const ms = mainSeriesRef.current;
      const el = chartContainerRef.current;
      if (!ch || !ms || !el) return "";
      const rng = ch.timeScale().getVisibleLogicalRange();
      const y0 = ms.coordinateToPrice(0);
      const y1 = ms.coordinateToPrice(Math.max(1, el.clientHeight - 1));
      return `${el.clientWidth}|${el.clientHeight}|${rng ? `${rng.from.toFixed(2)}:${rng.to.toFixed(2)}` : ""}|${y0 !== null ? Number(y0).toFixed(3) : ""}|${y1 !== null ? Number(y1).toFixed(3) : ""}`;
    };

    const scheduleHitSync = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        const sig = getViewportSig();
        if (sig === lastViewportSig) return;
        lastViewportSig = sig;
        setTick((t) => (t + 1) % 100000);
      });
    };

    const unsub = subscribeSync(scheduleHitSync);

    const series = mainSeriesRef.current;
    let attachedPrim: ChartDrawingPrimitive | null = null;
    if (series) {
      const prim = new ChartDrawingPrimitive();
      prim.setOnViewportSync(scheduleHitSync);
      prim.setState(latestPrimitiveStateRef.current);
      try {
        series.attachPrimitive(prim);
        primitiveRef.current = prim;
        attachedPrim = prim;
      } catch {
        // Series not ready yet
      }
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      unsub();
      if (attachedPrim) {
        attachedPrim.setOnViewportSync(undefined);
        try {
          series?.detachPrimitive(attachedPrim);
        } catch {
          // Chart already removed
        }
        if (primitiveRef.current === attachedPrim) {
          primitiveRef.current = null;
        }
      }
    };
  }, [subscribeSync, chartEpoch, mainSeriesRef, chartRef, chartContainerRef]);

  const coordFromPointer = useCallback(
    (clientX: number, clientY: number, applyMagnet = true): DrawPoint | null => {
      const el = chartContainerRef.current;
      const chart = chartRef.current;
      const mainS = mainSeriesRef.current;
      if (!el || !chart || !mainS) return null;
      const rect = el.getBoundingClientRect();
      const x = clientX - rect.left;
      const y = clientY - rect.top;
      const logicalRaw = chart.timeScale().coordinateToLogical(x);
      const priceRaw = mainS.coordinateToPrice(y);
      if (logicalRaw === null || priceRaw === null) return null;

      const logicalNum = Number(logicalRaw);
      let priceNum = +Number(priceRaw).toFixed(2);

      if (applyMagnet && magnetEnabled && candles.length > 0) {
        const idx = Math.max(0, Math.min(candles.length - 1, Math.round(logicalNum)));
        const bar = candles[idx];
        if (bar) {
          const candidates = [bar.open, bar.high, bar.low, bar.close];
          let closest = priceNum;
          let bestDist = Infinity;
          for (const cVal of candidates) {
            const cY = mainS.priceToCoordinate(cVal);
            if (cY !== null && Math.abs(cY - y) < bestDist) {
              bestDist = Math.abs(cY - y);
              closest = cVal;
            }
          }
          if (bestDist <= 28) priceNum = closest;
          return {
            logical: idx,
            price: +Number(priceNum).toFixed(2),
            ts: logicalToTimestampSec(idx, candles),
          };
        }
      }

      const finalLogical = +logicalNum.toFixed(2);
      return {
        logical: finalLogical,
        price: priceNum,
        ts: logicalToTimestampSec(finalLogical, candles),
      };
    },
    [chartContainerRef, chartRef, mainSeriesRef, magnetEnabled, candles]
  );

  useEffect(() => {
    if (!activeDrag) return;
    // Lock chart pan/zoom while dragging an endpoint or moving a drawing so mobile stretch is silky smooth
    const chartInst = chartRef.current;
    try {
      chartInst?.applyOptions({ handleScroll: false, handleScale: false });
    } catch {
      // ignore if chart unmounted
    }
    // Direct Canvas2D zero-latency mobile & desktop drag engine
    let rafId = 0;
    let lastClientX = 0;
    let lastClientY = 0;
    let hasMoved = false;

    const flushDrag = () => {
      rafId = 0;
      if (!hasMoved) return;
      const cur = activeDragRef.current;
      if (!cur) return;
      const pt = coordFromPointer(lastClientX, lastClientY, cur.target.kind === "anchor");
      if (!pt) return;
      const base = cur.base;
      let next: ChartDrawing;
      if (cur.target.kind === "anchor") {
        const key = cur.target.anchorKey;
        next = key === "p1" ? { ...base, p1: pt } : key === "p2" ? { ...base, p2: pt } : { ...base, p3: pt };
      } else if (cur.target.kind === "rect_handle" && base.p2) {
        const l1 = resolvePointLogical(base.p1, candles);
        const l2 = resolvePointLogical(base.p2, candles);
        let left = Math.min(l1, l2);
        let right = Math.max(l1, l2);
        let top = Math.max(base.p1.price, base.p2.price);
        let bottom = Math.min(base.p1.price, base.p2.price);
        const h = cur.target.handle;
        if (h === "tl" || h === "bl" || h === "l") left = pt.logical;
        if (h === "tr" || h === "br" || h === "r") right = pt.logical;
        if (h === "tl" || h === "tr" || h === "t") top = pt.price;
        if (h === "bl" || h === "br" || h === "b") bottom = pt.price;
        const nLeft = +Math.min(left, right).toFixed(2);
        const nRight = +Math.max(left, right).toFixed(2);
        const nTop = +Math.max(top, bottom).toFixed(2);
        const nBottom = +Math.min(top, bottom).toFixed(2);
        next = {
          ...base,
          p1: { logical: nLeft, price: nTop, ts: logicalToTimestampSec(nLeft, candles) ?? base.p1.ts },
          p2: { logical: nRight, price: nBottom, ts: logicalToTimestampSec(nRight, candles) ?? base.p2.ts },
        };
      } else {
        const dLog = pt.logical - cur.startPointer.logical;
        const dPrice = pt.price - cur.startPointer.price;
        const shift = (p: DrawPoint): DrawPoint => {
          const baseLogical = resolvePointLogical(p, candles);
          const nextLogical = +(baseLogical + dLog).toFixed(2);
          return {
            logical: nextLogical,
            price: +(p.price + dPrice).toFixed(2),
            ts: logicalToTimestampSec(nextLogical, candles) ?? p.ts,
          };
        };
        next = {
          ...base,
          p1: shift(base.p1),
          p2: base.p2 ? shift(base.p2) : undefined,
          p3: base.p3 ? shift(base.p3) : undefined,
          points: base.points ? base.points.map(shift) : undefined,
        };
      }
      // Update ref SYNCHRONOUSLY so pointerup/touchend always commits the exact final finger location
      const updatedDrag: ActiveDrag = { ...cur, drawing: next };
      activeDragRef.current = updatedDrag;
      // Push straight into native Canvas2D primitive for 0-lag finger tracking
      if (primitiveRef.current) {
        const nextItems = drawings
          .filter((d) => d.visible !== false)
          .map((d) => (d.id === next.id ? next : d));
        latestPrimitiveStateRef.current = {
          ...latestPrimitiveStateRef.current,
          items: nextItems,
        };
        primitiveRef.current.setState(latestPrimitiveStateRef.current);
      }
      setActiveDrag(updatedDrag);
    };

    const schedulePoint = (clientX: number, clientY: number) => {
      lastClientX = clientX;
      lastClientY = clientY;
      hasMoved = true;
      if (!rafId) {
        rafId = window.requestAnimationFrame(flushDrag);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.cancelable) e.preventDefault();
      schedulePoint(e.clientX, e.clientY);
    };

    const handleTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (!t) return;
      if (e.cancelable) e.preventDefault();
      schedulePoint(t.clientX, t.clientY);
    };

    const handleFinish = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (hasMoved) {
        flushDrag();
      }
      const cur = activeDragRef.current;
      activeDragRef.current = null;
      if (cur && hasMoved) onUpdateDrawing(cur.drawing);
      setActiveDrag(null);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: false, capture: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: false, capture: true });
    window.addEventListener("pointerup", handleFinish, { capture: true });
    window.addEventListener("touchend", handleFinish, { capture: true });
    window.addEventListener("pointercancel", handleFinish, { capture: true });
    window.addEventListener("touchcancel", handleFinish, { capture: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", handlePointerMove, { capture: true });
      window.removeEventListener("touchmove", handleTouchMove, { capture: true });
      window.removeEventListener("pointerup", handleFinish, { capture: true });
      window.removeEventListener("touchend", handleFinish, { capture: true });
      window.removeEventListener("pointercancel", handleFinish, { capture: true });
      window.removeEventListener("touchcancel", handleFinish, { capture: true });
      try {
        chartInst?.applyOptions({ handleScroll: true, handleScale: true });
      } catch {
        // ignore if chart unmounted
      }
    };
  }, [activeDrag !== null, coordFromPointer, onUpdateDrawing, chartRef, drawings, candles]);

  const finishCreatedDrawing = useCallback(
    (newD: ChartDrawing) => {
      onAddDrawing(newD);
      onSelectDrawing(newD.id);
      if (newD.tool === "text" || newD.tool === "note" || newD.tool === "price_note" || newD.tool === "callout" || newD.tool === "comment") {
        setEditingTextId(newD.id);
        setTextDraft(newD.text || "");
      }
      if (!stayInDrawingMode) onFinishTool();
    },
    [onAddDrawing, onSelectDrawing, stayInDrawingMode, onFinishTool]
  );

  const commitMultiPoint = useCallback(() => {
    if (drawTool === "cursor" || stepPoints.length < 2) {
      setStepPoints([]);
      setHoverPoint(null);
      return;
    }
    finishCreatedDrawing({
      id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tool: drawTool,
      p1: stepPoints[0],
      points: stepPoints,
      color: getDefaultToolColor(drawTool),
      lineWidth: 2,
      lineStyle: "solid",
      opacity: 1,
      visible: true,
    });
    setStepPoints([]);
    setHoverPoint(null);
  }, [drawTool, stepPoints, finishCreatedDrawing]);

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawTool === "cursor") {
      if (e.target === e.currentTarget) {
        onSelectDrawing(null);
        setEditingTextId(null);
      }
      return;
    }

    const pt = coordFromPointer(e.clientX, e.clientY, true);
    if (!pt) return;
    const tool = drawTool;
    const col = getDefaultToolColor(tool);

    if (FREEHAND_TOOLS.has(tool)) {
      setFreehandPts([pt]);
      return;
    }

    if (MULTI_POINT_TOOLS.has(tool)) {
      if (e.detail >= 2 && stepPoints.length >= 2) {
        commitMultiPoint();
        return;
      }
      setStepPoints((prev) => [...prev, pt]);
      setHoverPoint(pt);
      return;
    }

    if (SINGLE_CLICK_TOOLS.has(tool)) {
      finishCreatedDrawing({
        id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool,
        p1: pt,
        color: col,
        lineWidth: 2,
        lineStyle: tool === "hline" || tool === "vline" || tool === "crossline" ? "dashed" : "solid",
        opacity: 1,
        visible: true,
        text:
          tool === "text"
            ? "Text Note"
            : tool === "note"
            ? "Note"
            : tool === "comment"
            ? "Comment"
            : tool === "flag_mark"
            ? "Breakout"
            : undefined,
      });
      return;
    }

    if (tool === "long_pos" || tool === "short_pos") {
      const slPct = 0.015;
      const tpPct = 0.03;
      const tpPrice = tool === "long_pos" ? +(pt.price * (1 + tpPct)).toFixed(2) : +(pt.price * (1 - tpPct)).toFixed(2);
      const slPrice = tool === "long_pos" ? +(pt.price * (1 - slPct)).toFixed(2) : +(pt.price * (1 + slPct)).toFixed(2);
      finishCreatedDrawing({
        id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool,
        p1: pt,
        p2: {
          logical: pt.logical + 22,
          price: tpPrice,
          ts: logicalToTimestampSec(pt.logical + 22, candles),
        },
        p3: {
          logical: pt.logical + 22,
          price: slPrice,
          ts: logicalToTimestampSec(pt.logical + 22, candles),
        },
        color: col,
        lineWidth: 2,
        lineStyle: "solid",
        opacity: 1,
        visible: true,
        extra: { capital: 100000, riskPct: 1 },
      });
      return;
    }

    if (THREE_CLICK_TOOLS.has(tool)) {
      if (stepPoints.length === 0) {
        setStepPoints([pt]);
        setHoverPoint(pt);
      } else if (stepPoints.length === 1) {
        setStepPoints([stepPoints[0], pt]);
        setHoverPoint(pt);
      } else {
        finishCreatedDrawing({
          id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tool,
          p1: stepPoints[0],
          p2: stepPoints[1],
          p3: pt,
          color: col,
          lineWidth: tool === "fib_channel" || tool === "fib_extension" ? 1.5 : 2,
          lineStyle: "solid",
          opacity: 1,
          visible: true,
          fibLevels: tool === "fib_extension" || tool === "fib_channel" ? [...DEFAULT_FIB_LEVELS] : undefined,
        });
        setStepPoints([]);
        setHoverPoint(null);
      }
      return;
    }

    // Standard 2-point tools (supports BOTH press-drag-release AND click-1 → click-2!)
    if (stepPoints.length === 0) {
      dragDrawStartPxRef.current = { x: e.clientX, y: e.clientY };
      setStepPoints([pt]);
      setHoverPoint(pt);
    } else {
      dragDrawStartPxRef.current = null;
      finishCreatedDrawing({
        id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool,
        p1: stepPoints[0],
        p2: pt,
        color: col,
        lineWidth: tool === "fib" || tool === "fib_fan" || tool === "fib_time" || tool === "gann_box" ? 1.2 : 2,
        lineStyle: "solid",
        opacity: 1,
        visible: true,
        fibLevels: tool === "fib" ? [...DEFAULT_FIB_LEVELS] : undefined,
        text: tool === "callout" ? "Callout" : tool === "price_note" ? `Note ₹${stepPoints[0].price.toFixed(1)}` : undefined,
      });
      setStepPoints([]);
      setHoverPoint(null);
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawTool === "cursor") return;
    if (FREEHAND_TOOLS.has(drawTool) && freehandPts) {
      const pt = coordFromPointer(e.clientX, e.clientY, false);
      if (pt) {
        const last = freehandPts[freehandPts.length - 1];
        if (!last || Math.abs(last.logical - pt.logical) > 0.15 || Math.abs(last.price - pt.price) > 0.01) {
          setFreehandPts([...freehandPts, pt]);
        }
      }
      return;
    }
    if (stepPoints.length > 0) {
      const pt = coordFromPointer(e.clientX, e.clientY, true);
      if (pt) setHoverPoint(pt);
    }
  };

  const handleSvgPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (FREEHAND_TOOLS.has(drawTool) && freehandPts) {
      if (freehandPts.length >= 2) {
        const tool = drawTool as Exclude<DrawTool, "cursor">;
        finishCreatedDrawing({
          id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tool,
          p1: freehandPts[0],
          points: freehandPts,
          color: getDefaultToolColor(tool),
          lineWidth: tool === "highlighter" ? 12 : 2.5,
          lineStyle: "solid",
          opacity: tool === "highlighter" ? 0.35 : 1,
          visible: true,
        });
      }
      setFreehandPts(null);
      return;
    }

    // Press → Drag → Release places p2 automatically where the finger/mouse stops
    const startPx = dragDrawStartPxRef.current;
    if (
      startPx &&
      drawTool !== "cursor" &&
      !THREE_CLICK_TOOLS.has(drawTool) &&
      !MULTI_POINT_TOOLS.has(drawTool) &&
      stepPoints.length === 1
    ) {
      const dist = Math.hypot(e.clientX - startPx.x, e.clientY - startPx.y);
      dragDrawStartPxRef.current = null;
      if (dist >= 12) {
        const pt = coordFromPointer(e.clientX, e.clientY, true) || hoverPoint;
        if (pt) {
          const tool = drawTool as Exclude<DrawTool, "cursor">;
          finishCreatedDrawing({
            id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            tool,
            p1: stepPoints[0],
            p2: pt,
            color: getDefaultToolColor(tool),
            lineWidth: tool === "fib" || tool === "fib_fan" || tool === "fib_time" || tool === "gann_box" ? 1.2 : 2,
            lineStyle: "solid",
            opacity: 1,
            visible: true,
            fibLevels: tool === "fib" ? [...DEFAULT_FIB_LEVELS] : undefined,
            text: tool === "callout" ? "Callout" : tool === "price_note" ? `Note ₹${stepPoints[0].price.toFixed(1)}` : undefined,
          });
          setStepPoints([]);
          setHoverPoint(null);
        }
      }
    }
  };

  const startMoveOrResize = (e: React.PointerEvent, drawing: ChartDrawing, target: DragTarget) => {
    e.stopPropagation();
    e.preventDefault();
    onSelectDrawing(drawing.id);
    if (lockAllDrawings || drawing.locked) return;
    const pt = coordFromPointer(e.clientX, e.clientY, false);
    if (!pt) return;
    const dragObj: ActiveDrag = {
      drawing,
      target,
      startPointer: pt,
      base: JSON.parse(JSON.stringify(drawing)),
    };
    // Set ref synchronously so very first mobile touchmove never races React state
    activeDragRef.current = dragObj;
    setActiveDrag(dragObj);
  };

  const chart = chartRef.current;
  const mainS = mainSeriesRef.current;
  const containerW = chartContainerRef.current?.clientWidth || 1200;
  const containerH = chartContainerRef.current?.clientHeight || 600;

  const activeItems = useMemo(() => {
    const baseList = hideDrawings
      ? []
      : drawings
          .filter((d) => d.visible !== false)
          .map((d) => (activeDrag && activeDrag.drawing.id === d.id ? activeDrag.drawing : d));

    if (drawTool === "cursor") return baseList;

    if (FREEHAND_TOOLS.has(drawTool) && freehandPts && freehandPts.length >= 2) {
      return [
        ...baseList,
        {
          id: "preview-freehand",
          tool: drawTool,
          p1: freehandPts[0],
          points: freehandPts,
          color: getDefaultToolColor(drawTool as any),
          lineWidth: drawTool === "highlighter" ? 12 : 2.5,
          opacity: drawTool === "highlighter" ? 0.35 : 1,
          isPreview: true,
        } as any,
      ];
    }

    if (MULTI_POINT_TOOLS.has(drawTool) && stepPoints.length >= 1 && hoverPoint) {
      return [
        ...baseList,
        {
          id: "preview-multi",
          tool: drawTool,
          p1: stepPoints[0],
          points: [...stepPoints, hoverPoint],
          color: getDefaultToolColor(drawTool as any),
          lineWidth: 2,
          isPreview: true,
        } as any,
      ];
    }

    if (stepPoints.length === 1 && hoverPoint) {
      return [
        ...baseList,
        {
          id: "preview-step",
          tool: drawTool,
          p1: stepPoints[0],
          p2: hoverPoint,
          color: getDefaultToolColor(drawTool as any),
          lineWidth: 2,
          isPreview: true,
        } as any,
      ];
    }
    if (stepPoints.length === 2 && hoverPoint) {
      return [
        ...baseList,
        {
          id: "preview-step3",
          tool: drawTool,
          p1: stepPoints[0],
          p2: stepPoints[1],
          p3: hoverPoint,
          color: getDefaultToolColor(drawTool as any),
          lineWidth: 2,
          isPreview: true,
        } as any,
      ];
    }
    return baseList;
  }, [hideDrawings, drawings, activeDrag, drawTool, freehandPts, stepPoints, hoverPoint]);

  latestPrimitiveStateRef.current = {
    items: activeItems,
    candles,
    selectedId,
    hideDrawings,
    lockAllDrawings,
  };

  useEffect(() => {
    primitiveRef.current?.setState({
      items: activeItems,
      candles,
      selectedId,
      hideDrawings,
      lockAllDrawings,
    });
  }, [activeItems, candles, selectedId, hideDrawings, lockAllDrawings, chartEpoch]);

  const toPixel = useCallback(
    (pt: DrawPoint | undefined) => {
      if (!pt || !chart || !mainS) return null;
      const logical = resolvePointLogical(pt, candles);
      const x = chart.timeScale().logicalToCoordinate(logical as Logical);
      const y = mainS.priceToCoordinate(pt.price);
      if (x === null || y === null) return null;
      return { x: Number(x), y: Number(y) };
    },
    [chart, mainS, candles]
  );

  const selectedDrawing = useMemo(() => {
    const found = drawings.find((d) => d.id === selectedId) || null;
    if (!found) return null;
    return activeDrag && activeDrag.drawing.id === found.id ? activeDrag.drawing : found;
  }, [drawings, selectedId, activeDrag]);

  const editingTarget = useMemo(() => drawings.find((d) => d.id === editingTextId) || null, [drawings, editingTextId]);

  const renderHandleHit = (
    drawing: ChartDrawing,
    anchorKey: "p1" | "p2" | "p3",
    cx: number,
    cy: number
  ) => {
    const isSel = selectedId === drawing.id;
    const locked = lockAllDrawings || drawing.locked;
    if (!isSel || locked) return null;
    return (
      <g
        key={`${drawing.id}-${anchorKey}`}
        style={{ pointerEvents: "all", touchAction: "none" }}
        className="cursor-grab active:cursor-grabbing touch-none"
        onPointerDown={(e) => startMoveOrResize(e, drawing, { kind: "anchor", anchorKey })}
        onTouchStart={(e) => {
          e.stopPropagation();
          if (e.cancelable) e.preventDefault();
        }}
      >
        {/* Large 44px invisible finger hit zone for effortless mobile grabbing */}
        <circle cx={cx} cy={cy} r={22} fill="transparent" stroke="transparent" />
        {/* Crisp visible drag handle ring */}
        <circle cx={cx} cy={cy} r={10} fill="rgba(41,98,255,0.18)" stroke="none" />
        <circle cx={cx} cy={cy} r={5.5} fill="#ffffff" stroke="#2962ff" strokeWidth={2.5} />
      </g>
    );
  };

  return (
    <>
      {/* Transparent interactive hit-target & handle-capture SVG (all visuals render lag-free inside native Canvas2D primitive) */}
      <svg
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        className={`absolute inset-0 w-full h-full z-10 ${
          drawTool === "cursor" && !activeDrag ? "pointer-events-none" : "pointer-events-auto cursor-crosshair touch-none"
        }`}
        style={drawTool === "cursor" && !activeDrag ? undefined : { touchAction: "none" }}
      >
        {activeItems.map((d: any) => {
          const isPreview = Boolean(d.isPreview);
          if (isPreview) return null;
          const isSel = selectedId === d.id;
          const locked = lockAllDrawings || Boolean(d.locked);
          const lw = d.lineWidth || 2;
          const hitStyle: React.CSSProperties = { pointerEvents: "all", touchAction: "none" };
          const areaHitStyle: React.CSSProperties = { pointerEvents: isSel ? "all" : "none", touchAction: "none" };

          const px1 = toPixel(d.p1);
          if (!px1) return null;
          const px2 = d.p2 ? toPixel(d.p2) : null;
          const px3 = d.p3 ? toPixel(d.p3) : null;

          // SINGLE-POINT: HORIZONTAL LINE / RAY / CROSSLINE
          if (d.tool === "hline" || d.tool === "hray" || d.tool === "crossline") {
            const xStart = d.tool === "hray" ? px1.x : 0;
            const xEnd = containerW;
            return (
              <g key={d.id}>
                <line
                  x1={xStart}
                  y1={px1.y}
                  x2={xEnd}
                  y2={px1.y}
                  stroke="transparent"
                  strokeWidth={28}
                  className={locked ? "cursor-pointer" : d.tool === "crossline" ? "cursor-move" : "cursor-ns-resize"}
                  style={hitStyle}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "anchor", anchorKey: "p1" })}
                />
                {d.tool === "crossline" && (
                  <line
                    x1={px1.x}
                    y1={0}
                    x2={px1.x}
                    y2={containerH}
                    stroke="transparent"
                    strokeWidth={28}
                    className={locked ? "cursor-pointer" : "cursor-move"}
                    style={hitStyle}
                    onPointerDown={(e) => startMoveOrResize(e, d, { kind: "anchor", anchorKey: "p1" })}
                  />
                )}
                <rect
                  x={Math.max(8, containerW - 140)}
                  y={px1.y - 16}
                  width={90}
                  height={32}
                  fill="transparent"
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-ns-resize"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "anchor", anchorKey: "p1" })}
                />
                {renderHandleHit(d, "p1", d.tool === "hline" ? Math.max(40, containerW - 95) : px1.x, px1.y)}
              </g>
            );
          }

          if (d.tool === "vline") {
            return (
              <g key={d.id}>
                <line
                  x1={px1.x}
                  y1={0}
                  x2={px1.x}
                  y2={containerH}
                  stroke="transparent"
                  strokeWidth={14}
                  className={locked ? "cursor-pointer" : "cursor-ew-resize"}
                  style={hitStyle}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "anchor", anchorKey: "p1" })}
                />
                {renderHandleHit(d, "p1", px1.x, containerH * 0.5)}
              </g>
            );
          }

          if (d.tool === "arrow_up" || d.tool === "arrow_down") {
            return (
              <circle
                key={d.id}
                cx={px1.x}
                cy={px1.y}
                r={14}
                fill="transparent"
                style={hitStyle}
                className={locked ? "cursor-pointer" : "cursor-move"}
                onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
              />
            );
          }

          if (d.tool === "text" || d.tool === "note" || d.tool === "comment" || d.tool === "price_label" || d.tool === "flag_mark") {
            const label = d.tool === "price_label" ? `₹${d.p1.price.toFixed(2)}` : d.text || "Note";
            const boxW = Math.max(58, label.length * 7.2 + 20);
            if (d.tool === "flag_mark") {
              return (
                <rect
                  key={d.id}
                  x={px1.x - 4}
                  y={px1.y - 26}
                  width={Math.max(40, boxW - 14)}
                  height={32}
                  fill="transparent"
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
              );
            }
            return (
              <rect
                key={d.id}
                x={px1.x - 4}
                y={px1.y - 14}
                width={boxW}
                height={24}
                fill="transparent"
                style={hitStyle}
                className={locked ? "cursor-pointer" : "cursor-move"}
                onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (d.tool !== "price_label") {
                    setEditingTextId(d.id);
                    setTextDraft(d.text || "");
                  }
                }}
              />
            );
          }

          if ((FREEHAND_TOOLS.has(d.tool) || MULTI_POINT_TOOLS.has(d.tool)) && Array.isArray(d.points)) {
            const screenPts = d.points.map((pt: DrawPoint) => toPixel(pt)).filter(Boolean) as { x: number; y: number }[];
            if (screenPts.length < 2) return null;
            const dStr =
              screenPts.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ") +
              (d.tool === "polyline" ? " Z" : "");
            return (
              <path
                key={d.id}
                d={dStr}
                fill="none"
                stroke="transparent"
                strokeWidth={Math.max(14, lw + 6)}
                strokeLinecap="round"
                strokeLinejoin="round"
                style={hitStyle}
                className={locked ? "cursor-pointer" : "cursor-move"}
                onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
              />
            );
          }

          if (!px2) return null;

          if (
            d.tool === "trendline" ||
            d.tool === "ray" ||
            d.tool === "extended" ||
            d.tool === "arrow_line" ||
            d.tool === "info_line" ||
            d.tool === "trend_angle"
          ) {
            const { ex1, ey1, ex2, ey2 } =
              d.tool === "ray" || d.tool === "extended"
                ? extendLineToBounds(px1.x, px1.y, px2.x, px2.y, containerW, containerH, d.tool)
                : { ex1: px1.x, ey1: px1.y, ex2: px2.x, ey2: px2.y };
            return (
              <g key={d.id}>
                <line
                  x1={ex1}
                  y1={ey1}
                  x2={ex2}
                  y2={ey2}
                  stroke="transparent"
                  strokeWidth={14}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          if (d.tool === "regression_trend") {
            const reg = calcRegressionChannel(
              candles,
              resolvePointLogical(d.p1, candles),
              resolvePointLogical(d.p2, candles)
            );
            const u1 = reg ? toPixel({ logical: reg.start, price: reg.yStart + reg.band }) : null;
            const u2 = reg ? toPixel({ logical: reg.end, price: reg.yEnd + reg.band }) : null;
            const l1p = reg ? toPixel({ logical: reg.start, price: reg.yStart - reg.band }) : null;
            const l2p = reg ? toPixel({ logical: reg.end, price: reg.yEnd - reg.band }) : null;
            if (u1 && u2 && l1p && l2p) {
              return (
                <g key={d.id}>
                  <polygon
                    points={`${u1.x},${u1.y} ${u2.x},${u2.y} ${l2p.x},${l2p.y} ${l1p.x},${l1p.y}`}
                    fill="transparent"
                    stroke="transparent"
                    strokeWidth={12}
                    style={hitStyle}
                    className={locked ? "cursor-pointer" : "cursor-move"}
                    onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                  />
                  {renderHandleHit(d, "p1", px1.x, px1.y)}
                  {renderHandleHit(d, "p2", px2.x, px2.y)}
                </g>
              );
            }
          }

          if (d.tool === "channel" || d.tool === "flat_channel" || d.tool === "fib_channel") {
            const p3Fallback = px3 || { x: px2.x, y: px2.y - 45 };
            const offsetX = d.tool === "flat_channel" ? 0 : p3Fallback.x - px2.x;
            const offsetY = p3Fallback.y - px2.y;
            const q1x = px1.x + offsetX;
            const q1y = d.tool === "flat_channel" ? p3Fallback.y : px1.y + offsetY;
            const q2x = px2.x + offsetX;
            const q2y = d.tool === "flat_channel" ? p3Fallback.y : px2.y + offsetY;
            const ratios = d.tool === "fib_channel" ? [0, 0.382, 0.5, 0.618, 1] : [0, 0.5, 1];
            return (
              <g key={d.id}>
                <polygon
                  points={`${px1.x},${px1.y} ${px2.x},${px2.y} ${q2x},${q2y} ${q1x},${q1y}`}
                  fill="transparent"
                  style={areaHitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                {ratios.map((r) => (
                  <line
                    key={r}
                    x1={px1.x + (q1x - px1.x) * r}
                    y1={px1.y + (q1y - px1.y) * r}
                    x2={px2.x + (q2x - px2.x) * r}
                    y2={px2.y + (q2y - px2.y) * r}
                    stroke="transparent"
                    strokeWidth={12}
                    style={hitStyle}
                    className={locked ? "cursor-pointer" : "cursor-move"}
                    onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                  />
                ))}
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
                {d.p3 && renderHandleHit(d, "p3", q2x, q2y)}
              </g>
            );
          }

          if (d.tool === "pitchfork") {
            const p3 = px3 || { x: px2.x + 20, y: px2.y + 50 };
            const midX = (px2.x + p3.x) / 2;
            const midY = (px2.y + p3.y) / 2;
            const dx = midX - px1.x;
            const dy = midY - px1.y;
            const med = extendLineToBounds(px1.x, px1.y, midX, midY, containerW, containerH, "ray");
            const top = extendLineToBounds(px2.x, px2.y, px2.x + dx, px2.y + dy, containerW, containerH, "ray");
            const bot = extendLineToBounds(p3.x, p3.y, p3.x + dx, p3.y + dy, containerW, containerH, "ray");
            return (
              <g key={d.id}>
                <line x1={px2.x} y1={px2.y} x2={p3.x} y2={p3.y} stroke="transparent" strokeWidth={28} style={hitStyle} onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {[med, top, bot].map((ln, idx) => (
                  <line
                    key={idx}
                    x1={ln.ex1}
                    y1={ln.ey1}
                    x2={ln.ex2}
                    y2={ln.ey2}
                    stroke="transparent"
                    strokeWidth={12}
                    style={hitStyle}
                    className={locked ? "cursor-pointer" : "cursor-move"}
                    onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                  />
                ))}
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
                {d.p3 && renderHandleHit(d, "p3", p3.x, p3.y)}
              </g>
            );
          }

          if (d.tool === "fib_time") {
            return (
              <g key={d.id}>
                <line x1={px1.x} y1={px1.y} x2={px2.x} y2={px2.y} stroke="transparent" strokeWidth={28} style={hitStyle} onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          if (d.tool === "fib_fan" || d.tool === "gann_fan") {
            const ratios = d.tool === "fib_fan" ? [0.236, 0.382, 0.5, 0.618, 0.786, 1] : [0.25, 0.5, 1, 2, 4];
            return (
              <g key={d.id}>
                {ratios.map((r) => {
                  const ray = extendLineToBounds(px1.x, px1.y, px2.x, px1.y + (px2.y - px1.y) * r, containerW, containerH, "ray");
                  return (
                    <line
                      key={r}
                      x1={ray.ex1}
                      y1={ray.ey1}
                      x2={ray.ex2}
                      y2={ray.ey2}
                      stroke="transparent"
                      strokeWidth={10}
                      style={hitStyle}
                      onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                    />
                  );
                })}
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          if (d.tool === "fib_circle") {
            const baseR = Math.max(12, Math.hypot(px2.x - px1.x, px2.y - px1.y));
            return (
              <g key={d.id}>
                {[0.382, 0.5, 0.618, 1, 1.618].map((r) => (
                  <circle
                    key={r}
                    cx={px1.x}
                    cy={px1.y}
                    r={baseR * r}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={10}
                    style={hitStyle}
                    onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                  />
                ))}
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          if (d.tool === "gann_box" || d.tool === "rect") {
            const rx = Math.min(px1.x, px2.x);
            const ry = Math.min(px1.y, px2.y);
            const rw = Math.max(6, Math.abs(px2.x - px1.x));
            const rh = Math.max(6, Math.abs(px2.y - px1.y));
            const rectHandles: { id: RectHandle; x: number; y: number; cursor: string; visible: boolean }[] = [
              { id: "tl", x: rx, y: ry, cursor: "nwse-resize", visible: true },
              { id: "br", x: rx + rw, y: ry + rh, cursor: "nwse-resize", visible: true },
              { id: "tr", x: rx + rw, y: ry, cursor: "nesw-resize", visible: false },
              { id: "bl", x: rx, y: ry + rh, cursor: "nesw-resize", visible: false },
            ];
            return (
              <g key={d.id}>
                <rect x={rx} y={ry} width={rw} height={rh} fill="transparent" stroke="transparent" style={d.tool === "gann_box" ? hitStyle : areaHitStyle} className={locked ? "cursor-pointer" : "cursor-move"} onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                <rect x={rx} y={ry} width={rw} height={rh} fill="none" stroke="transparent" strokeWidth={28} style={hitStyle} className={locked ? "cursor-pointer" : "cursor-move"} onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {isSel && !locked && rectHandles.map((rhItem) => (
                  <g
                    key={`${d.id}-${rhItem.id}`}
                    style={{ pointerEvents: "all", touchAction: "none" }}
                    className={`touch-none ${rhItem.cursor}`}
                    onPointerDown={(e) => startMoveOrResize(e, d, { kind: "rect_handle", handle: rhItem.id })}
                    onTouchStart={(e) => {
          e.stopPropagation();
          if (e.cancelable) e.preventDefault();
        }}
                  >
                    <circle cx={rhItem.x} cy={rhItem.y} r={22} fill="transparent" stroke="transparent" />
                    {rhItem.visible && (
                      <>
                        <circle cx={rhItem.x} cy={rhItem.y} r={9} fill="rgba(41,98,255,0.16)" stroke="none" />
                        <circle cx={rhItem.x} cy={rhItem.y} r={4.5} fill="#ffffff" stroke="#2962ff" strokeWidth={2} />
                      </>
                    )}
                  </g>
                ))}
              </g>
            );
          }

          if (d.tool === "rotated_rect") {
            const p3 = px3 || { x: px2.x, y: px2.y - 40 };
            const dx = p3.x - px2.x;
            const dy = p3.y - px2.y;
            const pts = `${px1.x},${px1.y} ${px2.x},${px2.y} ${px2.x + dx},${px2.y + dy} ${px1.x + dx},${px1.y + dy}`;
            return (
              <g key={d.id}>
                <polygon points={pts} fill="transparent" stroke="transparent" strokeWidth={28} style={hitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
                {d.p3 && renderHandleHit(d, "p3", p3.x, p3.y)}
              </g>
            );
          }

          if (d.tool === "circle") {
            const r = Math.max(8, Math.hypot(px2.x - px1.x, px2.y - px1.y));
            return (
              <g key={d.id}>
                <circle cx={px1.x} cy={px1.y} r={r} fill="transparent" stroke="transparent" style={areaHitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                <circle cx={px1.x} cy={px1.y} r={r} fill="none" stroke="transparent" strokeWidth={28} style={hitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          if (d.tool === "ellipse") {
            const cx = (px1.x + px2.x) / 2;
            const cy = (px1.y + px2.y) / 2;
            const rx = Math.max(8, Math.abs(px2.x - px1.x) / 2);
            const ry = Math.max(8, Math.abs(px2.y - px1.y) / 2);
            return (
              <g key={d.id}>
                <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="transparent" stroke="transparent" style={areaHitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                <ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill="none" stroke="transparent" strokeWidth={28} style={hitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          if (d.tool === "triangle") {
            const p3 = px3 || { x: (px1.x + px2.x) / 2, y: px1.y - 60 };
            const pts = `${px1.x},${px1.y} ${px2.x},${px2.y} ${p3.x},${p3.y}`;
            return (
              <g key={d.id}>
                <polygon points={pts} fill="transparent" stroke="transparent" style={areaHitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                <polygon points={pts} fill="none" stroke="transparent" strokeWidth={28} style={hitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
                {d.p3 && renderHandleHit(d, "p3", p3.x, p3.y)}
              </g>
            );
          }

          if (d.tool === "arc") {
            const p3 = px3 || { x: (px1.x + px2.x) / 2, y: Math.min(px1.y, px2.y) - 50 };
            const pathStr = `M ${px1.x} ${px1.y} Q ${p3.x} ${p3.y} ${px2.x} ${px2.y}`;
            return (
              <g key={d.id}>
                <path d={pathStr} fill="none" stroke="transparent" strokeWidth={28} style={hitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
                {d.p3 && renderHandleHit(d, "p3", p3.x, p3.y)}
              </g>
            );
          }

          if (d.tool === "callout" || d.tool === "price_note") {
            const label = d.text || (d.tool === "price_note" ? `₹${d.p1.price.toFixed(2)}` : "Callout");
            const boxW = Math.max(76, label.length * 7.2 + 20);
            return (
              <g key={d.id}>
                <line x1={px1.x} y1={px1.y} x2={px2.x} y2={px2.y} stroke="transparent" strokeWidth={28} style={hitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                <rect
                  x={px2.x - boxW / 2}
                  y={px2.y - 16}
                  width={boxW}
                  height={28}
                  fill="transparent"
                  style={hitStyle}
                  className="cursor-move"
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingTextId(d.id);
                    setTextDraft(d.text || "");
                  }}
                />
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          if (d.tool === "measure" || d.tool === "price_range" || d.tool === "date_range") {
            const rx = Math.min(px1.x, px2.x);
            const ry = Math.min(px1.y, px2.y);
            const rw = Math.max(4, Math.abs(px2.x - px1.x));
            const rh = Math.max(4, Math.abs(px2.y - px1.y));
            return (
              <g key={d.id}>
                <rect x={rx} y={ry} width={rw} height={rh} fill="transparent" stroke="transparent" strokeWidth={10} style={hitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          if (d.tool === "fib" || d.tool === "fib_extension") {
            const anchorY = d.tool === "fib_extension" && px3 ? px3.y : px1.y;
            const leftX = Math.min(px1.x, px2.x, px3?.x ?? px1.x);
            const rightX = Math.max(Math.max(px1.x, px2.x, px3?.x ?? px2.x), leftX + 160);
            const dy = px2.y - px1.y;
            const levels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIB_LEVELS;
            return (
              <g key={d.id}>
                <line x1={px1.x} y1={px1.y} x2={px2.x} y2={px2.y} stroke="transparent" strokeWidth={28} style={hitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {levels.map((lvl: number) => (
                  <line
                    key={lvl}
                    x1={leftX}
                    y1={anchorY + dy * lvl}
                    x2={rightX}
                    y2={anchorY + dy * lvl}
                    stroke="transparent"
                    strokeWidth={10}
                    style={hitStyle}
                    className="cursor-move"
                    onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                  />
                ))}
                {renderHandleHit(d, "p1", px1.x, px1.y)}
                {renderHandleHit(d, "p2", px2.x, px2.y)}
                {d.p3 && px3 && renderHandleHit(d, "p3", px3.x, px3.y)}
              </g>
            );
          }

          if ((d.tool === "long_pos" || d.tool === "short_pos") && px3) {
            const boxLeft = Math.min(px1.x, Math.max(px2.x, px3.x));
            const boxRight = Math.max(px1.x + 80, Math.max(px2.x, px3.x));
            const w = Math.max(96, boxRight - boxLeft);
            const entryY = px1.y;
            const targetY = px2.y;
            const stopY = px3.y;
            return (
              <g key={d.id}>
                <rect x={boxLeft} y={Math.min(entryY, targetY)} width={w} height={Math.max(2, Math.abs(targetY - entryY))} fill="transparent" stroke="transparent" style={hitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                <rect x={boxLeft} y={Math.min(entryY, stopY)} width={w} height={Math.max(2, Math.abs(stopY - entryY))} fill="transparent" stroke="transparent" style={hitStyle} className="cursor-move" onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })} />
                {renderHandleHit(d, "p1", boxLeft, entryY)}
                {renderHandleHit(d, "p2", boxLeft + w, targetY)}
                {renderHandleHit(d, "p3", boxLeft + w, stopY)}
              </g>
            );
          }

          return null;
        })}
      </svg>

      {/* MULTI-POINT PATH / POLYLINE FINISH PILL */}
      {MULTI_POINT_TOOLS.has(drawTool) && stepPoints.length >= 2 && (
        <div
          className="absolute top-12 left-1/2 -translate-x-1/2 z-30 rounded-full border px-3 py-1 shadow-xl flex items-center gap-2 text-xs"
          style={{ background: "var(--bg-card)", borderColor: "#2962ff" }}
        >
          <span>{stepPoints.length} points placed · Double-click or click Done</span>
          <button type="button" onClick={commitMultiPoint} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-600 text-white font-bold cursor-pointer">
            <Check className="w-3 h-3" />
            <span>Done</span>
          </button>
        </div>
      )}

      {/* FLOATING SELECTED DRAWING STYLE & ACTIONS TOOLBAR (Draggable Anywhere!) */}
      {selectedDrawing && !hideDrawings && (
        <div
          data-floating-box="true"
          data-popover-keep="stylebar"
          className={`absolute z-30 rounded-lg border px-2 py-1 shadow-xl flex flex-wrap items-center gap-1.5 text-xs ${
            styleBarDrag.pos ? "" : "top-12 left-1/2 -translate-x-1/2"
          }`}
          style={{
            ...(styleBarDrag.pos ? { left: styleBarDrag.pos.x, top: styleBarDrag.pos.y } : {}),
            background: "var(--bg-card)",
            borderColor: "var(--border-strong)",
          }}
        >
          <button
            type="button"
            onPointerDown={(e) => styleBarDrag.startDrag(e)}
            className="p-0.5 cursor-grab active:cursor-grabbing opacity-60 hover:opacity-100 touch-none"
            title="Drag to move toolbar anywhere"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
          <div className="flex items-center gap-1 pr-1 border-r" style={{ borderColor: "var(--border-subtle)" }}>
            {DRAWING_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => onUpdateDrawing({ ...selectedDrawing, color: c })}
                className="w-4 h-4 rounded-full cursor-pointer transition-transform hover:scale-110"
                style={{
                  background: c,
                  outline: selectedDrawing.color === c ? "2px solid var(--text-primary)" : "none",
                  outlineOffset: 1,
                }}
                title={`Color ${c}`}
              />
            ))}
          </div>

          <div className="flex items-center gap-0.5 pr-1 border-r" style={{ borderColor: "var(--border-subtle)" }}>
            {[1, 2, 3, 4].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => onUpdateDrawing({ ...selectedDrawing, lineWidth: w })}
                className="px-1.5 py-0.5 rounded font-mono-num text-[11px] font-semibold cursor-pointer"
                style={(selectedDrawing.lineWidth || 2) === w ? { background: "rgba(41,98,255,0.16)", color: "#2962ff" } : { color: "var(--text-secondary)" }}
              >
                {w}px
              </button>
            ))}
          </div>

          <div className="flex items-center gap-0.5 pr-1 border-r" style={{ borderColor: "var(--border-subtle)" }}>
            {(["solid", "dashed", "dotted"] as DrawingLineStyle[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => onUpdateDrawing({ ...selectedDrawing, lineStyle: st })}
                className="px-1.5 py-0.5 rounded text-[11px] capitalize font-medium cursor-pointer"
                style={(selectedDrawing.lineStyle || "solid") === st ? { background: "rgba(41,98,255,0.16)", color: "#2962ff" } : { color: "var(--text-secondary)" }}
              >
                {st}
              </button>
            ))}
          </div>

          {(selectedDrawing.tool === "text" ||
            selectedDrawing.tool === "note" ||
            selectedDrawing.tool === "price_note" ||
            selectedDrawing.tool === "callout" ||
            selectedDrawing.tool === "comment") && (
            <button
              type="button"
              onClick={() => {
                setEditingTextId(selectedDrawing.id);
                setTextDraft(selectedDrawing.text || "");
              }}
              className="p-1 rounded hover:opacity-80 cursor-pointer"
              title="Edit Label Text"
            >
              <Edit3 className="w-3.5 h-3.5 text-blue-500" />
            </button>
          )}

          <button type="button" onClick={() => onDuplicateDrawing(selectedDrawing.id)} className="p-1 rounded hover:opacity-80 cursor-pointer" title="Duplicate Drawing">
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button type="button" onClick={() => onUpdateDrawing({ ...selectedDrawing, locked: !selectedDrawing.locked })} className="p-1 rounded hover:opacity-80 cursor-pointer" title={selectedDrawing.locked ? "Unlock" : "Lock"}>
            {selectedDrawing.locked ? <Lock className="w-3.5 h-3.5 text-amber-500" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>

          <button type="button" onClick={() => onUpdateDrawing({ ...selectedDrawing, visible: selectedDrawing.visible === false })} className="p-1 rounded hover:opacity-80 cursor-pointer" title="Hide">
            {selectedDrawing.visible === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>

          <button type="button" onClick={() => onDeleteDrawing(selectedDrawing.id)} className="p-1 rounded hover:opacity-80 text-rose-500 cursor-pointer" title="Delete (Del)">
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* INLINE TEXT EDITOR (Draggable!) */}
      {editingTarget && (
        <div
          data-floating-box="true"
          data-popover-keep="texteditor"
          className={`absolute z-40 rounded-lg border p-2 shadow-2xl flex items-center gap-2 text-xs ${
            textEditorDrag.pos ? "" : "top-24 left-1/2 -translate-x-1/2"
          }`}
          style={{
            ...(textEditorDrag.pos ? { left: textEditorDrag.pos.x, top: textEditorDrag.pos.y } : {}),
            background: "var(--bg-card)",
            borderColor: "var(--border-strong)",
          }}
        >
          <button
            type="button"
            onPointerDown={(e) => textEditorDrag.startDrag(e)}
            className="p-0.5 cursor-grab active:cursor-grabbing opacity-60 hover:opacity-100 touch-none"
            title="Drag to move editor"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </button>
          <input
            autoFocus
            value={textDraft}
            onChange={(e) => setTextDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                onUpdateDrawing({ ...editingTarget, text: textDraft.trim() || "Note" });
                setEditingTextId(null);
              } else if (e.key === "Escape") {
                setEditingTextId(null);
              }
            }}
            placeholder="Enter chart annotation..."
            className="px-2 py-1 rounded border bg-transparent text-xs w-52 focus:outline-none"
            style={{ borderColor: "var(--border-strong)" }}
          />
          <button
            type="button"
            onClick={() => {
              onUpdateDrawing({ ...editingTarget, text: textDraft.trim() || "Note" });
              setEditingTextId(null);
            }}
            className="px-2.5 py-1 rounded bg-blue-600 text-white font-semibold cursor-pointer"
          >
            Save
          </button>
        </div>
      )}
    </>
  );
});
