"use client";

import React, { useEffect, useRef } from "react";
import { parseTimeframeInput } from "@/lib/keyboard/timeframeParser";

interface TimeframeInputProps {
  open: boolean;
  value: string;
  error: string;
  onChange: (val: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}

export function TimeframeInput({
  open,
  value,
  error,
  onChange,
  onSubmit,
  onCancel,
}: TimeframeInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      inputRef.current?.focus();
      const len = value.length;
      inputRef.current?.setSelectionRange(len, len);
    }, 0);
    return () => clearTimeout(t);
  }, [open, value]);

  if (!open) return null;

  const preview = parseTimeframeInput(value);

  return (
    <div
      className="fixed inset-0 z-[115] flex items-center justify-center bg-black/30 pointer-events-auto"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        className="rounded-xl border shadow-2xl px-4 py-3 w-72"
        style={{ background: "#131722", borderColor: error ? "#f23645" : "#2962ff", color: "#d1d4dc" }}
      >
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
          Change Interval
        </div>
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onSubmit();
            } else if (e.key === "Escape") {
              e.preventDefault();
              onCancel();
            }
          }}
          placeholder="e.g. 5, 15, 60, D, W, M"
          className="w-full px-2.5 py-1.5 rounded-lg border bg-[#0d1017] text-lg font-mono font-bold text-white text-center uppercase focus:outline-none"
          style={{ borderColor: error ? "#f23645" : "#2a2e39" }}
          autoComplete="off"
          spellCheck={false}
        />
        <div className="mt-2 min-h-[18px] text-center text-[11px]">
          {error ? (
            <span className="text-rose-400 font-medium">{error}</span>
          ) : preview.ok ? (
            <span className="text-emerald-400 font-semibold">{preview.label} ({preview.interval})</span>
          ) : (
            <span className="text-slate-500">Enter to apply · Esc to cancel</span>
          )}
        </div>
      </div>
    </div>
  );
}
