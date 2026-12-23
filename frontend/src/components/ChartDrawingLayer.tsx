"use client";

import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { IChartApi, ISeriesApi, Logical, SeriesType, Time } from "lightweight-charts";
import {
  Copy,
  Edit3,
  Eye,
  EyeOff,
  Lock,
  Trash2,
  Unlock,
} from "lucide-react";
import type { OhlcvCandle } from "@/lib/technicalIndicators";
import {
  ChartDrawing,
  DEFAULT_FIB_LEVELS,
  DRAWING_COLORS,
  DrawPoint,
  DrawTool,
  DrawingLineStyle,
  getDefaultToolColor,
} from "@/lib/chartDrawingTypes";

interface ChartDrawingLayerProps {
  chartRef: React.RefObject<IChartApi | null>;
  mainSeriesRef: React.RefObject<ISeriesApi<SeriesType, Time> | null>;
  chartContainerRef: React.RefObject<HTMLDivElement | null>;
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

type DragTarget =
  | { kind: "anchor"; anchorKey: "p1" | "p2" | "p3" }
  | { kind: "move" };

interface ActiveDrag {
  drawing: ChartDrawing;
  target: DragTarget;
  startPointer: DrawPoint;
  base: ChartDrawing;
}

function dashArrayFor(style?: DrawingLineStyle, isPreview?: boolean): string | undefined {
  if (isPreview) return "5 4";
  if (style === "dashed") return "7 5";
  if (style === "dotted") return "2 4";
  return undefined;
}

function extendLineToBounds(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  w: number,
  h: number,
  mode: "ray" | "extended"
): { ex1: number; ey1: number; ex2: number; ey2: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
    return { ex1: x1, ey1: y1, ex2: x2, ey2: y2 };
  }
  const scale = (Math.max(w, h) + 2000) / Math.hypot(dx, dy);
  if (mode === "ray") {
    return { ex1: x1, ey1: y1, ex2: x1 + dx * scale, ey2: y1 + dy * scale };
  }
  return {
    ex1: x1 - dx * scale,
    ey1: y1 - dy * scale,
    ex2: x1 + dx * scale,
    ey2: y1 + dy * scale,
  };
}

