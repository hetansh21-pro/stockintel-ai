export type ChartStyle =
  | "candles"
  | "hollow_candles"
  | "heikin_ashi"
  | "bars"
  | "line"
  | "area"
  | "baseline";

export type DrawTool =
  | "cursor"
  | "trendline"
  | "hline"
  | "vline"
  | "ray"
  | "hray"
  | "extended"
  | "arrow_line"
  | "info_line"
  | "channel"
  | "fib"
  | "rect"
  | "circle"
  | "triangle"
  | "brush"
  | "highlighter"
  | "text"
  | "callout"
  | "price_label"
  | "long_pos"
  | "short_pos"
  | "measure";

export type DrawingLineStyle = "solid" | "dashed" | "dotted";

export interface DrawPoint {
  logical: number;
  price: number;
}

export interface ChartDrawing {
  id: string;
  tool: Exclude<DrawTool, "cursor">;
  p1: DrawPoint;
  p2?: DrawPoint;
  p3?: DrawPoint; // Channel width, Triangle 3rd vertex, or Position Stop-Loss anchor
  points?: DrawPoint[]; // Brush / Highlighter polyline points
  color: string;
  lineWidth?: number;
  lineStyle?: DrawingLineStyle;
  opacity?: number;
  text?: string;
  locked?: boolean;
  visible?: boolean;
  fibLevels?: number[];
  extra?: {
    capital?: number;
    riskPct?: number;
  };
  updatedAt?: string;
}

export const DEFAULT_FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.272, 1.618];

export const DRAWING_COLORS = [
  "#2962ff",
  "#089981",
  "#f23645",
  "#f59e0b",
  "#a855f7",
  "#06b6d4",
  "#ec4899",
  "#94a3b8",
];

export interface ToolCategoryGroup {
  id: string;
  label: string;
  defaultTool: DrawTool;
  items: { id: DrawTool; label: string; hint: string; shortcut?: string }[];
}

export const DRAWING_TOOL_GROUPS: ToolCategoryGroup[] = [
  {
    id: "lines",
    label: "Trend Line Tools",
    defaultTool: "trendline",
    items: [
      { id: "trendline", label: "Trend Line", hint: "2 clicks · Drag handles to adjust", shortcut: "Alt+T" },
      { id: "ray", label: "Ray", hint: "2 clicks · Extends infinitely forward" },
      { id: "info_line", label: "Info Line", hint: "2 clicks · Shows price, % & bar delta" },
      { id: "extended", label: "Extended Line", hint: "2 clicks · Infinite both ways" },
      { id: "arrow_line", label: "Arrow Line", hint: "2 clicks · Directed pointer line" },
      { id: "hline", label: "Horizontal Line", hint: "1 click · Support / Resistance level", shortcut: "Alt+H" },
      { id: "hray", label: "Horizontal Ray", hint: "1 click · Extends level to the right" },
      { id: "vline", label: "Vertical Line", hint: "1 click · Event / Breakout date marker", shortcut: "Alt+V" },
    ],
  },
  {
    id: "channels_fib",
    label: "Channels & Fibonacci",
    defaultTool: "fib",
    items: [
      { id: "fib", label: "Fib Retracement", hint: "2 clicks · 0 to 1.618 key levels", shortcut: "Alt+F" },
      { id: "channel", label: "Parallel Channel", hint: "3 clicks · Trend line + channel width" },
    ],
  },
  {
    id: "shapes",
    label: "Geometric Shapes & Brush",
    defaultTool: "rect",
    items: [
      { id: "rect", label: "Rectangle Zone", hint: "2 clicks · Supply/demand zone box" },
      { id: "circle", label: "Circle / Ellipse", hint: "2 clicks · Center to radius" },
      { id: "triangle", label: "Triangle Pattern", hint: "3 clicks · Breakout triangle" },
      { id: "brush", label: "Brush", hint: "Click & drag · Freehand sketch" },
      { id: "highlighter", label: "Highlighter", hint: "Click & drag · Translucent marker" },
    ],
  },
  {
    id: "annotations",
    label: "Annotations & Labels",
    defaultTool: "text",
    items: [
      { id: "text", label: "Text Label", hint: "1 click · On-chart editable note" },
      { id: "callout", label: "Callout", hint: "2 clicks · Anchor pointer + note box" },
      { id: "price_label", label: "Price Label", hint: "1 click · Pin price tag to bar" },
    ],
  },
  {
    id: "positions",
    label: "Prediction & Measurement",
    defaultTool: "long_pos",
    items: [
      { id: "long_pos", label: "Long Position (Buy R:R)", hint: "1 click · Drag Entry, SL & Target" },
      { id: "short_pos", label: "Short Position (Sell R:R)", hint: "1 click · Drag Entry, SL & Target" },
      { id: "measure", label: "Price & Date Range", hint: "2 clicks · Measure ₹, % & bars" },
    ],
  },
];

export function getToolLabel(tool: DrawTool): string {
  if (tool === "cursor") return "Cursor / Edit";
  for (const g of DRAWING_TOOL_GROUPS) {
    const found = g.items.find((i) => i.id === tool);
    if (found) return found.label;
  }
  return tool;
}

export function getDefaultToolColor(tool: Exclude<DrawTool, "cursor">): string {
  switch (tool) {
    case "hline":
    case "hray":
      return "#f59e0b";
    case "fib":
      return "#a855f7";
    case "long_pos":
      return "#089981";
    case "short_pos":
      return "#f23645";
    case "measure":
    case "price_label":
      return "#06b6d4";
    case "highlighter":
      return "#eab308";
    default:
      return "#2962ff";
  }
}
