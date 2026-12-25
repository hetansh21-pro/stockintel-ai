"use client";

import { useEffect, useState } from "react";
import { getApiBase } from "@/lib/api";

const FX_CACHE_KEY = "stockintel_usdinr_rate_v1";
const FX_TTL_MS = 30 * 60 * 1000; // 30 minutes
const DEFAULT_FALLBACK_USDINR = 85.0;

let _memRate: { value: number; ts: number } | null = null;
let _inflight: Promise<number> | null = null;

function readCachedRate(): number | null {
  const now = Date.now();
  if (_memRate && now - _memRate.ts < FX_TTL_MS && _memRate.value > 0) {
    return _memRate.value;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(FX_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { value?: number; ts?: number };
    if (parsed?.value && parsed.value > 0 && parsed.ts && now - parsed.ts < FX_TTL_MS) {
      _memRate = { value: parsed.value, ts: parsed.ts };
      return parsed.value;
    }
  } catch {}
  return null;
}

export async function fetchUsdInrRate(): Promise<number> {
  const cached = readCachedRate();
  if (cached) return cached;
  if (_inflight) return _inflight;

  _inflight = fetch(`${getApiBase()}/api/stocks/USDINR=X/live-tick`, { cache: "no-store" })
    .then(async (res) => {
      if (!res.ok) throw new Error("fx fetch failed");
      const d = await res.json();
      const val = Number(d?.price);
      if (Number.isFinite(val) && val > 20 && val < 300) {
        const entry = { value: +val.toFixed(2), ts: Date.now() };
        _memRate = entry;
        try {
          localStorage.setItem(FX_CACHE_KEY, JSON.stringify(entry));
        } catch {}
        return entry.value;
      }
      return DEFAULT_FALLBACK_USDINR;
    })
    .catch(() => DEFAULT_FALLBACK_USDINR)
    .finally(() => {
      _inflight = null;
    });

  return _inflight;
}

export function useUsdInrRate(): number {
  const [rate, setRate] = useState<number>(() => readCachedRate() ?? DEFAULT_FALLBACK_USDINR);

  useEffect(() => {
    let alive = true;
    fetchUsdInrRate().then((r) => {
      if (alive && r > 0) setRate(r);
    });
    return () => {
      alive = false;
    };
  }, []);

  return rate;
}

export function formatUSD(value: number | null | undefined, decimals = 2): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  const num = Number(value);
  return `$${num.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

export function inrToUsd(inr: number, usdInrRate: number): number {
  return usdInrRate > 0 ? +(inr / usdInrRate).toFixed(2) : inr;
}

export function usdToInr(usd: number, usdInrRate: number): number {
  return usdInrRate > 0 ? +(usd * usdInrRate).toFixed(2) : usd;
}
