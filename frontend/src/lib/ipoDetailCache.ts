import { apiFetch } from "@/lib/api";
import type { IPODetailPayload } from "@/lib/ipoTypes";

const _memCache = new Map<string, { data: IPODetailPayload; ts: number }>();
const _inflight = new Map<string, Promise<IPODetailPayload>>();
const TTL_MS = 5 * 60 * 1000;

export function getCachedIpoDetail(slug: string): IPODetailPayload | null {
  const hit = _memCache.get(slug);
  if (!hit) return null;
  if (Date.now() - hit.ts > TTL_MS) {
    _memCache.delete(slug);
    return null;
  }
  return hit.data;
}

export function setCachedIpoDetail(slug: string, data: IPODetailPayload): void {
  _memCache.set(slug, { data, ts: Date.now() });
}

export function fetchIpoDetailFast(slug: string): Promise<IPODetailPayload> {
  const hit = getCachedIpoDetail(slug);
  if (hit) return Promise.resolve(hit);
  const existing = _inflight.get(slug);
  if (existing) return existing;
  const p = apiFetch<IPODetailPayload>(`/api/ipo/${encodeURIComponent(slug)}`)
    .then((d) => {
      setCachedIpoDetail(slug, d);
      return d;
    })
    .finally(() => {
      _inflight.delete(slug);
    });
  _inflight.set(slug, p);
  return p;
}

export function prefetchIpoDetail(slug: string): void {
  if (!slug || getCachedIpoDetail(slug) || _inflight.has(slug)) return;
  void fetchIpoDetailFast(slug).catch(() => {});
}
