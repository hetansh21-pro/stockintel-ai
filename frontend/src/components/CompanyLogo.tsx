"use client";

import React, { useEffect, useState } from "react";
import { getApiBase } from "@/lib/api";

const KNOWN_DOMAINS: Record<string, string> = {
  TCS: "tata.com",
  INFY: "infosys.com",
  HCLTECH: "hcltech.com",
  HDFCBANK: "hdfcbank.com",
  ICICIBANK: "icicibank.com",
  RELIANCE: "ril.com",
  ITC: "itcportal.com",
  HINDUNILVR: "hul.co.in",
  SUNPHARMA: "sunpharma.com",
  TATAMOTORS: "tatamotors.com",
  BAJFINANCE: "bajajfinserv.in",
  IDEA: "myvi.in",
  SBIN: "sbi.co.in",
  WIPRO: "wipro.com",
  MARUTI: "marutisuzuki.com",
  TITAN: "titan.co.in",
  BHARTIARTL: "airtel.in",
  LT: "larsentoubro.com",
  AXISBANK: "axisbank.com",
  KOTAKBANK: "kotak.com",
  ASIANPAINT: "asianpaints.com",
  ZOMATO: "zomato.com",
  ETERNAL: "zomato.com",
  ADANIENT: "adani.com",
  TATASTEEL: "tatasteel.com",
  TECHM: "techmahindra.com",
  NTPC: "ntpc.co.in",
  ONGC: "ongcindia.com",
  POWERGRID: "powergrid.in",
  ULTRACEMCO: "ultratechcement.com",
  NESTLEIND: "nestle.in",
  BAJAJFINSV: "bajajfinserv.in",
  MOTHERSON: "motherson.com",
  TRENT: "trentlimited.com",
  DMART: "dmartindia.com",
  VEDL: "vedantalimited.com",
  HAL: "hal-india.co.in",
  BEL: "bel-india.in",
  COALINDIA: "coalindia.in",
  JSWSTEEL: "jsw.in",
  HINDALCO: "hindalco.com",
  CIPLA: "cipla.com",
  DRREDDY: "drreddys.com",
  DIVISLAB: "divislabs.com",
  BAJAJAUTO: "bajajauto.com",
  "BAJAJ-AUTO": "bajajauto.com",
  M_M: "mahindra.com",
  "M&M": "mahindra.com",
  EICHERMOT: "eichermotors.com",
  INDUSINDBK: "indusind.com",
  ADANIPORTS: "adaniports.com",
  GRASIM: "grasim.com",
  TATAPOWER: "tatapower.com",
  TATACONSUM: "tataconsumer.com",
  PNB: "pnbindia.in",
  BANKBARODA: "bankofbaroda.in",
  CANBK: "canarabank.com",
  INDIGO: "goindigo.in",
  DLF: "dlf.in",
  SIEMENS: "siemens.com",
  ABB: "abb.com",
  PIDILITIND: "pidilite.com",
  HAVELLS: "havells.com",
  IRCTC: "irctc.co.in",
  SUZLON: "suzlon.com",
  PAYTM: "paytm.com",
  NYKAA: "nykaa.com",
  POLICYBZR: "policybazaar.com",
  RENTOMOJO: "rentomojo.com",
  TEAMLEASE: "teamleasegroup.com",
  QUESS: "quesscorp.com",
  SIS: "sisindia.com",
};

const PALETTE = [
  "bg-indigo-600 text-white border-indigo-700/30",
  "bg-emerald-600 text-white border-emerald-700/30",
  "bg-blue-600 text-white border-blue-700/30",
  "bg-amber-600 text-white border-amber-700/30",
  "bg-rose-600 text-white border-rose-700/30",
  "bg-violet-600 text-white border-violet-700/30",
  "bg-teal-600 text-white border-teal-700/30",
  "bg-cyan-700 text-white border-cyan-800/30",
];

