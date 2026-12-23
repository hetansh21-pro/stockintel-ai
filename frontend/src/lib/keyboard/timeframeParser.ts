export interface ParsedTimeframeResult {
  ok: boolean;
  interval?: string;
  label?: string;
  error?: string;
}

const SHORTCUT_MAP: Record<string, { interval: string; label: string }> = {
  "1": { interval: "1m", label: "1 minute" },
  "2": { interval: "2m", label: "2 minutes" },
  "3": { interval: "3m", label: "3 minutes" },
  "5": { interval: "5m", label: "5 minutes" },
  "10": { interval: "10m", label: "10 minutes" },
  "15": { interval: "15m", label: "15 minutes" },
  "30": { interval: "30m", label: "30 minutes" },
  "45": { interval: "45m", label: "45 minutes" },
  "60": { interval: "1h", label: "1 hour" },
  "120": { interval: "2h", label: "2 hours" },
  "240": { interval: "4h", label: "4 hours" },
  d: { interval: "1d", label: "1 day" },
  "1d": { interval: "1d", label: "1 day" },
  w: { interval: "1wk", label: "1 week" },
  "1w": { interval: "1wk", label: "1 week" },
  "1wk": { interval: "1wk", label: "1 week" },
  m: { interval: "1mo", label: "1 month" },
  "1mo": { interval: "1mo", label: "1 month" },
};

/**
 * Parses TradingView-style keyboard timeframe entries into backend-supported OHLCV intervals.
 * Supports pure numbers (minutes, e.g. 1, 3, 5, 15, 60, 120, 125, 240), D/W/M, and custom units (2m, 10m, 2d, 3w, 3mo).
 */
export function parseTimeframeInput(rawInput: string): ParsedTimeframeResult {
  const clean = (rawInput || "").trim().toLowerCase().replace(/\s+/g, "");
  if (!clean) {
    return { ok: false, error: "Enter a timeframe (e.g. 5, 15, 60, D, W, M)" };
  }

  if (SHORTCUT_MAP[clean]) {
    const hit = SHORTCUT_MAP[clean];
    return { ok: true, interval: hit.interval, label: hit.label };
  }

  // Pure numeric entry => minutes (e.g. 7 -> 7m, 125 -> 125m)
  if (/^\d+$/.test(clean)) {
    const mins = parseInt(clean, 10);
    if (mins < 1 || mins > 240) {
      return { ok: false, error: `Unsupported minute interval "${clean}" (allowed: 1–240 minutes)` };
    }
    if (mins === 60) return { ok: true, interval: "1h", label: "1 hour" };
    if (mins % 60 === 0) {
      const hrs = mins / 60;
      return { ok: true, interval: `${hrs}h`, label: `${hrs} hour${hrs > 1 ? "s" : ""}` };
    }
    return { ok: true, interval: `${mins}m`, label: `${mins} minute${mins > 1 ? "s" : ""}` };
  }

  // Explicit unit syntax: 2m, 10m, 125m, 2h, 4h, 2d, 3w, 3wk, 2mo
  const m = clean.match(/^(\d+)(min|mins|minute|minutes|m|hr|hrs|hour|hours|h|day|days|d|week|weeks|wk|w|month|months|mo)$/);
  if (!m) {
    return { ok: false, error: `Unsupported interval "${rawInput.trim()}". Try 5, 15, 60, 125m, 2d, 3w, D, W, M.` };
  }

  const qty = parseInt(m[1], 10);
  const unitRaw = m[2];
  if (qty < 1) {
    return { ok: false, error: "Interval value must be at least 1" };
  }

  if (unitRaw === "m" || unitRaw.startsWith("min")) {
    if (qty > 240) return { ok: false, error: "Minute interval cannot exceed 240m" };
    if (qty === 60) return { ok: true, interval: "1h", label: "1 hour" };
    return { ok: true, interval: `${qty}m`, label: `${qty} minute${qty > 1 ? "s" : ""}` };
  }

  if (unitRaw === "h" || unitRaw.startsWith("hr") || unitRaw.startsWith("hour")) {
    if (qty > 24) return { ok: false, error: "Hour interval cannot exceed 24h" };
    return { ok: true, interval: `${qty}h`, label: `${qty} hour${qty > 1 ? "s" : ""}` };
  }

  if (unitRaw === "d" || unitRaw.startsWith("day")) {
    if (qty > 30) return { ok: false, error: "Day interval cannot exceed 30d" };
    return { ok: true, interval: `${qty}d`, label: `${qty} day${qty > 1 ? "s" : ""}` };
  }

  if (unitRaw === "w" || unitRaw === "wk" || unitRaw.startsWith("week")) {
    if (qty > 12) return { ok: false, error: "Week interval cannot exceed 12w" };
    return { ok: true, interval: `${qty}wk`, label: `${qty} week${qty > 1 ? "s" : ""}` };
  }

  if (unitRaw === "mo" || unitRaw.startsWith("month")) {
    if (qty > 12) return { ok: false, error: "Month interval cannot exceed 12mo" };
    return { ok: true, interval: `${qty}mo`, label: `${qty} month${qty > 1 ? "s" : ""}` };
  }

  return { ok: false, error: `Unsupported interval "${rawInput.trim()}"` };
}

export function isTimeframeStartKey(key: string): boolean {
  return /^[0-9]$/.test(key) || key.toUpperCase() === "D" || key.toUpperCase() === "W" || key.toUpperCase() === "M";
}
