export type ShortcutCategory =
  | "Global"
  | "Symbol Search"
  | "Timeframes"
  | "Chart Controls"
  | "Indicators"
  | "Drawing Tools"
  | "Watchlist"
  | "Layouts";

export interface ShortcutDefinition {
  id: string;
  label: string;
  description: string;
  category: ShortcutCategory;
  /** Canonical combo string, e.g. "Mod+K", "Alt+T", "/", "Escape", "Alt+Shift+R" */
  combo: string;
  /** Display-friendly shortcut text (Windows/Linux) */
  displayWin: string;
  /** Display-friendly shortcut text (macOS) */
  displayMac: string;
  aliases?: string[];
  allowInInput?: boolean;
  priority?: number;
}

export const SHORTCUT_CATEGORIES: ShortcutCategory[] = [
  "Global",
  "Symbol Search",
  "Timeframes",
  "Chart Controls",
  "Indicators",
  "Drawing Tools",
  "Watchlist",
  "Layouts",
];

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  // Global
  {
    id: "global.command_palette",
    label: "Open Command Palette",
    description: "Search symbols, commands, indicators, drawings & pages",
    category: "Global",
    combo: "Mod+K",
    displayWin: "Ctrl + K",
    displayMac: "⌘ + K",
    aliases: ["palette", "commands", "quick open", "search"],
    allowInInput: true,
    priority: 100,
  },
  {
    id: "global.escape",
    label: "Close Active Modal / Tool",
    description: "Close command palette, dialogs, popovers or cancel active tool",
    category: "Global",
    combo: "Escape",
    displayWin: "Esc",
    displayMac: "Esc",
    aliases: ["close", "cancel", "cursor"],
    allowInInput: true,
    priority: 95,
  },
  {
    id: "global.help",
    label: "Keyboard Shortcuts Help",
    description: "Open searchable keyboard shortcuts reference window",
    category: "Global",
    combo: "Shift+/",
    displayWin: "?",
    displayMac: "?",
    aliases: ["help", "hotkeys", "keys", "cheatsheet"],
    priority: 60,
  },

  // Symbol Search
  {
    id: "symbol.search",
    label: "Symbol Search",
    description: "Type any ticker or company name while chart is focused",
    category: "Symbol Search",
    combo: "A–Z",
    displayWin: "Type A–Z",
    displayMac: "Type A–Z",
    aliases: ["ticker", "stock", "switch symbol", "find stock"],
  },

  // Timeframes
  {
    id: "tf.entry",
    label: "Change Timeframe",
    description: "Type interval (1, 3, 5, 15, 30, 45, 60, 120, 240, D, W, M) + Enter",
    category: "Timeframes",
    combo: "0–9 / D / W / M",
    displayWin: "0–9, D, W, M",
    displayMac: "0–9, D, W, M",
    aliases: ["interval", "resolution", "minutes", "daily", "weekly"],
  },

  // Chart Controls
  {
    id: "chart.goto_date",
    label: "Go to Date",
    description: "Jump chart view directly to a specific historical date",
    category: "Chart Controls",
    combo: "Alt+G",
    displayWin: "Alt + G",
    displayMac: "⌥ + G",
    aliases: ["date", "jump", "calendar", "history"],
    priority: 70,
  },
  {
    id: "chart.reset",
    label: "Reset Chart View",
    description: "Reset zoom, pan and auto-scale to default view",
    category: "Chart Controls",
    combo: "Alt+R",
    displayWin: "Alt + R",
    displayMac: "⌥ + R",
    aliases: ["fit", "reset zoom", "autoscale"],
    priority: 70,
  },
  {
    id: "chart.toggle_log",
    label: "Toggle Logarithmic Scale",
    description: "Switch right price scale between Regular and Logarithmic",
    category: "Chart Controls",
    combo: "Alt+L",
    displayWin: "Alt + L",
    displayMac: "⌥ + L",
    aliases: ["log", "logarithmic", "scale"],
    priority: 70,
  },
  {
    id: "chart.toggle_percent",
    label: "Toggle Percentage Scale",
    description: "Switch right price scale between Regular and Percentage (%)",
    category: "Chart Controls",
    combo: "Alt+P",
    displayWin: "Alt + P",
    displayMac: "⌥ + P",
    aliases: ["percent", "percentage", "%", "scale"],
    priority: 70,
  },

  // Indicators
  {
    id: "indicators.search",
    label: "Open Indicator Search",
    description: "Open indicators menu on the chart (or global search off-chart)",
    category: "Indicators",
    combo: "/",
    displayWin: "/",
    displayMac: "/",
    aliases: ["indicator", "ema", "sma", "rsi", "macd", "vwap", "bollinger"],
    priority: 75,
  },

  // Drawing Tools
  {
    id: "draw.trendline",
    label: "Trend Line",
    description: "Activate Trend Line drawing tool",
    category: "Drawing Tools",
    combo: "Alt+T",
    displayWin: "Alt + T",
    displayMac: "⌥ + T",
    aliases: ["trend", "line"],
    priority: 70,
  },
  {
    id: "draw.hline",
    label: "Horizontal Line",
    description: "Activate Horizontal Line drawing tool",
    category: "Drawing Tools",
    combo: "Alt+H",
    displayWin: "Alt + H",
    displayMac: "⌥ + H",
    aliases: ["horizontal", "support", "resistance", "level"],
    priority: 70,
  },
  {
    id: "draw.hray",
    label: "Horizontal Ray",
    description: "Activate Horizontal Ray drawing tool",
    category: "Drawing Tools",
    combo: "Alt+J",
    displayWin: "Alt + J",
    displayMac: "⌥ + J",
    aliases: ["ray", "hray"],
    priority: 70,
  },
  {
    id: "draw.vline",
    label: "Vertical Line",
    description: "Activate Vertical Line drawing tool",
    category: "Drawing Tools",
    combo: "Alt+V",
    displayWin: "Alt + V",
    displayMac: "⌥ + V",
    aliases: ["vertical"],
    priority: 70,
  },
  {
    id: "draw.crossline",
    label: "Cross Line",
    description: "Activate Cross Line drawing tool",
    category: "Drawing Tools",
    combo: "Alt+C",
    displayWin: "Alt + C",
    displayMac: "⌥ + C",
    aliases: ["cross", "crosshair line"],
    priority: 70,
  },
  {
    id: "draw.fib",
    label: "Fibonacci Retracement",
    description: "Activate Fibonacci Retracement tool",
    category: "Drawing Tools",
    combo: "Alt+F",
    displayWin: "Alt + F",
    displayMac: "⌥ + F",
    aliases: ["fib", "fibonacci", "retracement"],
    priority: 70,
  },
  {
    id: "draw.rect",
    label: "Rectangle",
    description: "Activate Rectangle shape tool",
    category: "Drawing Tools",
    combo: "Alt+Shift+R",
    displayWin: "Alt + Shift + R",
    displayMac: "⌥ + ⇧ + R",
    aliases: ["box", "zone", "rectangle"],
    priority: 72,
  },
  {
    id: "draw.undo",
    label: "Undo Drawing",
    description: "Undo the most recent drawing action",
    category: "Drawing Tools",
    combo: "Mod+Z",
    displayWin: "Ctrl + Z",
    displayMac: "⌘ + Z",
    aliases: ["undo"],
    priority: 80,
  },
  {
    id: "draw.redo",
    label: "Redo Drawing",
    description: "Redo the last undone drawing action",
    category: "Drawing Tools",
    combo: "Mod+Y",
    displayWin: "Ctrl + Y / Ctrl + Shift + Z",
    displayMac: "⌘ + Y / ⌘ + ⇧ + Z",
    aliases: ["redo"],
    priority: 80,
  },
  {
    id: "draw.delete",
    label: "Delete Selected Drawing",
    description: "Delete currently selected drawing object",
    category: "Drawing Tools",
    combo: "Delete",
    displayWin: "Del / Backspace",
    displayMac: "⌫",
    aliases: ["remove", "erase", "delete"],
    priority: 65,
  },

  // Watchlist
  {
    id: "nav.watchlist",
    label: "Open Watchlist",
    description: "Navigate to Watchlist or open chart watchlist sidebar",
    category: "Watchlist",
    combo: "Palette",
    displayWin: "Ctrl + K → Watchlist",
    displayMac: "⌘ + K → Watchlist",
    aliases: ["watchlist", "favorites"],
  },

  // Layouts
  {
    id: "layout.save",
    label: "Save Chart Layout",
    description: "Save current chart symbol, timeframe, indicators & drawings",
    category: "Layouts",
    combo: "Mod+S",
    displayWin: "Ctrl + S",
    displayMac: "⌘ + S",
    aliases: ["save", "layout", "persist"],
    allowInInput: false,
    priority: 85,
  },
];

export const SHORTCUT_BY_ID: Record<string, ShortcutDefinition> = Object.fromEntries(
  SHORTCUT_DEFINITIONS.map((s) => [s.id, s])
);

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "");
}

export function formatShortcutForPlatform(defOrId: ShortcutDefinition | string): string {
  const def = typeof defOrId === "string" ? SHORTCUT_BY_ID[defOrId] : defOrId;
  if (!def) return "";
  return isMacPlatform() ? def.displayMac : def.displayWin;
}
