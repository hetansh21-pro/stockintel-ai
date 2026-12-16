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

const _GET_CACHE = new Map<string, { ts: number; data: any }>();
const _INFLIGHT = new Map<string, Promise<any>>();

function _getCacheTtlMs(cleanPath: string): number {
  if (
    cleanPath.startsWith("/api/portfolio") ||
    cleanPath.startsWith("/api/watchlist") ||
    cleanPath.startsWith("/api/auth") ||
    cleanPath.startsWith("/api/reports")
  ) {
    return 0;
  }
  if (cleanPath.startsWith("/api/stocks/")) return 120_000;
  if (cleanPath.startsWith("/api/dashboard") || cleanPath.startsWith("/api/news")) return 60_000;
  return 30_000;
}

export async function apiFetch<T = any>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const cleanPath = `/${path.replace(/^\/+/, "")}`;
  const method = (options.method || "GET").toUpperCase();
  const ttlMs = method === "GET" && !token ? _getCacheTtlMs(cleanPath) : 0;

  if (ttlMs > 0) {
    const cached = _GET_CACHE.get(cleanPath);
    if (cached && Date.now() - cached.ts < ttlMs) {
      return cached.data as T;
    }
    const existing = _INFLIGHT.get(cleanPath);
    if (existing) {
      return existing as Promise<T>;
    }
  }

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };
  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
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
    if (ttlMs > 0) {
      _GET_CACHE.set(cleanPath, { ts: Date.now(), data: json });
      if (_GET_CACHE.size > 120) {
        const firstKey = _GET_CACHE.keys().next().value;
        if (firstKey) _GET_CACHE.delete(firstKey);
      }
    }
    return json as T;
  })();

  if (ttlMs > 0) {
    _INFLIGHT.set(cleanPath, execPromise);
    try {
      return await execPromise;
    } finally {
      _INFLIGHT.delete(cleanPath);
    }
  }
  return execPromise;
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
