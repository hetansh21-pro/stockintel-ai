"use client";

import { useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { Language } from "@/lib/i18n";

const _MEM = new Map<string, string>();
const LS_PREFIX = "stockintel_tr_v2:";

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
  if (!translated || translated.trim() === text.trim()) return;
  const k = hashKey(target, text);
  _MEM.set(k, translated);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LS_PREFIX + k, translated);
    } catch {}
  }
}

function splitChunks(text: string, maxChars = 420): string[] {
  const clean = text.trim();
  if (clean.length <= maxChars) return clean ? [clean] : [];
  const sentences = clean.split(/(?<=[.!?])\s+/);
  const out: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if ((cur + " " + s).trim().length <= maxChars) {
      cur = (cur + " " + s).trim();
    } else {
      if (cur) out.push(cur);
      cur = s.slice(0, maxChars);
    }
  }
  if (cur) out.push(cur);
  return out;
}

async function translateDirectInBrowser(text: string, tl: "hi" | "gu"): Promise<string | null> {
  // Primary: MyMemory direct from user's residential IP (CORS enabled, avoids cloud-IP rate limits)
  try {
    const chunks = splitChunks(text);
    const translatedChunks = await Promise.all(
      chunks.map(async (chunk) => {
        const u = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=en|${tl}`;
        const r = await fetch(u);
        if (!r.ok) return null;
        const j = (await r.json()) as any;
        const t = String(j?.responseData?.translatedText || "").trim();
        if (!t || t.toUpperCase().includes("MYMEMORY WARNING")) return null;
        return t;
      })
    );
    if (translatedChunks.every((x) => Boolean(x))) {
      return translatedChunks.join(" ").trim();
    }
  } catch {}

  // Secondary: Google translate_a/single direct from browser
  try {
    const u = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${tl}&dt=t&q=${encodeURIComponent(text)}`;
    const r = await fetch(u);
    if (r.ok) {
      const data = (await r.json()) as any;
      if (Array.isArray(data?.[0])) {
        const joined = data[0].map((p: any) => p?.[0] || "").join("").trim();
        if (joined && joined !== text.trim()) return joined;
      }
    }
  } catch {}

  return null;
}

export function useAutoTranslateList(texts: string[], lang: Language): string[] {
  const target: "hi" | "gu" | null = lang === "hindi" ? "hi" : lang === "gu" ? "gu" : null;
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
    (async () => {
      const next = [...immediate];
      const stillMissingIdx: number[] = [];
      const stillMissingTexts: string[] = [];

      await Promise.all(
        missingTexts.map(async (orig, j) => {
          const direct = await translateDirectInBrowser(orig, target);
          if (direct && direct !== orig.trim()) {
            setCached(target, orig, direct);
            next[missingIdx[j]] = direct;
          } else {
            stillMissingIdx.push(missingIdx[j]);
            stillMissingTexts.push(orig);
          }
        })
      );

      if (!cancelled) setOut([...next]);

      // Fallback: backend proxy for anything that failed directly
      if (!cancelled && stillMissingTexts.length > 0) {
        try {
          const res = await apiFetch<{ translations: string[] }>("/api/ipo/translate", {
            method: "POST",
            body: JSON.stringify({ target, texts: stillMissingTexts }),
          });
          if (!cancelled && Array.isArray(res?.translations)) {
            res.translations.forEach((tr, k) => {
              const orig = stillMissingTexts[k];
              if (typeof tr === "string" && tr.trim() && tr.trim() !== orig.trim()) {
                setCached(target, orig, tr);
                next[stillMissingIdx[k]] = tr;
              }
            });
            setOut([...next]);
          }
        } catch {}
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, sig]);

  return target ? out : texts;
}
