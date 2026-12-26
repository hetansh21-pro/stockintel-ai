"use client";

import React from "react";

function Bar({ className = "", style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <div
      className={`animate-pulse rounded-sm ${className}`}
      style={{ background: "var(--bg-elevated)", ...style }}
    />
  );
}

export function PageSkeleton({ cards = 4, rows = 6 }: { cards?: number; rows?: number }) {
  return (
    <div className="space-y-4 w-full" aria-busy="true" aria-label="Loading">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Bar className="h-6 w-52" />
          <Bar className="h-3.5 w-72" />
        </div>
        <Bar className="h-8 w-36" />
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {Array.from({ length: cards }).map((_, i) => (
          <div
            key={i}
            className="rounded-sm border p-3.5 space-y-2"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <Bar className="h-3 w-20" />
            <Bar className="h-6 w-28" />
          </div>
        ))}
      </div>

      {/* Main table / panel */}
      <div
        className="rounded-sm border overflow-hidden"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-3"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <Bar className="h-4 w-44" />
          <Bar className="h-7 w-40" />
        </div>
        <div className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="px-4 py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <Bar className="h-8 w-8 shrink-0" />
                <div className="space-y-1.5 flex-1">
                  <Bar className="h-3.5 w-40 max-w-full" />
                  <Bar className="h-2.5 w-24" />
                </div>
              </div>
              <Bar className="h-4 w-20 shrink-0" />
              <Bar className="h-4 w-16 shrink-0 hidden sm:block" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DetailPageSkeleton() {
  return (
    <div className="space-y-4 w-full" aria-busy="true" aria-label="Loading details">
      <Bar className="h-4 w-32" />

      {/* Hero header */}
      <div
        className="rounded-sm border p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-3">
          <Bar className="h-12 w-12 shrink-0" />
          <div className="space-y-2">
            <Bar className="h-5 w-52" />
            <Bar className="h-3 w-36" />
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2 w-full lg:w-80">
          <Bar className="h-12 w-full" />
          <Bar className="h-12 w-full" />
          <Bar className="h-12 w-full" />
        </div>
      </div>

      {/* Tab strip */}
      <div className="flex items-center gap-4 border-b pb-2" style={{ borderColor: "var(--border-subtle)" }}>
        {Array.from({ length: 6 }).map((_, i) => (
          <Bar key={i} className="h-4 w-16 shrink-0" />
        ))}
      </div>

      {/* Content cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div
          className="rounded-sm border p-4 h-56 space-y-3"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <Bar className="h-4 w-36" />
          <Bar className="h-40 w-full" />
        </div>
        <div
          className="rounded-sm border p-4 h-56 space-y-3"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <Bar className="h-4 w-36" />
          <Bar className="h-40 w-full" />
        </div>
      </div>
    </div>
  );
}

export function ChartPageSkeleton() {
  return (
    <div
      className="flex h-full w-full flex-col overflow-hidden"
      style={{ background: "var(--bg-app)" }}
      aria-busy="true"
      aria-label="Loading chart"
    >
      {/* Top toolbar */}
      <div
        className="h-11 shrink-0 border-b px-3 flex items-center gap-3"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <Bar className="h-6 w-28" />
        <Bar className="h-6 w-20" />
        <Bar className="h-6 w-48 hidden sm:block" />
        <div className="flex-1" />
        <Bar className="h-6 w-24" />
      </div>

      {/* Body */}
      <div className="flex flex-1 min-h-0">
        {/* Left drawing rail */}
        <div
          className="hidden sm:flex w-11 shrink-0 border-r flex-col items-center gap-3 py-3"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          {Array.from({ length: 8 }).map((_, i) => (
            <Bar key={i} className="h-6 w-6" />
          ))}
        </div>

        {/* Main candle canvas */}
        <div className="flex-1 p-4 flex flex-col justify-between">
          <div className="flex items-center gap-3">
            <Bar className="h-5 w-24" />
            <Bar className="h-5 w-20" />
            <Bar className="h-4 w-40 hidden sm:block" />
          </div>
          <div className="flex-1 flex items-end justify-around gap-1.5 py-6">
            {Array.from({ length: 28 }).map((_, i) => (
              <Bar
                key={i}
                className="w-2.5 sm:w-3.5"
                style={{ height: `${22 + ((i * 19) % 62)}%` }}
              />
            ))}
          </div>
        </div>

        {/* Right panel */}
        <div
          className="hidden lg:flex w-80 shrink-0 border-l flex-col gap-2.5 p-3"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <Bar className="h-7 w-full" />
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-2 py-1">
              <div className="flex items-center gap-2">
                <Bar className="h-6 w-6" />
                <Bar className="h-3.5 w-20" />
              </div>
              <Bar className="h-3.5 w-14" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
