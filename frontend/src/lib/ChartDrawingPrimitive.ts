import type {
  IChartApiBase,
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  Logical,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import type { CanvasRenderingTarget2D } from "fancy-canvas";
import {
  DEFAULT_FIB_LEVELS,
  resolvePointLogical,
  type ChartDrawing,
  type DrawPoint,
  type DrawingLineStyle,
} from "@/lib/chartDrawingTypes";
import type { OhlcvCandle } from "@/lib/technicalIndicators";

export type RenderableDrawing = ChartDrawing & { isPreview?: boolean };

export interface DrawingPrimitiveState {
  items: RenderableDrawing[];
  candles: OhlcvCandle[];
  selectedId: string | null;
  hideDrawings: boolean;
  lockAllDrawings: boolean;
}

const FREEHAND_OR_MULTI = new Set(["brush", "highlighter", "path", "polyline"]);

function dashPatternFor(style?: DrawingLineStyle, isPreview?: boolean): number[] {
  if (isPreview) return [5, 4];
  if (style === "dashed") return [7, 5];
  if (style === "dotted") return [2, 4];
  return [];
}

function colorWithAlpha(hexOrColor: string, alpha: number): string {
  const c = (hexOrColor || "#2962ff").trim();
  if (c.startsWith("#")) {
    let hex = c.slice(1);
    if (hex.length === 3) {
      hex = hex
        .split("")
        .map((ch) => ch + ch)
        .join("");
    }
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return `rgba(${r},${g},${b},${alpha})`;
      }
    }
  }
  return c;
}

