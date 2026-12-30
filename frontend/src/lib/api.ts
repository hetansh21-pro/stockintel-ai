export const API_BASE = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export function getApiBase(): string {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.trim().replace(/\/+$/, "");
  }
  if (typeof window !== "undefined") {
    return `${window.location.protocol}//${window.location.hostname}:8000`;
  }
  return "http://127.0.0.1:8000";
}

interface CacheEntry {
  ts: number;
  data: any;
}

interface CachePolicy {
  freshMs: number;
  staleMs: number;
}

const STORAGE_PREFIX = "stockintel_cache_v2:";
const MAX_MEM_ENTRIES = 120;
const MAX_STORAGE_ENTRIES = 60;
const MAX_ENTRY_BYTES = 250_000;

// Drop stale v1 localStorage cache once on startup so updated API shapes show immediately
if (typeof window !== "undefined") {
  try {
    const staleKeys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith("stockintel_cache_v1:")) staleKeys.push(k);
    }
    staleKeys.forEach((k) => window.localStorage.removeItem(k));
  } catch {}
}

const _GET_CACHE = new Map<string, CacheEntry>();
const _INFLIGHT = new Map<string, Promise<any>>();

function _getCachePolicy(cleanPath: string): CachePolicy {
  if (
    cleanPath.startsWith("/api/portfolio") ||
    cleanPath.startsWith("/api/watchlist") ||
    cleanPath.startsWith("/api/auth") ||
    cleanPath.startsWith("/api/reports") ||
    cleanPath.startsWith("/api/documents") ||
    cleanPath.startsWith("/api/alerts") ||
    cleanPath.startsWith("/api/ai/") ||
    cleanPath.startsWith("/api/ipo/watchlist") ||
    cleanPath.includes("/gmp-validation")
  ) {
    return { freshMs: 0, staleMs: 0 };
  }
  if (cleanPath.startsWith("/api/screener/presets")) {
    return { freshMs: 30 * 60_000, staleMs: 24 * 60 * 60_000 };
  }
  if (cleanPath.includes("refresh=1")) {
    return { freshMs: 0, staleMs: 0 };
  }
  if (
    cleanPath.startsWith("/api/ipo/overview") ||
    cleanPath.startsWith("/api/ipo/list") ||
    cleanPath.startsWith("/api/ipo/allotments") ||
    cleanPath.startsWith("/api/ipo/listed") ||
    cleanPath.startsWith("/api/ipo/analytics/")
  ) {
    return { freshMs: 60_000, staleMs: 24 * 60 * 60_000 };
  }
  if (cleanPath.startsWith("/api/ipo/")) {
    return { freshMs: 60_000, staleMs: 24 * 60 * 60_000 };
  }
  if (cleanPath.startsWith("/api/stocks/")) {
    return { freshMs: 3 * 60_000, staleMs: 6 * 60 * 60_000 };
  }
  if (cleanPath.startsWith("/api/dashboard") || cleanPath.startsWith("/api/news")) {
    return { freshMs: 3 * 60_000, staleMs: 6 * 60 * 60_000 };
  }
  if (cleanPath.startsWith("/api/health")) {
    return { freshMs: 60_000, staleMs: 5 * 60_000 };
  }
  return { freshMs: 2 * 60_000, staleMs: 60 * 60_000 };
}

function _readStorage(cleanPath: string): CacheEntry | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${cleanPath}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (!parsed || typeof parsed.ts !== "number" || !("data" in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

function _pruneStorageIfNeeded(): void {
  if (typeof window === "undefined") return;
  try {
    const keys: { key: string; ts: number }[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k || !k.startsWith(STORAGE_PREFIX)) continue;
      let ts = 0;
      try {
        const parsed = JSON.parse(window.localStorage.getItem(k) || "{}");
        ts = typeof parsed.ts === "number" ? parsed.ts : 0;
      } catch {
        ts = 0;
      }
      keys.push({ key: k, ts });
    }
    if (keys.length >= MAX_STORAGE_ENTRIES) {
      keys.sort((a, b) => a.ts - b.ts);
      const removeCount = Math.max(1, keys.length - MAX_STORAGE_ENTRIES + 8);
      for (let i = 0; i < removeCount && i < keys.length; i++) {
        window.localStorage.removeItem(keys[i].key);
      }
    }
  } catch {
    // ignore storage errors
  }
}

function _writeStorage(cleanPath: string, entry: CacheEntry): void {
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(entry);
    if (serialized.length > MAX_ENTRY_BYTES) return;
    _pruneStorageIfNeeded();
    window.localStorage.setItem(`${STORAGE_PREFIX}${cleanPath}`, serialized);
  } catch {
    // On quota exceeded, drop oldest cached entries once and retry
    try {
      _pruneStorageIfNeeded();
      window.localStorage.removeItem(`${STORAGE_PREFIX}${cleanPath}`);
    } catch {
      // ignore
    }
  }
}

