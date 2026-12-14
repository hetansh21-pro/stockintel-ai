"use client";

import React, { useEffect, useState } from "react";
import { TrendingUp } from "lucide-react";
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatINR } from "@/lib/api";
import { pickBi } from "@/lib/i18n";

const RANGES = [
  { key: "1m", en: "1M", hi: "1M" },
  { key: "6m", en: "6M", hi: "6M" },
  { key: "1y", en: "1Y", hi: "1Y" },
  { key: "3y", en: "3Y", hi: "3Y" },
  { key: "5y", en: "5Y", hi: "5Y" },
  { key: "10y", en: "10Y", hi: "10Y" },
  { key: "max", en: "MAX (Launch)", hi: "MAX (Launch Se)" },
];

export function ScreenerPriceChart({ symbol }: { symbol: string }) {
  const { lang } = useApp();
  const [range, setRange] = useState<string>("max");
  const [chartData, setChartData] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [showDma50, setShowDma50] = useState<boolean>(true);
  const [showDma200, setShowDma200] = useState<boolean>(true);
  const [showVolume, setShowVolume] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch(`/api/stocks/${symbol}/price-history?range=${range}`)
      .then((res) => {
        if (active) setChartData(res);
      })
      .catch(() => {
        if (active) setChartData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [symbol, range]);

  const points: any[] = chartData?.points || [];
  const retPct = chartData?.return_pct;
  const isPositive = retPct !== null && retPct !== undefined ? retPct >= 0 : true;

  return (
    <div
      className="rounded-2xl border p-5 shadow-xs space-y-4"
      style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
    >
      {/* Title + Launch-to-Now Summary */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-indigo-600" />
            <h2 className="text-base font-bold">
              {lang === "hi"
                ? `${symbol} Price Chart (Launch Se Abhi Tak — Screener Style)`
                : `${symbol} Historical Price Chart (Screener Style)`}
            </h2>
          </div>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            {lang === "hi"
              ? "Company ke shuruat (listing) se lekar aaj tak share ka price kaise badla, 50 DMA aur 200 DMA ke saath."
              : "Share price journey from listing/selected period to today with 50-DMA, 200-DMA, and Volume."}
          </p>
        </div>

        {chartData?.latest_price != null && (
          <div className="flex flex-wrap items-center gap-3 text-xs tabular-nums">
            <div className="px-2.5 py-1 rounded-lg border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              <span style={{ color: "var(--text-muted)" }}>
                {chartData.earliest_date}:{" "}
              </span>
              <strong>{formatINR(chartData.earliest_price)}</strong>
              <span className="mx-1.5">→</span>
              <strong>{formatINR(chartData.latest_price)}</strong>
            </div>
            {retPct !== null && retPct !== undefined && (
              <span
                className={`px-2.5 py-1 rounded-lg font-bold ${
                  isPositive ? "bg-emerald-500/15 text-emerald-600" : "bg-rose-500/15 text-rose-500"
                }`}
              >
                {retPct > 0 ? `+${retPct.toLocaleString("en-IN")}%` : `${retPct.toLocaleString("en-IN")}%`}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Controls: Timeframe Ranges + Overlay Toggles */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border p-1"
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
        >
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              className="px-2.5 py-1 rounded-lg text-xs font-semibold transition cursor-pointer"
              style={
                range === r.key
                  ? { background: "var(--accent)", color: "#ffffff" }
                  : { color: "var(--text-secondary)" }
              }
            >
              {lang === "hi" ? r.hi : r.en}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold"
            style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" />
            <span>Price</span>
          </span>
          <button
            type="button"
            onClick={() => setShowDma50((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition cursor-pointer"
            style={{
              borderColor: showDma50 ? "#f59e0b" : "var(--border-subtle)",
              background: showDma50 ? "rgba(245,158,11,0.12)" : "var(--bg-elevated)",
              color: showDma50 ? "#d97706" : "var(--text-muted)",
            }}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
            <span>50 DMA</span>
          </button>
          <button
            type="button"
            onClick={() => setShowDma200((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition cursor-pointer"
            style={{
              borderColor: showDma200 ? "#10b981" : "var(--border-subtle)",
              background: showDma200 ? "rgba(16,185,129,0.12)" : "var(--bg-elevated)",
              color: showDma200 ? "#059669" : "var(--text-muted)",
            }}
          >
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span>200 DMA</span>
          </button>
          <button
            type="button"
            onClick={() => setShowVolume((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border font-semibold transition cursor-pointer"
            style={{
              borderColor: showVolume ? "#6366f1" : "var(--border-subtle)",
              background: showVolume ? "rgba(99,102,241,0.1)" : "var(--bg-elevated)",
              color: showVolume ? "var(--accent)" : "var(--text-muted)",
            }}
          >
            <span>Volume</span>
          </button>
        </div>
      </div>

      {/* Main Chart */}
      {loading ? (
        <div
          className="h-72 rounded-xl border flex items-center justify-center text-xs animate-pulse"
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}
        >
          {lang === "hi" ? "Price chart load ho raha hai..." : "Loading historical price & DMA chart..."}
        </div>
      ) : points.length === 0 ? (
        <div
          className="h-52 rounded-xl border flex items-center justify-center text-xs p-4 text-center"
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}
        >
          {chartData?.trend_note ? pickBi(lang, chartData.trend_note) : "Price history unavailable."}
        </div>
      ) : (
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={points} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="priceAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
              <XAxis
                dataKey="date"
                stroke="#64748b"
                fontSize={11}
                minTickGap={36}
                tickFormatter={(d: string) => (range === "10y" || range === "max" ? d.slice(0, 4) : d.slice(2, 7))}
              />
              <YAxis
                yAxisId="price"
                stroke="#64748b"
                fontSize={11}
                domain={["auto", "auto"]}
                tickFormatter={(v: number) => `₹${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
              />
              <YAxis yAxisId="vol" orientation="right" hide domain={[0, (dataMax: number) => (dataMax || 1) * 4]} />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--tooltip-bg)",
                  borderColor: "var(--tooltip-border)",
                  color: "var(--tooltip-fg)",
                  borderRadius: 10,
                  fontSize: 12,
                }}
                formatter={(value: any, name: any) => {
                  if (name === "Volume" && typeof value === "number") {
                    return [value.toLocaleString("en-IN"), "Volume"];
                  }
                  if (typeof value === "number") {
                    return [`₹${value.toLocaleString("en-IN")}`, String(name)];
                  }
                  return [value, String(name)];
                }}
              />
              {showVolume && (
                <Bar yAxisId="vol" dataKey="volume" name="Volume" fill="rgba(99,102,241,0.22)" radius={[2, 2, 0, 0]} />
              )}
              <Area
                yAxisId="price"
                type="monotone"
                dataKey="price"
                name="Price"
                stroke="#4f46e5"
                strokeWidth={2}
                fill="url(#priceAreaGrad)"
                dot={false}
              />
              {showDma50 && (
                <Line yAxisId="price" type="monotone" dataKey="dma50" name="50 DMA" stroke="#f59e0b" strokeWidth={1.6} dot={false} connectNulls />
              )}
              {showDma200 && (
                <Line yAxisId="price" type="monotone" dataKey="dma200" name="200 DMA" stroke="#10b981" strokeWidth={1.8} dot={false} connectNulls />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Range Stats & Simple Hinglish Explanation */}
      {points.length > 0 && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
            <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              <span style={{ color: "var(--text-muted)" }}>{lang === "hi" ? "Period High:" : "Period High:"} </span>
              <strong>{formatINR(chartData?.high_in_range)}</strong>
            </div>
            <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              <span style={{ color: "var(--text-muted)" }}>{lang === "hi" ? "Period Low:" : "Period Low:"} </span>
              <strong>{formatINR(chartData?.low_in_range)}</strong>
            </div>
            <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              <span style={{ color: "var(--text-muted)" }}>50 DMA: </span>
              <strong>{chartData?.latest_dma50 != null ? formatINR(chartData.latest_dma50) : "N/A"}</strong>
            </div>
            <div className="rounded-lg border px-3 py-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              <span style={{ color: "var(--text-muted)" }}>200 DMA: </span>
              <strong>{chartData?.latest_dma200 != null ? formatINR(chartData.latest_dma200) : "N/A"}</strong>
            </div>
          </div>

          <div
            className="rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed space-y-1"
            style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
          >
            <div>
              <strong style={{ color: "var(--text-primary)" }}>
                {lang === "hi" ? "Chart Ka Matlab (Simple Samajh): " : "Chart Trend Summary: "}
              </strong>
              {pickBi(lang, chartData.trend_note)}
            </div>
            <div style={{ color: "var(--text-muted)" }}>
              {lang === "hi"
                ? "DMA (Daily Moving Average) kya hai? 50 DMA pichle 50 trading dino ka average price dikhata hai (short-term trend) aur 200 DMA 200 dino ka average (long-term trend). Jab share price 200 DMA ke upar rehta hai toh lamba trend strong maana jata hai."
                : "What are 50 DMA & 200 DMA? They track the 50-day (short-term) and 200-day (long-term) average price. Staying above the 200-DMA generally signals a healthy long-term uptrend."}
              {chartData?.source ? ` · Source: ${chartData.source}` : ""}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
