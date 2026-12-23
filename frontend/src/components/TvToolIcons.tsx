"use client";

import React from "react";
import type { DrawTool } from "@/lib/chartDrawingTypes";

const baseProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

export function TvToolIcon({ tool, className = "w-[18px] h-[18px]" }: { tool: DrawTool; className?: string }) {
  switch (tool) {
    case "cursor":
      return (
        <svg {...baseProps} className={className}>
          <path d="M12 3v6M12 15v6M3 12h6M15 12h6" />
        </svg>
      );
    case "trendline":
      return (
        <svg {...baseProps} className={className}>
          <line x1="5" y1="19" x2="19" y2="5" />
          <circle cx="5" cy="19" r="2" fill="var(--bg-surface, #fff)" />
          <circle cx="19" cy="5" r="2" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "ray":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="20" x2="20" y2="4" />
          <circle cx="6" cy="18" r="2" fill="var(--bg-surface, #fff)" />
          <circle cx="14" cy="10" r="2" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "info_line":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="18" x2="18" y2="5" />
          <circle cx="5" cy="17" r="1.8" fill="var(--bg-surface, #fff)" />
          <circle cx="17" cy="6" r="1.8" fill="var(--bg-surface, #fff)" />
          <rect x="13" y="13" width="8" height="6" rx="1.5" />
        </svg>
      );
    case "extended":
      return (
        <svg {...baseProps} className={className}>
          <line x1="3" y1="21" x2="21" y2="3" />
          <circle cx="8" cy="16" r="1.8" fill="var(--bg-surface, #fff)" />
          <circle cx="16" cy="8" r="1.8" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "trend_angle":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="18" x2="20" y2="18" />
          <line x1="5" y1="18" x2="17" y2="6" />
          <path d="M12 18a7 7 0 0 0-2.5-5.3" />
          <circle cx="5" cy="18" r="1.8" fill="var(--bg-surface, #fff)" />
          <circle cx="16" cy="7" r="1.8" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "hline":
      return (
        <svg {...baseProps} className={className}>
          <line x1="3" y1="12" x2="21" y2="12" />
          <circle cx="12" cy="12" r="2.2" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "hray":
      return (
        <svg {...baseProps} className={className}>
          <line x1="6" y1="12" x2="21" y2="12" />
          <circle cx="6" cy="12" r="2" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "vline":
      return (
        <svg {...baseProps} className={className}>
          <line x1="12" y1="3" x2="12" y2="21" />
          <circle cx="12" cy="12" r="2.2" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "crossline":
      return (
        <svg {...baseProps} className={className}>
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="12" y1="3" x2="12" y2="21" />
          <circle cx="12" cy="12" r="2" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "channel":
    case "flat_channel":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="15" x2="17" y2="4" />
          <line x1="7" y1="20" x2="20" y2="9" />
          <circle cx="10" cy="10" r="1.6" fill="var(--bg-surface, #fff)" />
          <circle cx="14" cy="14" r="1.6" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "regression_trend":
      return (
        <svg {...baseProps} className={className}>
          <path d="M4 14L19 5v6L4 20z" />
          <line x1="4" y1="17" x2="19" y2="8" strokeDasharray="2 2" />
        </svg>
      );
    case "pitchfork":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="19" x2="18" y2="5" />
          <line x1="7" y1="11" x2="17" y2="2" />
          <line x1="11" y1="17" x2="21" y2="8" />
          <line x1="7" y1="11" x2="11" y2="17" />
          <circle cx="4" cy="19" r="1.6" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "fib":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="6" x2="20" y2="6" />
          <line x1="4" y1="11" x2="20" y2="11" />
          <line x1="4" y1="16" x2="20" y2="16" />
          <line x1="4" y1="20" x2="20" y2="20" />
          <circle cx="8" cy="6" r="1.6" fill="var(--bg-surface, #fff)" />
          <circle cx="16" cy="16" r="1.6" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "fib_extension":
      return (
        <svg {...baseProps} className={className}>
          <polyline points="4,13 9,5 15,11" />
          <line x1="4" y1="18" x2="20" y2="18" />
          <line x1="11" y1="14" x2="20" y2="14" />
        </svg>
      );
    case "fib_channel":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="14" x2="19" y2="4" />
          <line x1="5" y1="18" x2="20" y2="8" />
          <line x1="7" y1="21" x2="21" y2="12" />
        </svg>
      );
    case "fib_time":
      return (
        <svg {...baseProps} className={className}>
          <line x1="5" y1="4" x2="5" y2="20" />
          <line x1="9" y1="4" x2="9" y2="20" />
          <line x1="14" y1="4" x2="14" y2="20" />
          <line x1="20" y1="4" x2="20" y2="20" />
          <line x1="4" y1="10" x2="15" y2="14" strokeDasharray="2 2" />
        </svg>
      );
    case "fib_fan":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="19" x2="20" y2="5" />
          <line x1="4" y1="19" x2="20" y2="10" />
          <line x1="4" y1="19" x2="20" y2="15" />
          <line x1="4" y1="19" x2="20" y2="19" />
          <line x1="4" y1="5" x2="4" y2="19" />
        </svg>
      );
    case "fib_circle":
      return (
        <svg {...baseProps} className={className}>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="4.5" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
        </svg>
      );
    case "gann_box":
      return (
        <svg {...baseProps} className={className}>
          <rect x="4" y="4" width="16" height="16" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="12" y1="4" x2="12" y2="20" />
          <line x1="4" y1="20" x2="20" y2="4" />
        </svg>
      );
    case "gann_fan":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="20" x2="10" y2="4" />
          <line x1="4" y1="20" x2="16" y2="4" />
          <line x1="4" y1="20" x2="20" y2="8" />
          <line x1="4" y1="20" x2="20" y2="15" />
        </svg>
      );
    case "long_pos":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="6" x2="20" y2="6" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="4" y1="18" x2="20" y2="18" />
          <text x="12" y="10.5" textAnchor="middle" fontSize="6.5" fontWeight="700" stroke="none" fill="currentColor">L</text>
        </svg>
      );
    case "short_pos":
      return (
        <svg {...baseProps} className={className}>
          <line x1="4" y1="6" x2="20" y2="6" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="4" y1="18" x2="20" y2="18" />
          <text x="12" y="16.5" textAnchor="middle" fontSize="6.5" fontWeight="700" stroke="none" fill="currentColor">S</text>
        </svg>
      );
    case "price_range":
      return (
        <svg {...baseProps} className={className}>
          <line x1="5" y1="5" x2="19" y2="5" />
          <line x1="5" y1="19" x2="19" y2="19" />
          <path d="M12 7v10M9 10l3-3 3 3" />
        </svg>
      );
    case "date_range":
      return (
        <svg {...baseProps} className={className}>
          <line x1="5" y1="5" x2="5" y2="19" />
          <line x1="19" y1="5" x2="19" y2="19" />
          <path d="M7 12h10M14 9l3 3-3 3" />
        </svg>
      );
    case "measure":
      return (
        <svg {...baseProps} className={className}>
          <rect x="4" y="4" width="16" height="16" rx="1" />
          <path d="M12 7v10M7 12h10" />
        </svg>
      );
    case "brush":
      return (
        <svg {...baseProps} className={className}>
          <path d="M18.5 4.5a2.1 2.1 0 0 1 3 3L11 18l-4 1 1-4z" />
          <path d="M4 19c1.5-2 3.5-2 4.5-1" />
        </svg>
      );
    case "highlighter":
      return (
        <svg {...baseProps} className={className}>
          <path d="m9 11-6 6v3h9l3-3" />
          <path d="m22 12-4.6 4.6a2 2 0 0 1-2.8 0l-5.2-5.2a2 2 0 0 1 0-2.8L14 4" />
        </svg>
      );
    case "arrow_line":
      return (
        <svg {...baseProps} className={className}>
          <line x1="5" y1="19" x2="19" y2="5" />
          <polyline points="12,5 19,5 19,12" />
          <circle cx="5" cy="19" r="1.8" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "arrow_up":
      return (
        <svg {...baseProps} className={className}>
          <path d="M12 4l6 7h-4v8h-4v-8H6z" />
        </svg>
      );
    case "arrow_down":
      return (
        <svg {...baseProps} className={className}>
          <path d="M12 20l6-7h-4V5h-4v8H6z" />
        </svg>
      );
    case "rect":
      return (
        <svg {...baseProps} className={className}>
          <rect x="5" y="5" width="14" height="14" />
          <circle cx="5" cy="5" r="1.6" fill="var(--bg-surface, #fff)" />
          <circle cx="19" cy="5" r="1.6" fill="var(--bg-surface, #fff)" />
          <circle cx="5" cy="19" r="1.6" fill="var(--bg-surface, #fff)" />
          <circle cx="19" cy="19" r="1.6" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "rotated_rect":
      return (
        <svg {...baseProps} className={className}>
          <polygon points="12,4 20,12 12,20 4,12" />
          <circle cx="12" cy="4" r="1.5" fill="var(--bg-surface, #fff)" />
          <circle cx="20" cy="12" r="1.5" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "path":
      return (
        <svg {...baseProps} className={className}>
          <polyline points="4,17 9,10 14,14 20,6" />
          <polyline points="16,6 20,6 20,10" />
        </svg>
      );
    case "circle":
      return (
        <svg {...baseProps} className={className}>
          <circle cx="12" cy="12" r="8" />
          <circle cx="12" cy="12" r="1.5" fill="currentColor" />
        </svg>
      );
    case "ellipse":
      return (
        <svg {...baseProps} className={className}>
          <ellipse cx="12" cy="12" rx="9" ry="5.5" />
          <circle cx="3" cy="12" r="1.5" fill="var(--bg-surface, #fff)" />
          <circle cx="21" cy="12" r="1.5" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "polyline":
      return (
        <svg {...baseProps} className={className}>
          <polygon points="5,17 8,6 16,9 19,17" />
          <circle cx="5" cy="17" r="1.5" fill="var(--bg-surface, #fff)" />
          <circle cx="8" cy="6" r="1.5" fill="var(--bg-surface, #fff)" />
          <circle cx="16" cy="9" r="1.5" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "triangle":
      return (
        <svg {...baseProps} className={className}>
          <polygon points="12,5 20,19 4,19" />
          <circle cx="12" cy="5" r="1.5" fill="var(--bg-surface, #fff)" />
          <circle cx="4" cy="19" r="1.5" fill="var(--bg-surface, #fff)" />
          <circle cx="20" cy="19" r="1.5" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "arc":
      return (
        <svg {...baseProps} className={className}>
          <path d="M4 18Q12 4 20 18" />
          <circle cx="4" cy="18" r="1.5" fill="var(--bg-surface, #fff)" />
          <circle cx="20" cy="18" r="1.5" fill="var(--bg-surface, #fff)" />
        </svg>
      );
    case "text":
      return (
        <svg {...baseProps} className={className}>
          <path d="M5 6h14M12 6v13M9 19h6" />
        </svg>
      );
    case "note":
      return (
        <svg {...baseProps} className={className}>
          <rect x="5" y="4" width="14" height="11" rx="2" />
          <path d="M12 15v5" />
          <path d="M9 8h6M12 8v4" />
        </svg>
      );
    case "price_note":
      return (
        <svg {...baseProps} className={className}>
          <rect x="5" y="4" width="14" height="11" rx="2" />
          <path d="M12 15v5" />
          <text x="12" y="12.5" textAnchor="middle" fontSize="8" fontWeight="700" stroke="none" fill="currentColor">₹</text>
        </svg>
      );
    case "callout":
      return (
        <svg {...baseProps} className={className}>
          <path d="M4 5h16v11H10l-4 4v-4H4z" />
        </svg>
      );
    case "comment":
      return (
        <svg {...baseProps} className={className}>
          <rect x="4" y="6" width="16" height="11" rx="5" />
        </svg>
      );
    case "price_label":
      return (
        <svg {...baseProps} className={className}>
          <path d="M4 7h12l4 5-4 5H4z" />
          <circle cx="8" cy="12" r="1.2" fill="currentColor" />
        </svg>
      );
    case "flag_mark":
      return (
        <svg {...baseProps} className={className}>
          <path d="M6 4v16M6 5h11l-2.5 3.5L17 12H6" />
        </svg>
      );
    default:
      return (
        <svg {...baseProps} className={className}>
          <line x1="5" y1="19" x2="19" y2="5" />
        </svg>
      );
  }
}
