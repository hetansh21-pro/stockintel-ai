"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  GripVertical,
  Minus,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { formatINR } from "@/lib/api";
import { formatUSD, inrToUsd, usdToInr } from "@/lib/fxRate";

export interface ChartPendingOrder {
  id: number;
  symbol: string;
  side: "BUY" | "SELL";
  order_type: "LIMIT" | "SL";
  quantity: number;
  order_price: number;
  stop_loss?: number | null;
  target?: number | null;
  status: string;
}

export interface ChartOpenTrade {
  id: string;
  symbol: string;
  side: "LONG" | "SHORT";
  qty: number;
  entryPrice: number;
  sl?: number;
  tp?: number;
  entryDate?: string;
}

interface OrderPreviewDraft {
  side: "BUY" | "SELL";
  orderType: "MARKET" | "LIMIT" | "SL";
  price: number;
  qty: number;
  sl: string;
  tp: string;
}

interface DragModifyState {
  kind: "SL" | "TP" | "ORDER";
  orderId?: number;
  originalPrice: number;
  currentPrice: number;
}

interface Props {
  chartRef: React.MutableRefObject<any>;
  seriesRef: React.MutableRefObject<any>;
  containerRef: React.MutableRefObject<HTMLDivElement | null>;
  symbol: string;
  currentPrice: number | null;
  availableBalance: number;
  accountName?: string | null;
  activeOpenTrade: ChartOpenTrade | null;
  pendingOrders: ChartPendingOrder[];
  defaultQty: number;
  showOverlays: boolean;
  onToggleOverlays: () => void;
  replayActive: boolean;
  isDark: boolean;
  isUsdMarket?: boolean;
  usdInrRate?: number;
  onPlaceOrder: (payload: {
    side: "BUY" | "SELL";
    orderType: "MARKET" | "LIMIT" | "SL";
    qty: number;
    price: number;
    sl?: number;
    tp?: number;
  }) => void;
  onPartialClose: (tradeId: string, closeQty: number, exitPrice: number) => void;
  onUpdateSlTp: (tradeId: string, sl?: number, tp?: number) => void;
  onModifyPendingOrder: (orderId: number, newPrice: number) => void;
  onCancelPendingOrder: (orderId: number) => void;
  onAddHorizontalLine: (price: number) => void;
}

function estimateCharges(orderVal: number, side: "BUY" | "SELL"): number {
  const val = Math.max(0, orderVal);
  const brokerage = Math.min(20, val * 0.0003);
  const stt = side === "SELL" ? val * 0.00025 : 0;
  const ex = val * 0.0000325;
  const sebi = val * 0.000001;
  const stamp = side === "BUY" ? val * 0.00003 : 0;
  const gst = 0.18 * (brokerage + ex + sebi);
  return +(brokerage + stt + ex + sebi + stamp + gst).toFixed(2);
}

