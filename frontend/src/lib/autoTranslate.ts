"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { Language } from "@/lib/i18n";

const _MEM = new Map<string, string>();
const LS_PREFIX = "stockintel_tr_v1:";

function hashKey(target: string, text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) {
    h = (h * 33) ^ text.charCodeAt(i);
  }
  return `${target}:${(h >>> 0).toString(36)}:${text.length}`;
}

function getCached(target: string, text: string): string | null {
  const k = hashKey(target, text);
  if (_MEM.has(k)) return _MEM.get(k)!;
  if (typeof window !== "undefined") {
    try {
      const v = window.localStorage.getItem(LS_PREFIX + k);
      if (v) {
        _MEM.set(k, v);
        return v;
      }
    } catch {}
  }
  return null;
}

function setCached(target: string, text: string, translated: string): void {
  const k = hashKey(target, text);
  _MEM.set(k, translated);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LS_PREFIX + k, translated);
    } catch {}
  }
}

export function useAutoTranslateList(texts: string[], lang: Language): string[] {
  const target = lang === "hindi" ? "hi" : lang === "gu" ? "gu" : null;
  const sig = useMemo(() => texts.join("\u0001"), [texts]);
  const [out, setOut] = useState<string[]>(texts);

  useEffect(() => {
    if (!target || texts.length === 0) {
      setOut(texts);
      return;
    }

    const immediate = texts.map((t) => (t ? getCached(target, t) || t : t));
    setOut(immediate);

    const missingIdx: number[] = [];
    const missingTexts: string[] = [];
    texts.forEach((t, i) => {
      if (t && t.trim().length >= 3 && !getCached(target, t)) {
        missingIdx.push(i);
        missingTexts.push(t);
      }
    });
    if (missingTexts.length === 0) return;

    let cancelled = false;
    apiFetch<{ translations: string[] }>("/api/ipo/translate", {
      method: "POST",
      body: JSON.stringify({ target, texts: missingTexts }),
    })
      .then((res) => {
        if (cancelled || !Array.isArray(res?.translations)) return;
        const next = [...immediate];
        res.translations.forEach((tr, j) => {
          const origIdx = missingIdx[j];
          const orig = missingTexts[j];
          if (typeof tr === "string" && tr.trim()) {
            setCached(target, orig, tr);
            next[origIdx] = tr;
          }
        });
        setOut(next);
      })
      .catch(() => {
        // Keep original English text on transient failure
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, sig]);

  return target ? out : texts;
}
