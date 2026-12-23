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
  | "ray"
  | "info_line"
  | "extended"
  | "trend_angle"
  | "hline"
  | "hray"
  | "vline"
  | "crossline"
  | "channel"
  | "regression_trend"
  | "flat_channel"
  | "pitchfork"
  | "fib"
  | "fib_extension"
  | "fib_channel"
  | "fib_time"
  | "fib_fan"
  | "fib_circle"
  | "gann_box"
  | "gann_fan"
  | "long_pos"
  | "short_pos"
  | "price_range"
  | "date_range"
  | "measure"
  | "brush"
  | "highlighter"
  | "arrow_line"
  | "arrow_up"
  | "arrow_down"
  | "rect"
  | "rotated_rect"
  | "path"
  | "circle"
  | "ellipse"
  | "polyline"
  | "triangle"
  | "arc"
  | "text"
  | "note"
  | "price_note"
  | "callout"
  | "comment"
  | "price_label"
  | "flag_mark";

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
  p3?: DrawPoint; // Channel width, Triangle 3rd vertex, Pitchfork 3rd point, Rotated Rect depth, Arc curve, Position SL
  points?: DrawPoint[]; // Brush / Highlighter / Path / Polyline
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

export interface ToolItemDef {
  id: Exclude<DrawTool, "cursor">;
  label: string;
  shortcut?: string;
}

export interface ToolSubSection {
  title: string;
  items: ToolItemDef[];
}

export interface ToolCategoryGroup {
  id: string;
  label: string;
  defaultTool: Exclude<DrawTool, "cursor">;
  sections: ToolSubSection[];
}

export const DRAWING_TOOL_GROUPS: ToolCategoryGroup[] = [
  {
    id: "lines_channels",
    label: "Lines, Channels & Pitchforks",
    defaultTool: "trendline",
    sections: [
      {
        title: "LINES",
        items: [
          { id: "trendline", label: "Trendline", shortcut: "Alt + T" },
          { id: "ray", label: "Ray" },
          { id: "info_line", label: "Info line" },
          { id: "extended", label: "Extended line" },
          { id: "trend_angle", label: "Trend angle" },
          { id: "hline", label: "Horizontal line", shortcut: "Alt + H" },
          { id: "hray", label: "Horizontal ray", shortcut: "Alt + J" },
          { id: "vline", label: "Vertical line", shortcut: "Alt + V" },
          { id: "crossline", label: "Crossline", shortcut: "Alt + C" },
        ],
      },
      {
        title: "CHANNELS",
        items: [
          { id: "channel", label: "Parallel channel" },
          { id: "regression_trend", label: "Regression trend" },
          { id: "flat_channel", label: "Flat top/bottom" },
        ],
      },
      {
        title: "PITCHFORKS",
        items: [{ id: "pitchfork", label: "Pitchfork" }],
      },
    ],
  },
  {
    id: "fib_gann",
    label: "Fibonacci & Gann",
    defaultTool: "fib",
    sections: [
      {
        title: "FIBONACCI",
        items: [
          { id: "fib", label: "Fib retracement", shortcut: "Alt + F" },
          { id: "fib_extension", label: "Trend-based fib extension" },
          { id: "fib_channel", label: "Fib channel" },
          { id: "fib_time", label: "Fib time zone" },
          { id: "fib_fan", label: "Fib speed resistance fan" },
          { id: "fib_circle", label: "Fib circles" },
        ],
      },
      {
        title: "GANN",
        items: [
          { id: "gann_box", label: "Gann box" },
          { id: "gann_fan", label: "Gann fan" },
        ],
      },
    ],
  },
  {
    id: "forecasting",
    label: "Projection & Measurers",
    defaultTool: "long_pos",
    sections: [
      {
        title: "FORECASTING",
        items: [
          { id: "long_pos", label: "Long position" },
          { id: "short_pos", label: "Short position" },
        ],
      },
      {
        title: "MEASURERS",
        items: [
          { id: "price_range", label: "Price range" },
          { id: "date_range", label: "Date range" },
          { id: "measure", label: "Date and price range" },
        ],
      },
    ],
  },
  {
    id: "shapes_brushes",
    label: "Brushes, Arrows & Shapes",
    defaultTool: "rect",
    sections: [
      {
        title: "BRUSHES",
        items: [
          { id: "brush", label: "Brush" },
          { id: "highlighter", label: "Highlighter" },
        ],
      },
      {
        title: "ARROWS",
        items: [
          { id: "arrow_line", label: "Arrow" },
          { id: "arrow_up", label: "Arrow mark up" },
          { id: "arrow_down", label: "Arrow mark down" },
        ],
      },
      {
        title: "SHAPES",
        items: [
          { id: "rect", label: "Rectangle", shortcut: "Alt + Shift + R" },
          { id: "rotated_rect", label: "Rotated rectangle" },
          { id: "path", label: "Path" },
          { id: "circle", label: "Circle" },
          { id: "ellipse", label: "Ellipse" },
          { id: "polyline", label: "Polyline" },
          { id: "triangle", label: "Triangle" },
          { id: "arc", label: "Arc" },
        ],
      },
    ],
  },
  {
    id: "annotations",
    label: "Text & Notes",
    defaultTool: "text",
    sections: [
      {
        title: "TEXT AND NOTES",
        items: [
          { id: "text", label: "Text" },
          { id: "note", label: "Note" },
          { id: "price_note", label: "Price note" },
          { id: "callout", label: "Callout" },
          { id: "comment", label: "Comment" },
          { id: "price_label", label: "Price label" },
          { id: "flag_mark", label: "Flag mark" },
        ],
      },
    ],
  },
];

export const DEFAULT_FAVORITE_TOOLS: Exclude<DrawTool, "cursor">[] = [
  "trendline",
  "hline",
  "fib",
  "long_pos",
  "short_pos",
  "rect",
];

export function getToolLabel(tool: DrawTool): string {
  if (tool === "cursor") return "Crosshair / Select";
  for (const g of DRAWING_TOOL_GROUPS) {
    for (const s of g.sections) {
      const found = s.items.find((i) => i.id === tool);
      if (found) return found.label;
    }
  }
  return tool;
}

export function getDefaultToolColor(tool: Exclude<DrawTool, "cursor">): string {
  switch (tool) {
    case "hline":
    case "hray":
    case "price_note":
    case "flag_mark":
      return "#f59e0b";
    case "fib":
    case "fib_extension":
    case "fib_channel":
    case "fib_time":
    case "fib_fan":
    case "fib_circle":
    case "gann_box":
    case "gann_fan":
      return "#a855f7";
    case "long_pos":
    case "arrow_up":
      return "#089981";
    case "short_pos":
    case "arrow_down":
      return "#f23645";
    case "measure":
    case "price_range":
    case "date_range":
    case "price_label":
    case "regression_trend":
      return "#06b6d4";
    case "highlighter":
      return "#eab308";
    default:
      return "#2962ff";
  }
}
