import type {
  IPrimitivePaneRenderer,
  IPrimitivePaneView,
  ISeriesApi,
  ISeriesPrimitive,
  PrimitivePaneViewZOrder,
  SeriesAttachedParameter,
  SeriesType,
  Time,
} from "lightweight-charts";
import type { CanvasRenderingTarget2D } from "fancy-canvas";

export interface LivePriceBadgeState {
  price: number | null;
  isBullish: boolean;
  countdown: string;
  visible: boolean;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function formatAxisPrice(price: number): string {
  const abs = Math.abs(price);
  const digits = abs >= 1000 ? 2 : abs >= 1 ? 2 : 4;
  return price.toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

class LivePriceAxisRenderer implements IPrimitivePaneRenderer {
  private readonly _prim: LivePriceCountdownPrimitive;

  constructor(prim: LivePriceCountdownPrimitive) {
    this._prim = prim;
  }

  draw(target: CanvasRenderingTarget2D): void {
    const series = this._prim.series;
    const state = this._prim.state;
    if (!series || !state.visible || state.price === null || !Number.isFinite(state.price)) return;

    const rawY = series.priceToCoordinate(state.price);
    if (rawY === null || !Number.isFinite(rawY)) return;
    const y = Number(rawY);

    target.useMediaCoordinateSpace(({ context: ctx, mediaSize }) => {
      const axisW = mediaSize.width;
      const axisH = mediaSize.height;
      if (axisW <= 12 || axisH <= 12) return;

      const priceStr = formatAxisPrice(state.price!);
      const cdStr = (state.countdown || "").trim();
      const hasCountdown = cdStr.length > 0;
      const bgCol = state.isBullish ? "#089981" : "#f23645";

      const boxH = hasCountdown ? 36 : 21;
      const boxW = Math.max(40, axisW - 3);
      const boxX = 1.5;
      const clampedY = Math.max(boxH / 2 + 2, Math.min(axisH - boxH / 2 - 2, y));
      const boxY = Math.round(clampedY - boxH / 2);

      ctx.save();
      // Background rounded badge matching TradingView right price scale pill
      drawRoundedRect(ctx, boxX, boxY, boxW, boxH, 4);
      ctx.fillStyle = bgCol;
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const padLeft = 6;

      if (hasCountdown) {
        ctx.font = '700 11.5px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(priceStr, boxX + padLeft, boxY + 11.5, boxW - padLeft * 2);

        ctx.font = '600 10.5px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = "rgba(255,255,255,0.92)";
        ctx.fillText(cdStr, boxX + padLeft, boxY + 26.5, boxW - padLeft * 2);
      } else {
        ctx.font = '700 11px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(priceStr, boxX + padLeft, boxY + boxH / 2 + 0.5, boxW - padLeft * 2);
      }

      ctx.restore();
    });
  }
}

class LivePriceAxisPaneView implements IPrimitivePaneView {
  private readonly _renderer: LivePriceAxisRenderer;

  constructor(prim: LivePriceCountdownPrimitive) {
    this._renderer = new LivePriceAxisRenderer(prim);
  }

  zOrder(): PrimitivePaneViewZOrder {
    return "top";
  }

  renderer(): IPrimitivePaneRenderer | null {
    return this._renderer;
  }
}

export class LivePriceCountdownPrimitive implements ISeriesPrimitive<Time> {
  series: ISeriesApi<SeriesType, Time> | null = null;
  state: LivePriceBadgeState = {
    price: null,
    isBullish: true,
    countdown: "",
    visible: false,
  };

  private _requestUpdate?: () => void;
  private readonly _axisViews: readonly IPrimitivePaneView[];

  constructor() {
    this._axisViews = [new LivePriceAxisPaneView(this)];
  }

  attached(param: SeriesAttachedParameter<Time>): void {
    this.series = param.series;
    this._requestUpdate = param.requestUpdate;
    this._requestUpdate?.();
  }

  detached(): void {
    this.series = null;
    this._requestUpdate = undefined;
  }

  setState(next: LivePriceBadgeState): void {
    this.state = next;
    this._requestUpdate?.();
  }

  priceAxisPaneViews(): readonly IPrimitivePaneView[] {
    return this._axisViews;
  }
}