export const ChartDrawingLayer = memo(function ChartDrawingLayer({
  chartRef,
  mainSeriesRef,
  chartContainerRef,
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

  const activeDragRef = useRef<ActiveDrag | null>(null);
  activeDragRef.current = activeDrag;

  useEffect(() => {
    setStepPoints([]);
    setHoverPoint(null);
    setFreehandPts(null);
  }, [drawTool]);

  useEffect(() => {
    let rafId = 0;
    const unsub = subscribeSync(() => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        setTick((t) => (t + 1) % 100000);
      });
    });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      unsub();
    };
  }, [subscribeSync]);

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
          if (bestDist <= 28) {
            priceNum = closest;
          }
          return { logical: idx, price: +Number(priceNum).toFixed(2) };
        }
      }

      return { logical: +logicalNum.toFixed(2), price: priceNum };
    },
    [chartContainerRef, chartRef, mainSeriesRef, magnetEnabled, candles]
  );

  // Global drag tracking for smooth anchor & body movement
  useEffect(() => {
    if (!activeDrag) return;

    const handleWindowMove = (e: PointerEvent) => {
      const cur = activeDragRef.current;
      if (!cur) return;
      const pt = coordFromPointer(e.clientX, e.clientY, cur.target.kind === "anchor");
      if (!pt) return;

      const base = cur.base;
      let next: ChartDrawing;
      if (cur.target.kind === "anchor") {
        const key = cur.target.anchorKey;
        if (key === "p1") {
          next = { ...base, p1: pt };
        } else if (key === "p2") {
          next = { ...base, p2: pt };
        } else {
          next = { ...base, p3: pt };
        }
      } else {
        const dLog = pt.logical - cur.startPointer.logical;
        const dPrice = pt.price - cur.startPointer.price;
        const shift = (p: DrawPoint): DrawPoint => ({
          logical: +(p.logical + dLog).toFixed(2),
          price: +(p.price + dPrice).toFixed(2),
        });
        next = {
          ...base,
          p1: shift(base.p1),
          p2: base.p2 ? shift(base.p2) : undefined,
          p3: base.p3 ? shift(base.p3) : undefined,
          points: base.points ? base.points.map(shift) : undefined,
        };
      }

      setActiveDrag((prev) => (prev ? { ...prev, drawing: next } : null));
    };

    const handleWindowUp = () => {
      const cur = activeDragRef.current;
      if (cur) {
        onUpdateDrawing(cur.drawing);
      }
      setActiveDrag(null);
    };

    window.addEventListener("pointermove", handleWindowMove);
    window.addEventListener("pointerup", handleWindowUp);
    window.addEventListener("pointercancel", handleWindowUp);
    return () => {
      window.removeEventListener("pointermove", handleWindowMove);
      window.removeEventListener("pointerup", handleWindowUp);
      window.removeEventListener("pointercancel", handleWindowUp);
    };
  }, [activeDrag !== null, coordFromPointer, onUpdateDrawing]);

  const finishCreatedDrawing = useCallback(
    (newD: ChartDrawing) => {
      onAddDrawing(newD);
      onSelectDrawing(newD.id);
      if (newD.tool === "text" || newD.tool === "callout") {
        setEditingTextId(newD.id);
        setTextDraft(newD.text || "");
      }
      if (!stayInDrawingMode) {
        onFinishTool();
      }
    },
    [onAddDrawing, onSelectDrawing, stayInDrawingMode, onFinishTool]
  );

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

    // Freehand brush / highlighter
    if (tool === "brush" || tool === "highlighter") {
      setFreehandPts([pt]);
      return;
    }

    // 1-click tools
    if (tool === "hline" || tool === "hray" || tool === "vline" || tool === "text" || tool === "price_label") {
      finishCreatedDrawing({
        id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool,
        p1: pt,
        color: col,
        lineWidth: 2,
        lineStyle: tool === "hline" || tool === "vline" ? "dashed" : "solid",
        opacity: 1,
        visible: true,
        text: tool === "text" ? "Note" : undefined,
      });
      return;
    }

    // Long / Short Position (1-click instant R:R box with draggable Target p2 & SL p3)
    if (tool === "long_pos" || tool === "short_pos") {
      const slPct = 0.015;
      const tpPct = 0.03;
      const tpPrice = tool === "long_pos" ? +(pt.price * (1 + tpPct)).toFixed(2) : +(pt.price * (1 - tpPct)).toFixed(2);
      const slPrice = tool === "long_pos" ? +(pt.price * (1 - slPct)).toFixed(2) : +(pt.price * (1 + slPct)).toFixed(2);
      finishCreatedDrawing({
        id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool,
        p1: pt,
        p2: { logical: pt.logical + 22, price: tpPrice },
        p3: { logical: pt.logical + 22, price: slPrice },
        color: col,
        lineWidth: 2,
        lineStyle: "solid",
        opacity: 1,
        visible: true,
        extra: { capital: 100000, riskPct: 1 },
      });
      return;
    }

    // 3-click tools: Parallel Channel & Triangle
    if (tool === "channel" || tool === "triangle") {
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
          lineWidth: 2,
          lineStyle: "solid",
          opacity: 1,
          visible: true,
        });
        setStepPoints([]);
        setHoverPoint(null);
      }
      return;
    }

    // 2-click tools (trendline, ray, extended, arrow_line, info_line, fib, rect, circle, callout, measure)
    if (stepPoints.length === 0) {
      setStepPoints([pt]);
      setHoverPoint(pt);
    } else {
      finishCreatedDrawing({
        id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tool,
        p1: stepPoints[0],
        p2: pt,
        color: col,
        lineWidth: tool === "fib" ? 1 : 2,
        lineStyle: "solid",
        opacity: 1,
        visible: true,
        fibLevels: tool === "fib" ? [...DEFAULT_FIB_LEVELS] : undefined,
        text: tool === "callout" ? "Callout" : undefined,
      });
      setStepPoints([]);
      setHoverPoint(null);
    }
  };

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawTool === "cursor") return;
    if ((drawTool === "brush" || drawTool === "highlighter") && freehandPts) {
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

  const handleSvgPointerUp = () => {
    if ((drawTool === "brush" || drawTool === "highlighter") && freehandPts) {
      if (freehandPts.length >= 2) {
        finishCreatedDrawing({
          id: `d-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tool: drawTool,
          p1: freehandPts[0],
          points: freehandPts,
          color: getDefaultToolColor(drawTool),
          lineWidth: drawTool === "highlighter" ? 12 : 2.5,
          lineStyle: "solid",
          opacity: drawTool === "highlighter" ? 0.35 : 1,
          visible: true,
        });
      }
      setFreehandPts(null);
    }
  };

  const startMoveOrResize = (
    e: React.PointerEvent,
    drawing: ChartDrawing,
    target: DragTarget
  ) => {
    e.stopPropagation();
    e.preventDefault();
    onSelectDrawing(drawing.id);
    if (lockAllDrawings || drawing.locked) return;
    const pt = coordFromPointer(e.clientX, e.clientY, false);
    if (!pt) return;
    setActiveDrag({
      drawing,
      target,
      startPointer: pt,
      base: JSON.parse(JSON.stringify(drawing)),
    });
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

    if ((drawTool === "brush" || drawTool === "highlighter") && freehandPts && freehandPts.length >= 2) {
      return [
        ...baseList,
        {
          id: "preview-freehand",
          tool: drawTool,
          p1: freehandPts[0],
          points: freehandPts,
          color: getDefaultToolColor(drawTool),
          lineWidth: drawTool === "highlighter" ? 12 : 2.5,
          opacity: drawTool === "highlighter" ? 0.35 : 1,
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

  const toPixel = useCallback(
    (pt: DrawPoint | undefined) => {
      if (!pt || !chart || !mainS) return null;
      const x = chart.timeScale().logicalToCoordinate(pt.logical as Logical);
      const y = mainS.priceToCoordinate(pt.price);
      if (x === null || y === null) return null;
      return { x: Number(x), y: Number(y) };
    },
    [chart, mainS]
  );

  const selectedDrawing = useMemo(() => {
    const found = drawings.find((d) => d.id === selectedId) || null;
    if (!found) return null;
    return activeDrag && activeDrag.drawing.id === found.id ? activeDrag.drawing : found;
  }, [drawings, selectedId, activeDrag]);

  const editingTarget = useMemo(
    () => drawings.find((d) => d.id === editingTextId) || null,
    [drawings, editingTextId]
  );

  const renderHandle = (
    drawing: ChartDrawing,
    anchorKey: "p1" | "p2" | "p3",
    cx: number,
    cy: number,
    overrideColor?: string
  ) => {
    const isSel = selectedId === drawing.id;
    const locked = lockAllDrawings || drawing.locked;
    if (!isSel || locked) return null;
    return (
      <circle
        key={`${drawing.id}-${anchorKey}`}
        cx={cx}
        cy={cy}
        r={5.5}
        fill="#ffffff"
        stroke={overrideColor || drawing.color}
        strokeWidth={2.2}
        className="cursor-grab active:cursor-grabbing"
        style={{ pointerEvents: "auto" }}
        onPointerDown={(e) => startMoveOrResize(e, drawing, { kind: "anchor", anchorKey })}
      />
    );
  };

  return (
    <>
      <svg
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handleSvgPointerMove}
        onPointerUp={handleSvgPointerUp}
        className={`absolute inset-0 w-full h-full z-10 ${
          drawTool === "cursor" ? "pointer-events-none" : "pointer-events-auto cursor-crosshair"
        }`}
      >
        <defs>
          <marker id="tv-arrow-head" markerWidth="8" markerHeight="8" refX="6" refY="3.5" orient="auto">
            <polygon points="0 0, 7 3.5, 0 7" fill="context-stroke" />
          </marker>
        </defs>

        {activeItems.map((d: any) => {
          const isPreview = Boolean(d.isPreview);
          const isSel = !isPreview && selectedId === d.id;
          const locked = lockAllDrawings || Boolean(d.locked);
          const strokeDash = dashArrayFor(d.lineStyle, isPreview);
          const lw = d.lineWidth || 2;
          const op = d.opacity ?? 1;
          const hitStyle: React.CSSProperties = { pointerEvents: isPreview ? "none" : "auto" };

          const px1 = toPixel(d.p1);
          if (!px1) return null;
          const px2 = d.p2 ? toPixel(d.p2) : null;
          const px3 = d.p3 ? toPixel(d.p3) : null;

          // 1. HORIZONTAL LINE / HORIZONTAL RAY
          if (d.tool === "hline" || d.tool === "hray") {
            const xStart = d.tool === "hray" ? px1.x : 0;
            const xEnd = containerW;
            return (
              <g key={d.id} opacity={op}>
                <line
                  x1={xStart}
                  y1={px1.y}
                  x2={xEnd}
                  y2={px1.y}
                  stroke="transparent"
                  strokeWidth={14}
                  className={locked ? "cursor-pointer" : "cursor-ns-resize"}
                  style={hitStyle}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "anchor", anchorKey: "p1" })}
                />
                <line
                  x1={xStart}
                  y1={px1.y}
                  x2={xEnd}
                  y2={px1.y}
                  stroke={d.color}
                  strokeWidth={isSel ? lw + 1 : lw}
                  strokeDasharray={strokeDash}
                  style={{ pointerEvents: "none" }}
                />
                <rect
                  x={Math.max(8, containerW - 125)}
                  y={px1.y - 10}
                  width={68}
                  height={20}
                  rx={4}
                  fill={d.color}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-ns-resize"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "anchor", anchorKey: "p1" })}
                />
                <text
                  x={Math.max(42, containerW - 91)}
                  y={px1.y + 3.5}
                  textAnchor="middle"
                  fontSize="10"
                  fontWeight="700"
                  fill="#ffffff"
                  style={{ pointerEvents: "none" }}
                >
                  {d.p1.price.toFixed(2)}
                </text>
                {d.tool === "hray" && renderHandle(d, "p1", px1.x, px1.y)}
              </g>
            );
          }

          // 2. VERTICAL LINE
          if (d.tool === "vline") {
            return (
              <g key={d.id} opacity={op}>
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
                <line
                  x1={px1.x}
                  y1={0}
                  x2={px1.x}
                  y2={containerH}
                  stroke={d.color}
                  strokeWidth={isSel ? lw + 1 : lw}
                  strokeDasharray={strokeDash}
                  style={{ pointerEvents: "none" }}
                />
                {renderHandle(d, "p1", px1.x, containerH * 0.5)}
              </g>
            );
          }

          // 3. TEXT / PRICE LABEL
          if (d.tool === "text" || d.tool === "price_label") {
            const label = d.tool === "price_label" ? `₹${d.p1.price.toFixed(2)}` : d.text || "Note";
            const boxW = Math.max(54, label.length * 7.2 + 18);
            return (
              <g key={d.id} opacity={op}>
                <rect
                  x={px1.x - 4}
                  y={px1.y - 14}
                  width={boxW}
                  height={24}
                  rx={5}
                  fill={d.tool === "price_label" ? d.color : "rgba(15,23,42,0.88)"}
                  stroke={isSel ? "#ffffff" : d.color}
                  strokeWidth={isSel ? 2 : 1.2}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    if (d.tool === "text") {
                      setEditingTextId(d.id);
                      setTextDraft(d.text || "");
                    }
                  }}
                />
                <text
                  x={px1.x + 5}
                  y={px1.y + 2}
                  fontSize="11.5"
                  fontWeight="700"
                  fill="#ffffff"
                  style={{ pointerEvents: "none" }}
                >
                  {label}
                </text>
              </g>
            );
          }

          // 4. FREEHAND BRUSH / HIGHLIGHTER
          if ((d.tool === "brush" || d.tool === "highlighter") && Array.isArray(d.points)) {
            const screenPts = d.points.map((pt: DrawPoint) => toPixel(pt)).filter(Boolean) as { x: number; y: number }[];
            if (screenPts.length < 2) return null;
            const dStr = screenPts.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
            return (
              <g key={d.id} opacity={op}>
                <path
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
                <path
                  d={dStr}
                  fill="none"
                  stroke={d.color}
                  strokeWidth={lw}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ pointerEvents: "none" }}
                />
              </g>
            );
          }

          // Require px2 for remaining 2+ anchor tools
          if (!px2) return null;

          // 5. TRENDLINE / RAY / EXTENDED / ARROW LINE / INFO LINE
          if (
            d.tool === "trendline" ||
            d.tool === "ray" ||
            d.tool === "extended" ||
            d.tool === "arrow_line" ||
            d.tool === "info_line"
          ) {
            const { ex1, ey1, ex2, ey2 } =
              d.tool === "ray" || d.tool === "extended"
                ? extendLineToBounds(px1.x, px1.y, px2.x, px2.y, containerW, containerH, d.tool)
                : { ex1: px1.x, ey1: px1.y, ex2: px2.x, ey2: px2.y };

            const dp = d.p2.price - d.p1.price;
            const pct = d.p1.price > 0 ? (dp / d.p1.price) * 100 : 0;
            const bars = Math.abs(Math.round(d.p2.logical - d.p1.logical));
            const midX = (px1.x + px2.x) / 2;
            const midY = (px1.y + px2.y) / 2;

            return (
              <g key={d.id} opacity={op}>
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
                <line
                  x1={ex1}
                  y1={ey1}
                  x2={ex2}
                  y2={ey2}
                  stroke={d.color}
                  strokeWidth={isSel ? lw + 0.8 : lw}
                  strokeDasharray={strokeDash}
                  markerEnd={d.tool === "arrow_line" ? "url(#tv-arrow-head)" : undefined}
                  style={{ pointerEvents: "none" }}
                />
                {d.tool === "info_line" && (
                  <g style={{ pointerEvents: "none" }}>
                    <rect x={midX - 72} y={midY - 26} width={144} height={20} rx={4} fill={d.color} />
                    <text x={midX} y={midY - 12.5} textAnchor="middle" fontSize="10" fontWeight="700" fill="#fff">
                      {dp >= 0 ? "+" : ""}{dp.toFixed(1)} ({pct >= 0 ? "+" : ""}{pct.toFixed(2)}%) · {bars}b
                    </text>
                  </g>
                )}
                {/* Always subtly render small endpoints when selected or preview, draggable when selected */}
                {isPreview && (
                  <>
                    <circle cx={px1.x} cy={px1.y} r={3.5} fill="#fff" stroke={d.color} strokeWidth={2} />
                    <circle cx={px2.x} cy={px2.y} r={3.5} fill="#fff" stroke={d.color} strokeWidth={2} />
                  </>
                )}
                {renderHandle(d, "p1", px1.x, px1.y)}
                {renderHandle(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          // 6. PARALLEL CHANNEL
          if (d.tool === "channel") {
            const p3Fallback = px3 || { x: px2.x, y: px2.y - 45 };
            const offsetX = p3Fallback.x - px2.x;
            const offsetY = p3Fallback.y - px2.y;
            const q1x = px1.x + offsetX;
            const q1y = px1.y + offsetY;
            const q2x = px2.x + offsetX;
            const q2y = px2.y + offsetY;
            const polyPts = `${px1.x},${px1.y} ${px2.x},${px2.y} ${q2x},${q2y} ${q1x},${q1y}`;
            return (
              <g key={d.id} opacity={op}>
                <polygon
                  points={polyPts}
                  fill={`${d.color}22`}
                  stroke="none"
                  style={{ pointerEvents: isSel ? "auto" : "none" }}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                <line
                  x1={px1.x}
                  y1={px1.y}
                  x2={px2.x}
                  y2={px2.y}
                  stroke="transparent"
                  strokeWidth={14}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                <line
                  x1={q1x}
                  y1={q1y}
                  x2={q2x}
                  y2={q2y}
                  stroke="transparent"
                  strokeWidth={14}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                <line x1={px1.x} y1={px1.y} x2={px2.x} y2={px2.y} stroke={d.color} strokeWidth={lw} strokeDasharray={strokeDash} style={{ pointerEvents: "none" }} />
                <line x1={q1x} y1={q1y} x2={q2x} y2={q2y} stroke={d.color} strokeWidth={lw} strokeDasharray={strokeDash} style={{ pointerEvents: "none" }} />
                <line
                  x1={(px1.x + q1x) / 2}
                  y1={(px1.y + q1y) / 2}
                  x2={(px2.x + q2x) / 2}
                  y2={(px2.y + q2y) / 2}
                  stroke={d.color}
                  strokeWidth={1}
                  strokeDasharray="4 4"
                  opacity={0.7}
                  style={{ pointerEvents: "none" }}
                />
                {renderHandle(d, "p1", px1.x, px1.y)}
                {renderHandle(d, "p2", px2.x, px2.y)}
                {d.p3 && renderHandle(d, "p3", q2x, q2y)}
              </g>
            );
          }

          // 7. RECTANGLE
          if (d.tool === "rect") {
            const rx = Math.min(px1.x, px2.x);
            const ry = Math.min(px1.y, px2.y);
            const rw = Math.max(6, Math.abs(px2.x - px1.x));
            const rh = Math.max(6, Math.abs(px2.y - px1.y));
            return (
              <g key={d.id} opacity={op}>
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={`${d.color}20`}
                  stroke={d.color}
                  strokeWidth={isSel ? lw + 1 : lw}
                  strokeDasharray={strokeDash}
                  style={{ pointerEvents: isSel ? "auto" : "none" }}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                {/* Border hit frame so empty pan works inside unselected zones while edges remain clickable */}
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                {renderHandle(d, "p1", px1.x, px1.y)}
                {renderHandle(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          // 8. CIRCLE / ELLIPSE
          if (d.tool === "circle") {
            const r = Math.max(8, Math.hypot(px2.x - px1.x, px2.y - px1.y));
            return (
              <g key={d.id} opacity={op}>
                <circle
                  cx={px1.x}
                  cy={px1.y}
                  r={r}
                  fill={`${d.color}1e`}
                  stroke={d.color}
                  strokeWidth={isSel ? lw + 1 : lw}
                  strokeDasharray={strokeDash}
                  style={{ pointerEvents: isSel ? "auto" : "none" }}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                <circle
                  cx={px1.x}
                  cy={px1.y}
                  r={r}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                {renderHandle(d, "p1", px1.x, px1.y)}
                {renderHandle(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          // 9. TRIANGLE
          if (d.tool === "triangle") {
            const p3 = px3 || { x: (px1.x + px2.x) / 2, y: px1.y - 60 };
            const pts = `${px1.x},${px1.y} ${px2.x},${px2.y} ${p3.x},${p3.y}`;
            return (
              <g key={d.id} opacity={op}>
                <polygon
                  points={pts}
                  fill={`${d.color}20`}
                  stroke={d.color}
                  strokeWidth={isSel ? lw + 1 : lw}
                  strokeDasharray={strokeDash}
                  style={{ pointerEvents: isSel ? "auto" : "none" }}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                <polygon
                  points={pts}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                {renderHandle(d, "p1", px1.x, px1.y)}
                {renderHandle(d, "p2", px2.x, px2.y)}
                {d.p3 && renderHandle(d, "p3", p3.x, p3.y)}
              </g>
            );
          }

          // 10. CALLOUT
          if (d.tool === "callout") {
            const label = d.text || "Callout";
            const boxW = Math.max(76, label.length * 7.2 + 20);
            return (
              <g key={d.id} opacity={op}>
                <line
                  x1={px1.x}
                  y1={px1.y}
                  x2={px2.x}
                  y2={px2.y}
                  stroke={d.color}
                  strokeWidth={lw}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                <rect
                  x={px2.x - boxW / 2}
                  y={px2.y - 16}
                  width={boxW}
                  height={28}
                  rx={6}
                  fill="rgba(15,23,42,0.92)"
                  stroke={d.color}
                  strokeWidth={isSel ? 2 : 1.4}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    setEditingTextId(d.id);
                    setTextDraft(d.text || "");
                  }}
                />
                <text x={px2.x} y={px2.y + 2} textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff" style={{ pointerEvents: "none" }}>
                  {label}
                </text>
                <circle cx={px1.x} cy={px1.y} r={3.5} fill={d.color} style={{ pointerEvents: "none" }} />
                {renderHandle(d, "p1", px1.x, px1.y)}
                {renderHandle(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          // 11. PRICE / DATE RANGE MEASURE
          if (d.tool === "measure") {
            const rx = Math.min(px1.x, px2.x);
            const ry = Math.min(px1.y, px2.y);
            const rw = Math.max(4, Math.abs(px2.x - px1.x));
            const rh = Math.max(4, Math.abs(px2.y - px1.y));
            const dp = d.p2.price - d.p1.price;
            const pct = d.p1.price > 0 ? (dp / d.p1.price) * 100 : 0;
            const bars = Math.abs(Math.round(d.p2.logical - d.p1.logical));
            const up = dp >= 0;
            const boxCol = up ? "#089981" : "#f23645";
            return (
              <g key={d.id} opacity={op}>
                <rect
                  x={rx}
                  y={ry}
                  width={rw}
                  height={rh}
                  fill={up ? "rgba(8,153,129,0.16)" : "rgba(242,54,69,0.16)"}
                  stroke={boxCol}
                  strokeWidth={isSel ? 2 : 1.3}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                <line x1={px1.x} y1={px1.y} x2={px2.x} y2={px2.y} stroke={boxCol} strokeWidth={1.5} strokeDasharray="3 3" style={{ pointerEvents: "none" }} />
                <rect x={rx + rw / 2 - 76} y={ry + rh + 6} width={152} height={22} rx={4} fill={boxCol} style={{ pointerEvents: "none" }} />
                <text x={rx + rw / 2} y={ry + rh + 21} textAnchor="middle" fontSize="11" fontWeight="700" fill="#ffffff" style={{ pointerEvents: "none" }}>
                  {dp >= 0 ? "+" : ""}{dp.toFixed(2)} ({pct >= 0 ? "+" : ""}{pct.toFixed(2)}%) · {bars}b
                </text>
                {renderHandle(d, "p1", px1.x, px1.y, boxCol)}
                {renderHandle(d, "p2", px2.x, px2.y, boxCol)}
              </g>
            );
          }

          // 12. FIBONACCI RETRACEMENT (0..1.618)
          if (d.tool === "fib") {
            const leftX = Math.min(px1.x, px2.x);
            const rightX = Math.max(Math.max(px1.x, px2.x), leftX + 160);
            const dy = px2.y - px1.y;
            const dp = d.p2.price - d.p1.price;
            const levels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIB_LEVELS;
            return (
              <g key={d.id} opacity={op}>
                <line
                  x1={px1.x}
                  y1={px1.y}
                  x2={px2.x}
                  y2={px2.y}
                  stroke={d.color}
                  strokeWidth={1.4}
                  strokeDasharray="4 4"
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                {levels.map((lvl: number) => {
                  const ly = px1.y + dy * lvl;
                  const lp = (d.p1.price + dp * lvl).toFixed(2);
                  const strokeCol = lvl === 0.5 || lvl === 0.618 ? "#f59e0b" : d.color;
                  return (
                    <g key={lvl}>
                      <line
                        x1={leftX}
                        y1={ly}
                        x2={rightX}
                        y2={ly}
                        stroke="transparent"
                        strokeWidth={10}
                        style={hitStyle}
                        className={locked ? "cursor-pointer" : "cursor-move"}
                        onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                      />
                      <line
                        x1={leftX}
                        y1={ly}
                        x2={rightX}
                        y2={ly}
                        stroke={strokeCol}
                        strokeWidth={lvl === 0.618 ? lw + 0.6 : lw}
                        strokeDasharray={lvl === 0 || lvl === 1 ? undefined : "3 3"}
                        style={{ pointerEvents: "none" }}
                      />
                      <text x={leftX + 4} y={ly - 3} fontSize="10" fill={strokeCol} fontWeight="700" style={{ pointerEvents: "none" }}>
                        {lvl} (₹{lp})
                      </text>
                    </g>
                  );
                })}
                {renderHandle(d, "p1", px1.x, px1.y)}
                {renderHandle(d, "p2", px2.x, px2.y)}
              </g>
            );
          }

          // 13. LONG / SHORT POSITION R:R TOOL (Interactive Entry, Target & Stop Loss Drag Handles)
          if ((d.tool === "long_pos" || d.tool === "short_pos") && px3) {
            const boxLeft = Math.min(px1.x, Math.max(px2.x, px3.x));
            const boxRight = Math.max(px1.x + 80, Math.max(px2.x, px3.x));
            const w = Math.max(96, boxRight - boxLeft);
            const entryY = px1.y;
            const targetY = px2.y;
            const stopY = px3.y;
            const entryP = d.p1.price;
            const targetP = d.p2.price;
            const stopP = d.p3.price;
            const isLong = d.tool === "long_pos";
            const rewardDiff = isLong ? targetP - entryP : entryP - targetP;
            const riskDiff = isLong ? entryP - stopP : stopP - entryP;
            const rr = riskDiff > 0 ? (rewardDiff / riskDiff).toFixed(2) : "∞";
            const tpPct = entryP > 0 ? (rewardDiff / entryP) * 100 : 0;
            const slPct = entryP > 0 ? (riskDiff / entryP) * 100 : 0;

            return (
              <g key={d.id} opacity={op}>
                {/* Profit Zone */}
                <rect
                  x={boxLeft}
                  y={Math.min(entryY, targetY)}
                  width={w}
                  height={Math.max(2, Math.abs(targetY - entryY))}
                  fill="rgba(8,153,129,0.22)"
                  stroke="#089981"
                  strokeWidth={isSel ? 1.5 : 1}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                {/* Stop-Loss Zone */}
                <rect
                  x={boxLeft}
                  y={Math.min(entryY, stopY)}
                  width={w}
                  height={Math.max(2, Math.abs(stopY - entryY))}
                  fill="rgba(242,54,69,0.22)"
                  stroke="#f23645"
                  strokeWidth={isSel ? 1.5 : 1}
                  style={hitStyle}
                  className={locked ? "cursor-pointer" : "cursor-move"}
                  onPointerDown={(e) => startMoveOrResize(e, d, { kind: "move" })}
                />
                {/* Entry Divider Line + R:R Badge */}
                <line
                  x1={boxLeft}
                  y1={entryY}
                  x2={boxLeft + w}
                  y2={entryY}
                  stroke="#94a3b8"
                  strokeWidth={1.5}
                  style={{ pointerEvents: "none" }}
                />
                <rect
                  x={boxLeft + 6}
                  y={entryY - 10}
                  width={Math.min(w - 12, 165)}
                  height={20}
                  rx={4}
                  fill="rgba(15,23,42,0.9)"
                  style={{ pointerEvents: "none" }}
                />
                <text x={boxLeft + 12} y={entryY + 3.5} fontSize="10" fontWeight="700" fill="#ffffff" style={{ pointerEvents: "none" }}>
                  {isLong ? "LONG" : "SHORT"} R:R 1:{rr}
                </text>
                <text
                  x={boxLeft + 8}
                  y={isLong ? Math.min(entryY, targetY) + 13 : Math.max(entryY, targetY) - 4}
                  fontSize="10"
                  fontWeight="700"
                  fill="#10b981"
                  style={{ pointerEvents: "none" }}
                >
                  TP ₹{targetP.toFixed(1)} ({tpPct >= 0 ? "+" : ""}{tpPct.toFixed(1)}%)
                </text>
                <text
                  x={boxLeft + 8}
                  y={isLong ? Math.max(entryY, stopY) - 4 : Math.min(entryY, stopY) + 13}
                  fontSize="10"
                  fontWeight="700"
                  fill="#f43f5e"
                  style={{ pointerEvents: "none" }}
                >
                  SL ₹{stopP.toFixed(1)} (-{Math.abs(slPct).toFixed(1)}%)
                </text>

                {renderHandle(d, "p1", boxLeft, entryY, "#94a3b8")}
                {renderHandle(d, "p2", boxLeft + w, targetY, "#089981")}
                {renderHandle(d, "p3", boxLeft + w, stopY, "#f23645")}
              </g>
            );
          }

          return null;
        })}
      </svg>

      {/* FLOATING SELECTED DRAWING STYLE & ACTIONS TOOLBAR (TradingView-style top-center pill) */}
      {selectedDrawing && !hideDrawings && (
        <div
          className="absolute top-12 left-1/2 -translate-x-1/2 z-30 rounded-lg border px-2 py-1 shadow-xl flex flex-wrap items-center gap-1.5 text-xs"
          style={{
            background: "var(--bg-card)",
            borderColor: "var(--border-strong)",
          }}
        >
          {/* Color Swatches */}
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

          {/* Line Width */}
          <div className="flex items-center gap-0.5 pr-1 border-r" style={{ borderColor: "var(--border-subtle)" }}>
            {[1, 2, 3, 4].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => onUpdateDrawing({ ...selectedDrawing, lineWidth: w })}
                className="px-1.5 py-0.5 rounded font-mono-num text-[11px] font-semibold cursor-pointer"
                style={
                  (selectedDrawing.lineWidth || 2) === w
                    ? { background: "rgba(41,98,255,0.16)", color: "#2962ff" }
                    : { color: "var(--text-secondary)" }
                }
              >
                {w}px
              </button>
            ))}
          </div>

          {/* Line Style */}
          <div className="flex items-center gap-0.5 pr-1 border-r" style={{ borderColor: "var(--border-subtle)" }}>
            {(["solid", "dashed", "dotted"] as DrawingLineStyle[]).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => onUpdateDrawing({ ...selectedDrawing, lineStyle: st })}
                className="px-1.5 py-0.5 rounded text-[11px] capitalize font-medium cursor-pointer"
                style={
                  (selectedDrawing.lineStyle || "solid") === st
                    ? { background: "rgba(41,98,255,0.16)", color: "#2962ff" }
                    : { color: "var(--text-secondary)" }
                }
              >
                {st}
              </button>
            ))}
          </div>

          {(selectedDrawing.tool === "text" || selectedDrawing.tool === "callout") && (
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

          <button
            type="button"
            onClick={() => onDuplicateDrawing(selectedDrawing.id)}
            className="p-1 rounded hover:opacity-80 cursor-pointer"
            title="Duplicate Drawing"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onUpdateDrawing({ ...selectedDrawing, locked: !selectedDrawing.locked })}
            className="p-1 rounded hover:opacity-80 cursor-pointer"
            title={selectedDrawing.locked ? "Unlock Position" : "Lock Position"}
          >
            {selectedDrawing.locked ? <Lock className="w-3.5 h-3.5 text-amber-500" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => onUpdateDrawing({ ...selectedDrawing, visible: selectedDrawing.visible === false })}
            className="p-1 rounded hover:opacity-80 cursor-pointer"
            title="Hide Drawing"
          >
            {selectedDrawing.visible === false ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => onDeleteDrawing(selectedDrawing.id)}
            className="p-1 rounded hover:opacity-80 text-rose-500 cursor-pointer"
            title="Delete Drawing (Del)"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* INLINE TEXT EDITOR POPUP */}
      {editingTarget && (
        <div
          className="absolute top-24 left-1/2 -translate-x-1/2 z-40 rounded-lg border p-2.5 shadow-2xl flex items-center gap-2 text-xs"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
        >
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
            className="px-2 py-1 rounded border bg-transparent text-xs w-48 focus:outline-none"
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