function extractDomain(website?: string | null, symbol?: string): string | null {
  const cleanSym = (symbol || "").replace(/\.(NS|BO)$/i, "").toUpperCase();
  if (cleanSym && KNOWN_DOMAINS[cleanSym]) {
    return KNOWN_DOMAINS[cleanSym];
  }
  if (!website) return null;
  try {
    const cleaned = website.startsWith("http") ? website : `https://${website}`;
    const u = new URL(cleaned);
    const host = u.hostname.replace(/^www\./, "").toLowerCase();
    if (!host || host.includes("nseindia.com") || host.includes("bseindia.com")) {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}

function getBadgeColor(symbol?: string, name?: string): string {
  const key = (symbol || name || "A").toUpperCase();
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}

const FAIL_CACHE_KEY = "stockintel_logo_fail_v3";
const LOGO_CACHE_BUST = "6";
const FAIL_TTL_MS = 5 * 60 * 1000;
const _memFailCache = new Map<string, number>();

function isRecentlyFailed(sym: string): boolean {
  const now = Date.now();
  const memTs = _memFailCache.get(sym);
  if (memTs && now - memTs < FAIL_TTL_MS) return true;
  if (typeof window === "undefined") return false;
  try {
    const raw = localStorage.getItem(FAIL_CACHE_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, number>;
    const ts = map[sym];
    if (ts && now - ts < FAIL_TTL_MS) {
      _memFailCache.set(sym, ts);
      return true;
    }
  } catch {}
  return false;
}

function markLogoFailed(sym: string): void {
  const now = Date.now();
  _memFailCache.set(sym, now);
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem(FAIL_CACHE_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {};
    map[sym] = now;
    localStorage.setItem(FAIL_CACHE_KEY, JSON.stringify(map));
  } catch {}
}

export function CompanyLogo({
  symbol,
  name,
  website,
  initials,
  size = "md",
  className = "",
}: {
  symbol: string;
  name?: string;
  website?: string | null;
  initials?: string;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
}) {
  const [mounted, setMounted] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const domain = extractDomain(website, symbol);
  const cleanSym = (symbol || "").replace(/\.(NS|BO)$/i, "").toUpperCase();
  const fallbackText = (initials || cleanSym.slice(0, 3) || (name || "?").slice(0, 2)).toUpperCase();

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setImgFailed(cleanSym ? isRecentlyFailed(cleanSym) : false);
  }, [domain, cleanSym]);

  const sizeClass =
    size === "xs"
      ? "h-6 w-6 text-[10px] rounded-md"
      : size === "sm"
      ? "h-8 w-8 text-xs rounded-lg"
      : size === "md"
      ? "h-10 w-10 text-xs rounded-xl"
      : size === "lg"
      ? "h-12 w-12 text-sm rounded-xl"
      : "h-14 w-14 text-base rounded-2xl";

  // Keep cache key stable across Search, Home, Watchlist, Screener, and Detail pages
  const canFetchLogo = mounted && !imgFailed && Boolean(cleanSym);
  const qs = new URLSearchParams();
  qs.set("v", LOGO_CACHE_BUST);
  if (domain) qs.set("domain", domain);
  if (name && !domain) qs.set("name", name);
  const src = canFetchLogo
    ? `${getApiBase()}/api/logo/${encodeURIComponent(cleanSym)}?${qs.toString()}`
    : null;

  if (src) {
    return (
      <div
        className={`relative shrink-0 overflow-hidden bg-white border border-slate-200 dark:border-slate-700 flex items-center justify-center p-1 shadow-xs ${sizeClass} ${className}`}
        title={name || symbol}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={name || symbol}
          className="h-full w-full object-contain rounded-sm"
          onError={() => {
            if (cleanSym) markLogoFailed(cleanSym);
            setImgFailed(true);
          }}
          decoding="async"
        />
      </div>
    );
  }

  return (
    <div
      className={`shrink-0 flex items-center justify-center font-bold tracking-tight border shadow-xs ${getBadgeColor(
        cleanSym,
        name
      )} ${sizeClass} ${className}`}
      title={name || symbol}
    >
      {fallbackText}
    </div>
  );
}
