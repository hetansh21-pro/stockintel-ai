"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

export interface DragOffset {
  x: number;
  y: number;
}

/**
 * Reusable pointer-based drag hook (mouse + touch) for floating toolbars and popovers.
 * Clamps within parent container (or window) and optionally persists to localStorage.
 */
export function useDraggablePosition(
  initialPos: DragOffset | null = null,
  storageKey?: string,
  boundsRef?: React.RefObject<HTMLElement | null>
) {
  const [pos, setPos] = useState<DragOffset | null>(initialPos);
  const [dragging, setDragging] = useState(false);
  const dragOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    startX: number;
    startY: number;
    maxX: number;
    maxY: number;
  } | null>(null);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.x === "number" && typeof parsed?.y === "number") {
          setPos({ x: parsed.x, y: parsed.y });
        }
      }
    } catch {}
  }, [storageKey]);

  useEffect(() => {
    if (!dragging) return;

    const onMove = (e: PointerEvent) => {
      const origin = dragOriginRef.current;
      if (!origin) return;
      const nextX = Math.max(6, Math.min(origin.maxX, Math.round(origin.startX + (e.clientX - origin.pointerX))));
      const nextY = Math.max(6, Math.min(origin.maxY, Math.round(origin.startY + (e.clientY - origin.pointerY))));
      setPos({ x: nextX, y: nextY });
    };

    const onUp = () => {
      setDragging(false);
      dragOriginRef.current = null;
      setPos((latest) => {
        if (storageKey && latest) {
          try {
            localStorage.setItem(storageKey, JSON.stringify(latest));
          } catch {}
        }
        return latest;
      });
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [dragging, storageKey]);

  const startDrag = useCallback(
    (e: React.PointerEvent, floatingEl?: HTMLElement | null) => {
      e.preventDefault();
      e.stopPropagation();

      const el = floatingEl || (e.currentTarget.closest("[data-floating-box]") as HTMLElement | null);
      const container = boundsRef?.current;
      const containerRect = container ? container.getBoundingClientRect() : null;
      const elRect = el ? el.getBoundingClientRect() : null;

      let startX = pos?.x ?? 16;
      let startY = pos?.y ?? 16;
      if (pos === null && elRect) {
        startX = containerRect ? elRect.left - containerRect.left : elRect.left;
        startY = containerRect ? elRect.top - containerRect.top : elRect.top;
      }

      const areaW = containerRect ? containerRect.width : window.innerWidth;
      const areaH = containerRect ? containerRect.height : window.innerHeight;
      const boxW = elRect ? elRect.width : 180;
      const boxH = elRect ? elRect.height : 48;

      dragOriginRef.current = {
        pointerX: e.clientX,
        pointerY: e.clientY,
        startX: Math.max(6, startX),
        startY: Math.max(6, startY),
        maxX: Math.max(12, areaW - boxW - 6),
        maxY: Math.max(12, areaH - boxH - 6),
      };
      setPos({ x: dragOriginRef.current.startX, y: dragOriginRef.current.startY });
      setDragging(true);
    },
    [pos, boundsRef]
  );

  return { pos, setPos, startDrag, dragging };
}
