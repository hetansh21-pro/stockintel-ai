import { apiFetch, isApiCacheFresh } from "@/lib/api";

let _prefetchStarted = false;

/**
 * Endpoints warmed quietly in the background after initial page paint so
 * switching between any major tab feels instant.
 */
function _buildWarmupQueue(tryLive: boolean): string[] {
  return [
    `/api/dashboard/overview?try_live=${tryLive}`,
    "/api/ipo/overview",
    "/api/ipo/list?status=open&ipo_type=all&search=&sort_by=open_date&sort_dir=asc",
    "/api/ipo/list?status=upcoming&ipo_type=all&search=&sort_by=open_date&sort_dir=asc",
    "/api/ipo/list?status=closed&ipo_type=all&search=&sort_by=open_date&sort_dir=asc",
    "/api/ipo/allotments",
    "/api/ipo/listed",
    "/api/ipo/analytics/historical?fy=all&ipo_type=all&sector=all&gain=all",
    "/api/ipo/list?status=all&ipo_type=all&search=&sort_by=open_date&sort_dir=asc",
    "/api/news",
    "/api/screener/presets",
    "/api/health",
  ];
}

async function _runQueue(urls: string[], concurrency = 2): Promise<void> {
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
      // Small breather between calls so active user interactions always stay snappy
      await new Promise((r) => setTimeout(r, 120));
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, () => worker()));
}

/**
 * Starts a single idle-scheduled background warmup pass per app session.
 */
export function startBackgroundPrefetch(tryLive = false): void {
  if (typeof window === "undefined" || _prefetchStarted) return;
  _prefetchStarted = true;

  const kickOff = () => {
    _runQueue(_buildWarmupQueue(tryLive), 2).catch(() => {});
  };

  const ric = (window as any).requestIdleCallback as
    | ((cb: () => void, opts?: { timeout: number }) => number)
    | undefined;
  if (typeof ric === "function") {
    ric(() => setTimeout(kickOff, 600), { timeout: 2500 });
  } else {
    setTimeout(kickOff, 1200);
  }
}
