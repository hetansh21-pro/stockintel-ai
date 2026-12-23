const RECENT_COMMANDS_KEY = "stockintel_recent_commands_v1";
const RECENT_SYMBOLS_KEY = "stockintel_recent_symbols_v1";
const MAX_RECENT_COMMANDS = 10;
const MAX_RECENT_SYMBOLS = 12;

export interface RecentSymbolEntry {
  symbol: string;
  name: string;
  exchange?: string;
  type?: string;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export const RecentCommandsService = {
  getRecentCommandIds(): string[] {
    const parsed = readJson<unknown>(RECENT_COMMANDS_KEY, []);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  },

  recordCommand(commandId: string): void {
    if (!commandId) return;
    const prev = this.getRecentCommandIds();
    const next = [commandId, ...prev.filter((id) => id !== commandId)].slice(0, MAX_RECENT_COMMANDS);
    writeJson(RECENT_COMMANDS_KEY, next);
  },

  getRecentSymbols(): RecentSymbolEntry[] {
    const parsed = readJson<unknown>(RECENT_SYMBOLS_KEY, []);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (x): x is RecentSymbolEntry =>
        Boolean(x) && typeof x === "object" && typeof (x as RecentSymbolEntry).symbol === "string"
    );
  },

  recordSymbol(entry: RecentSymbolEntry): void {
    const sym = (entry.symbol || "").trim().toUpperCase();
    if (!sym) return;
    const normalized: RecentSymbolEntry = {
      symbol: sym,
      name: (entry.name || sym).trim(),
      exchange: entry.exchange || "NSE",
      type: entry.type || "Equity",
    };
    const prev = this.getRecentSymbols();
    const next = [normalized, ...prev.filter((item) => item.symbol !== sym)].slice(0, MAX_RECENT_SYMBOLS);
    writeJson(RECENT_SYMBOLS_KEY, next);
  },

  clear(): void {
    writeJson(RECENT_COMMANDS_KEY, []);
    writeJson(RECENT_SYMBOLS_KEY, []);
  },
};
