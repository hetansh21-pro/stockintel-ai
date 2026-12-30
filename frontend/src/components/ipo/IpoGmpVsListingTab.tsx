"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  CheckCircle2,
  Pencil,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useApp } from "@/context/AppContext";
import { CompanyLogo } from "@/components/CompanyLogo";

interface ComparisonRow {
  id: number;
  slug: string;
  company_name: string;
  symbol: string | null;
  ipo_type: string;
  exchange: string;
  listing_date: string | null;
  issue_price: number | null;
  last_gmp: number | null;
  gmp_kind: "reported" | "model_est" | null;
  gmp_date: string | null;
  gmp_collected_at: string | null;
  gmp_source: string | null;
  expected_listing_price: number | null;
  expected_gain_pct: number | null;
  actual_nse_price: number | null;
  actual_bse_price: number | null;
  actual_listing_price: number | null;
  exchange_source: string;
  actual_listing_gain: number | null;
  actual_listing_gain_pct: number | null;
  difference: number | null;
  prediction_error_pct: number | null;
  direction_correct: boolean | null;
  difference_category: string | null;
  has_full_comparison: boolean;
}

interface ComparisonResponse {
  disclaimer: string;
  range: string;
  count: number;
  analytics: {
    total_compared: number;
    positive_gmp_count: number;
    negative_gmp_count: number;
    avg_gmp_rs: number | null;
    avg_actual_gain_pct: number | null;
    avg_abs_error_pct: number | null;
    directional_accuracy_pct: number | null;
    above_expected_count: number;
    below_expected_count: number;
  };
  categories: { key: string; label: string; count: number }[];
  items: ComparisonRow[];
}

const RANGE_OPTIONS: { id: "last7" | "last30" | "3m" | "6m" | "1y" | "all"; label: string }[] = [
  { id: "last7", label: "Last 7" },
  { id: "last30", label: "Last 30" },
  { id: "3m", label: "3M" },
  { id: "6m", label: "6M" },
  { id: "1y", label: "1Y" },
  { id: "all", label: "All" },
];

