import { apiFetch, getApiBase, isApiCacheFresh } from "@/lib/api";

let _prefetchStarted = false;
let _keepAliveTimer: ReturnType<typeof setInterval> | null = null;

/**
 * Endpoints warmed immediately in the background on app boot & resume
 * so opening any tab (especially IPO Hub, Home, Listed) feels instant.
 */
function _buildWarmupQueue(tryLive: boolean): string[] {
  return [
    "/api/health",
    "/api/ipo/overview",
    "/api/ipo/list?status=all&ipo_type=all&search=&sort_by=open_date&sort_dir=asc",
    "/api/ipo/listed",
    "/api/ipo/allotments",
    `/api/dashboard/overview?try_live=${tryLive}`,
    "/api/ipo/analytics/historical?fy=all&ipo_type=all&sector=all&gain=all",
    "/api/news",
    "/api/screener/presets",
  ];
}

async function _runQueue(urls: string[], concurrency = 3): Promise<void> {
  const pending = urls.filter((u) => !isApiCacheFresh(u));
  if (pending.length === 0) return;

  let idx = 0;
  const worker = async () => {
    while (idx < pending.length) {
      const target = pending[idx++];
      try {
        await apiFetch(target);
      } catch {
        // Silent background warmup — never disturb the user
      }
      await new Promise((r) => setTimeout(r, 60));
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, () => worker()));
}

/**
 * Starts immediate background warmup, auto-rewarms whenever the user reopens/resumes the app,
 * and sends a lightweight /api/health keep-alive ping every 8 minutes while visible so the server stays warm.
 */
export function startBackgroundPrefetch(tryLive = false): void {
  if (typeof window === "undefined" || _prefetchStarted) return;
  _prefetchStarted = true;

  const kickOff = () => {
    _runQueue(_buildWarmupQueue(tryLive), 3).catch(() => {});
  };

  setTimeout(kickOff, 120);

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      kickOff();
    }
  });

  if (!_keepAliveTimer) {
    _keepAliveTimer = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetch(`${getApiBase()}/api/health`, { cache: "no-store" }).catch(() => {});
      }
    }, 8 * 60 * 1000);
  }
}