export function DirectChartTradingOverlay({
  chartRef,
  seriesRef,
  containerRef,
  symbol,
  currentPrice,
  availableBalance,
  accountName,
  activeOpenTrade,
  pendingOrders,
  defaultQty,
  showOverlays,
  onToggleOverlays,
  replayActive,
  isDark,
  isUsdMarket = false,
  usdInrRate = 85,
  onPlaceOrder,
  onPartialClose,
  onUpdateSlTp,
  onModifyPendingOrder,
  onCancelPendingOrder,
  onAddHorizontalLine,
}: Props) {
  const [quickQty, setQuickQty] = useState<string>(String(Math.max(1, defaultQty || 10)));
  const [toolbarCollapsed, setToolbarCollapsed] = useState(false);

  // Draggable floating quick trade bar position (saved to localStorage)
  const [barPos, setBarPos] = useState<{ x: number; y: number } | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const raw = localStorage.getItem("stockintel_direct_trade_bar_pos");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.x === "number" && typeof parsed?.y === "number") {
          return parsed;
        }
      }
    } catch {}
    return null;
  });
  const barRef = useRef<HTMLDivElement | null>(null);

  const startBarDrag = (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const el = barRef.current;
    const container = containerRef.current;
    if (!el || !container) return;
    const barRect = el.getBoundingClientRect();
    const contRect = container.getBoundingClientRect();
    const offsetX = e.clientX - barRect.left;
    const offsetY = e.clientY - barRect.top;

    const onMove = (ev: PointerEvent) => {
      const maxX = Math.max(8, contRect.width - barRect.width - 8);
      const maxY = Math.max(8, contRect.height - barRect.height - 8);
      const nextX = Math.min(Math.max(8, ev.clientX - contRect.left - offsetX), maxX);
      const nextY = Math.min(Math.max(8, ev.clientY - contRect.top - offsetY), maxY);
      setBarPos({ x: Math.round(nextX), y: Math.round(nextY) });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setBarPos((curr) => {
        if (curr) {
          try {
            localStorage.setItem("stockintel_direct_trade_bar_pos", JSON.stringify(curr));
          } catch {}
        }
        return curr;
      });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // Direct DOM refs for zero-jiggle, zero-rerender GPU transform updates (same technique as drawing overlays)
  const entryLineRef = useRef<HTMLDivElement | null>(null);
  const slLineRef = useRef<HTMLDivElement | null>(null);
  const tpLineRef = useRef<HTMLDivElement | null>(null);
  const orderLineRefs = useRef<Record<number, HTMLDivElement | null>>({});

  // Order confirmation preview modal / bottom sheet
  const [orderDraft, setOrderDraft] = useState<OrderPreviewDraft | null>(null);

  // Position management popover (with partial close)
  const [posMenuOpen, setPosMenuOpen] = useState(false);
  const [closeQtyInput, setCloseQtyInput] = useState<string>("");

  // Draggable SL / TP / Pending Order state
  const [dragState, setDragState] = useState<DragModifyState | null>(null);
  const dragActiveRef = useRef<DragModifyState | null>(null);
  const dragConfirmedRef = useRef<DragModifyState | null>(null);
  const [pendingConfirmDrag, setPendingConfirmDrag] = useState<DragModifyState | null>(null);
  const [dragError, setDragError] = useState<string>("");

  // Right-click / long-press chart context menu
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; price: number } | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStartPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setPosMenuOpen(false);
    setPendingConfirmDrag(null);
    setDragError("");
  }, [symbol]);

  const syncLinePositions = useCallback(() => {
    const s = seriesRef.current;
    const container = containerRef.current;
    if (!s || !container) return;
    const maxH = container.clientHeight || 2000;
    const apply = (el: HTMLDivElement | null | undefined, price: number | null | undefined, halfH: number) => {
      if (!el) return;
      if (price === undefined || price === null || !Number.isFinite(price)) {
        el.style.visibility = "hidden";
        return;
      }
      const y = s.priceToCoordinate(price);
      if (typeof y !== "number" || !Number.isFinite(y) || y < -halfH || y > maxH + halfH) {
        el.style.visibility = "hidden";
        return;
      }
      el.style.transform = `translate3d(0, ${(y - halfH).toFixed(2)}px, 0)`;
      el.style.visibility = "visible";
    };

    const drag = dragActiveRef.current || pendingConfirmDrag;
    const slPrice =
      drag && drag.kind === "SL" ? drag.currentPrice : activeOpenTrade?.sl ?? null;
    const tpPrice =
      drag && drag.kind === "TP" ? drag.currentPrice : activeOpenTrade?.tp ?? null;

    apply(entryLineRef.current, activeOpenTrade?.entryPrice ?? null, 16);
    apply(slLineRef.current, activeOpenTrade && slPrice ? slPrice : null, 14);
    apply(tpLineRef.current, activeOpenTrade && tpPrice ? tpPrice : null, 14);

    for (const o of pendingOrders) {
      const p =
        drag && drag.kind === "ORDER" && drag.orderId === o.id
          ? drag.currentPrice
          : o.order_price;
      apply(orderLineRefs.current[o.id], p, 14);
    }
  }, [seriesRef, containerRef, activeOpenTrade, pendingOrders, pendingConfirmDrag]);

  // Keep overlay lines pixel-locked synchronously on zoom, pan, wheel, resize, and price changes (ZERO React rerenders)
  useEffect(() => {
    syncLinePositions();
    const chart = chartRef.current;
    const ts = chart?.timeScale?.();
    const onChartChange = () => syncLinePositions();
    if (ts?.subscribeVisibleLogicalRangeChange) {
      ts.subscribeVisibleLogicalRangeChange(onChartChange);
    }
    const container = containerRef.current;
    const ro = container ? new ResizeObserver(onChartChange) : null;
    if (ro && container) ro.observe(container);
    let rafId = 0;
    const onPointerOrWheel = () => {
      syncLinePositions();
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncLinePositions);
    };
    if (container) {
      container.addEventListener("wheel", onPointerOrWheel, { passive: true });
      container.addEventListener("pointermove", onPointerOrWheel, { passive: true });
      container.addEventListener("touchmove", onPointerOrWheel, { passive: true });
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ts?.unsubscribeVisibleLogicalRangeChange) {
        ts.unsubscribeVisibleLogicalRangeChange(onChartChange);
      }
      if (container) {
        container.removeEventListener("wheel", onPointerOrWheel);
        container.removeEventListener("pointermove", onPointerOrWheel);
        container.removeEventListener("touchmove", onPointerOrWheel);
      }
      ro?.disconnect();
    };
  }, [chartRef, containerRef, syncLinePositions, currentPrice, dragState]);

  // Attach right-click context menu (desktop) and long-press (mobile) to the chart container
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const openMenuAt = (clientX: number, clientY: number) => {
      const s = seriesRef.current;
      if (!s) return;
      const rect = el.getBoundingClientRect();
      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      const price = s.coordinateToPrice(localY);
      if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) return;
      setCtxMenu({
        x: Math.min(Math.max(8, localX), Math.max(8, rect.width - 210)),
        y: Math.min(Math.max(8, localY), Math.max(8, rect.height - 260)),
        price: +price.toFixed(2),
      });
    };

    const onContextMenu = (e: MouseEvent) => {
      if (dragActiveRef.current) return;
      e.preventDefault();
      openMenuAt(e.clientX, e.clientY);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || dragActiveRef.current) return;
      const t = e.touches[0];
      touchStartPosRef.current = { x: t.clientX, y: t.clientY };
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = setTimeout(() => {
        openMenuAt(t.clientX, t.clientY);
      }, 650);
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!longPressTimerRef.current || !touchStartPosRef.current || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = Math.abs(t.clientX - touchStartPosRef.current.x);
      const dy = Math.abs(t.clientY - touchStartPosRef.current.y);
      if (dx > 8 || dy > 8) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };

    const onTouchEnd = () => {
      if (longPressTimerRef.current) {
        clearTimeout(longPressTimerRef.current);
        longPressTimerRef.current = null;
      }
    };

    el.addEventListener("contextmenu", onContextMenu);
    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener("contextmenu", onContextMenu);
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, [containerRef, seriesRef]);

  // Pointer drag handler for SL, TP, and Pending Order lines
  const startDrag = (kind: "SL" | "TP" | "ORDER", originalPrice: number, orderId?: number) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const target = e.currentTarget as HTMLElement;
    try {
      target.setPointerCapture(e.pointerId);
    } catch {}
    const state: DragModifyState = { kind, orderId, originalPrice, currentPrice: originalPrice };
    dragActiveRef.current = state;
    dragConfirmedRef.current = state;
    setDragState(state);
    setPendingConfirmDrag(null);
    setDragError("");

    const onMove = (ev: PointerEvent) => {
      const el = containerRef.current;
      const s = seriesRef.current;
      if (!el || !s || !dragActiveRef.current) return;
      const rect = el.getBoundingClientRect();
      const y = ev.clientY - rect.top;
      const p = s.coordinateToPrice(y);
      if (typeof p !== "number" || !Number.isFinite(p) || p <= 0) return;
      const rounded = +p.toFixed(2);
      const updated = { ...dragActiveRef.current, currentPrice: rounded };
      dragActiveRef.current = updated;
      dragConfirmedRef.current = updated;
      setDragState(updated);
      syncLinePositions();
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      const final = dragConfirmedRef.current;
      dragActiveRef.current = null;
      setDragState(null);
      if (!final || Math.abs(final.currentPrice - final.originalPrice) < 0.05) {
        return;
      }
      // Validate SL / TP side relative to current market/entry price
      if (activeOpenTrade && currentPrice && currentPrice > 0) {
        if (final.kind === "SL") {
          if (activeOpenTrade.side === "LONG" && final.currentPrice >= currentPrice) {
            setDragError(`Stop-Loss for LONG must be below current price (${formatINR(currentPrice)}).`);
            syncLinePositions();
            return;
          }
          if (activeOpenTrade.side === "SHORT" && final.currentPrice <= currentPrice) {
            setDragError(`Stop-Loss for SHORT must be above current price (${formatINR(currentPrice)}).`);
            syncLinePositions();
            return;
          }
        }
        if (final.kind === "TP") {
          if (activeOpenTrade.side === "LONG" && final.currentPrice <= currentPrice) {
            setDragError(`Target for LONG must be above current price (${formatINR(currentPrice)}).`);
            syncLinePositions();
            return;
          }
          if (activeOpenTrade.side === "SHORT" && final.currentPrice >= currentPrice) {
            setDragError(`Target for SHORT must be below current price (${formatINR(currentPrice)}).`);
            syncLinePositions();
            return;
          }
        }
      }
      setPendingConfirmDrag(final);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const confirmDragChange = () => {
    if (!pendingConfirmDrag) return;
    if (pendingConfirmDrag.kind === "SL" && activeOpenTrade) {
      onUpdateSlTp(activeOpenTrade.id, pendingConfirmDrag.currentPrice, activeOpenTrade.tp);
    } else if (pendingConfirmDrag.kind === "TP" && activeOpenTrade) {
      onUpdateSlTp(activeOpenTrade.id, activeOpenTrade.sl, pendingConfirmDrag.currentPrice);
    } else if (pendingConfirmDrag.kind === "ORDER" && pendingConfirmDrag.orderId !== undefined) {
      onModifyPendingOrder(pendingConfirmDrag.orderId, pendingConfirmDrag.currentPrice);
    }
    setPendingConfirmDrag(null);
    setDragError("");
  };

  const openQuickOrder = (side: "BUY" | "SELL") => {
    if (!currentPrice || currentPrice <= 0) return;
    const rawQty = Number(quickQty);
    const qty = isUsdMarket
      ? (Number.isFinite(rawQty) && rawQty > 0 ? +rawQty.toFixed(6) : 0.1)
      : Math.max(1, Math.floor(rawQty || defaultQty || 1));
    // If user clicks SELL while holding a LONG, open position close / partial close sheet instead!
    if (side === "SELL" && activeOpenTrade && activeOpenTrade.side === "LONG") {
      setCloseQtyInput(String(activeOpenTrade.qty));
      setPosMenuOpen(true);
      return;
    }
    if (side === "BUY" && activeOpenTrade && activeOpenTrade.side === "SHORT") {
      setCloseQtyInput(String(activeOpenTrade.qty));
      setPosMenuOpen(true);
      return;
    }
    setOrderDraft({
      side,
      orderType: "MARKET",
      price: +currentPrice.toFixed(2),
      qty,
      sl: "",
      tp: "",
    });
  };

  const activeUnrealized =
    activeOpenTrade && currentPrice
      ? +(
          (activeOpenTrade.side === "LONG"
            ? currentPrice - activeOpenTrade.entryPrice
            : activeOpenTrade.entryPrice - currentPrice) * activeOpenTrade.qty
        ).toFixed(2)
      : 0;

  const cSym = isUsdMarket ? "$" : "₹";
  const fmtPrice = (v: number, decimals = 2) => (isUsdMarket ? formatUSD(v, decimals) : formatINR(v, decimals));
  const availUsd = isUsdMarket ? inrToUsd(availableBalance, usdInrRate) : availableBalance;

  const panelBg = isDark ? "rgba(18, 22, 30, 0.94)" : "rgba(255, 255, 255, 0.96)";
  const panelBorder = isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.14)";

  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden select-none">
      {/* 1. Draggable Floating Direct BUY / SELL Quick Toolbar (desktop only — mobile uses sticky bottom bar) */}
      <div
        ref={barRef}
        className={`pointer-events-auto hidden md:flex items-center gap-1.5 absolute px-2 py-1.5 rounded-xl border shadow-lg backdrop-blur-md text-xs ${
          barPos ? "" : "top-2.5 right-20"
        }`}
        style={{
          background: panelBg,
          borderColor: panelBorder,
          ...(barPos ? { left: barPos.x, top: barPos.y } : {}),
        }}
      >
        <div
          onPointerDown={startBarDrag}
          title="Drag to move anywhere on chart"
          className="cursor-grab active:cursor-grabbing p-0.5 rounded hover:bg-white/10 touch-none flex items-center"
          style={{ color: "var(--text-muted)" }}
        >
          <GripVertical className="w-3.5 h-3.5" />
        </div>
        {!toolbarCollapsed ? (
          <>
            <button
              type="button"
              disabled={!currentPrice}
              onClick={() => openQuickOrder("SELL")}
              className="px-2.5 py-1 rounded-lg text-white font-bold text-[11px] bg-[#f23645] hover:opacity-90 active:scale-95 transition cursor-pointer disabled:opacity-40"
            >
              {activeOpenTrade?.side === "LONG" ? "EXIT LONG" : "SELL"}
            </button>

            <div
              className="flex items-center rounded-lg border overflow-hidden"
              style={{ borderColor: panelBorder }}
            >
              <button
                type="button"
                onClick={() => {
                  const cur = Number(quickQty) || (isUsdMarket ? 0.1 : 1);
                  const step = isUsdMarket ? 0.1 : 1;
                  const next = Math.max(isUsdMarket ? 0.01 : 1, +(cur - step).toFixed(4));
                  setQuickQty(String(next));
                }}
                className="px-1.5 py-1 hover:bg-white/10 cursor-pointer"
                title="Decrease quantity"
              >
                <Minus className="w-3 h-3" />
              </button>
              <input
                type="number"
                min={isUsdMarket ? 0.001 : 1}
                step={isUsdMarket ? "any" : 1}
                value={quickQty}
                onChange={(e) => setQuickQty(e.target.value)}
                className="w-14 text-center bg-transparent text-[11px] font-mono-num font-bold outline-none"
                title="Order Quantity"
              />
              <button
                type="button"
                onClick={() => {
                  const cur = Number(quickQty) || 0;
                  const step = isUsdMarket ? 0.1 : 1;
                  const next = +(cur + step).toFixed(4);
                  setQuickQty(String(next));
                }}
                className="px-1.5 py-1 hover:bg-white/10 cursor-pointer"
                title="Increase quantity"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>

            <button
              type="button"
              disabled={!currentPrice}
              onClick={() => openQuickOrder("BUY")}
              className="px-2.5 py-1 rounded-lg text-white font-bold text-[11px] bg-[#089981] hover:opacity-90 active:scale-95 transition cursor-pointer disabled:opacity-40"
            >
              {activeOpenTrade?.side === "SHORT" ? "EXIT SHORT" : "BUY"}
            </button>

            {currentPrice && (
              <span className="px-1.5 text-[10px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                {replayActive ? "REPLAY " : ""}{cSym}{currentPrice.toFixed(2)}
                {isUsdMarket ? ` · Bal ${formatUSD(availUsd, 0)}` : ""}
              </span>
            )}
            <button
              type="button"
              onClick={onToggleOverlays}
              title={showOverlays ? "Hide trade lines on chart" : "Show trade lines on chart"}
              className="p-1 rounded hover:bg-white/10 cursor-pointer"
              style={{ color: showOverlays ? "var(--accent)" : "var(--text-muted)" }}
            >
              {showOverlays ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => setToolbarCollapsed(true)}
              className="p-1 rounded hover:bg-white/10 cursor-pointer"
              title="Collapse trading bar"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setToolbarCollapsed(false)}
            className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-bold cursor-pointer"
          >
            <span>Trade</span>
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 2. Draggable Open Position Lines — Clean TradingView-style right-side cards */}
      {showOverlays && activeOpenTrade && (
        <>
          {/* Entry Price Line (click right-side card to Manage / Partial Close) */}
          <div
            ref={entryLineRef}
            className="pointer-events-auto absolute left-0 right-16 top-0 flex items-center"
            style={{ height: 32, willChange: "transform", visibility: "hidden" }}
          >
              <div
                className="w-full h-[1px]"
                style={{
                  background:
                    activeOpenTrade.side === "LONG"
                      ? "rgba(59, 130, 246, 0.75)"
                      : "rgba(245, 158, 11, 0.75)",
                }}
              />
              <button
                type="button"
                onClick={() => {
                  setCloseQtyInput(String(activeOpenTrade.qty));
                  setPosMenuOpen((v) => !v);
                }}
                className="absolute right-1 inline-flex items-center overflow-hidden rounded-lg border shadow-lg backdrop-blur-md cursor-pointer transition hover:brightness-110 whitespace-nowrap"
                style={{
                  background: isDark ? "rgba(17, 24, 39, 0.94)" : "rgba(255, 255, 255, 0.97)",
                  borderColor:
                    activeOpenTrade.side === "LONG"
                      ? "rgba(59, 130, 246, 0.55)"
                      : "rgba(245, 158, 11, 0.55)",
                }}
              >
                <span
                  className={`px-2 py-1.5 text-[11px] font-bold text-white ${
                    activeOpenTrade.side === "LONG" ? "bg-blue-600" : "bg-amber-600"
                  }`}
                >
                  {activeOpenTrade.side === "LONG" ? "BUY" : "SHORT"} {activeOpenTrade.qty}
                </span>
                <span
                  className="px-2.5 py-1.5 text-[11px] font-mono-num font-semibold"
                  style={{ color: isDark ? "#e5e7eb" : "#0f172a" }}
                >
                  {cSym}{activeOpenTrade.entryPrice.toFixed(2)}
                </span>
                <span
                  className={`px-2.5 py-1.5 text-[11px] font-mono-num font-bold border-l ${
                    activeUnrealized >= 0
                      ? "text-emerald-400 bg-emerald-500/15"
                      : "text-rose-400 bg-rose-500/15"
                  }`}
                  style={{ borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)" }}
                >
                  {isUsdMarket
                    ? `${activeUnrealized >= 0 ? "+" : "-"}$${Math.abs(activeUnrealized).toFixed(2)} (${activeUnrealized >= 0 ? "+" : "-"}₹${Math.abs(activeUnrealized * usdInrRate).toFixed(0)})`
                    : `${activeUnrealized >= 0 ? "+" : "-"}₹${Math.abs(activeUnrealized).toFixed(0)}`}
                </span>
                <span
                  className="px-2 py-1.5 text-[10px] font-semibold border-l opacity-80"
                  style={{
                    color: isDark ? "#94a3b8" : "#475569",
                    borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)",
                  }}
                >
                  Manage
                </span>
              </button>
            </div>

          {/* Draggable Stop-Loss Line — Clean right-side card with live risk/loss amount */}
          {(activeOpenTrade.sl || (dragState?.kind === "SL") || (pendingConfirmDrag?.kind === "SL")) && (() => {
            const slPrice =
              dragState?.kind === "SL"
                ? dragState.currentPrice
                : pendingConfirmDrag?.kind === "SL"
                ? pendingConfirmDrag.currentPrice
                : activeOpenTrade.sl || 0;
            const slPnl = +(
              (activeOpenTrade.side === "LONG"
                ? slPrice - activeOpenTrade.entryPrice
                : activeOpenTrade.entryPrice - slPrice) * activeOpenTrade.qty
            ).toFixed(2);
            const isSlLoss = slPnl < 0;
            return (
              <div
                ref={slLineRef}
                onPointerDown={startDrag("SL", activeOpenTrade.sl || 0)}
                className="pointer-events-auto absolute left-0 right-16 top-0 flex items-center cursor-ns-resize touch-none"
                style={{ height: 28, willChange: "transform", visibility: "hidden" }}
                title="Drag vertically to adjust Stop-Loss"
              >
                <div className="w-full border-t border-dashed border-rose-500/75" />
                <div
                  className="absolute right-1 inline-flex items-center overflow-hidden rounded-lg border shadow-md backdrop-blur-md whitespace-nowrap"
                  style={{
                    background: isDark ? "rgba(17, 24, 39, 0.94)" : "rgba(255, 255, 255, 0.97)",
                    borderColor: "rgba(244, 63, 94, 0.55)",
                  }}
                >
                  <span className="inline-flex items-center gap-0.5 px-2 py-1 text-[10px] font-bold text-white bg-rose-600">
                    <GripVertical className="w-3 h-3 opacity-80" />
                    SL
                  </span>
                  <span className="px-2 py-1 text-[11px] font-mono-num font-semibold text-rose-400">
                    {cSym}{slPrice.toFixed(2)}
                  </span>
                  <span
                    className={`px-2 py-1 text-[10.5px] font-mono-num font-bold border-l ${
                      isSlLoss ? "text-rose-400 bg-rose-500/15" : "text-emerald-400 bg-emerald-500/15"
                    }`}
                    style={{ borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)" }}
                  >
                    {isUsdMarket
                      ? `${slPnl >= 0 ? "+" : "-"}$${Math.abs(slPnl).toFixed(2)} (${slPnl >= 0 ? "+" : "-"}₹${Math.abs(slPnl * usdInrRate).toFixed(0)})`
                      : `${slPnl >= 0 ? "+" : "-"}₹${Math.abs(slPnl).toFixed(0)}`}
                  </span>
                </div>
              </div>
            );
          })()}

          {/* Draggable Target Line — Clean right-side card with live profit amount */}
          {(activeOpenTrade.tp || (dragState?.kind === "TP") || (pendingConfirmDrag?.kind === "TP")) && (() => {
            const tpPrice =
              dragState?.kind === "TP"
                ? dragState.currentPrice
                : pendingConfirmDrag?.kind === "TP"
                ? pendingConfirmDrag.currentPrice
                : activeOpenTrade.tp || 0;
            const tpPnl = +(
              (activeOpenTrade.side === "LONG"
                ? tpPrice - activeOpenTrade.entryPrice
                : activeOpenTrade.entryPrice - tpPrice) * activeOpenTrade.qty
            ).toFixed(2);
            const isTpGain = tpPnl >= 0;
            return (
              <div
                ref={tpLineRef}
                onPointerDown={startDrag("TP", activeOpenTrade.tp || 0)}
                className="pointer-events-auto absolute left-0 right-16 top-0 flex items-center cursor-ns-resize touch-none"
                style={{ height: 28, willChange: "transform", visibility: "hidden" }}
                title="Drag vertically to adjust Target"
              >
                <div className="w-full border-t border-dashed border-emerald-500/75" />
                <div
                  className="absolute right-1 inline-flex items-center overflow-hidden rounded-lg border shadow-md backdrop-blur-md whitespace-nowrap"
                  style={{
                    background: isDark ? "rgba(17, 24, 39, 0.94)" : "rgba(255, 255, 255, 0.97)",
                    borderColor: "rgba(16, 185, 129, 0.55)",
                  }}
                >
                  <span className="inline-flex items-center gap-0.5 px-2 py-1 text-[10px] font-bold text-white bg-emerald-600">
                    <GripVertical className="w-3 h-3 opacity-80" />
                    TP
                  </span>
                  <span className="px-2 py-1 text-[11px] font-mono-num font-semibold text-emerald-400">
                    {cSym}{tpPrice.toFixed(2)}
                  </span>
                  <span
                    className={`px-2 py-1 text-[10.5px] font-mono-num font-bold border-l ${
                      isTpGain ? "text-emerald-400 bg-emerald-500/15" : "text-rose-400 bg-rose-500/15"
                    }`}
                    style={{ borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)" }}
                  >
                    {isUsdMarket
                      ? `${tpPnl >= 0 ? "+" : "-"}$${Math.abs(tpPnl).toFixed(2)} (${tpPnl >= 0 ? "+" : "-"}₹${Math.abs(tpPnl * usdInrRate).toFixed(0)})`
                      : `${tpPnl >= 0 ? "+" : "-"}₹${Math.abs(tpPnl).toFixed(0)}`}
                  </span>
                </div>
              </div>
            );
          })()}
        </>
      )}

      {/* 3. Draggable Pending Order Lines — Clean right-side cards */}
      {showOverlays &&
        pendingOrders.map((o) => {
          const displayPrice =
            dragState?.kind === "ORDER" && dragState.orderId === o.id
              ? dragState.currentPrice
              : pendingConfirmDrag?.kind === "ORDER" && pendingConfirmDrag.orderId === o.id
              ? pendingConfirmDrag.currentPrice
              : o.order_price;
          const isBuy = o.side === "BUY";
          return (
            <div
              key={o.id}
              ref={(node) => {
                orderLineRefs.current[o.id] = node;
              }}
              onPointerDown={startDrag("ORDER", o.order_price, o.id)}
              className="pointer-events-auto absolute left-0 right-16 top-0 flex items-center cursor-ns-resize touch-none"
              style={{ height: 28, willChange: "transform", visibility: "hidden" }}
              title="Drag vertically to modify pending order price"
            >
              <div
                className={`w-full border-t border-dotted ${
                  isBuy ? "border-emerald-400/80" : "border-rose-400/80"
                }`}
              />
              <div
                className="absolute right-1 inline-flex items-center overflow-hidden rounded-lg border shadow-md backdrop-blur-md whitespace-nowrap"
                style={{
                  background: isDark ? "rgba(17, 24, 39, 0.94)" : "rgba(255, 255, 255, 0.97)",
                  borderColor: isBuy ? "rgba(16, 185, 129, 0.5)" : "rgba(244, 63, 94, 0.5)",
                }}
              >
                <span
                  className={`inline-flex items-center gap-0.5 px-2 py-1 text-[10px] font-bold text-white ${
                    isBuy ? "bg-emerald-600" : "bg-rose-600"
                  }`}
                >
                  <GripVertical className="w-3 h-3 opacity-80" />
                  {o.side} {o.order_type} · {o.quantity}
                </span>
                <span
                  className="px-2 py-1 text-[11px] font-mono-num font-semibold"
                  style={{ color: isDark ? "#e5e7eb" : "#0f172a" }}
                >
                  {cSym}{displayPrice.toFixed(2)}
                </span>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCancelPendingOrder(o.id);
                  }}
                  className="px-1.5 py-1 hover:bg-rose-500/20 text-rose-400 cursor-pointer border-l"
                  style={{ borderColor: isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)" }}
                  title="Cancel pending order"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            </div>
          );
        })}

      {/* 4. Drag Modification Confirmation Pill */}
      {pendingConfirmDrag && (
        <div
          className="pointer-events-auto absolute bottom-14 left-1/2 -translate-x-1/2 px-3.5 py-2 rounded-xl border shadow-2xl flex items-center gap-3 text-xs backdrop-blur-md"
          style={{ background: panelBg, borderColor: panelBorder }}
        >
          <span className="font-semibold whitespace-nowrap">
            Move {pendingConfirmDrag.kind === "ORDER" ? "Order" : pendingConfirmDrag.kind} from {cSym}
            {pendingConfirmDrag.originalPrice.toFixed(2)} →{" "}
            <strong className="text-blue-500">{cSym}{pendingConfirmDrag.currentPrice.toFixed(2)}</strong>
          </span>
          <button
            type="button"
            onClick={confirmDragChange}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold cursor-pointer hover:bg-emerald-700"
          >
            <Check className="w-3.5 h-3.5" /> Confirm
          </button>
          <button
            type="button"
            onClick={() => {
              setPendingConfirmDrag(null);
              syncLinePositions();
            }}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border cursor-pointer"
            style={{ borderColor: panelBorder }}
          >
            <X className="w-3.5 h-3.5" /> Cancel
          </button>
        </div>
      )}

      {dragError && (
        <div className="pointer-events-auto absolute bottom-14 left-1/2 -translate-x-1/2 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold shadow-xl flex items-center gap-2">
          <span>{dragError}</span>
          <button type="button" onClick={() => setDragError("")}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* 5. Right-Click / Long-Press Chart Context Menu */}
      {ctxMenu && (
        <>
          <div className="pointer-events-auto fixed inset-0 z-30" onClick={() => setCtxMenu(null)} />
          <div
            className="pointer-events-auto absolute z-40 w-52 rounded-xl border shadow-2xl p-1.5 text-xs backdrop-blur-md space-y-0.5"
            style={{ left: ctxMenu.x, top: ctxMenu.y, background: panelBg, borderColor: panelBorder }}
          >
            <div className="px-2.5 py-1 text-[10px] font-bold font-mono-num border-b mb-1" style={{ borderColor: panelBorder, color: "var(--text-muted)" }}>
              {symbol} @ {cSym}{ctxMenu.price.toFixed(2)}
            </div>
            <button
              type="button"
              onClick={() => {
                setOrderDraft({
                  side: "BUY",
                  orderType: currentPrice && ctxMenu.price < currentPrice ? "LIMIT" : "SL",
                  price: ctxMenu.price,
                  qty: Math.max(1, Math.floor(Number(quickQty) || defaultQty || 1)),
                  sl: "",
                  tp: "",
                });
                setCtxMenu(null);
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-emerald-500/15 text-emerald-500 font-semibold cursor-pointer"
            >
              {currentPrice && ctxMenu.price < currentPrice ? "Buy Limit" : "Buy Stop"} @ {cSym}{ctxMenu.price.toFixed(2)}
            </button>
            <button
              type="button"
              onClick={() => {
                setOrderDraft({
                  side: "SELL",
                  orderType: currentPrice && ctxMenu.price > currentPrice ? "LIMIT" : "SL",
                  price: ctxMenu.price,
                  qty: Math.max(1, Math.floor(Number(quickQty) || defaultQty || 1)),
                  sl: "",
                  tp: "",
                });
                setCtxMenu(null);
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-rose-500/15 text-rose-500 font-semibold cursor-pointer"
            >
              {currentPrice && ctxMenu.price > currentPrice ? "Sell Limit" : "Sell Stop"} @ {cSym}{ctxMenu.price.toFixed(2)}
            </button>
            {activeOpenTrade && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSlTp(activeOpenTrade.id, ctxMenu.price, activeOpenTrade.tp);
                    setCtxMenu(null);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 font-medium cursor-pointer"
                >
                  Set Stop-Loss @ {cSym}{ctxMenu.price.toFixed(2)}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSlTp(activeOpenTrade.id, activeOpenTrade.sl, ctxMenu.price);
                    setCtxMenu(null);
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 font-medium cursor-pointer"
                >
                  Set Target @ {cSym}{ctxMenu.price.toFixed(2)}
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                onAddHorizontalLine(ctxMenu.price);
                setCtxMenu(null);
              }}
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 font-medium cursor-pointer"
            >
              Add Horizontal Line
            </button>
            <button
              type="button"
              onClick={() => setCtxMenu(null)}
              className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
              style={{ color: "var(--text-muted)" }}
            >
              Cancel
            </button>
          </div>
        </>
      )}

      {/* 6. Compact Order Confirmation Preview (Desktop floating / Mobile bottom sheet) */}
      {orderDraft && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setOrderDraft(null)}
        >
          <div
            className="w-full md:max-w-sm rounded-t-2xl md:rounded-2xl border p-4 space-y-3 shadow-2xl text-xs"
            style={{ background: panelBg, borderColor: panelBorder }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded font-bold text-white text-[10px] ${
                    orderDraft.side === "BUY" ? "bg-[#089981]" : "bg-[#f23645]"
                  }`}
                >
                  {orderDraft.side}
                </span>
                <span className="font-bold text-sm">{symbol}</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-500 font-bold">
                  {orderDraft.orderType}
                </span>
              </div>
              <button type="button" onClick={() => setOrderDraft(null)}><X className="w-4 h-4" /></button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="space-y-1">
                <span style={{ color: "var(--text-muted)" }}>Quantity</span>
                <input
                  type="number"
                  min={isUsdMarket ? 0.0001 : 1}
                  step={isUsdMarket ? "any" : 1}
                  value={orderDraft.qty}
                  onChange={(e) => {
                    const raw = Number(e.target.value);
                    const next = isUsdMarket
                      ? (Number.isFinite(raw) && raw > 0 ? +raw.toFixed(6) : 0)
                      : Math.max(1, Math.floor(raw || 1));
                    setOrderDraft({ ...orderDraft, qty: next });
                  }}
                  className="w-full px-2.5 py-1.5 rounded-lg border bg-transparent font-mono-num font-bold"
                  style={{ borderColor: panelBorder }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: "var(--text-muted)" }}>Price ({cSym})</span>
                <input
                  type="number"
                  step="0.05"
                  disabled={orderDraft.orderType === "MARKET"}
                  value={orderDraft.price}
                  onChange={(e) => setOrderDraft({ ...orderDraft, price: Number(e.target.value) || 0 })}
                  className="w-full px-2.5 py-1.5 rounded-lg border bg-transparent font-mono-num font-bold disabled:opacity-70"
                  style={{ borderColor: panelBorder }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: "var(--text-muted)" }}>Stop-Loss (opt)</span>
                <input
                  type="number"
                  step="0.05"
                  placeholder="Optional"
                  value={orderDraft.sl}
                  onChange={(e) => setOrderDraft({ ...orderDraft, sl: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border bg-transparent font-mono-num"
                  style={{ borderColor: panelBorder }}
                />
              </label>
              <label className="space-y-1">
                <span style={{ color: "var(--text-muted)" }}>Target (opt)</span>
                <input
                  type="number"
                  step="0.05"
                  placeholder="Optional"
                  value={orderDraft.tp}
                  onChange={(e) => setOrderDraft({ ...orderDraft, tp: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border bg-transparent font-mono-num"
                  style={{ borderColor: panelBorder }}
                />
              </label>
            </div>

            {(() => {
              const orderValNative = orderDraft.qty * orderDraft.price;
              const orderValInr = isUsdMarket ? usdToInr(orderValNative, usdInrRate) : orderValNative;
              const chargesInr = estimateCharges(orderValInr, orderDraft.side);
              const totalReqInr = orderValInr + chargesInr;
              const afterBalInr = availableBalance - totalReqInr;
              return (
                <div className="rounded-xl border p-2.5 space-y-1 font-mono-num text-[11px]" style={{ borderColor: panelBorder }}>
                  {isUsdMarket && (
                    <div className="flex justify-between text-[10px]" style={{ color: "var(--text-muted)" }}>
                      <span className="font-sans">FX Rate (USD→INR)</span>
                      <span>$1 = ₹{usdInrRate.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="font-sans" style={{ color: "var(--text-muted)" }}>Order Value</span>
                    <span>
                      {fmtPrice(orderValNative)}
                      {isUsdMarket ? ` (~${formatINR(orderValInr, 0)})` : ""}
                    </span>
                  </div>
                  {isUsdMarket && (
                    <div className="flex justify-between">
                      <span className="font-sans" style={{ color: "var(--text-muted)" }}>Buying Power</span>
                      <span>{formatUSD(availUsd)} ({formatINR(availableBalance, 0)})</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="font-sans" style={{ color: "var(--text-muted)" }}>Est. Charges</span>
                    <span>₹{chargesInr.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="font-sans" style={{ color: "var(--text-muted)" }}>
                      Available After{accountName ? ` (${accountName})` : ""}
                    </span>
                    <span className={afterBalInr < 0 ? "text-rose-500 font-bold" : "text-emerald-500 font-bold"}>
                      {isUsdMarket
                        ? `${formatUSD(inrToUsd(afterBalInr, usdInrRate), 0)} (${formatINR(afterBalInr, 0)})`
                        : formatINR(afterBalInr, 0)}
                    </span>
                  </div>
                </div>
              );
            })()}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setOrderDraft(null)}
                className="flex-1 py-2.5 rounded-xl border font-bold cursor-pointer"
                style={{ borderColor: panelBorder }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const slVal = orderDraft.sl.trim() ? Number(orderDraft.sl) : undefined;
                  const tpVal = orderDraft.tp.trim() ? Number(orderDraft.tp) : undefined;
                  onPlaceOrder({
                    side: orderDraft.side,
                    orderType: orderDraft.orderType,
                    qty: orderDraft.qty,
                    price: orderDraft.price,
                    sl: slVal && slVal > 0 ? slVal : undefined,
                    tp: tpVal && tpVal > 0 ? tpVal : undefined,
                  });
                  setOrderDraft(null);
                }}
                className={`flex-1 py-2.5 rounded-xl text-white font-bold cursor-pointer ${
                  orderDraft.side === "BUY" ? "bg-[#089981]" : "bg-[#f23645]"
                }`}
              >
                Confirm {orderDraft.side}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Open Position Management & Partial Close Sheet */}
      {posMenuOpen && activeOpenTrade && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 bg-black/40 flex items-end md:items-center justify-center p-0 md:p-4"
          onClick={() => setPosMenuOpen(false)}
        >
          <div
            className="w-full md:max-w-sm rounded-t-2xl md:rounded-2xl border p-4 space-y-3 shadow-2xl text-xs"
            style={{ background: panelBg, borderColor: panelBorder }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="font-bold text-sm">Manage {activeOpenTrade.symbol}</div>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {activeOpenTrade.side} · {activeOpenTrade.qty} {isUsdMarket ? "units" : "shares"} @ {cSym}{activeOpenTrade.entryPrice.toFixed(2)}
                </div>
              </div>
              <button type="button" onClick={() => setPosMenuOpen(false)}><X className="w-4 h-4" /></button>
            </div>

            <div className="rounded-xl border p-3 flex items-center justify-between font-mono-num" style={{ borderColor: panelBorder }}>
              <span className="font-sans" style={{ color: "var(--text-muted)" }}>Unrealised P&amp;L</span>
              <span className={`text-sm font-bold ${activeUnrealized >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                {isUsdMarket
                  ? `${activeUnrealized >= 0 ? "+" : "-"}$${Math.abs(activeUnrealized).toFixed(2)} (${activeUnrealized >= 0 ? "+" : "-"}${formatINR(Math.abs(activeUnrealized * usdInrRate))})`
                  : `${activeUnrealized >= 0 ? "+" : ""}${formatINR(activeUnrealized)}`}
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span style={{ color: "var(--text-muted)" }}>Close Quantity (Partial or Full)</span>
                <div className="flex gap-1">
                  {[0.25, 0.5, 0.75, 1].map((pct) => {
                    const q = Math.max(1, Math.min(activeOpenTrade.qty, Math.round(activeOpenTrade.qty * pct)));
                    return (
                      <button
                        key={pct}
                        type="button"
                        onClick={() => setCloseQtyInput(String(q))}
                        className="px-1.5 py-0.5 rounded border text-[10px] font-bold cursor-pointer"
                        style={{ borderColor: panelBorder }}
                      >
                        {pct * 100}%
                      </button>
                    );
                  })}
                </div>
              </div>
              <input
                type="number"
                min={1}
                max={activeOpenTrade.qty}
                value={closeQtyInput}
                onChange={(e) => setCloseQtyInput(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border bg-transparent font-mono-num font-bold"
                style={{ borderColor: panelBorder }}
              />
            </div>

            <button
              type="button"
              disabled={!currentPrice}
              onClick={() => {
                if (!currentPrice) return;
                const q = Math.max(1, Math.min(activeOpenTrade.qty, Math.floor(Number(closeQtyInput) || activeOpenTrade.qty)));
                onPartialClose(activeOpenTrade.id, q, currentPrice);
                setPosMenuOpen(false);
              }}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-40"
            >
              Confirm Close {Math.max(1, Math.min(activeOpenTrade.qty, Math.floor(Number(closeQtyInput) || activeOpenTrade.qty)))} {isUsdMarket ? "Unit(s)" : "Share(s)"} @ {cSym}{currentPrice?.toFixed(2) ?? "—"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
