"use client";

import { apiFetch } from "@/lib/api";

const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const _memSearch = new Map<string, { ts: number; results: any[] }>();
const _inflight = new Map<string, Promise<any[]>>();

function scoreMatch(item: any, qLower: string): number {
  const sym = String(item?.symbol || "").toLowerCase();
  const name = String(item?.company_name || item?.short_name || "").toLowerCase();
  if (!qLower) return 0;
  if (sym === qLower) return 1000;
  if (sym.startsWith(qLower)) return 800;
  if (name.startsWith(qLower)) return 650;
  if (sym.includes(qLower)) return 450;
  if (name.includes(qLower)) return 300;
  return 100;
}

export function rankSearchResults<T = any>(items: T[], query: string): T[] {
  const qLower = (query || "").trim().toLowerCase();
  if (!qLower || items.length <= 1) return items;
  return [...items].sort((a, b) => scoreMatch(b, qLower) - scoreMatch(a, qLower));
}

export function getInstantCachedSearch(query: string, includeLive: boolean): any[] | null {
  const key = `${query.trim().toLowerCase()}::${includeLive ? "1" : "0"}`;
  const now = Date.now();
  const exact = _memSearch.get(key);
  if (exact && now - exact.ts < SEARCH_CACHE_TTL_MS) {
    return exact.results;
  }
  // Instant prefix filter fallback from any cached shorter query
  const qLower = query.trim().toLowerCase();
  if (qLower.length >= 2) {
    for (let len = qLower.length - 1; len >= 1; len--) {
      const pKey = `${qLower.slice(0, len)}::${includeLive ? "1" : "0"}`;
      const hit = _memSearch.get(pKey);
      if (hit && now - hit.ts < SEARCH_CACHE_TTL_MS && hit.results.length > 0) {
        const filtered = hit.results.filter((it) => {
          const hay = `${it?.symbol || ""} ${it?.company_name || ""} ${it?.short_name || ""}`.toLowerCase();
          return hay.includes(qLower);
        });
        if (filtered.length > 0) {
          return rankSearchResults(filtered, qLower);
        }
      }
    }
  }
  return null;
}

export async function fastSearchStocks(query: string, includeLive = true): Promise<any[]> {
  const trimmed = (query || "").trim();
  const key = `${trimmed.toLowerCase()}::${includeLive ? "1" : "0"}`;
  const now = Date.now();
  const exact = _memSearch.get(key);
  if (exact && now - exact.ts < SEARCH_CACHE_TTL_MS) {
    return exact.results;
  }
  const pending = _inflight.get(key);
  if (pending) return pending;

  const p = apiFetch<{ results: any[] }>(
    `/api/stocks/search?q=${encodeURIComponent(trimmed)}&include_live=${includeLive}`
  )
    .then((res) => {
      const ranked = rankSearchResults(Array.isArray(res?.results) ? res.results : [], trimmed);
      _memSearch.set(key, { ts: Date.now(), results: ranked });
      return ranked;
    })
    .finally(() => {
      _inflight.delete(key);
    });

  _inflight.set(key, p);
  return p;
}
