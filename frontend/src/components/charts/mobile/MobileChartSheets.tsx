"use client";

import React, { useMemo, useState } from "react";
import {
  Activity,
  BarChart3,
  Check,
  Eye,
  EyeOff,
  Lock,
  Redo2,
  RotateCcw,
  Scissors,
  Search,
  Settings,
  SlidersHorizontal,
  Trash2,
  Undo2,
  Unlock,
  X,
} from "lucide-react";
import type { DrawTool } from "@/lib/chartDrawingTypes";
import { TvToolIcon } from "@/components/TvToolIcons";

export interface MobileIndicatorItem {
  id: string;
  label: string;
  category: "Trend" | "Momentum" | "Volatility" | "Volume";
  desc: string;
  active: boolean;
  toggle: () => void;
}

export function IndicatorBottomSheet({
  open,
  onClose,
  indicators,
}: {
  open: boolean;
  onClose: () => void;
  indicators: MobileIndicatorItem[];
}) {
  const [query, setQuery] = useState("");

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? indicators.filter(
          (i) =>
            i.label.toLowerCase().includes(q) ||
            i.category.toLowerCase().includes(q) ||
            i.desc.toLowerCase().includes(q)
        )
      : indicators;
    const cats: MobileIndicatorItem["category"][] = ["Trend", "Momentum", "Volatility", "Volume"];
    return cats
      .map((c) => ({ category: c, items: list.filter((i) => i.category === c) }))
      .filter((g) => g.items.length > 0);
  }, [indicators, query]);

  if (!open) return null;

  const activeCount = indicators.filter((i) => i.active).length;

  return (
    <div className="fixed inset-0 z-50 md:hidden flex flex-col justify-end bg-black/50" onClick={onClose}>
      <div
        className="w-full max-h-[78vh] rounded-t-3xl border-t shadow-2xl flex flex-col overflow-hidden"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-500/40" />
        </div>
        <div className="px-4 pb-3 flex items-center justify-between">
          <div>
            <div className="text-sm font-bold flex items-center gap-2">
              <Activity className="w-4 h-4 text-blue-500" />
              <span>Indicators</span>
              {activeCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-500">
                  {activeCount} active
                </span>
              )}
            </div>
            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Tap to add or remove indicators on your chart
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 pb-3">
          <div
            className="flex items-center gap-2 px-3 py-2 rounded-xl border"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
          >
            <Search className="w-4 h-4" style={{ color: "var(--text-muted)" }} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search EMA, RSI, MACD, VWAP, Bollinger..."
              className="flex-1 bg-transparent text-xs focus:outline-none"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-4">
          {grouped.length === 0 ? (
            <div className="py-8 text-center text-xs" style={{ color: "var(--text-muted)" }}>
              No matching indicators found.
            </div>
          ) : (
            grouped.map((g) => (
              <div key={g.category} className="space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider px-1" style={{ color: "var(--text-muted)" }}>
                  {g.category}
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {g.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={item.toggle}
                      className="w-full px-3.5 py-2.5 rounded-xl border flex items-center justify-between text-left transition cursor-pointer"
                      style={{
                        background: item.active ? "rgba(41,98,255,0.12)" : "var(--bg-elevated)",
                        borderColor: item.active ? "#2962ff" : "var(--border-subtle)",
                      }}
                    >
                      <div>
                        <div className="text-xs font-bold">{item.label}</div>
                        <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                          {item.desc}
                        </div>
                      </div>
                      <span
                        className={`w-6 h-6 rounded-full flex items-center justify-center ${
                          item.active ? "bg-blue-600 text-white" : "border"
                        }`}
                        style={item.active ? undefined : { borderColor: "var(--border-subtle)" }}
                      >
                        {item.active && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

const MOBILE_DRAW_CATEGORIES: { category: string; items: { id: DrawTool; label: string }[] }[] = [
  {
    category: "Lines",
    items: [
      { id: "cursor", label: "Cursor" },
      { id: "trendline", label: "Trendline" },
      { id: "hline", label: "Horizontal" },
      { id: "vline", label: "Vertical" },
      { id: "ray", label: "Ray" },
      { id: "extended", label: "Extended" },
    ],
  },
  {
    category: "Shapes",
    items: [
      { id: "rect", label: "Rectangle" },
      { id: "circle", label: "Circle" },
      { id: "triangle", label: "Triangle" },
      { id: "channel", label: "Channel" },
    ],
  },
  {
    category: "Fibonacci",
    items: [
      { id: "fib", label: "Fib Retrace" },
      { id: "fib_extension", label: "Fib Extension" },
      { id: "fib_fan", label: "Fib Fan" },
    ],
  },
  {
    category: "Annotations",
    items: [
      { id: "text", label: "Text" },
      { id: "arrow_line", label: "Arrow" },
      { id: "brush", label: "Brush" },
    ],
  },
  {
    category: "Measurement & Risk",
    items: [
      { id: "price_range", label: "Price Range" },
      { id: "date_range", label: "Date Range" },
      { id: "long_pos", label: "Long Pos" },
      { id: "short_pos", label: "Short Pos" },
    ],
  },
];

export function DrawingToolsSheet({
  open,
  onClose,
  activeTool,
  onSelectTool,
  drawingsCount,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  locked,
  onToggleLock,
  hidden,
  onToggleHide,
  onClearAll,
}: {
  open: boolean;
  onClose: () => void;
  activeTool: DrawTool;
  onSelectTool: (t: DrawTool) => void;
  drawingsCount: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  locked: boolean;
  onToggleLock: () => void;
  hidden: boolean;
  onToggleHide: () => void;
  onClearAll: () => void;
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 md:hidden flex flex-col justify-end bg-black/50"
      onClick={() => {
        setConfirmClear(false);
        onClose();
      }}
    >
      <div
        className="w-full max-h-[78vh] rounded-t-3xl border-t shadow-2xl flex flex-col overflow-hidden pb-5"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 pb-1 shrink-0">
          <div className="w-10 h-1 rounded-full bg-slate-500/40" />
        </div>
        <div className="px-4 pb-3 flex items-center justify-between shrink-0">
          <div>
            <div className="text-sm font-bold flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-blue-500" />
              <span>Drawing Tools</span>
              {drawingsCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-500">
                  {drawingsCount}
                </span>
              )}
            </div>
            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Pick a tool, then tap or drag on the chart
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmClear(false);
              onClose();
            }}
            className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 space-y-4 pb-2">
          {MOBILE_DRAW_CATEGORIES.map((grp) => (
            <div key={grp.category} className="space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider px-0.5" style={{ color: "var(--text-muted)" }}>
                {grp.category}
              </div>
              <div className="grid grid-cols-3 gap-2">
                {grp.items.map((t) => {
                  const active = activeTool === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onSelectTool(t.id);
                        onClose();
                      }}
                      className="flex flex-col items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl border text-[11px] font-semibold cursor-pointer transition"
                      style={{
                        background: active ? "rgba(41,98,255,0.14)" : "var(--bg-elevated)",
                        borderColor: active ? "#2962ff" : "var(--border-subtle)",
                        color: active ? "#2962ff" : "var(--text-primary)",
                      }}
                    >
                      <TvToolIcon tool={t.id} className="w-5 h-5" />
                      <span className="truncate max-w-full">{t.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="px-4 pt-3 mt-3 border-t flex items-center justify-between gap-2" style={{ borderColor: "var(--border-subtle)" }}>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              className="p-2.5 rounded-xl border disabled:opacity-35 cursor-pointer"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              title="Undo"
            >
              <Undo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              className="p-2.5 rounded-xl border disabled:opacity-35 cursor-pointer"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              title="Redo"
            >
              <Redo2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleLock}
              className="p-2.5 rounded-xl border cursor-pointer"
              style={{
                background: locked ? "rgba(245,158,11,0.14)" : "var(--bg-elevated)",
                borderColor: locked ? "#f59e0b" : "var(--border-subtle)",
                color: locked ? "#f59e0b" : undefined,
              }}
              title="Lock/Unlock Drawings"
            >
              {locked ? <Lock className="w-4 h-4" /> : <Unlock className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleHide}
              className="p-2.5 rounded-xl border cursor-pointer"
              style={{
                background: hidden ? "rgba(41,98,255,0.14)" : "var(--bg-elevated)",
                borderColor: hidden ? "#2962ff" : "var(--border-subtle)",
                color: hidden ? "#2962ff" : undefined,
              }}
              title="Hide/Show Drawings"
            >
              {hidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          {!confirmClear ? (
            <button
              type="button"
              disabled={drawingsCount === 0}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-500 text-xs font-bold disabled:opacity-35 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClearAll();
                setConfirmClear(false);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Confirm Clear</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ChartSettingsSheet({
  open,
  onClose,
  chartStyle,
  onChangeStyle,
  isLogScale,
  isPercentScale,
  onToggleLog,
  onTogglePercent,
  showVolume,
  onToggleVolume,
  onResetView,
  onStartReplay,
  onSelectCutMode,
  onCutByDate,
  minCandleDate,
  maxCandleDate,
  replayActive,
  canReplay,
}: {
  open: boolean;
  onClose: () => void;
  chartStyle: string;
  onChangeStyle: (s: any) => void;
  isLogScale: boolean;
  isPercentScale: boolean;
  onToggleLog: () => void;
  onTogglePercent: () => void;
  showVolume: boolean;
  onToggleVolume: () => void;
  onResetView: () => void;
  onStartReplay: () => void;
  onSelectCutMode?: () => void;
  onCutByDate?: (isoDate: string) => void;
  minCandleDate?: string;
  maxCandleDate?: string;
  replayActive: boolean;
  canReplay: boolean;
}) {
  const [cutDate, setCutDate] = useState("");
  if (!open) return null;

  const styles = [
    { id: "candles", label: "Candles" },
    { id: "hollow_candles", label: "Hollow" },
    { id: "bars", label: "Bars" },
    { id: "line", label: "Line" },
    { id: "area", label: "Area" },
    { id: "heikin_ashi", label: "Heikin Ashi" },
  ];

  return (
    <div className="fixed inset-0 z-50 md:hidden flex flex-col justify-end bg-black/50" onClick={onClose}>
      <div
        className="w-full rounded-t-3xl border-t shadow-2xl overflow-hidden pb-6"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-center pt-2.5 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-500/40" />
        </div>
        <div className="px-4 pb-3 flex items-center justify-between">
          <div className="text-sm font-bold flex items-center gap-2">
            <Settings className="w-4 h-4 text-blue-500" />
            <span>Chart Settings &amp; More</span>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl hover:bg-black/5 dark:hover:bg-white/10">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-4 space-y-4">
          <div className="space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Chart Type
            </div>
            <div className="grid grid-cols-3 gap-2">
              {styles.map((s) => {
                const active = chartStyle === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      onChangeStyle(s.id);
                    }}
                    className="py-2 px-2 rounded-xl border text-xs font-semibold cursor-pointer"
                    style={{
                      background: active ? "rgba(41,98,255,0.14)" : "var(--bg-elevated)",
                      borderColor: active ? "#2962ff" : "var(--border-subtle)",
                      color: active ? "#2962ff" : "var(--text-primary)",
                    }}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Scales &amp; Display
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onToggleLog}
                className="py-2 rounded-xl border text-xs font-semibold cursor-pointer"
                style={{
                  background: isLogScale ? "rgba(41,98,255,0.14)" : "var(--bg-elevated)",
                  borderColor: isLogScale ? "#2962ff" : "var(--border-subtle)",
                  color: isLogScale ? "#2962ff" : "var(--text-primary)",
                }}
              >
                Log Scale
              </button>
              <button
                type="button"
                onClick={onTogglePercent}
                className="py-2 rounded-xl border text-xs font-semibold cursor-pointer"
                style={{
                  background: isPercentScale ? "rgba(41,98,255,0.14)" : "var(--bg-elevated)",
                  borderColor: isPercentScale ? "#2962ff" : "var(--border-subtle)",
                  color: isPercentScale ? "#2962ff" : "var(--text-primary)",
                }}
              >
                % Scale
              </button>
              <button
                type="button"
                onClick={onToggleVolume}
                className="py-2 rounded-xl border text-xs font-semibold cursor-pointer"
                style={{
                  background: showVolume ? "rgba(41,98,255,0.14)" : "var(--bg-elevated)",
                  borderColor: showVolume ? "#2962ff" : "var(--border-subtle)",
                  color: showVolume ? "#2962ff" : "var(--text-primary)",
                }}
              >
                Volume
              </button>
            </div>
          </div>

          {/* Replay Cut Options: Tap Candle, Quick Replay, or Date-Wise Cut */}
          <div className="space-y-2 pt-2 border-t" style={{ borderColor: "var(--border-subtle)" }}>
            <div className="text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Bar Replay
            </div>
            <div className="grid grid-cols-2 gap-2">
              {onSelectCutMode && (
                <button
                  type="button"
                  disabled={!canReplay}
                  onClick={() => {
                    onSelectCutMode();
                    onClose();
                  }}
                  className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-40"
                  style={{
                    background: "rgba(41,98,255,0.12)",
                    borderColor: "#2962ff",
                    color: "#2962ff",
                  }}
                >
                  <Scissors className="w-3.5 h-3.5" />
                  <span>Tap Candle Cut</span>
                </button>
              )}
              <button
                type="button"
                disabled={!canReplay}
                onClick={() => {
                  onStartReplay();
                  onClose();
                }}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer disabled:opacity-40"
                style={{
                  background: replayActive ? "rgba(244,63,94,0.12)" : "var(--bg-elevated)",
                  borderColor: replayActive ? "#f43f5e" : "var(--border-subtle)",
                  color: replayActive ? "#f43f5e" : "var(--text-primary)",
                }}
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>{replayActive ? "Exit Replay" : "Quick Replay"}</span>
              </button>
            </div>
            {onCutByDate && (
              <div className="flex items-center gap-2">
                <input
                  type="date"
                  value={cutDate}
                  min={minCandleDate}
                  max={maxCandleDate}
                  onChange={(e) => setCutDate(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl border text-xs bg-transparent focus:outline-none"
                  style={{ borderColor: "var(--border-subtle)" }}
                />
                <button
                  type="button"
                  disabled={!canReplay || !cutDate}
                  onClick={() => {
                    onCutByDate(cutDate);
                    onClose();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold disabled:opacity-40 cursor-pointer whitespace-nowrap"
                >
                  Cut Date
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              onResetView();
              onClose();
            }}
            className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl border text-xs font-bold cursor-pointer"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Chart</span>
          </button>
        </div>
      </div>
    </div>
  );
}
