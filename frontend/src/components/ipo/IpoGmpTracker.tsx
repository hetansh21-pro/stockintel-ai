"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Calculator,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useApp } from "@/context/AppContext";

interface GmpEntry {
  id: number;
  ipo_id: number;
  date: string;
  issue_price: number;
  recorded_issue_price: number;
  reported_gmp: number;
  gmp_pct: number;
  implied_grey_market_price: number;
  estimated_listing_price: number;
  estimated_listing_gain_pct: number;
  delta_rs: number | null;
  source_name: string;
  source_ref: string | null;
  source_published_at: string | null;
  collected_at: string | null;
  entry_type: string;
  notes: string | null;
  created_by: string | null;
}

interface GmpHistoryResponse {
  disclaimer: string;
  slug: string;
  company_name: string;
  status: string;
  issue_price: number | null;
  price_band: {
    low: number | null;
    high: number | null;
    final_issue_price: number | null;
    lot_size: number | null;
  };
  actual_listing_price: number | null;
  actual_listing_gain_pct: number | null;
  days_filter: string;
  latest: GmpEntry | null;
  total_records: number;
  history: GmpEntry[];
}

const DEFAULT_DISCLAIMER =
  "IPO GMP is an unofficial market indicator based on reported grey market quotations. It is not an official exchange price or a guaranteed listing prediction. Actual listing performance may differ.";

const RANGE_OPTIONS: { id: "7" | "15" | "30" | "all"; label: string }[] = [
  { id: "7", label: "7D" },
  { id: "15", label: "15D" },
  { id: "30", label: "30D" },
  { id: "all", label: "All" },
];

function fmtTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const hasTz = /[zZ]|[+-]\d\d:\d\d$/.test(iso);
  const d = new Date(hasTz ? iso : `${iso}Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

function fmtSignedRs(v: number): string {
  const sign = v > 0 ? "+" : v < 0 ? "-" : "";
  return `${sign}₹${Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function fmtSignedPct(v: number): string {
  const sign = v > 0 ? "+" : v < 0 ? "-" : "";
  return `${sign}${Math.abs(v).toFixed(2)}%`;
}

export function IpoGmpTracker({ slug, defaultIssuePrice }: { slug: string; defaultIssuePrice?: number | null }) {
  const { user, token, setAuthModalOpen } = useApp();
  const [days, setDays] = useState<"7" | "15" | "30" | "all">("all");
  const [data, setData] = useState<GmpHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Admin / Entry Form State
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [gmpDate, setGmpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [issuePriceDraft, setIssuePriceDraft] = useState(defaultIssuePrice ? String(defaultIssuePrice) : "");
  const [reportedGmpDraft, setReportedGmpDraft] = useState("");
  const [gmPriceDraft, setGmPriceDraft] = useState("");
  const [sourceName, setSourceName] = useState("Manual Entry");
  const [sourceRef, setSourceRef] = useState("");
  const [sourcePubAt, setSourcePubAt] = useState("");
  const [entryType, setEntryType] = useState<"manual" | "sourced">("manual");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState("");

  const loadHistory = useCallback(
    async (range: "7" | "15" | "30" | "all" = days) => {
      setLoading(true);
      setError("");
      try {
        const res = await apiFetch<GmpHistoryResponse>(
          `/api/ipo/${encodeURIComponent(slug)}/gmp-history?days=${range}&refresh=1`
        );
        setData(res);
        if (res?.issue_price && !editingId) {
          setIssuePriceDraft(String(res.issue_price));
        }
      } catch (e: any) {
        setError(e?.message || "Failed to load GMP history.");
      } finally {
        setLoading(false);
      }
    },
    [slug, days, editingId]
  );

  useEffect(() => {
    void loadHistory(days);
  }, [slug, days, loadHistory]);

  // Bi-directional formula sync: GMP = Grey Market Price − Issue Price
  const handleGmpInput = (val: string) => {
    setReportedGmpDraft(val);
    const ip = Number(issuePriceDraft);
    const g = Number(val);
    if (val !== "" && Number.isFinite(ip) && ip > 0 && Number.isFinite(g)) {
      setGmPriceDraft((ip + g).toFixed(2));
    } else if (val === "") {
      setGmPriceDraft("");
    }
  };

  const handleGmPriceInput = (val: string) => {
    setGmPriceDraft(val);
    const ip = Number(issuePriceDraft);
    const gmp = Number(val);
    if (val !== "" && Number.isFinite(ip) && ip > 0 && Number.isFinite(gmp)) {
      setReportedGmpDraft((gmp - ip).toFixed(2));
    } else if (val === "") {
      setReportedGmpDraft("");
    }
  };

  const resetForm = () => {
    setEditingId(null);
    setGmpDate(new Date().toISOString().slice(0, 10));
    setIssuePriceDraft(data?.issue_price ? String(data.issue_price) : defaultIssuePrice ? String(defaultIssuePrice) : "");
    setReportedGmpDraft("");
    setGmPriceDraft("");
    setSourceName("Manual Entry");
    setSourceRef("");
    setSourcePubAt("");
    setEntryType("manual");
    setNotes("");
    setFormMsg("");
  };

  const startEdit = (row: GmpEntry) => {
    setEditingId(row.id);
    setGmpDate(row.date);
    setIssuePriceDraft(String(row.recorded_issue_price));
    setReportedGmpDraft(String(row.reported_gmp));
    setGmPriceDraft((row.recorded_issue_price + row.reported_gmp).toFixed(2));
    setSourceName(row.source_name || "Manual Entry");
    setSourceRef(row.source_ref || "");
    setSourcePubAt(row.source_published_at ? row.source_published_at.slice(0, 16) : "");
    setEntryType(row.entry_type === "sourced" ? "sourced" : "manual");
    setNotes(row.notes || "");
    setFormMsg("");
    setShowForm(true);
  };

  const submitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    const ip = Number(issuePriceDraft);
    const gmp = Number(reportedGmpDraft);
    if (!Number.isFinite(ip) || ip <= 0) {
      setFormMsg("Enter a valid positive IPO Issue Price.");
      return;
    }
    if (reportedGmpDraft.trim() === "" || !Number.isFinite(gmp)) {
      setFormMsg("Enter a valid Reported GMP (can be negative, 0, or positive).");
      return;
    }

    setSaving(true);
    setFormMsg("");
    try {
      const payload = {
        slug,
        gmp_date: gmpDate,
        issue_price: ip,
        reported_gmp: gmp,
        source_name: sourceName.trim() || "Manual Entry",
        source_ref: sourceRef.trim() || undefined,
        source_published_at: sourcePubAt.trim() || undefined,
        entry_type: entryType,
        notes: notes.trim() || undefined,
      };
      if (editingId) {
        await apiFetch(`/api/ipo/admin/gmp/${editingId}`, {
          method: "PUT",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify(payload),
        });
        setFormMsg("Historical GMP entry updated.");
      } else {
        await apiFetch("/api/ipo/admin/gmp", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: JSON.stringify(payload),
        });
        setFormMsg("New daily GMP entry saved to history.");
      }
      resetForm();
      setShowForm(false);
      await loadHistory(days);
    } catch (err: any) {
      setFormMsg(err?.message || "Failed to save GMP entry.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    try {
      await apiFetch(`/api/ipo/admin/gmp/${id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      await loadHistory(days);
    } catch (err: any) {
      setError(err?.message || "Failed to delete GMP entry.");
    }
  };

  const latest = data?.latest || null;
  const history = data?.history || [];
  const ipNum = Number(issuePriceDraft);
  const gmpNum = Number(reportedGmpDraft);
  const previewReady = Number.isFinite(ipNum) && ipNum > 0 && reportedGmpDraft.trim() !== "" && Number.isFinite(gmpNum);
  const previewPct = previewReady ? (gmpNum / ipNum) * 100 : 0;
  const previewEst = previewReady ? ipNum + gmpNum : 0;

  return (
    <div className="space-y-4">
      {/* Unofficial Disclaimer Banner */}
      <div
        className="rounded-sm border px-3.5 py-2.5 flex items-start gap-2.5 text-[11.5px]"
        style={{
          borderColor: "rgba(245, 158, 11, 0.35)",
          background: "rgba(245, 158, 11, 0.08)",
          color: "var(--text-primary)",
        }}
      >
        <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
        <p className="leading-relaxed">{data?.disclaimer || DEFAULT_DISCLAIMER}</p>
      </div>

      {/* Header + Add GMP Button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold flex items-center gap-2">
            <Calculator className="w-4 h-4 text-blue-500" />
            <span>Reported GMP Calculation &amp; Historical Tracker</span>
          </h3>
          <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Immutable daily records saved in PostgreSQL — never fabricated or overwritten.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (!user) {
              setAuthModalOpen(true);
              return;
            }
            if (showForm && !editingId) {
              setShowForm(false);
            } else {
              resetForm();
              setShowForm(true);
            }
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer transition"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showForm && !editingId ? "Close Form" : "Add GMP Entry"}</span>
        </button>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-sm border p-3.5" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
          <div className="text-[10.5px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Issue Price
          </div>
          <div className="text-lg font-bold font-mono-num mt-1">
            {data?.issue_price ? `₹${data.issue_price.toLocaleString("en-IN")}` : "Data unavailable"}
          </div>
          {data?.price_band?.low && data?.price_band?.high && data.price_band.low !== data.price_band.high && (
            <div className="text-[10px] font-mono-num mt-0.5" style={{ color: "var(--text-muted)" }}>
              Band: ₹{data.price_band.low} – ₹{data.price_band.high}
            </div>
          )}
        </div>

        <div className="rounded-sm border p-3.5" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
          <div className="text-[10.5px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Latest Reported GMP
          </div>
          <div
            className={`text-lg font-bold font-mono-num mt-1 flex items-center gap-1.5 ${
              latest
                ? latest.reported_gmp > 0
                  ? "text-emerald-500"
                  : latest.reported_gmp < 0
                  ? "text-rose-500"
                  : ""
                : ""
            }`}
          >
            {latest ? (
              <>
                {latest.reported_gmp > 0 && <TrendingUp className="w-4 h-4 shrink-0" />}
                {latest.reported_gmp < 0 && <TrendingDown className="w-4 h-4 shrink-0" />}
                <span>{fmtSignedRs(latest.reported_gmp)}</span>
              </>
            ) : (
              <span className="text-sm font-semibold" style={{ color: "var(--text-muted)" }}>
                Data unavailable
              </span>
            )}
          </div>
          {latest && latest.delta_rs !== null && (
            <div
              className={`text-[10px] font-mono-num mt-0.5 font-semibold ${
                latest.delta_rs > 0 ? "text-emerald-500" : latest.delta_rs < 0 ? "text-rose-500" : ""
              }`}
            >
              {latest.delta_rs > 0 ? "▲" : latest.delta_rs < 0 ? "▼" : "•"} {fmtSignedRs(latest.delta_rs)} vs prev
            </div>
          )}
        </div>

        <div className="rounded-sm border p-3.5" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
          <div className="text-[10.5px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            GMP Percentage
          </div>
          <div
            className={`text-lg font-bold font-mono-num mt-1 ${
              latest ? (latest.gmp_pct > 0 ? "text-emerald-500" : latest.gmp_pct < 0 ? "text-rose-500" : "") : ""
            }`}
          >
            {latest ? (
              fmtSignedPct(latest.gmp_pct)
            ) : (
              <span className="text-sm font-semibold" style={{ color: "var(--text-muted)" }}>
                Data unavailable
              </span>
            )}
          </div>
          {latest && (
            <div className="text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
              Est. Listing Gain ({latest.entry_type === "sourced" ? "Sourced" : "Manual"})
            </div>
          )}
        </div>

        <div className="rounded-sm border p-3.5" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
          <div className="text-[10.5px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
            Est. Listing Price (Unofficial)
          </div>
          <div className="text-lg font-bold font-mono-num mt-1">
            {latest ? (
              `₹${latest.estimated_listing_price.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
            ) : (
              <span className="text-sm font-semibold" style={{ color: "var(--text-muted)" }}>
                Data unavailable
              </span>
            )}
          </div>
          <div className="text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
            {latest ? `Updated: ${fmtTime(latest.collected_at)}` : "No verified quote yet"}
          </div>
          {data?.actual_listing_price && (
            <div className="text-[10px] font-mono-num font-bold text-blue-500 mt-0.5">
              Actual Listed: ₹{data.actual_listing_price}
              {data.actual_listing_gain_pct != null ? ` (${fmtSignedPct(data.actual_listing_gain_pct)})` : ""}
            </div>
          )}
        </div>
      </div>

      {/* Admin Add / Edit GMP Entry Panel */}
      {showForm && (
        <form
          onSubmit={submitForm}
          className="rounded-sm border p-4 space-y-3 text-xs"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-strong)" }}
        >
          <div className="flex items-center justify-between">
            <span className="font-bold text-sm">
              {editingId ? `Edit GMP Entry #${editingId}` : `Record Daily GMP — ${data?.company_name || slug}`}
            </span>
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(false);
              }}
              className="text-[11px] font-semibold cursor-pointer hover:underline"
              style={{ color: "var(--text-muted)" }}
            >
              Cancel
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="space-y-1">
              <span className="text-[10.5px] font-semibold" style={{ color: "var(--text-muted)" }}>Date *</span>
              <input
                type="date"
                required
                value={gmpDate}
                onChange={(e) => setGmpDate(e.target.value)}
                className="w-full rounded-sm border px-2.5 py-1.5 font-mono-num text-xs"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] font-semibold" style={{ color: "var(--text-muted)" }}>IPO Issue Price (₹) *</span>
              <input
                type="number"
                step="0.01"
                required
                value={issuePriceDraft}
                onChange={(e) => setIssuePriceDraft(e.target.value)}
                placeholder="e.g. 100"
                className="w-full rounded-sm border px-2.5 py-1.5 font-mono-num text-xs"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] font-semibold" style={{ color: "var(--text-muted)" }}>Reported GMP (₹) *</span>
              <input
                type="number"
                step="0.01"
                required
                value={reportedGmpDraft}
                onChange={(e) => handleGmpInput(e.target.value)}
                placeholder="e.g. 45 or -10"
                className="w-full rounded-sm border px-2.5 py-1.5 font-mono-num text-xs"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] font-semibold" style={{ color: "var(--text-muted)" }}>Implied GM Price (₹)</span>
              <input
                type="number"
                step="0.01"
                value={gmPriceDraft}
                onChange={(e) => handleGmPriceInput(e.target.value)}
                placeholder="Auto: Issue + GMP"
                className="w-full rounded-sm border px-2.5 py-1.5 font-mono-num text-xs"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] font-semibold" style={{ color: "var(--text-muted)" }}>Source Name *</span>
              <input
                type="text"
                required
                value={sourceName}
                onChange={(e) => setSourceName(e.target.value)}
                placeholder="e.g. Dealer Quote / InvestorGain"
                className="w-full rounded-sm border px-2.5 py-1.5 text-xs"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] font-semibold" style={{ color: "var(--text-muted)" }}>Entry Type</span>
              <select
                value={entryType}
                onChange={(e) => setEntryType(e.target.value === "sourced" ? "sourced" : "manual")}
                className="w-full rounded-sm border px-2.5 py-1.5 text-xs"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              >
                <option value="manual">Manual Entry</option>
                <option value="sourced">Sourced Quotation</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] font-semibold" style={{ color: "var(--text-muted)" }}>Source Published Time</span>
              <input
                type="datetime-local"
                value={sourcePubAt}
                onChange={(e) => setSourcePubAt(e.target.value)}
                className="w-full rounded-sm border px-2.5 py-1.5 text-xs font-mono-num"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              />
            </label>
            <label className="space-y-1">
              <span className="text-[10.5px] font-semibold" style={{ color: "var(--text-muted)" }}>Source URL / Ref</span>
              <input
                type="text"
                value={sourceRef}
                onChange={(e) => setSourceRef(e.target.value)}
                placeholder="Optional reference link"
                className="w-full rounded-sm border px-2.5 py-1.5 text-xs"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              />
            </label>
          </div>

          {previewReady && (
            <div
              className="rounded-sm border px-3 py-2 flex flex-wrap items-center gap-x-5 gap-y-1 font-mono-num text-[11px]"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
            >
              <span>Formula Check:</span>
              <span className={gmpNum >= 0 ? "text-emerald-500 font-bold" : "text-rose-500 font-bold"}>
                GMP: {fmtSignedRs(gmpNum)} ({fmtSignedPct(previewPct)})
              </span>
              <span className="font-bold">Est. Listing: ₹{previewEst.toFixed(2)}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            {formMsg ? (
              <span className="text-[11px] font-semibold text-blue-500">{formMsg}</span>
            ) : (
              <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                Each submission appends a new historical row without overwriting earlier dates.
              </span>
            )}
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 rounded-sm bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? "Saving..." : editingId ? "Update Entry" : "Save Daily GMP"}
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-sm border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-500">
          {error}
        </div>
      )}

      {/* Historical GMP Chart */}
      <div
        className="rounded-sm border p-4 space-y-3"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-bold">Historical GMP Trend (₹)</div>
          <div className="flex items-center gap-1 rounded-sm border p-0.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDays(opt.id)}
                className={`px-2.5 py-1 rounded-sm text-[11px] font-semibold cursor-pointer transition ${
                  days === opt.id ? "bg-blue-600 text-white" : "hover:opacity-80"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {loading ? (
          <div className="h-56 animate-pulse rounded-sm" style={{ background: "var(--bg-elevated)" }} />
        ) : history.length === 0 ? (
          <div className="h-44 flex flex-col items-center justify-center text-center text-xs gap-1" style={{ color: "var(--text-muted)" }}>
            <div className="font-semibold" style={{ color: "var(--text-primary)" }}>Data unavailable</div>
            <p className="max-w-md">
              No verified GMP quotations have been recorded for this IPO yet. Use <strong>Add GMP Entry</strong> above to log real daily quotes.
            </p>
          </div>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <ReferenceLine y={0} stroke="rgba(148,163,184,0.5)" strokeDasharray="3 3" />
                <Tooltip
                  contentStyle={{
                    background: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "2px",
                    color: "var(--text-primary)",
                    fontSize: "12px",
                  }}
                  formatter={(v: any, _n: any, props: any) => {
                    const row = props?.payload as GmpEntry | undefined;
                    if (!row) return [`₹${v}`, "GMP"];
                    return [
                      `${fmtSignedRs(row.reported_gmp)} (${fmtSignedPct(row.gmp_pct)}) · Est. ₹${row.estimated_listing_price}`,
                      "Reported GMP",
                    ];
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="reported_gmp"
                  name="GMP (₹)"
                  stroke={latest && latest.reported_gmp < 0 ? "#ef4444" : "#10b981"}
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Date-Wise Historical GMP Table */}
      {history.length > 0 && (
        <div
          className="rounded-sm border overflow-hidden"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <div
            className="px-4 py-2.5 border-b text-xs font-bold flex items-center justify-between"
            style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
          >
            <span>Date-Wise Historical GMP Log ({history.length})</span>
            <span className="text-[10.5px] font-normal" style={{ color: "var(--text-muted)" }}>
              GMP = GM Price − Issue Price
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr
                  className="border-b text-[10.5px] uppercase tracking-wider"
                  style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
                >
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3 text-right">Issue Price</th>
                  <th className="py-2.5 px-3 text-right">Reported GMP</th>
                  <th className="py-2.5 px-3 text-right">GMP %</th>
                  <th className="py-2.5 px-3 text-right">Implied GM Price</th>
                  <th className="py-2.5 px-3 text-right">Est. Listing Price</th>
                  <th className="py-2.5 px-3 text-right">Change</th>
                  <th className="py-2.5 px-3">Source</th>
                  <th className="py-2.5 px-3">Collected</th>
                  {user && <th className="py-2.5 px-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {[...history].reverse().map((row) => (
                  <tr key={row.id} style={{ borderColor: "var(--border-subtle)" }}>
                    <td className="py-2.5 px-3 font-mono-num whitespace-nowrap font-semibold">{row.date}</td>
                    <td className="py-2.5 px-3 font-mono-num text-right">₹{row.issue_price.toFixed(2)}</td>
                    <td
                      className={`py-2.5 px-3 font-mono-num text-right font-bold whitespace-nowrap ${
                        row.reported_gmp > 0 ? "text-emerald-500" : row.reported_gmp < 0 ? "text-rose-500" : ""
                      }`}
                    >
                      {fmtSignedRs(row.reported_gmp)}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono-num text-right font-semibold whitespace-nowrap ${
                        row.gmp_pct > 0 ? "text-emerald-500" : row.gmp_pct < 0 ? "text-rose-500" : ""
                      }`}
                    >
                      {fmtSignedPct(row.gmp_pct)}
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-right">₹{row.implied_grey_market_price.toFixed(2)}</td>
                    <td className="py-2.5 px-3 font-mono-num text-right font-bold">₹{row.estimated_listing_price.toFixed(2)}</td>
                    <td
                      className={`py-2.5 px-3 font-mono-num text-right text-[11px] whitespace-nowrap ${
                        row.delta_rs && row.delta_rs > 0
                          ? "text-emerald-500"
                          : row.delta_rs && row.delta_rs < 0
                          ? "text-rose-500"
                          : ""
                      }`}
                    >
                      {row.delta_rs !== null ? fmtSignedRs(row.delta_rs) : "—"}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span className="font-medium">{row.source_name}</span>
                      <span
                        className="ml-1.5 px-1.5 py-0.5 rounded-sm border text-[9.5px] uppercase font-bold"
                        style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
                      >
                        {row.entry_type === "sourced" ? "Sourced" : "Manual"}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 font-mono-num text-[11px] whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                      {fmtTime(row.collected_at)}
                    </td>
                    {user && (
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => startEdit(row)}
                          className="p-1 cursor-pointer hover:text-blue-500"
                          title="Edit entry"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(row.id)}
                          className="p-1 cursor-pointer hover:text-rose-500 ml-1"
                          title="Delete entry"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
