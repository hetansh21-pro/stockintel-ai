"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart,
  Bar,
  CartesianGrid,
  LineChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Legend,
} from "recharts";
import { ArrowLeft, ExternalLink, Lock, ShieldAlert } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { fmtCr, fmtDate, fmtPriceBand, fmtSub, type IPODetailPayload } from "@/lib/ipoTypes";
import { computeAutoGmpEstimate } from "@/lib/ipoGmpEstimator";

type DetailTab =
  | "overview"
  | "fundamentals"
  | "valuation"
  | "subscription"
  | "risks"
  | "documents"
  | "score"
  | "gmp";

const DETAIL_TABS: { id: DetailTab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "fundamentals", label: "Company Fundamentals" },
  { id: "valuation", label: "Valuation Analysis" },
  { id: "subscription", label: "Subscription" },
  { id: "risks", label: "Risk Analysis" },
  { id: "documents", label: "IPO Documents" },
  { id: "score", label: "Research Score" },
  { id: "gmp", label: "GMP Validation" },
];

export function IpoDetailView({ slug }: { slug: string }) {
  const [ipo, setIpo] = useState<IPODetailPayload | null>(null);
  const [tab, setTab] = useState<DetailTab>("overview");
  const [tabHistory, setTabHistory] = useState<DetailTab[]>([]);
  const [fromHubTab, setFromHubTab] = useState<string>("overview");
  const [gmpData, setGmpData] = useState<any>(null);
  const [gmpBlockedMsg, setGmpBlockedMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const isValidDetailTab = (v: string | null): v is DetailTab =>
    Boolean(v && DETAIL_TABS.some((t) => t.id === v));

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const initialTab = params.get("tab");
    const fromParam = params.get("from");
    if (isValidDetailTab(initialTab)) setTab(initialTab);
    if (fromParam) setFromHubTab(fromParam);

    const onPop = () => {
      const p = new URLSearchParams(window.location.search);
      const next = p.get("tab");
      setTab(isValidDetailTab(next) ? next : "overview");
      setTabHistory((prev) => (prev.length > 0 ? prev.slice(0, -1) : []));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const navigateDetailTab = (next: DetailTab) => {
    if (next === tab) return;
    setTabHistory((prev) => [...prev, tab]);
    setTab(next);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (next === "overview") url.searchParams.delete("tab");
      else url.searchParams.set("tab", next);
      window.history.pushState({ ipoDetailTab: next }, "", url.toString());
    }
  };

  const goBackStep = () => {
    if (tabHistory.length > 0) {
      const prevTab = tabHistory[tabHistory.length - 1];
      setTabHistory((prev) => prev.slice(0, -1));
      setTab(prevTab);
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        if (prevTab === "overview") url.searchParams.delete("tab");
        else url.searchParams.set("tab", prevTab);
        window.history.replaceState({ ipoDetailTab: prevTab }, "", url.toString());
      }
      return;
    }
    if (tab !== "overview") {
      setTab("overview");
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.delete("tab");
        window.history.replaceState({ ipoDetailTab: "overview" }, "", url.toString());
      }
    }
  };

  const backToHubHref = fromHubTab && fromHubTab !== "overview" ? `/ipo?tab=${encodeURIComponent(fromHubTab)}` : "/ipo";
  const hubTabLabel =
    fromHubTab && fromHubTab !== "overview"
      ? fromHubTab.replace(/^\w/, (c) => c.toUpperCase()) + " IPOs"
      : "IPO Terminal";

  useEffect(() => {
    setLoading(true);
    setError("");
    apiFetch<IPODetailPayload>(`/api/ipo/${encodeURIComponent(slug)}`)
      .then((d) => setIpo(d))
      .catch((e: any) => setError(e?.message || "Failed to load IPO details"))
      .finally(() => setLoading(false));
  }, [slug]);

  useEffect(() => {
    if (tab !== "gmp") return;
    setGmpBlockedMsg("");
    apiFetch(`/api/ipo/${encodeURIComponent(slug)}/gmp-validation`)
      .then((d) => setGmpData(d))
      .catch((e: any) => {
        setGmpData(null);
        setGmpBlockedMsg(e?.message || "Private GMP validation module is disabled pending active compliance approval.");
      });
  }, [tab, slug]);

  if (loading) {
    return <div className="p-6 text-xs" style={{ color: "var(--text-muted)" }}>Loading IPO research profile...</div>;
  }

  if (error || !ipo) {
    return (
      <div className="space-y-3">
        <Link href="/ipo" className="inline-flex items-center gap-1 text-xs text-blue-500 hover:underline">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to IPO Hub
        </Link>
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-400">
          {error || "IPO record not found."}
        </div>
      </div>
    );
  }

  const autoGmp = computeAutoGmpEstimate(ipo);
  const toneClass =
    autoGmp.signalTone === "emerald"
      ? "bg-emerald-500/15 text-emerald-500"
      : autoGmp.signalTone === "blue"
        ? "bg-blue-500/15 text-blue-500"
        : autoGmp.signalTone === "amber"
          ? "bg-amber-500/15 text-amber-500"
          : autoGmp.signalTone === "rose"
            ? "bg-rose-500/15 text-rose-500"
            : "bg-slate-500/15 text-slate-400";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            {(tabHistory.length > 0 || tab !== "overview") ? (
              <button
                type="button"
                onClick={goBackStep}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-500 hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>
                  Back to{" "}
                  {tabHistory.length > 0
                    ? DETAIL_TABS.find((t) => t.id === tabHistory[tabHistory.length - 1])?.label || "Previous Tab"
                    : "Overview"}
                </span>
              </button>
            ) : (
              <Link href={backToHubHref} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-500 hover:underline">
                <ArrowLeft className="w-3.5 h-3.5" /> Back to {hubTabLabel}
              </Link>
            )}
            {(tabHistory.length > 0 || tab !== "overview") && (
              <>
                <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>·</span>
                <Link href={backToHubHref} className="text-[11px] hover:underline" style={{ color: "var(--text-muted)" }}>
                  {hubTabLabel}
                </Link>
              </>
            )}
          </div>
          <h1 className="text-xl font-bold">{ipo.company_name}</h1>
          <div className="text-xs mt-0.5 flex flex-wrap items-center gap-2" style={{ color: "var(--text-muted)" }}>
            <span>{ipo.ipo_type}</span>
            <span>·</span>
            <span>{ipo.exchange}</span>
            {ipo.sector && <><span>·</span><span>{ipo.sector}</span></>}
            <span className="uppercase font-bold text-blue-500">{ipo.status}</span>
          </div>
        </div>
        <div className="text-right">
          <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Research Score</div>
          <div className="text-2xl font-bold font-mono-num">
            {ipo.score?.overall_score !== null && ipo.score?.overall_score !== undefined
              ? `${ipo.score.overall_score}/100`
              : "—"}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b" style={{ borderColor: "var(--border-subtle)" }}>
        {DETAIL_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => navigateDetailTab(t.id)}
            className="px-3 py-2 text-xs font-semibold whitespace-nowrap border-b-2 cursor-pointer"
            style={{
              borderColor: tab === t.id ? "#2962ff" : "transparent",
              color: tab === t.id ? "#2962ff" : "var(--text-muted)",
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* A. OVERVIEW */}
      {tab === "overview" && (
        <div className="space-y-4">
          {autoGmp.hasIssuePrice && (
            <div
              className="rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold">Auto-Calculated Est. GMP (Model Heuristic)</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${toneClass}`}>{autoGmp.signal}</span>
                </div>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Calculated automatically from NSE subscription demand, Fresh/OFS mix &amp; issue size — unofficial estimate, not a scraped GMP quote.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 font-mono-num">
                <div>
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Est. GMP</div>
                  <div className={`font-bold text-sm ${autoGmp.estGmpRs >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                    {autoGmp.estGmpRs >= 0 ? "+" : ""}₹{autoGmp.estGmpRs.toFixed(2)} ({autoGmp.estGainPct >= 0 ? "+" : ""}{autoGmp.estGainPct.toFixed(1)}%)
                  </div>
                </div>
                <div>
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Est. Listing</div>
                  <div className="font-bold text-sm">₹{autoGmp.estListingPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</div>
                </div>
                <div>
                  <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>Est. 1-Lot Profit</div>
                  <div className={`font-bold text-sm ${autoGmp.profitPerLot >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                    {autoGmp.profitPerLot >= 0 ? "+" : ""}₹{autoGmp.profitPerLot.toLocaleString("en-IN")}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => navigateDetailTab("gmp")}
                  className="text-[11px] font-semibold text-blue-500 hover:underline font-sans"
                >
                  View Formula →
                </button>
              </div>
            </div>
          )}
          {ipo.description && (
            <div className="rounded-xl border p-4 text-xs leading-relaxed" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              {ipo.description}
            </div>
          )}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
            {[
              { k: "Price Band", v: fmtPriceBand(ipo.price_band) },
              { k: "Issue Size", v: fmtCr(ipo.issue_details.issue_size_cr) },
              { k: "Fresh Issue", v: fmtCr(ipo.issue_details.fresh_issue_cr) },
              { k: "Offer for Sale (OFS)", v: fmtCr(ipo.issue_details.ofs_cr) },
              { k: "Lot Size", v: ipo.price_band.lot_size ? `${ipo.price_band.lot_size} shares` : "—" },
              { k: "Min Investment", v: ipo.price_band.min_investment ? `₹${ipo.price_band.min_investment.toLocaleString("en-IN")}` : "—" },
              { k: "Open Date", v: fmtDate(ipo.dates.open_date) },
              { k: "Close Date", v: fmtDate(ipo.dates.close_date) },
              { k: "Allotment Date", v: fmtDate(ipo.dates.allotment_date) },
              { k: "Refund Date", v: fmtDate(ipo.dates.refund_date) },
              { k: "Listing Date", v: fmtDate(ipo.dates.listing_date) },
              { k: "Industry", v: ipo.industry || "Data unavailable" },
            ].map((item) => (
              <div key={item.k} className="rounded-xl border p-3" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{item.k}</div>
                <div className="font-mono-num font-semibold mt-1">{item.v}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* B. FUNDAMENTALS */}
      {tab === "fundamentals" && (
        ipo.financials.length === 0 ? (
          <div className="rounded-xl border p-8 text-center text-xs" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
            Data unavailable — verified RHP/DRHP financial periods have not been ingested yet.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="text-xs font-bold mb-2">Revenue &amp; PAT (₹ Cr)</div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={ipo.financials}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                      <XAxis dataKey="period_label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Bar dataKey="revenue_cr" name="Revenue" fill="#2962ff" />
                      <Bar dataKey="pat_cr" name="PAT" fill="#089981" />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="rounded-xl border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="text-xs font-bold mb-2">Debt &amp; EBITDA Margin</div>
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={ipo.financials}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                      <XAxis dataKey="period_label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="borrowings_cr" name="Borrowings (Cr)" stroke="#f23645" strokeWidth={2} />
                      <Line type="monotone" dataKey="ebitda_margin_pct" name="EBITDA Margin %" stroke="#f59e0b" strokeWidth={2} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
            <div className="rounded-xl border overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b text-[11px]" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                    <th className="py-2 px-3">Period</th>
                    <th className="py-2 px-3">Revenue</th>
                    <th className="py-2 px-3">EBITDA</th>
                    <th className="py-2 px-3">PAT</th>
                    <th className="py-2 px-3">EPS</th>
                    <th className="py-2 px-3">Assets</th>
                    <th className="py-2 px-3">Borrowings</th>
                    <th className="py-2 px-3">Net Worth</th>
                    <th className="py-2 px-3">CFO</th>
                    <th className="py-2 px-3">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {ipo.financials.map((f) => (
                    <tr key={f.period_label} style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="py-2 px-3 font-bold">{f.period_label}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtCr(f.revenue_cr)}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtCr(f.ebitda_cr)}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtCr(f.pat_cr)}</td>
                      <td className="py-2 px-3 font-mono-num">{f.eps ?? "—"}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtCr(f.total_assets_cr)}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtCr(f.borrowings_cr)}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtCr(f.net_worth_cr)}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtCr(f.cfo_cr)}</td>
                      <td className="py-2 px-3 text-[11px]" style={{ color: "var(--text-muted)" }}>{f.source_ref || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* C. VALUATION */}
      {tab === "valuation" && (
        !ipo.valuation ? (
          <div className="rounded-xl border p-8 text-center text-xs" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
            Data unavailable — valuation metrics and verified peer comparisons have not been published yet.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              {[
                { k: "P/E Ratio", v: ipo.valuation.pe_ratio ? `${ipo.valuation.pe_ratio}x` : "—" },
                { k: "P/B Ratio", v: ipo.valuation.pb_ratio ? `${ipo.valuation.pb_ratio}x` : "—" },
                { k: "EV / EBITDA", v: ipo.valuation.ev_ebitda ? `${ipo.valuation.ev_ebitda}x` : "—" },
                { k: "Market Cap", v: fmtCr(ipo.valuation.market_cap_cr) },
              ].map((m) => (
                <div key={m.k} className="rounded-xl border p-3" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{m.k}</div>
                  <div className="text-lg font-bold font-mono-num mt-1">{m.v}</div>
                </div>
              ))}
            </div>
            {ipo.valuation.methodology && (
              <div className="rounded-lg border p-3 text-xs" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
                <strong>Methodology:</strong> {ipo.valuation.methodology}
              </div>
            )}
          </div>
        )
      )}

      {/* D. SUBSCRIPTION */}
      {tab === "subscription" && (
        ipo.subscriptions.length === 0 ? (
          <div className="rounded-xl border p-8 text-center text-xs" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
            Data unavailable — official NSE/BSE subscription updates are not yet recorded.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border p-4 h-64" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={ipo.subscriptions}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="day_label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line type="monotone" dataKey="retail_x" name="Retail" stroke="#2962ff" strokeWidth={2} />
                  <Line type="monotone" dataKey="nii_x" name="NII" stroke="#f59e0b" strokeWidth={2} />
                  <Line type="monotone" dataKey="qib_x" name="QIB" stroke="#089981" strokeWidth={2} />
                  <Line type="monotone" dataKey="total_x" name="Total" stroke="#a855f7" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="rounded-xl border overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b text-[11px]" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                    <th className="py-2 px-3">Timestamp</th>
                    <th className="py-2 px-3">Day</th>
                    <th className="py-2 px-3">Retail</th>
                    <th className="py-2 px-3">NII</th>
                    <th className="py-2 px-3">QIB</th>
                    <th className="py-2 px-3">Employee</th>
                    <th className="py-2 px-3">Total</th>
                    <th className="py-2 px-3">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {ipo.subscriptions.map((s, idx) => (
                    <tr key={idx} style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="py-2 px-3 font-mono-num">{s.recorded_at || "—"}</td>
                      <td className="py-2 px-3">{s.day_label || "—"}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtSub(s.retail_x)}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtSub(s.nii_x)}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtSub(s.qib_x)}</td>
                      <td className="py-2 px-3 font-mono-num">{fmtSub(s.employee_x)}</td>
                      <td className="py-2 px-3 font-mono-num font-bold">{fmtSub(s.total_x)}</td>
                      <td className="py-2 px-3">{s.source || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* E. RISKS */}
      {tab === "risks" && (
        ipo.risks.length === 0 ? (
          <div className="rounded-xl border p-8 text-center text-xs" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
            No extracted offer-document risk factors recorded yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {ipo.risks.map((r, i) => (
              <div key={i} className="rounded-xl border p-3.5 text-xs" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">{r.title}</span>
                  <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-500">{r.category}</span>
                </div>
                <p className="mt-1" style={{ color: "var(--text-secondary)" }}>{r.detail}</p>
                {r.doc_ref && <div className="mt-1 text-[10px]" style={{ color: "var(--text-muted)" }}>Ref: {r.doc_ref}</div>}
              </div>
            ))}
          </div>
        )
      )}

      {/* F. DOCUMENTS */}
      {tab === "documents" && (
        ipo.documents.length === 0 ? (
          <div className="rounded-xl border p-8 text-center text-xs" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
            No official DRHP / RHP / prospectus links attached yet.
          </div>
        ) : (
          <div className="space-y-2">
            {ipo.documents.map((d) => (
              <a
                key={d.id}
                href={d.url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl border p-3 flex items-center justify-between hover:border-blue-500 transition text-xs"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
              >
                <div>
                  <div className="font-bold">{d.title}</div>
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{d.doc_type} · {d.source || "Official"} · {fmtDate(d.published_date)}</div>
                </div>
                <ExternalLink className="w-4 h-4 text-blue-500 shrink-0" />
              </a>
            ))}
          </div>
        )
      )}

      {/* G. RESEARCH SCORE */}
      {tab === "score" && ipo.score && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-xl border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>Overall Research Score</div>
              <div className="text-3xl font-bold font-mono-num mt-1">{ipo.score.overall_score ?? "—"}/100</div>
            </div>
            <div className="rounded-xl border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>Data Completeness</div>
              <div className="text-3xl font-bold font-mono-num mt-1">{ipo.score.data_completeness_pct}%</div>
            </div>
            <div className="rounded-xl border p-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>Model Confidence</div>
              <div className="text-3xl font-bold mt-1">{ipo.score.model_confidence}</div>
            </div>
          </div>
          <div className="rounded-xl border p-4 space-y-2" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
            <div className="text-xs font-bold mb-2">Category Breakdown</div>
            {Object.entries(ipo.score.category_scores || {}).map(([k, v]) => (
              <div key={k} className="space-y-1 text-xs">
                <div className="flex justify-between capitalize">
                  <span>{k.replace(/_/g, " ")}</span>
                  <span className="font-mono-num font-bold">{v !== null ? `${v}/100` : "Data unavailable"}</span>
                </div>
                <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elevated)" }}>
                  <div className="h-full bg-blue-500" style={{ width: `${v ?? 0}%` }} />
                </div>
              </div>
            ))}
          </div>
          <div className="rounded-lg border px-3 py-2 text-[11px] text-amber-500" style={{ borderColor: "rgba(245,158,11,0.35)", background: "rgba(245,158,11,0.08)" }}>
            {ipo.score.disclaimer}
          </div>
        </div>
      )}

      {/* H. AUTO-CALCULATED MODEL GMP + COMPLIANCE-GATED VALIDATION */}
      {tab === "gmp" && (
          <div className="space-y-4">
            <div className="rounded-xl border p-4 space-y-4" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">Auto-Calculated Model GMP Estimate</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${toneClass}`}>
                      {autoGmp.signal}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold border" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                      Confidence: {autoGmp.confidence}
                    </span>
                  </div>
                  <div className="text-[11px] mt-1" style={{ color: "var(--text-muted)" }}>
                    Automatically computed from official NSE subscription demand, Fresh/OFS split, issue size &amp; research score. Unofficial heuristic estimate — not a scraped market GMP quote or investment advice.
                  </div>
                </div>
              </div>

              {!autoGmp.hasIssuePrice ? (
                <div className="rounded-lg border p-4 text-xs text-center" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                  Data unavailable — price band has not been announced yet.
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-lg border p-3" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                      <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Est. GMP / Share</div>
                      <div className={`text-lg font-bold font-mono-num mt-0.5 ${autoGmp.estGmpRs >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                        {autoGmp.estGmpRs >= 0 ? "+" : ""}₹{autoGmp.estGmpRs.toFixed(2)}
                      </div>
                      <div className="text-[10px] font-mono-num mt-0.5" style={{ color: "var(--text-muted)" }}>
                        Range: ₹{autoGmp.estGmpLowRs.toFixed(2)} to ₹{autoGmp.estGmpHighRs.toFixed(2)}
                      </div>
                    </div>
                    <div className="rounded-lg border p-3" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                      <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Est. Listing Price</div>
                      <div className="text-lg font-bold font-mono-num mt-0.5">
                        ₹{autoGmp.estListingPrice.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-[10px] font-mono-num mt-0.5" style={{ color: "var(--text-muted)" }}>
                        Issue: ₹{autoGmp.issuePrice.toLocaleString("en-IN")}
                      </div>
                    </div>
                    <div className="rounded-lg border p-3" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                      <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Est. Listing Gain</div>
                      <div className={`text-lg font-bold font-mono-num mt-0.5 ${autoGmp.estGainPct >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                        {autoGmp.estGainPct >= 0 ? "+" : ""}{autoGmp.estGainPct.toFixed(2)}%
                      </div>
                      <div className="text-[10px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                        {autoGmp.hasSubscription ? "Live-demand adjusted" : "Pre-open baseline"}
                      </div>
                    </div>
                    <div className="rounded-lg border p-3" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                      <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>Est. Profit (1 Lot · {autoGmp.lotSize} sh)</div>
                      <div className={`text-lg font-bold font-mono-num mt-0.5 ${autoGmp.profitPerLot >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                        {autoGmp.profitPerLot >= 0 ? "+" : ""}₹{autoGmp.profitPerLot.toLocaleString("en-IN")}
                      </div>
                      <div className="text-[10px] font-mono-num mt-0.5" style={{ color: "var(--text-muted)" }}>
                        Inv: ₹{autoGmp.minInvestment.toLocaleString("en-IN", { maximumFractionDigits: 0 })}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg border overflow-hidden" style={{ borderColor: "var(--border-subtle)" }}>
                    <div className="px-3 py-2 text-[11px] font-bold border-b" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
                      Model Calculation Breakdown
                    </div>
                    <table className="w-full text-xs">
                      <tbody>
                        {autoGmp.factors.map((f) => (
                          <tr key={f.label} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                            <td className="py-2 px-3 font-medium">{f.label}</td>
                            <td className="py-2 px-3" style={{ color: "var(--text-muted)" }}>{f.detail}</td>
                            <td className={`py-2 px-3 text-right font-mono-num font-bold ${f.impactPct > 0 ? "text-emerald-500" : f.impactPct < 0 ? "text-rose-500" : ""}`}>
                              {f.impactPct > 0 ? "+" : ""}{f.impactPct.toFixed(2)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            {gmpBlockedMsg ? (
              <div className="rounded-xl border p-4 space-y-1.5 text-xs" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <div className="flex items-center gap-2 text-amber-500 font-bold">
                  <Lock className="w-4 h-4" />
                  <span>External GMP Benchmark Storage Locked</span>
                </div>
                <p style={{ color: "var(--text-secondary)" }}>{gmpBlockedMsg}</p>
                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Unofficial external GMP observations stay strictly separate from official exchange listing prices and require active compliance approval.
                </p>
              </div>
            ) : gmpData ? (
              <div className="space-y-3 text-xs">
                <div className="rounded-lg border px-3 py-2 flex items-center gap-2 text-amber-500" style={{ borderColor: "rgba(245,158,11,0.35)", background: "rgba(245,158,11,0.08)" }}>
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{gmpData.unofficial_notice}</span>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-xl border p-3" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                    <div style={{ color: "var(--text-muted)" }}>Avg Diff (₹)</div>
                    <div className="text-lg font-bold font-mono-num mt-1">{gmpData.metrics?.avg_difference_rs ?? "—"}</div>
                  </div>
                  <div className="rounded-xl border p-3" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                    <div style={{ color: "var(--text-muted)" }}>Avg Rel. Diff (%)</div>
                    <div className="text-lg font-bold font-mono-num mt-1">{gmpData.metrics?.avg_relative_diff_pct ?? "—"}</div>
                  </div>
                  <div className="rounded-xl border p-3" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                    <div style={{ color: "var(--text-muted)" }}>Directional Agree</div>
                    <div className="text-lg font-bold font-mono-num mt-1">{gmpData.metrics?.directional_agreement_pct ?? "—"}%</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-4 text-xs" style={{ color: "var(--text-muted)" }}>Checking compliance status...</div>
            )}
          </div>
      )}
    </div>
  );
}
