"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Search, X } from "lucide-react";
import {
  SHORTCUT_CATEGORIES,
  SHORTCUT_DEFINITIONS,
  formatShortcutForPlatform,
} from "@/lib/keyboard/shortcuts";

interface ShortcutHelpDialogProps {
  open: boolean;
  onClose: () => void;
}

export function ShortcutHelpDialog({ open, onClose }: ShortcutHelpDialogProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery("");
      return;
    }
    const t = setTimeout(() => inputRef.current?.focus(), 10);
    return () => clearTimeout(t);
  }, [open]);

  const grouped = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SHORTCUT_CATEGORIES.map((category) => {
      const items = SHORTCUT_DEFINITIONS.filter((s) => {
        if (s.category !== category) return false;
        if (!q) return true;
        return (
          s.label.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          s.combo.toLowerCase().includes(q) ||
          (s.aliases || []).some((a) => a.toLowerCase().includes(q))
        );
      });
      return { category, items };
    }).filter((g) => g.items.length > 0);
  }, [query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[120] flex items-center justify-center px-3 bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <div
        className="w-full max-w-2xl rounded-xl border shadow-2xl overflow-hidden flex flex-col max-h-[82vh]"
        style={{ background: "#131722", borderColor: "#2a2e39", color: "#d1d4dc" }}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: "#2a2e39" }}>
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-blue-400" />
            <h2 className="text-sm font-bold text-white">Keyboard Shortcuts</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
            aria-label="Close shortcuts help"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2 px-4 py-2.5 border-b" style={{ borderColor: "#2a2e39" }}>
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search shortcuts (e.g. trendline, log, fib, timeframe)..."
            className="flex-1 bg-transparent text-xs text-white placeholder:text-slate-500 focus:outline-none"
          />
        </div>

        <div className="overflow-y-auto px-4 py-3 space-y-4 flex-1">
          {grouped.length === 0 ? (
            <div className="text-center py-8 text-xs text-slate-400">
              No shortcuts match &ldquo;{query}&rdquo;
            </div>
          ) : (
            grouped.map(({ category, items }) => (
              <div key={category}>
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  {category}
                </div>
                <div className="rounded-lg border divide-y" style={{ borderColor: "#2a2e39" }}>
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="px-3 py-2 flex items-center justify-between gap-3"
                      style={{ borderColor: "#2a2e39" }}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-white">{item.label}</div>
                        <div className="text-[11px] text-slate-400 truncate">{item.description}</div>
                      </div>
                      <kbd
                        className="shrink-0 px-2 py-0.5 rounded border text-[10px] font-mono font-semibold text-slate-200 whitespace-nowrap"
                        style={{ borderColor: "#363a45", background: "#1e222d" }}
                      >
                        {formatShortcutForPlatform(item)}
                      </kbd>
                    </div>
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