const fmtRs = (v: number | null | undefined, signed = false): string => {
  if (v === null || v === undefined || Number.isNaN(v)) return "Not Available";
  const sign = signed ? (v > 0 ? "+" : v < 0 ? "-" : "") : v < 0 ? "-" : "";
  return `${sign}₹${Math.abs(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};

const fmtPct = (v: number | null | undefined): string => {
  if (v === null || v === undefined || Number.isNaN(v)) return "Not Available";
  return `${v > 0 ? "+" : v < 0 ? "-" : ""}${Math.abs(v).toFixed(2)}%`;
};

export function IpoGmpVsListingTab() {
  const { user, token, setAuthModalOpen } = useApp();
  const [range, setRange] = useState<"last7" | "last30" | "3m" | "6m" | "1y" | "all">("all");
  const [search, setSearch] = useState("");
  const [data, setData] = useState<ComparisonResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [editRow, setEditRow] = useState<ComparisonRow | null>(null);
  const [lpDraft, setLpDraft] = useState("");
  const [exchDraft, setExchDraft] = useState("NSE");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ range, search: search.trim() });
      const res = await apiFetch<ComparisonResponse>(`/api/ipo/gmp-vs-listing?${qs.toString()}`);
      setData(res);
    } catch {
      // keep previous data on transient error
    } finally {
      setLoading(false);
    }
  }, [range, search]);

  useEffect(() => {
    const t = setTimeout(() => void loadData(), 150);
    return () => clearTimeout(t);
  }, [loadData]);

  const handleSaveListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editRow) return;
    if (!token) {
      setAuthModalOpen(true);
      return;
    }
    const p = Number(lpDraft);
    if (!Number.isFinite(p) || p <= 0) return;
    setSaving(true);
    try {
      await apiFetch("/api/ipo/admin/listing-price", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          slug: editRow.slug,
          listing_price: p,
          listing_date: editRow.listing_date || undefined,
          exchange_source: exchDraft,
        }),
      });
      setEditRow(null);
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const a = data?.analytics;
  const items = data?.items || [];
  const chartData = items
    .filter((r) => r.issue_price !== null && (r.actual_listing_price !== null || r.expected_listing_price !== null))
    .slice(0, 20)
    .reverse()
    .map((r) => ({
      name: r.symbol || r.company_name.split(" ")[0],
      issue: r.issue_price,
      expected: r.expected_listing_price,
      actual: r.actual_listing_price,
    }));

  const maxCatCount = Math.max(1, ...(data?.categories || []).map((c) => c.count));

  return (
    <div className="space-y-4">
      {/* Disclaimer */}
      <div
        className="rounded-sm border px-3.5 py-2.5 flex items-start gap-2.5 text-[11.5px]"
        style={{ borderColor: "rgba(245, 158, 11, 0.35)", background: "rgba(245, 158, 11, 0.08)" }}
      >
        <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {data?.disclaimer ||
            "Grey Market Premium is an unofficial indicator and does not guarantee the actual IPO listing price. Historical comparison is for informational and educational purposes only."}
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          className="relative flex-1 min-w-[200px] max-w-sm"
        >
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2" style={{ color: "var(--text-muted)" }} />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search listed IPO..."
            className="w-full rounded-sm border pl-8 pr-3 py-1.5 text-xs"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          />
        </div>
        <div
          className="flex flex-wrap items-center gap-0.5 rounded-sm border p-0.5"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          {RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={`px-2.5 py-1 rounded-sm text-[11px] font-semibold cursor-pointer transition ${
                range === opt.id ? "bg-blue-600 text-white" : "hover:opacity-80"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Accuracy Analytics Dashboard */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
        {[
          { k: "IPOs Compared", v: a ? String(a.total_compared) : "—" },
          {
            k: "Direction Accuracy",
            v: a?.directional_accuracy_pct != null ? `${a.directional_accuracy_pct}%` : "Not Available",
            cls: "text-blue-500",
          },
          {
            k: "Avg Abs Error",
            v: a?.avg_abs_error_pct != null ? `${a.avg_abs_error_pct}%` : "Not Available",
          },
          {
            k: "Avg Pre-List GMP",
            v: a?.avg_gmp_rs != null ? fmtRs(a.avg_gmp_rs, true) : "Not Available",
            cls: (a?.avg_gmp_rs ?? 0) > 0 ? "text-emerald-500" : (a?.avg_gmp_rs ?? 0) < 0 ? "text-rose-500" : "",
          },
          {
            k: "Avg Actual Gain",
            v: a?.avg_actual_gain_pct != null ? fmtPct(a.avg_actual_gain_pct) : "Not Available",
            cls: (a?.avg_actual_gain_pct ?? 0) > 0 ? "text-emerald-500" : (a?.avg_actual_gain_pct ?? 0) < 0 ? "text-rose-500" : "",
          },
          {
            k: "Above / Below Exp.",
            v: a ? `${a.above_expected_count} / ${a.below_expected_count}` : "—",
          },
        ].map((card) => (
          <div
            key={card.k}
            className="rounded-sm border p-3"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            <div className="text-[10px] uppercase tracking-wider font-medium" style={{ color: "var(--text-muted)" }}>
              {card.k}
            </div>
            <div className={`text-sm font-bold font-mono-num mt-1 ${card.cls || ""}`}>{card.v}</div>
          </div>
        ))}
      </div>

      {/* Difference Categories + Comparison Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div
          className="rounded-sm border p-4 space-y-2.5"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <div className="text-xs font-bold">Listing Difference Categories</div>
          <div className="space-y-2 text-[11px]">
            {(data?.categories || []).map((c) => (
              <div key={c.key} className="space-y-1">
                <div className="flex justify-between gap-2">
                  <span style={{ color: "var(--text-secondary)" }}>{c.label}</span>
                  <span className="font-mono-num font-bold">{c.count}</span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
                  <div
                    className={`h-full rounded-full ${
                      c.key.startsWith("above")
                        ? "bg-emerald-500"
                        : c.key.startsWith("below")
                        ? "bg-rose-500"
                        : "bg-blue-500"
                    }`}
                    style={{ width: `${(c.count / maxCatCount) * 100}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          className="lg:col-span-2 rounded-sm border p-4 space-y-2"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <div className="text-xs font-bold">Issue Price vs GMP Expected vs Actual Listing Price</div>
          {chartData.length === 0 ? (
            <div className="h-52 flex items-center justify-center text-xs" style={{ color: "var(--text-muted)" }}>
              No comparable records yet.
            </div>
          ) : (
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.16)" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--bg-elevated)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "2px",
                      color: "var(--text-primary)",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Line type="monotone" dataKey="issue" name="Issue Price" stroke="#64748b" strokeWidth={2} dot={{ r: 3 }} />
                  <Line type="monotone" dataKey="expected" name="GMP Expected" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} connectNulls />
                  <Line type="monotone" dataKey="actual" name="Actual Listing" stroke="#10b981" strokeWidth={2.5} dot={{ r: 4 }} connectNulls />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Inline Admin Modal for Updating Actual Listing Price */}
      {editRow && (
        <form
          onSubmit={handleSaveListing}
          className="rounded-sm border p-4 flex flex-wrap items-end gap-3 text-xs"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-strong)" }}
        >
          <div className="font-bold text-sm w-full">
            Verify / Update Actual Listing Price — {editRow.company_name}
          </div>
          <label className="space-y-1">
            <span className="text-[10.5px]" style={{ color: "var(--text-muted)" }}>Actual Listing Price (₹)</span>
            <input
              type="number"
              step="0.01"
              required
              value={lpDraft}
              onChange={(e) => setLpDraft(e.target.value)}
              className="rounded-sm border px-2.5 py-1.5 font-mono-num w-36"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
            />
          </label>
          <label className="space-y-1">
            <span className="text-[10.5px]" style={{ color: "var(--text-muted)" }}>Exchange</span>
            <select
              value={exchDraft}
              onChange={(e) => setExchDraft(e.target.value)}
              className="rounded-sm border px-2.5 py-1.5"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
            >
              <option value="NSE">NSE</option>
              <option value="BSE">BSE</option>
            </select>
          </label>
          <button
            type="submit"
            disabled={saving}
            className="px-3.5 py-1.5 rounded-sm bg-emerald-600 text-white font-semibold cursor-pointer"
          >
            {saving ? "Saving..." : "Save"}
          </button>
          <button
            type="button"
            onClick={() => setEditRow(null)}
            className="px-3 py-1.5 rounded-sm border font-semibold cursor-pointer"
            style={{ borderColor: "var(--border-subtle)" }}
          >
            Cancel
          </button>
        </form>
      )}

      {/* Comparison Table */}
      <div
        className="rounded-sm border overflow-hidden"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div
          className="px-4 py-2.5 border-b text-xs font-bold flex items-center justify-between"
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
        >
          <span>Pre-Listing GMP vs Actual Listing Comparison ({items.length})</span>
          <span className="text-[10.5px] font-normal" style={{ color: "var(--text-muted)" }}>
            Strictly uses final GMP on or before listing date
          </span>
        </div>

        {loading && !data ? (
          <div className="p-6 text-center text-xs" style={{ color: "var(--text-muted)" }}>
            Loading comparison data...
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr
                  className="border-b text-[10.5px] uppercase tracking-wider"
                  style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
                >
                  <th className="py-2.5 px-3">IPO</th>
                  <th className="py-2.5 px-2.5 text-right">Issue Price</th>
                  <th className="py-2.5 px-2.5 text-right">Last GMP</th>
                  <th className="py-2.5 px-2.5 text-right">Expected</th>
                  <th className="py-2.5 px-2.5 text-right">Actual ({`NSE/BSE`})</th>
                  <th className="py-2.5 px-2.5 text-right">Actual Gain</th>
                  <th className="py-2.5 px-2.5 text-right">Difference</th>
                  <th className="py-2.5 px-2.5 text-right">Error %</th>
                  <th className="py-2.5 px-2.5 text-center">Direction</th>
                  {user && <th className="py-2.5 px-2.5 text-right">Edit</th>}
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {items.map((r) => (
                  <tr key={r.slug} style={{ borderColor: "var(--border-subtle)" }}>
                    <td className="py-2.5 px-3">
                      <Link href={`/ipo/${r.slug}?from=gmp_vs_listing`} className="flex items-center gap-2 group">
                        <CompanyLogo symbol={r.symbol || ""} name={r.company_name} size="xs" className="rounded-sm" />
                        <div className="min-w-0">
                          <div className="font-bold truncate group-hover:text-blue-500">{r.company_name}</div>
                          <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                            {r.ipo_type.toUpperCase()} · {r.listing_date || "—"}
                          </div>
                        </div>
                      </Link>
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num whitespace-nowrap">{fmtRs(r.issue_price)}</td>
                    <td className={`py-2.5 px-2.5 text-right font-mono-num whitespace-nowrap font-semibold ${r.last_gmp !== null ? (r.last_gmp > 0 ? "text-emerald-500" : r.last_gmp < 0 ? "text-rose-500" : "") : "text-[var(--text-muted)]"}`}>
                      {r.last_gmp !== null ? (
                        <div className="inline-flex flex-col items-end gap-0.5">
                          <span>{fmtRs(r.last_gmp, true)}</span>
                          <span
                            className={`text-[9px] font-sans font-semibold px-1.5 py-0 rounded-sm border ${
                              r.gmp_kind === "reported"
                                ? "text-emerald-500 border-emerald-500/30 bg-emerald-500/10"
                                : "text-blue-400 border-blue-500/30 bg-blue-500/10"
                            }`}
                          >
                            {r.gmp_kind === "reported" ? "Reported" : "Model Est."}
                          </span>
                        </div>
                      ) : (
                        "Not Available"
                      )}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num whitespace-nowrap">
                      {r.expected_listing_price !== null ? fmtRs(r.expected_listing_price) : "Not Available"}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num whitespace-nowrap font-bold">
                      {r.actual_listing_price !== null ? (
                        <div>
                          <div>{fmtRs(r.actual_listing_price)}</div>
                          <div className="text-[9.5px] font-normal" style={{ color: "var(--text-muted)" }}>
                            {r.exchange_source}
                          </div>
                        </div>
                      ) : (
                        "Not Available"
                      )}
                    </td>
                    <td className={`py-2.5 px-2.5 text-right font-mono-num whitespace-nowrap font-semibold ${(r.actual_listing_gain_pct ?? 0) > 0 ? "text-emerald-500" : (r.actual_listing_gain_pct ?? 0) < 0 ? "text-rose-500" : ""}`}>
                      {fmtPct(r.actual_listing_gain_pct)}
                    </td>
                    <td className={`py-2.5 px-2.5 text-right font-mono-num whitespace-nowrap font-bold ${r.difference !== null ? (r.difference > 0 ? "text-emerald-500" : r.difference < 0 ? "text-rose-500" : "") : "text-[var(--text-muted)]"}`}>
                      {r.difference !== null ? fmtRs(r.difference, true) : "Not Available"}
                    </td>
                    <td className="py-2.5 px-2.5 text-right font-mono-num whitespace-nowrap">
                      {r.prediction_error_pct !== null ? `${r.prediction_error_pct.toFixed(2)}%` : "—"}
                    </td>
                    <td className="py-2.5 px-2.5 text-center">
                      {r.direction_correct === true ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 inline" />
                      ) : r.direction_correct === false ? (
                        <XCircle className="w-4 h-4 text-rose-500 inline" />
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>—</span>
                      )}
                    </td>
                    {user && (
                      <td className="py-2.5 px-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditRow(r);
                            setLpDraft(r.actual_listing_price ? String(r.actual_listing_price) : "");
                            setExchDraft(r.exchange_source?.includes("BSE") ? "BSE" : "NSE");
                          }}
                          className="p-1 cursor-pointer hover:text-blue-500"
                          title="Update actual listing price"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
