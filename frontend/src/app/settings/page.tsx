"use client";

import React, { useEffect, useState } from "react";
import { Settings, ShieldCheck } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch } from "@/lib/api";

export default function SettingsPage() {
  const { lang, setLang, theme, setTheme, tryLive, setTryLive, user, setAuthModalOpen } = useApp();
  const [health, setHealth] = useState<any>(null);

  useEffect(() => {
    apiFetch("/api/health").then(setHealth).catch(() => {});
  }, []);

  return (
    <div className="max-w-3xl space-y-5">
      <div className="rounded-xl border p-5 space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <h1 className="text-lg font-semibold flex items-center gap-2">
          <Settings className="w-4 h-4" />
          <span>Settings & Preferences</span>
        </h1>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="p-4 rounded-xl border space-y-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
            <div className="text-xs font-semibold">{lang === "hi" ? "Bhasha (Language Mode)" : "Research Language"}</div>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {lang === "hi" ? "Poori app aur PDFs ki bhasha badlein." : "Translates explanations, AI reports, warnings, and PDF downloads."}
            </p>
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setLang("en")}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border"
                style={lang === "en" ? { background: "var(--accent)", color: "var(--accent-fg)", borderColor: "var(--accent)" } : { borderColor: "var(--border-strong)" }}
              >
                English
              </button>
              <button
                onClick={() => setLang("hi")}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border"
                style={lang === "hi" ? { background: "var(--accent)", color: "var(--accent-fg)", borderColor: "var(--accent)" } : { borderColor: "var(--border-strong)" }}
              >
                Hinglish
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl border space-y-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
            <div className="text-xs font-semibold">Theme</div>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>Matte black/graphite default with light option.</p>
            <div className="flex gap-2 pt-1">
              <button
                onClick={() => setTheme("dark")}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border"
                style={theme === "dark" ? { background: "var(--accent)", color: "var(--accent-fg)", borderColor: "var(--accent)" } : { borderColor: "var(--border-strong)" }}
              >
                Matte Black
              </button>
              <button
                onClick={() => setTheme("light")}
                className="px-3 py-1.5 rounded-lg text-xs font-medium border"
                style={theme === "light" ? { background: "var(--accent)", color: "var(--accent-fg)", borderColor: "var(--accent)" } : { borderColor: "var(--border-strong)" }}
              >
                Light
              </button>
            </div>
          </div>
        </div>

        <div className="p-4 rounded-xl border space-y-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold">Market Data Provider</div>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                {lang === "hi"
                  ? "Live NSE/BSE delayed quotes (Yahoo Finance) ya instant Reference Snapshot."
                  : "Attempt delayed live quotes via Yahoo Finance or use fast offline Reference Snapshots."}
              </p>
            </div>
            <button
              onClick={() => setTryLive(!tryLive)}
              className="px-3 py-1.5 rounded-lg text-xs font-medium border shrink-0"
              style={{ borderColor: "var(--border-strong)", background: "var(--bg-card)" }}
            >
              {tryLive ? "Delayed Live (On)" : "Reference Snapshot"}
            </button>
          </div>
        </div>

        <div className="p-4 rounded-xl border space-y-1.5 text-xs" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
          <div className="font-semibold flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Account & System Status</span>
          </div>
          {user ? (
            <div>Signed in as <strong>{user.full_name}</strong> ({user.email}) · Role: {user.role}</div>
          ) : (
            <div>
              Not signed in.{" "}
              <button onClick={() => setAuthModalOpen(true)} className="underline">Sign In / Register</button>
            </div>
          )}
          {health && (
            <div style={{ color: "var(--text-muted)" }}>
              API: {health.status} · Cache: {health.cache_backend} · Engine: {health.llm_provider} · v{health.version}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