function _getEntry(cleanPath: string): CacheEntry | null {
  const mem = _GET_CACHE.get(cleanPath);
  if (mem) return mem;
  const stored = _readStorage(cleanPath);
  if (stored) {
    _GET_CACHE.set(cleanPath, stored);
    return stored;
  }
  return null;
}

function _setEntry(cleanPath: string, data: any): void {
  const entry: CacheEntry = { ts: Date.now(), data };
  _GET_CACHE.set(cleanPath, entry);
  if (_GET_CACHE.size > MAX_MEM_ENTRIES) {
    const firstKey = _GET_CACHE.keys().next().value;
    if (firstKey) _GET_CACHE.delete(firstKey);
  }
  _writeStorage(cleanPath, entry);
}

export function invalidateCachePrefix(prefix: string): void {
  const cleanPrefix = `/${prefix.replace(/^\/+/, "")}`;
  for (const k of Array.from(_GET_CACHE.keys())) {
    if (k.startsWith(cleanPrefix)) _GET_CACHE.delete(k);
  }
  if (typeof window !== "undefined") {
    try {
      const toDelete: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(`${STORAGE_PREFIX}${cleanPrefix}`)) toDelete.push(k);
      }
      toDelete.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // ignore
    }
  }
}

export function clearApiCache(): void {
  _GET_CACHE.clear();
  invalidateCachePrefix("/api/");
}

export function isApiCacheFresh(path: string): boolean {
  const cleanPath = `/${path.replace(/^\/+/, "")}`;
  const policy = _getCachePolicy(cleanPath);
  if (policy.freshMs <= 0) return false;
  const entry = _getEntry(cleanPath);
  return Boolean(entry && Date.now() - entry.ts < policy.freshMs);
}

export function getCachedApi<T = any>(path: string): T | null {
  const cleanPath = `/${path.replace(/^\/+/, "")}`;
  const policy = _getCachePolicy(cleanPath);
  if (policy.staleMs <= 0) return null;
  const entry = _getEntry(cleanPath);
  if (!entry) return null;
  if (Date.now() - entry.ts > policy.staleMs) return null;
  return entry.data as T;
}

function _buildInvalidationPrefix(cleanPath: string): string | null {
  if (cleanPath.startsWith("/api/ipo/")) return "/api/ipo/";
  if (cleanPath.startsWith("/api/screener/")) return "/api/screener/";
  if (cleanPath.startsWith("/api/stocks/")) return "/api/stocks/";
  return null;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const cleanPath = `/${path.replace(/^\/+/, "")}`;
  const method = (options.method || "GET").toUpperCase();
  const policy = method === "GET" && !token ? _getCachePolicy(cleanPath) : { freshMs: 0, staleMs: 0 };

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const doNetworkFetch = (): Promise<T> => {
    const existing = _INFLIGHT.get(cleanPath);
    if (policy.freshMs > 0 && existing) {
      return existing as Promise<T>;
    }
    const execPromise = (async () => {
      const res = await fetch(`${getApiBase()}${cleanPath}`, {
        ...options,
        headers,
      });

      if (!res.ok) {
        let detail = `Request failed (${res.status})`;
        try {
          const errJson = await res.json();
          if (errJson?.detail) detail = errJson.detail;
        } catch {
          // ignore parse failure
        }
        throw new Error(detail);
      }
      const json = await res.json();
      if (policy.freshMs > 0) {
        _setEntry(cleanPath, json);
      } else if (method !== "GET") {
        const inv = _buildInvalidationPrefix(cleanPath);
        if (inv) invalidateCachePrefix(inv);
      }
      return json as T;
    })();

    if (policy.freshMs > 0) {
      _INFLIGHT.set(cleanPath, execPromise);
      return execPromise.finally(() => {
        _INFLIGHT.delete(cleanPath);
      });
    }
    return execPromise;
  };

  if (policy.freshMs > 0) {
    const entry = _getEntry(cleanPath);
    if (entry) {
      const age = Date.now() - entry.ts;
      if (age < policy.freshMs) {
        return entry.data as T;
      }
      if (age < policy.staleMs) {
        // Stale-While-Revalidate: serve cached data instantly, refresh quietly in background
        doNetworkFetch().catch(() => {});
        return entry.data as T;
      }
    }
  }

  return doNetworkFetch();
}

export function formatINR(val: number | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "N/A";
  return (
    "₹" +
    val.toLocaleString("en-IN", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    })
  );
}

export function formatCr(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "N/A";
  return `₹${val.toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr`;
}

export function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "N/A";
  return `${val > 0 ? "+" : ""}${val.toFixed(2)}%`;
}