export function extendLineToBounds(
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
  const scale = (Math.max(w, h) + 2200) / Math.hypot(dx, dy);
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

export function calcRegressionChannel(candles: OhlcvCandle[], l1: number, l2: number) {
  const start = Math.max(0, Math.round(Math.min(l1, l2)));
  const end = Math.min(candles.length - 1, Math.round(Math.max(l1, l2)));
  const n = end - start + 1;
  if (n < 3) return null;
  let sumX = 0;
  let sumY = 0;
  for (let i = start; i <= end; i++) {
    sumX += i;
    sumY += candles[i].close;
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let den = 0;
  for (let i = start; i <= end; i++) {
    const dx = i - meanX;
    num += dx * (candles[i].close - meanY);
    den += dx * dx;
  }
  const slope = den > 0 ? num / den : 0;
  const intercept = meanY - slope * meanX;
  let sqErr = 0;
  for (let i = start; i <= end; i++) {
    const diff = candles[i].close - (slope * i + intercept);
    sqErr += diff * diff;
  }
  const stdDev = Math.sqrt(sqErr / n);
  return {
    start,
    end,
    yStart: slope * start + intercept,
    yEnd: slope * end + intercept,
    band: Math.max(stdDev * 2, 0.01),
  };
}

function drawRoundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
  color: string,
  size = 9
) {
  const angle = Math.atan2(toY - fromY, toX - fromX);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(toX, toY);
  ctx.lineTo(toX - size * Math.cos(angle - Math.PI / 6), toY - size * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(toX - size * Math.cos(angle + Math.PI / 6), toY - size * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawHandleDot(ctx: CanvasRenderingContext2D, cx: number, cy: number, strokeColor: string) {
  ctx.save();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = strokeColor;
  ctx.stroke();
  ctx.restore();
}

class ChartDrawingPaneRenderer implements IPrimitivePaneRenderer {
  private readonly primitive: ChartDrawingPrimitive;

  constructor(primitive: ChartDrawingPrimitive) {
    this.primitive = primitive;
  }

  draw(target: CanvasRenderingTarget2D): void {
    const chart = this.primitive.chart;
    const series = this.primitive.series;
    const state = this.primitive.state;
    if (!chart || !series || state.hideDrawings || state.items.length === 0) return;

    const ts = chart.timeScale();
    const toPixel = (pt: DrawPoint | undefined): { x: number; y: number } | null => {
      if (!pt) return null;
      const logical = resolvePointLogical(pt, state.candles);
      const x = ts.logicalToCoordinate(logical as Logical);
      const y = series.priceToCoordinate(pt.price);
      if (x === null || y === null || !Number.isFinite(x) || !Number.isFinite(y)) return null;
      return { x: Number(x), y: Number(y) };
    };

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const containerW = mediaSize.width;
      const containerH = mediaSize.height;
      if (containerW <= 0 || containerH <= 0) return;

      ctx.save();
      ctx.textBaseline = "alphabetic";

      for (const d of state.items) {
        const isPreview = Boolean(d.isPreview);
        const isSel = !isPreview && state.selectedId === d.id;
        const locked = state.lockAllDrawings || Boolean(d.locked);
        const dash = dashPatternFor(d.lineStyle, isPreview);
        const lw = d.lineWidth || 2;
        const op = d.opacity ?? 1;

        const px1 = toPixel(d.p1);
        if (!px1) continue;
        const px2 = d.p2 ? toPixel(d.p2) : null;
        const px3 = d.p3 ? toPixel(d.p3) : null;

        ctx.save();
        ctx.globalAlpha = op;

        // 1. HORIZONTAL LINE / HRAY / CROSSLINE
        if (d.tool === "hline" || d.tool === "hray" || d.tool === "crossline") {
          const xStart = d.tool === "hray" ? px1.x : 0;
          const xEnd = containerW;
          ctx.strokeStyle = d.color;
          ctx.lineWidth = isSel ? lw + 1 : lw;
          ctx.setLineDash(dash);
          ctx.beginPath();
          ctx.moveTo(xStart, px1.y);
          ctx.lineTo(xEnd, px1.y);
          ctx.stroke();

          if (d.tool === "crossline") {
            ctx.beginPath();
            ctx.moveTo(px1.x, 0);
            ctx.lineTo(px1.x, containerH);
            ctx.stroke();
          }

          ctx.setLineDash([]);
          const tagW = 68;
          const tagX = Math.max(8, containerW - tagW - 8);
          drawRoundRectPath(ctx, tagX, px1.y - 10, tagW, 20, 4);
          ctx.fillStyle = d.color;
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "700 10px Inter, system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(d.p1.price.toFixed(2), tagX + tagW / 2, px1.y + 3.5);
          ctx.textAlign = "left";

          if (d.tool !== "hline" && isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 2. VERTICAL LINE
        if (d.tool === "vline") {
          ctx.strokeStyle = d.color;
          ctx.lineWidth = isSel ? lw + 1 : lw;
          ctx.setLineDash(dash);
          ctx.beginPath();
          ctx.moveTo(px1.x, 0);
          ctx.lineTo(px1.x, containerH);
          ctx.stroke();
          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, containerH * 0.5, d.color);
          }
          ctx.restore();
          continue;
        }

        // 3. ARROW MARK UP / DOWN
        if (d.tool === "arrow_up" || d.tool === "arrow_down") {
          const up = d.tool === "arrow_up";
          const col = d.color || (up ? "#089981" : "#f23645");
          ctx.beginPath();
          if (up) {
            ctx.moveTo(px1.x, px1.y - 12);
            ctx.lineTo(px1.x + 9, px1.y);
            ctx.lineTo(px1.x + 4, px1.y);
            ctx.lineTo(px1.x + 4, px1.y + 12);
            ctx.lineTo(px1.x - 4, px1.y + 12);
            ctx.lineTo(px1.x - 4, px1.y);
            ctx.lineTo(px1.x - 9, px1.y);
          } else {
            ctx.moveTo(px1.x, px1.y + 12);
            ctx.lineTo(px1.x + 9, px1.y);
            ctx.lineTo(px1.x + 4, px1.y);
            ctx.lineTo(px1.x + 4, px1.y - 12);
            ctx.lineTo(px1.x - 4, px1.y - 12);
            ctx.lineTo(px1.x - 4, px1.y);
            ctx.lineTo(px1.x - 9, px1.y);
          }
          ctx.closePath();
          ctx.fillStyle = col;
          ctx.fill();
          ctx.strokeStyle = isSel ? "#ffffff" : col;
          ctx.lineWidth = isSel ? 2 : 1;
          ctx.stroke();
          ctx.restore();
          continue;
        }

        // 4. SINGLE-POINT ANNOTATIONS: TEXT / NOTE / COMMENT / PRICE LABEL / FLAG MARK
        if (
          d.tool === "text" ||
          d.tool === "note" ||
          d.tool === "comment" ||
          d.tool === "price_label" ||
          d.tool === "flag_mark"
        ) {
          const label = d.tool === "price_label" ? `₹${d.p1.price.toFixed(2)}` : d.text || "Note";
          const boxW = Math.max(58, label.length * 7.2 + 20);
          if (d.tool === "flag_mark") {
            ctx.strokeStyle = d.color;
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.moveTo(px1.x, px1.y - 24);
            ctx.lineTo(px1.x, px1.y + 4);
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(px1.x, px1.y - 24);
            ctx.lineTo(px1.x + Math.max(36, boxW - 22), px1.y - 17);
            ctx.lineTo(px1.x, px1.y - 10);
            ctx.closePath();
            ctx.fillStyle = d.color;
            ctx.fill();
            ctx.strokeStyle = isSel ? "#ffffff" : d.color;
            ctx.lineWidth = isSel ? 1.8 : 1;
            ctx.stroke();
            ctx.restore();
            continue;
          }

          drawRoundRectPath(ctx, px1.x - 4, px1.y - 14, boxW, 24, d.tool === "comment" ? 12 : 5);
          ctx.fillStyle = d.tool === "price_label" ? d.color : "rgba(15,23,42,0.9)";
          ctx.fill();
          ctx.strokeStyle = isSel ? "#ffffff" : d.color;
          ctx.lineWidth = isSel ? 2 : 1.3;
          ctx.stroke();

          ctx.fillStyle = "#ffffff";
          ctx.font = "700 11.5px Inter, system-ui, sans-serif";
          ctx.fillText(label, px1.x + 6, px1.y + 2);
          ctx.restore();
          continue;
        }

        // 5. FREEHAND & MULTI-POINT: BRUSH / HIGHLIGHTER / PATH / POLYLINE
        if (FREEHAND_OR_MULTI.has(d.tool) && Array.isArray(d.points)) {
          const pts = d.points.map((pt) => toPixel(pt)).filter(Boolean) as { x: number; y: number }[];
          if (pts.length >= 2) {
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) {
              ctx.lineTo(pts[i].x, pts[i].y);
            }
            if (d.tool === "polyline" && !isPreview) {
              ctx.closePath();
              ctx.fillStyle = colorWithAlpha(d.color, 0.11);
              ctx.fill();
            }
            ctx.strokeStyle = d.color;
            ctx.lineWidth = lw;
            ctx.lineCap = "round";
            ctx.lineJoin = "round";
            ctx.setLineDash(dash);
            ctx.stroke();
            if (d.tool === "path") {
              const prev = pts[pts.length - 2];
              const last = pts[pts.length - 1];
              drawArrowHead(ctx, prev.x, prev.y, last.x, last.y, d.color, Math.max(8, lw * 3));
            }
          }
          ctx.restore();
          continue;
        }

        if (!px2) {
          ctx.restore();
          continue;
        }

        // 6. LINES: TRENDLINE / RAY / EXTENDED / ARROW LINE / INFO LINE / TREND ANGLE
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

          ctx.strokeStyle = d.color;
          ctx.lineWidth = isSel ? lw + 0.8 : lw;
          ctx.setLineDash(dash);
          ctx.beginPath();
          ctx.moveTo(ex1, ey1);
          ctx.lineTo(ex2, ey2);
          ctx.stroke();

          if (d.tool === "arrow_line") {
            drawArrowHead(ctx, ex1, ey1, ex2, ey2, d.color, Math.max(9, lw * 3.2));
          }

          if (d.tool === "trend_angle") {
            const angleDeg = -Math.round((Math.atan2(px2.y - px1.y, px2.x - px1.x) * 180) / Math.PI);
            ctx.save();
            ctx.strokeStyle = d.color;
            ctx.lineWidth = 1;
            ctx.globalAlpha = op * 0.7;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(px1.x, px1.y);
            ctx.lineTo(px1.x + Math.max(48, Math.abs(px2.x - px1.x)), px1.y);
            ctx.stroke();
            ctx.restore();

            ctx.fillStyle = d.color;
            ctx.font = "700 10.5px Inter, system-ui, sans-serif";
            ctx.fillText(`${angleDeg}°`, px1.x + 28, px1.y - 6);
          }

          if (d.tool === "info_line" && d.p2) {
            const dp = d.p2.price - d.p1.price;
            const pct = d.p1.price > 0 ? (dp / d.p1.price) * 100 : 0;
            const l1 = resolvePointLogical(d.p1, state.candles);
            const l2 = resolvePointLogical(d.p2, state.candles);
            const bars = Math.abs(Math.round(l2 - l1));
            const angleDeg = -Math.round((Math.atan2(px2.y - px1.y, px2.x - px1.x) * 180) / Math.PI);
            const midX = (px1.x + px2.x) / 2;
            const midY = (px1.y + px2.y) / 2;
            ctx.setLineDash([]);
            drawRoundRectPath(ctx, midX - 78, midY - 26, 156, 20, 4);
            ctx.fillStyle = d.color;
            ctx.fill();
            ctx.fillStyle = "#ffffff";
            ctx.font = "700 10px Inter, system-ui, sans-serif";
            ctx.textAlign = "center";
            ctx.fillText(
              `${dp >= 0 ? "+" : ""}${dp.toFixed(1)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%) · ${bars}b · ${angleDeg}°`,
              midX,
              midY - 12.5
            );
            ctx.textAlign = "left";
          }

          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 7. LINEAR REGRESSION CHANNEL
        if (d.tool === "regression_trend" && d.p2) {
          const l1 = resolvePointLogical(d.p1, state.candles);
          const l2 = resolvePointLogical(d.p2, state.candles);
          const reg = calcRegressionChannel(state.candles, l1, l2);
          const r1 = reg ? toPixel({ logical: reg.start, price: reg.yStart }) : px1;
          const r2 = reg ? toPixel({ logical: reg.end, price: reg.yEnd }) : px2;
          const u1 = reg ? toPixel({ logical: reg.start, price: reg.yStart + reg.band }) : null;
          const u2 = reg ? toPixel({ logical: reg.end, price: reg.yEnd + reg.band }) : null;
          const l1p = reg ? toPixel({ logical: reg.start, price: reg.yStart - reg.band }) : null;
          const l2p = reg ? toPixel({ logical: reg.end, price: reg.yEnd - reg.band }) : null;
          if (r1 && r2 && u1 && u2 && l1p && l2p) {
            ctx.beginPath();
            ctx.moveTo(u1.x, u1.y);
            ctx.lineTo(u2.x, u2.y);
            ctx.lineTo(l2p.x, l2p.y);
            ctx.lineTo(l1p.x, l1p.y);
            ctx.closePath();
            ctx.fillStyle = colorWithAlpha(d.color, 0.125);
            ctx.fill();
            ctx.strokeStyle = d.color;
            ctx.lineWidth = 1.2;
            ctx.setLineDash([]);
            ctx.stroke();

            ctx.setLineDash([4, 3]);
            ctx.lineWidth = lw;
            ctx.beginPath();
            ctx.moveTo(r1.x, r1.y);
            ctx.lineTo(r2.x, r2.y);
            ctx.stroke();
          }
          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 8. CHANNELS: PARALLEL / FLAT / FIB CHANNEL
        if (d.tool === "channel" || d.tool === "flat_channel" || d.tool === "fib_channel") {
          const p3Fallback = px3 || { x: px2.x, y: px2.y - 45 };
          const offsetX = d.tool === "flat_channel" ? 0 : p3Fallback.x - px2.x;
          const offsetY = p3Fallback.y - px2.y;
          const q1x = px1.x + offsetX;
          const q1y = d.tool === "flat_channel" ? p3Fallback.y : px1.y + offsetY;
          const q2x = px2.x + offsetX;
          const q2y = d.tool === "flat_channel" ? p3Fallback.y : px2.y + offsetY;
          const ratios = d.tool === "fib_channel" ? [0, 0.382, 0.5, 0.618, 1] : [0, 0.5, 1];

          ctx.beginPath();
          ctx.moveTo(px1.x, px1.y);
          ctx.lineTo(px2.x, px2.y);
          ctx.lineTo(q2x, q2y);
          ctx.lineTo(q1x, q1y);
          ctx.closePath();
          ctx.fillStyle = colorWithAlpha(d.color, 0.12);
          ctx.fill();

          for (const r of ratios) {
            const ax = px1.x + (q1x - px1.x) * r;
            const ay = px1.y + (q1y - px1.y) * r;
            const bx = px2.x + (q2x - px2.x) * r;
            const by = px2.y + (q2y - px2.y) * r;
            ctx.strokeStyle = d.color;
            ctx.lineWidth = r === 0 || r === 1 ? lw : 1;
            ctx.setLineDash(r === 0 || r === 1 ? dash : [4, 4]);
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(bx, by);
            ctx.stroke();
          }

          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
            if (d.p3) drawHandleDot(ctx, q2x, q2y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 9. ANDREWS PITCHFORK
        if (d.tool === "pitchfork") {
          const p3 = px3 || { x: px2.x + 20, y: px2.y + 50 };
          const midX = (px2.x + p3.x) / 2;
          const midY = (px2.y + p3.y) / 2;
          const dx = midX - px1.x;
          const dy = midY - px1.y;
          const med = extendLineToBounds(px1.x, px1.y, midX, midY, containerW, containerH, "ray");
          const top = extendLineToBounds(px2.x, px2.y, px2.x + dx, px2.y + dy, containerW, containerH, "ray");
          const bot = extendLineToBounds(p3.x, p3.y, p3.x + dx, p3.y + dy, containerW, containerH, "ray");

          ctx.strokeStyle = d.color;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(px2.x, px2.y);
          ctx.lineTo(p3.x, p3.y);
          ctx.stroke();

          [med, top, bot].forEach((ln, idx) => {
            ctx.strokeStyle = d.color;
            ctx.lineWidth = lw;
            ctx.setLineDash(idx === 0 ? dash : [4, 3]);
            ctx.beginPath();
            ctx.moveTo(ln.ex1, ln.ey1);
            ctx.lineTo(ln.ex2, ln.ey2);
            ctx.stroke();
          });

          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
            if (d.p3) drawHandleDot(ctx, p3.x, p3.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 10. FIB TIME ZONE
        if (d.tool === "fib_time" && d.p2) {
          const l1 = resolvePointLogical(d.p1, state.candles);
          const l2 = resolvePointLogical(d.p2, state.candles);
          const dLog = Math.max(1, Math.round(Math.abs(l2 - l1)));
          const mults = [0, 1, 2, 3, 5, 8, 13, 21];
          ctx.strokeStyle = d.color;
          ctx.lineWidth = 1.2;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(px1.x, px1.y);
          ctx.lineTo(px2.x, px2.y);
          ctx.stroke();

          ctx.font = "700 10px Inter, system-ui, sans-serif";
          ctx.fillStyle = d.color;
          for (const m of mults) {
            const ptM = toPixel({ logical: l1 + m * dLog, price: d.p1.price });
            if (!ptM) continue;
            ctx.lineWidth = lw;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(ptM.x, 0);
            ctx.lineTo(ptM.x, containerH);
            ctx.stroke();
            ctx.fillText(String(m), ptM.x + 3, 24);
          }

          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 11. FIB FAN & GANN FAN
        if (d.tool === "fib_fan" || d.tool === "gann_fan") {
          const ratios = d.tool === "fib_fan" ? [0.236, 0.382, 0.5, 0.618, 0.786, 1] : [0.25, 0.5, 1, 2, 4];
          for (const r of ratios) {
            const tx = px2.x;
            const ty = px1.y + (px2.y - px1.y) * r;
            const ray = extendLineToBounds(px1.x, px1.y, tx, ty, containerW, containerH, "ray");
            ctx.strokeStyle = d.color;
            ctx.lineWidth = r === 1 ? lw : 1.1;
            ctx.setLineDash(r === 1 ? dash : [3, 3]);
            ctx.beginPath();
            ctx.moveTo(ray.ex1, ray.ey1);
            ctx.lineTo(ray.ex2, ray.ey2);
            ctx.stroke();
          }
          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 12. FIB CIRCLES
        if (d.tool === "fib_circle") {
          const baseR = Math.max(12, Math.hypot(px2.x - px1.x, px2.y - px1.y));
          for (const r of [0.382, 0.5, 0.618, 1, 1.618]) {
            ctx.strokeStyle = d.color;
            ctx.lineWidth = r === 1 ? lw : 1;
            ctx.setLineDash(r === 1 ? dash : [3, 3]);
            ctx.beginPath();
            ctx.arc(px1.x, px1.y, baseR * r, 0, Math.PI * 2);
            ctx.stroke();
          }
          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 13. GANN BOX
        if (d.tool === "gann_box") {
          const rx = Math.min(px1.x, px2.x);
          const ry = Math.min(px1.y, px2.y);
          const rw = Math.max(10, Math.abs(px2.x - px1.x));
          const rh = Math.max(10, Math.abs(px2.y - px1.y));
          ctx.fillStyle = colorWithAlpha(d.color, 0.07);
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeStyle = d.color;
          ctx.lineWidth = lw;
          ctx.setLineDash([]);
          ctx.strokeRect(rx, ry, rw, rh);

          ctx.lineWidth = 0.9;
          ctx.setLineDash([3, 3]);
          for (const f of [0.25, 0.5, 0.75]) {
            ctx.beginPath();
            ctx.moveTo(rx + rw * f, ry);
            ctx.lineTo(rx + rw * f, ry + rh);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(rx, ry + rh * f);
            ctx.lineTo(rx + rw, ry + rh * f);
            ctx.stroke();
          }
          ctx.setLineDash([]);
          ctx.lineWidth = 1.1;
          ctx.beginPath();
          ctx.moveTo(rx, ry + rh);
          ctx.lineTo(rx + rw, ry);
          ctx.moveTo(rx, ry);
          ctx.lineTo(rx + rw, ry + rh);
          ctx.stroke();

          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 14. SHAPES: RECTANGLE
        if (d.tool === "rect") {
          const rx = Math.min(px1.x, px2.x);
          const ry = Math.min(px1.y, px2.y);
          const rw = Math.max(6, Math.abs(px2.x - px1.x));
          const rh = Math.max(6, Math.abs(px2.y - px1.y));
          ctx.fillStyle = colorWithAlpha(d.color, 0.125);
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeStyle = d.color;
          ctx.lineWidth = isSel ? lw + 1 : lw;
          ctx.setLineDash(dash);
          ctx.strokeRect(rx, ry, rw, rh);
          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 15. ROTATED RECTANGLE
        if (d.tool === "rotated_rect") {
          const p3 = px3 || { x: px2.x, y: px2.y - 40 };
          const dx = p3.x - px2.x;
          const dy = p3.y - px2.y;
          ctx.beginPath();
          ctx.moveTo(px1.x, px1.y);
          ctx.lineTo(px2.x, px2.y);
          ctx.lineTo(px2.x + dx, px2.y + dy);
          ctx.lineTo(px1.x + dx, px1.y + dy);
          ctx.closePath();
          ctx.fillStyle = colorWithAlpha(d.color, 0.125);
          ctx.fill();
          ctx.strokeStyle = d.color;
          ctx.lineWidth = lw;
          ctx.setLineDash(dash);
          ctx.stroke();
          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
            if (d.p3) drawHandleDot(ctx, p3.x, p3.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 16. CIRCLE
        if (d.tool === "circle") {
          const r = Math.max(8, Math.hypot(px2.x - px1.x, px2.y - px1.y));
          ctx.beginPath();
          ctx.arc(px1.x, px1.y, r, 0, Math.PI * 2);
          ctx.fillStyle = colorWithAlpha(d.color, 0.12);
          ctx.fill();
          ctx.strokeStyle = d.color;
          ctx.lineWidth = isSel ? lw + 1 : lw;
          ctx.setLineDash(dash);
          ctx.stroke();
          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 17. ELLIPSE
        if (d.tool === "ellipse") {
          const cx = (px1.x + px2.x) / 2;
          const cy = (px1.y + px2.y) / 2;
          const rx = Math.max(8, Math.abs(px2.x - px1.x) / 2);
          const ry = Math.max(8, Math.abs(px2.y - px1.y) / 2);
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
          ctx.fillStyle = colorWithAlpha(d.color, 0.12);
          ctx.fill();
          ctx.strokeStyle = d.color;
          ctx.lineWidth = isSel ? lw + 1 : lw;
          ctx.setLineDash(dash);
          ctx.stroke();
          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 18. TRIANGLE
        if (d.tool === "triangle") {
          const p3 = px3 || { x: (px1.x + px2.x) / 2, y: px1.y - 60 };
          ctx.beginPath();
          ctx.moveTo(px1.x, px1.y);
          ctx.lineTo(px2.x, px2.y);
          ctx.lineTo(p3.x, p3.y);
          ctx.closePath();
          ctx.fillStyle = colorWithAlpha(d.color, 0.125);
          ctx.fill();
          ctx.strokeStyle = d.color;
          ctx.lineWidth = isSel ? lw + 1 : lw;
          ctx.setLineDash(dash);
          ctx.stroke();
          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
            if (d.p3) drawHandleDot(ctx, p3.x, p3.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 19. ARC
        if (d.tool === "arc") {
          const p3 = px3 || { x: (px1.x + px2.x) / 2, y: Math.min(px1.y, px2.y) - 50 };
          ctx.beginPath();
          ctx.moveTo(px1.x, px1.y);
          ctx.quadraticCurveTo(p3.x, p3.y, px2.x, px2.y);
          ctx.fillStyle = colorWithAlpha(d.color, 0.085);
          ctx.fill();
          ctx.strokeStyle = d.color;
          ctx.lineWidth = lw;
          ctx.setLineDash(dash);
          ctx.stroke();
          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
            if (d.p3) drawHandleDot(ctx, p3.x, p3.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 20. CALLOUT / PRICE NOTE
        if (d.tool === "callout" || d.tool === "price_note") {
          const label = d.text || (d.tool === "price_note" ? `₹${d.p1.price.toFixed(2)}` : "Callout");
          const boxW = Math.max(76, label.length * 7.2 + 20);
          ctx.strokeStyle = d.color;
          ctx.lineWidth = lw;
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(px1.x, px1.y);
          ctx.lineTo(px2.x, px2.y);
          ctx.stroke();

          drawRoundRectPath(ctx, px2.x - boxW / 2, px2.y - 16, boxW, 28, 6);
          ctx.fillStyle = "rgba(15,23,42,0.92)";
          ctx.fill();
          ctx.strokeStyle = d.color;
          ctx.lineWidth = isSel ? 2 : 1.4;
          ctx.stroke();

          ctx.fillStyle = "#ffffff";
          ctx.font = "700 11px Inter, system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(label, px2.x, px2.y + 2);
          ctx.textAlign = "left";

          ctx.beginPath();
          ctx.arc(px1.x, px1.y, 3.5, 0, Math.PI * 2);
          ctx.fillStyle = d.color;
          ctx.fill();

          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 21. MEASURERS: PRICE RANGE / DATE RANGE / COMBINED
        if ((d.tool === "measure" || d.tool === "price_range" || d.tool === "date_range") && d.p2) {
          const rx = Math.min(px1.x, px2.x);
          const ry = Math.min(px1.y, px2.y);
          const rw = Math.max(4, Math.abs(px2.x - px1.x));
          const rh = Math.max(4, Math.abs(px2.y - px1.y));
          const dp = d.p2.price - d.p1.price;
          const pct = d.p1.price > 0 ? (dp / d.p1.price) * 100 : 0;
          const bars = Math.abs(Math.round(resolvePointLogical(d.p2, state.candles) - resolvePointLogical(d.p1, state.candles)));
          const up = d.tool === "date_range" ? true : dp >= 0;
          const boxCol = d.tool === "date_range" ? "#2962ff" : up ? "#089981" : "#f23645";
          const fillCol =
            d.tool === "date_range"
              ? "rgba(41,98,255,0.14)"
              : up
              ? "rgba(8,153,129,0.16)"
              : "rgba(242,54,69,0.16)";
          const badgeText =
            d.tool === "date_range"
              ? `${bars} bars`
              : d.tool === "price_range"
              ? `${dp >= 0 ? "+" : ""}${dp.toFixed(2)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%)`
              : `${dp >= 0 ? "+" : ""}${dp.toFixed(2)} (${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%) · ${bars}b`;

          ctx.fillStyle = fillCol;
          ctx.fillRect(rx, ry, rw, rh);
          ctx.strokeStyle = boxCol;
          ctx.lineWidth = isSel ? 2 : 1.3;
          ctx.setLineDash([]);
          ctx.strokeRect(rx, ry, rw, rh);

          ctx.lineWidth = 1.5;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.moveTo(px1.x, px1.y);
          ctx.lineTo(px2.x, px2.y);
          ctx.stroke();

          ctx.setLineDash([]);
          drawRoundRectPath(ctx, rx + rw / 2 - 78, ry + rh + 6, 156, 22, 4);
          ctx.fillStyle = boxCol;
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "700 11px Inter, system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(badgeText, rx + rw / 2, ry + rh + 21);
          ctx.textAlign = "left";

          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, boxCol);
            drawHandleDot(ctx, px2.x, px2.y, boxCol);
          }
          ctx.restore();
          continue;
        }

        // 22. FIBONACCI RETRACEMENT & EXTENSION
        if ((d.tool === "fib" || d.tool === "fib_extension") && d.p2) {
          const anchorY = d.tool === "fib_extension" && px3 ? px3.y : px1.y;
          const anchorPrice = d.tool === "fib_extension" && d.p3 ? d.p3.price : d.p1.price;
          const leftX = Math.min(px1.x, px2.x, px3?.x ?? px1.x);
          const rightX = Math.max(Math.max(px1.x, px2.x, px3?.x ?? px2.x), leftX + 160);
          const dy = px2.y - px1.y;
          const dp = d.p2.price - d.p1.price;
          const levels = d.fibLevels && d.fibLevels.length > 0 ? d.fibLevels : DEFAULT_FIB_LEVELS;

          ctx.strokeStyle = d.color;
          ctx.lineWidth = 1.4;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(px1.x, px1.y);
          ctx.lineTo(px2.x, px2.y);
          ctx.stroke();

          if (d.tool === "fib_extension" && px3) {
            ctx.beginPath();
            ctx.moveTo(px2.x, px2.y);
            ctx.lineTo(px3.x, px3.y);
            ctx.stroke();
          }

          ctx.font = "700 10px Inter, system-ui, sans-serif";
          for (const lvl of levels) {
            const ly = anchorY + dy * lvl;
            const lp = (anchorPrice + dp * lvl).toFixed(2);
            const strokeCol = lvl === 0.5 || lvl === 0.618 ? "#f59e0b" : d.color;
            ctx.strokeStyle = strokeCol;
            ctx.lineWidth = lvl === 0.618 ? lw + 0.6 : lw;
            ctx.setLineDash(lvl === 0 || lvl === 1 ? [] : [3, 3]);
            ctx.beginPath();
            ctx.moveTo(leftX, ly);
            ctx.lineTo(rightX, ly);
            ctx.stroke();

            ctx.fillStyle = strokeCol;
            ctx.fillText(`${lvl} (₹${lp})`, leftX + 4, ly - 3);
          }

          if (isSel && !locked) {
            drawHandleDot(ctx, px1.x, px1.y, d.color);
            drawHandleDot(ctx, px2.x, px2.y, d.color);
            if (d.p3 && px3) drawHandleDot(ctx, px3.x, px3.y, d.color);
          }
          ctx.restore();
          continue;
        }

        // 23. LONG / SHORT POSITION R:R TOOL
        if ((d.tool === "long_pos" || d.tool === "short_pos") && px3 && d.p2 && d.p3) {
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

          ctx.setLineDash([]);
          ctx.fillStyle = "rgba(8,153,129,0.22)";
          ctx.fillRect(boxLeft, Math.min(entryY, targetY), w, Math.max(2, Math.abs(targetY - entryY)));
          ctx.strokeStyle = "#089981";
          ctx.lineWidth = isSel ? 1.5 : 1;
          ctx.strokeRect(boxLeft, Math.min(entryY, targetY), w, Math.max(2, Math.abs(targetY - entryY)));

          ctx.fillStyle = "rgba(242,54,69,0.22)";
          ctx.fillRect(boxLeft, Math.min(entryY, stopY), w, Math.max(2, Math.abs(stopY - entryY)));
          ctx.strokeStyle = "#f23645";
          ctx.lineWidth = isSel ? 1.5 : 1;
          ctx.strokeRect(boxLeft, Math.min(entryY, stopY), w, Math.max(2, Math.abs(stopY - entryY)));

          ctx.strokeStyle = "#94a3b8";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(boxLeft, entryY);
          ctx.lineTo(boxLeft + w, entryY);
          ctx.stroke();

          drawRoundRectPath(ctx, boxLeft + 6, entryY - 10, Math.min(w - 12, 165), 20, 4);
          ctx.fillStyle = "rgba(15,23,42,0.9)";
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.font = "700 10px Inter, system-ui, sans-serif";
          ctx.fillText(`${isLong ? "LONG" : "SHORT"} R:R 1:${rr}`, boxLeft + 12, entryY + 3.5);

          ctx.fillStyle = "#10b981";
          ctx.fillText(
            `TP ₹${targetP.toFixed(1)} (${tpPct >= 0 ? "+" : ""}${tpPct.toFixed(1)}%)`,
            boxLeft + 8,
            isLong ? Math.min(entryY, targetY) + 13 : Math.max(entryY, targetY) - 4
          );

          ctx.fillStyle = "#f43f5e";
          ctx.fillText(
            `SL ₹${stopP.toFixed(1)} (-${Math.abs(slPct).toFixed(1)}%)`,
            boxLeft + 8,
            isLong ? Math.max(entryY, stopY) - 4 : Math.min(entryY, stopY) + 13
          );

          if (isSel && !locked) {
            drawHandleDot(ctx, boxLeft, entryY, "#94a3b8");
            drawHandleDot(ctx, boxLeft + w, targetY, "#089981");
            drawHandleDot(ctx, boxLeft + w, stopY, "#f23645");
          }
          ctx.restore();
          continue;
        }

        ctx.restore();
      }

      ctx.restore();
    });
  }
}

class ChartDrawingPaneView implements IPrimitivePaneView {
  private readonly _renderer: ChartDrawingPaneRenderer;

  constructor(primitive: ChartDrawingPrimitive) {
    this._renderer = new ChartDrawingPaneRenderer(primitive);
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer | null {
    return this._renderer;
  }
}

export class ChartDrawingPrimitive implements ISeriesPrimitive<Time> {
  chart: IChartApiBase<Time> | null = null;
  series: ISeriesApi<SeriesType, Time> | null = null;
  state: DrawingPrimitiveState = {
    items: [],
    candles: [],
    selectedId: null,
    hideDrawings: false,
    lockAllDrawings: false,
  };

  private _requestUpdate?: () => void;
  private _onViewportSync?: () => void;
  private readonly _paneViews: readonly IPrimitivePaneView[];

  constructor() {
    this._paneViews = [new ChartDrawingPaneView(this)];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.chart = param.chart;
    this.series = param.series;
    this._requestUpdate = param.requestUpdate;
    this._requestUpdate?.();
  }

  detached(): void {
    this.chart = null;
    this.series = null;
    this._requestUpdate = undefined;
  }

  setState(next: DrawingPrimitiveState): void {
    this.state = next;
    this._requestUpdate?.();
  }

  setOnViewportSync(cb?: () => void): void {
    this._onViewportSync = cb;
  }

  updateAllViews(): void {
    this._onViewportSync?.();
  }

  paneViews(): readonly IPrimitivePaneView[] {
    return this._paneViews;
  }
}
