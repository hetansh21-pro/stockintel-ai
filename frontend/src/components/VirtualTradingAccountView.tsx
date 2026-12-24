"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  Award,
  BarChart3,
  Briefcase,
  ClipboardList,
  Download,
  History,
  LayoutGrid,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatINR, getApiBase } from "@/lib/api";

type TabId = "overview" | "positions" | "orders" | "trades" | "ledger" | "analytics" | "settings";

const TABS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "positions", label: "Positions", icon: Briefcase },
  { id: "orders", label: "Orders", icon: ClipboardList },
  { id: "trades", label: "Trade History", icon: History },
  { id: "ledger", label: "Activity", icon: Activity },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
];

const START_CAPS = [10000, 25000, 50000, 100000, 200000, 500000, 1000000];
const TOPUP_PRESETS = [5000, 10000, 25000, 50000, 100000];

export function VirtualTradingAccountView() {
  const { user, token, setAuthModalOpen } = useApp();
  const [accounts, setAccounts] = useState<any[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [dash, setDash] = useState<any>(null);
  const [tab, setTab] = useState<TabId>("overview");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Create Account modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("My Practice Account");
  const [newCap, setNewCap] = useState<number>(100000);
  const [newSegment, setNewSegment] = useState("NSE Equity");

  // Deposit / Withdraw modal state
  const [fundMode, setFundMode] = useState<"deposit" | "withdraw" | null>(null);
  const [fundAmt, setFundAmt] = useState<string>("25000");

  // Settings form
  const [editName, setEditName] = useState("");
  const [editDefaultQty, setEditDefaultQty] = useState("10");
  const [editBrokPct, setEditBrokPct] = useState("0.03");
  const [confirmReset, setConfirmReset] = useState(false);

  const loadAccounts = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setErr("");
    try {
      const res = await apiFetch<{ accounts: any[] }>("/api/virtual-accounts", {}, token);
      const list = Array.isArray(res?.accounts) ? res.accounts : [];
      setAccounts(list);
      setActiveId((prev) => {
        if (prev && list.some((a) => a.id === prev)) return prev;
        return list.length > 0 ? list[0].id : null;
      });
    } catch (e: any) {
      setErr(e?.message || "Failed to load virtual accounts.");
    } finally {
      setLoading(false);
    }
  }, [token]);

  const loadDashboard = useCallback(
    async (id: number) => {
      if (!token) return;
      setErr("");
      try {
        const res = await apiFetch(`/api/virtual-accounts/${id}`, {}, token);
        setDash(res);
        setEditName(res.account.name || "");
        setEditDefaultQty(String(res.account.default_qty ?? 10));
        setEditBrokPct(String(res.account.brokerage_pct ?? 0.03));
      } catch (e: any) {
        setErr(e?.message || "Failed to load account dashboard.");
      }
    },
    [token]
  );

  useEffect(() => {
    if (token) loadAccounts();
    else {
      setAccounts([]);
      setActiveId(null);
      setDash(null);
    }
  }, [token, loadAccounts]);

  useEffect(() => {
    if (token && activeId) loadDashboard(activeId);
  }, [token, activeId, loadDashboard]);

  const handleCreate = async () => {
    if (!token) return;
    setErr("");
    try {
      const res = await apiFetch<{ account: any }>(
        "/api/virtual-accounts",
        {
          method: "POST",
          body: JSON.stringify({
            name: newName.trim() || "Virtual Practice Account",
            segment: newSegment,
            initial_capital: Math.max(1000, Number(newCap) || 100000),
          }),
        },
        token
      );
      setShowCreate(false);
      setMsg(`Created '${res.account.name}' with ${formatINR(res.account.initial_capital, 0)} virtual money.`);
      await loadAccounts();
      setActiveId(res.account.id);
    } catch (e: any) {
      setErr(e?.message || "Could not create account.");
    }
  };

  const handleFund = async () => {
    if (!token || !activeId || !fundMode) return;
    const amt = Number(fundAmt);
    if (!Number.isFinite(amt) || amt <= 0) {
      setErr("Enter a valid positive amount.");
      return;
    }
    setErr("");
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/virtual-accounts/${activeId}/${fundMode}`,
        { method: "POST", body: JSON.stringify({ amount: amt }) },
        token
      );
      setMsg(res.message);
      setFundMode(null);
      await loadDashboard(activeId);
      await loadAccounts();
    } catch (e: any) {
      setErr(e?.message || `Virtual ${fundMode} failed.`);
    }
  };

  const handleCancelOrder = async (orderId: number) => {
    if (!token || !activeId) return;
    try {
      await apiFetch(`/api/virtual-accounts/${activeId}/orders/${orderId}`, { method: "DELETE" }, token);
      setMsg(`Cancelled pending order #${orderId} and released reserved virtual funds.`);
      await loadDashboard(activeId);
    } catch (e: any) {
      setErr(e?.message || "Failed to cancel order.");
    }
  };

  const handleSaveSettings = async () => {
    if (!token || !activeId) return;
    try {
      await apiFetch(
        `/api/virtual-accounts/${activeId}/settings`,
        {
          method: "PATCH",
          body: JSON.stringify({
            name: editName.trim(),
            default_qty: Math.max(1, Number(editDefaultQty) || 10),
            brokerage_pct: Math.max(0, Number(editBrokPct) || 0),
          }),
        },
        token
      );
      setMsg("Account settings saved.");
      await loadDashboard(activeId);
      await loadAccounts();
    } catch (e: any) {
      setErr(e?.message || "Failed to update settings.");
    }
  };

  const handleResetAccount = async () => {
    if (!token || !activeId) return;
    try {
      await apiFetch(
        `/api/virtual-accounts/${activeId}/reset`,
        { method: "POST", body: JSON.stringify({}) },
        token
      );
      setConfirmReset(false);
      setMsg("Virtual trading account reset to its starting capital.");
      await loadDashboard(activeId);
    } catch (e: any) {
      setErr(e?.message || "Failed to reset account.");
    }
  };

  const handleDownloadCsv = async () => {
    if (!token || !activeId) return;
    try {
      const res = await fetch(`${getApiBase()}/api/virtual-accounts/${activeId}/ledger/csv`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error("Failed to export statement");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `virtual-account-${activeId}-statement.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setErr(e?.message || "Failed to download CSV.");
    }
  };

  if (!user || !token) {
    return (
      <div
        className="rounded-2xl border p-8 text-center space-y-3 max-w-lg mx-auto my-8"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="w-12 h-12 rounded-2xl bg-blue-600/15 text-blue-500 flex items-center justify-center mx-auto">
          <Wallet className="w-6 h-6" />
        </div>
        <h1 className="text-lg font-bold">My Virtual Trading Account</h1>
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Sign in to create your virtual practice trading account, add or withdraw virtual INR funds, place simulated trades, and review your immutable account ledger.
        </p>
        <button
          type="button"
          onClick={() => setAuthModalOpen(true)}
          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
        >
          Sign In to Continue
        </button>
      </div>
    );
  }

  const acc = dash?.account;
  const perf = dash?.performance;

  return (
    <div className="space-y-4">
      {/* Header Card */}
      <div
        className="rounded-2xl border p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold truncate">My Trading Account</h1>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/15 text-blue-500">
                VIRTUAL · PRACTICE ONLY
              </span>
            </div>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              No real money, bank transfers, or broker orders. Every balance change is tracked in an immutable ledger.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {accounts.length > 0 && (
            <select
              value={activeId ?? ""}
              onChange={(e) => setActiveId(Number(e.target.value))}
              className="px-3 py-2 rounded-xl border text-xs font-semibold"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({formatINR(a.available_balance, 0)})
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold cursor-pointer hover:border-blue-500/60"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
          >
            <Plus className="w-3.5 h-3.5 text-blue-500" />
            <span>New Account</span>
          </button>
          {acc && (
            <>
              <button
                type="button"
                onClick={() => {
                  setFundAmt("25000");
                  setFundMode("deposit");
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>+ Add Virtual Money</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFundAmt("10000");
                  setFundMode("withdraw");
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer hover:border-rose-500/50"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
              >
                <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" />
                <span>Withdraw</span>
              </button>
            </>
          )}
        </div>
      </div>

      {msg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-500 flex items-center justify-between">
          <span>{msg}</span>
          <button type="button" onClick={() => setMsg("")}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-500 flex items-center justify-between">
          <span>{err}</span>
          <button type="button" onClick={() => setErr("")}><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {/* Empty State: Create First Account */}
      {!loading && accounts.length === 0 && (
        <div
          className="rounded-2xl border p-8 text-center space-y-3"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <Wallet className="w-8 h-8 mx-auto text-blue-500" />
          <div className="text-base font-bold">Create Your First Virtual Trading Account</div>
          <p className="text-xs max-w-md mx-auto" style={{ color: "var(--text-muted)" }}>
            Choose your starting virtual capital (₹10,000 – ₹10,00,000 or custom) and start practicing with realistic NSE/BSE simulated equity trading.
          </p>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 cursor-pointer"
          >
            + Create Virtual Account
          </button>
        </div>
      )}

      {acc && (
        <>
          {/* Pill Tabs */}
          <div
            className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-1.5 rounded-2xl border"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          >
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                    active ? "bg-blue-600 text-white shadow-sm" : "hover:bg-black/5 dark:hover:bg-white/5"
                  }`}
                  style={active ? undefined : { color: "var(--text-muted)" }}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* 1. OVERVIEW */}
          {tab === "overview" && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
                {[
                  { k: "Account Equity", v: formatINR(acc.account_equity, 0), cls: "" },
                  { k: "Available Balance", v: formatINR(acc.available_balance, 0), cls: "text-emerald-500" },
                  { k: "Used Capital", v: formatINR(acc.used_capital, 0), cls: "" },
                  { k: "Reserved (Pending)", v: formatINR(acc.reserved_funds, 0), cls: "" },
                  { k: "Initial Capital", v: formatINR(acc.initial_capital, 0), cls: "" },
                  { k: "Virtual Added", v: `+${formatINR(acc.total_added, 0)}`, cls: "text-blue-500" },
                  { k: "Withdrawn", v: formatINR(acc.total_withdrawn, 0), cls: "" },
                  {
                    k: `Realised P&L (${acc.return_pct >= 0 ? "+" : ""}${acc.return_pct}%)`,
                    v: `${acc.realized_pnl >= 0 ? "+" : ""}${formatINR(acc.realized_pnl, 0)}`,
                    cls: acc.realized_pnl >= 0 ? "text-emerald-500" : "text-rose-500",
                  },
                ].map((c) => (
                  <div
                    key={c.k}
                    className="rounded-2xl border p-4"
                    style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                  >
                    <div className="text-[11px] font-medium" style={{ color: "var(--text-muted)" }}>{c.k}</div>
                    <div className={`text-xl font-bold font-mono-num mt-1 ${c.cls}`}>{c.v}</div>
                  </div>
                ))}
              </div>
              <div
                className="rounded-xl border px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  Deposits &amp; withdrawals never affect trading P&amp;L or win rate.
                </span>
                <Link href="/charts" className="text-blue-500 font-bold hover:underline">
                  Open Charts to Trade →
                </Link>
              </div>
            </div>
          )}

          {/* 2. POSITIONS */}
          {tab === "positions" && (
            <div className="rounded-2xl border overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              {(dash.positions || []).length === 0 ? (
                <div className="p-8 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                  No open virtual positions yet.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b text-[11px] uppercase" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                      <th className="py-2.5 px-4">Symbol</th>
                      <th className="py-2.5 px-3">Side</th>
                      <th className="py-2.5 px-3 text-right">Qty</th>
                      <th className="py-2.5 px-3 text-right">Avg Entry</th>
                      <th className="py-2.5 px-3 text-right">Invested</th>
                      <th className="py-2.5 px-3 text-right">SL / Target</th>
                      <th className="py-2.5 px-4 text-right">Chart</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {dash.positions.map((p: any) => (
                      <tr key={p.id}>
                        <td className="py-2.5 px-4 font-bold">{p.symbol}</td>
                        <td className={`py-2.5 px-3 font-bold ${p.side === "LONG" ? "text-emerald-500" : "text-rose-500"}`}>{p.side}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">{p.quantity}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">{formatINR(p.avg_entry_price)}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">{formatINR(p.invested_capital, 0)}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">{p.stop_loss ?? "—"} / {p.target ?? "—"}</td>
                        <td className="py-2.5 px-4 text-right">
                          <Link href={`/charts?symbol=${encodeURIComponent(p.symbol)}`} className="text-blue-500 font-semibold hover:underline">
                            Open →
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 3. ORDERS */}
          {tab === "orders" && (
            <div className="rounded-2xl border overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              {(dash.orders || []).length === 0 ? (
                <div className="p-8 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                  No virtual orders placed yet.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b text-[11px] uppercase" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                      <th className="py-2.5 px-4">Order</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3">Side</th>
                      <th className="py-2.5 px-3 text-right">Qty</th>
                      <th className="py-2.5 px-3 text-right">Price</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {dash.orders.map((o: any) => (
                      <tr key={o.id}>
                        <td className="py-2.5 px-4 font-bold">#{o.id} · {o.symbol}</td>
                        <td className="py-2.5 px-3">{o.order_type}</td>
                        <td className={`py-2.5 px-3 font-bold ${o.side === "BUY" ? "text-emerald-500" : "text-rose-500"}`}>{o.side}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">{o.quantity}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">{formatINR(o.order_price)}</td>
                        <td className="py-2.5 px-3 font-semibold">{o.status}</td>
                        <td className="py-2.5 px-4 text-right">
                          {o.status === "PENDING" ? (
                            <button
                              type="button"
                              onClick={() => handleCancelOrder(o.id)}
                              className="text-rose-500 font-semibold hover:underline cursor-pointer"
                            >
                              Cancel
                            </button>
                          ) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 4. TRADES */}
          {tab === "trades" && (
            <div className="rounded-2xl border overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              {(dash.trades || []).length === 0 ? (
                <div className="p-8 text-center text-xs" style={{ color: "var(--text-muted)" }}>
                  No closed virtual trades yet.
                </div>
              ) : (
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b text-[11px] uppercase" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                      <th className="py-2.5 px-4">Symbol</th>
                      <th className="py-2.5 px-3">Side</th>
                      <th className="py-2.5 px-3 text-right">Qty</th>
                      <th className="py-2.5 px-3 text-right">Entry</th>
                      <th className="py-2.5 px-3 text-right">Exit</th>
                      <th className="py-2.5 px-3 text-right">Charges</th>
                      <th className="py-2.5 px-4 text-right">Net P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {dash.trades.map((tr: any) => (
                      <tr key={tr.id}>
                        <td className="py-2.5 px-4 font-bold">{tr.symbol}</td>
                        <td className={`py-2.5 px-3 font-bold ${tr.side === "LONG" ? "text-emerald-500" : "text-rose-500"}`}>{tr.side}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">{tr.quantity}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">{formatINR(tr.entry_price)}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">{formatINR(tr.exit_price)}</td>
                        <td className="py-2.5 px-3 font-mono-num text-right">₹{tr.charges}</td>
                        <td className={`py-2.5 px-4 font-mono-num text-right font-bold ${tr.net_pnl >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                          {tr.net_pnl >= 0 ? "+" : ""}{formatINR(tr.net_pnl)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* 5. IMMUTABLE LEDGER */}
          {tab === "ledger" && (
            <div className="space-y-3">
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer hover:border-blue-500/50"
                  style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                >
                  <Download className="w-3.5 h-3.5 text-blue-500" />
                  <span>Download Statement CSV</span>
                </button>
              </div>
              <div className="rounded-2xl border overflow-x-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b text-[11px] uppercase" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-3">Description</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                      <th className="py-2.5 px-4 text-right">New Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {(dash.ledger || []).map((l: any) => (
                      <tr key={l.id}>
                        <td className="py-2.5 px-4 font-bold whitespace-nowrap">{l.tx_type}</td>
                        <td className="py-2.5 px-3" style={{ color: "var(--text-secondary)" }}>{l.description}</td>
                        <td className={`py-2.5 px-3 font-mono-num text-right font-bold ${l.amount >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                          {l.amount >= 0 ? "+" : ""}{formatINR(l.amount)}
                        </td>
                        <td className="py-2.5 px-4 font-mono-num text-right">{formatINR(l.new_balance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 6. ANALYTICS */}
          {tab === "analytics" && perf && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {[
                { k: "Total Trades", v: perf.total_trades, cls: "" },
                { k: "Wins / Losses", v: `${perf.winning_trades} / ${perf.losing_trades}`, cls: "" },
                { k: "Win Rate", v: `${perf.win_rate_pct}%`, cls: "text-blue-500" },
                { k: "Profit Factor", v: perf.profit_factor, cls: "" },
                { k: "Gross Profit", v: `+${formatINR(perf.gross_profit, 0)}`, cls: "text-emerald-500" },
                { k: "Gross Loss", v: `-${formatINR(perf.gross_loss, 0)}`, cls: "text-rose-500" },
                { k: "Total Charges", v: formatINR(perf.total_charges), cls: "" },
                { k: "Max Drawdown", v: formatINR(perf.max_drawdown), cls: "text-rose-500" },
              ].map((m) => (
                <div
                  key={m.k}
                  className="rounded-2xl border p-4"
                  style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                >
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>{m.k}</div>
                  <div className={`text-xl font-bold font-mono-num mt-1 ${m.cls}`}>{m.v}</div>
                </div>
              ))}
            </div>
          )}

          {/* 7. SETTINGS */}
          {tab === "settings" && (
            <div className="rounded-2xl border p-5 space-y-4 max-w-xl" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
              <div className="space-y-3 text-xs">
                <label className="block space-y-1">
                  <span style={{ color: "var(--text-muted)" }}>Account Name</span>
                  <input value={editName} onChange={(e) => setEditName(e.target.value)} className="w-full px-3 py-2 rounded-xl border bg-transparent" style={{ borderColor: "var(--border-subtle)" }} />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span style={{ color: "var(--text-muted)" }}>Default Quantity</span>
                    <input type="number" value={editDefaultQty} onChange={(e) => setEditDefaultQty(e.target.value)} className="w-full px-3 py-2 rounded-xl border bg-transparent font-mono-num" style={{ borderColor: "var(--border-subtle)" }} />
                  </label>
                  <label className="block space-y-1">
                    <span style={{ color: "var(--text-muted)" }}>Brokerage (%)</span>
                    <input type="number" step="0.01" value={editBrokPct} onChange={(e) => setEditBrokPct(e.target.value)} className="w-full px-3 py-2 rounded-xl border bg-transparent font-mono-num" style={{ borderColor: "var(--border-subtle)" }} />
                  </label>
                </div>
                <button type="button" onClick={handleSaveSettings} className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold cursor-pointer">
                  Save Settings
                </button>
              </div>
              <div className="pt-4 border-t space-y-2" style={{ borderColor: "var(--border-subtle)" }}>
                <div className="text-xs font-bold text-rose-500">Reset Virtual Account</div>
                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Clears open positions &amp; pending orders and resets virtual balance to {formatINR(acc.initial_capital, 0)}. Ledger keeps an immutable reset record.
                </p>
                {!confirmReset ? (
                  <button type="button" onClick={() => setConfirmReset(true)} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/40 text-rose-500 text-xs font-bold cursor-pointer">
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Account</span>
                  </button>
                ) : (
                  <button type="button" onClick={handleResetAccount} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer">
                    Confirm Reset
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Create Account Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowCreate(false)}>
          <div
            className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">Create Virtual Trading Account</div>
              <button type="button" onClick={() => setShowCreate(false)}><X className="w-4 h-4" /></button>
            </div>
            <label className="block space-y-1 text-xs">
              <span style={{ color: "var(--text-muted)" }}>Account Name</span>
              <input value={newName} onChange={(e) => setNewName(e.target.value)} className="w-full px-3 py-2 rounded-xl border bg-transparent" style={{ borderColor: "var(--border-subtle)" }} />
            </label>
            <div className="space-y-1.5 text-xs">
              <span style={{ color: "var(--text-muted)" }}>Starting Virtual Capital (INR)</span>
              <div className="flex flex-wrap gap-1.5">
                {START_CAPS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewCap(c)}
                    className={`px-2.5 py-1 rounded-lg border font-mono-num text-[11px] font-semibold cursor-pointer ${newCap === c ? "bg-blue-600 text-white border-blue-600" : ""}`}
                    style={newCap === c ? undefined : { borderColor: "var(--border-subtle)" }}
                  >
                    ₹{(c / 1000).toLocaleString("en-IN")}k
                  </button>
                ))}
              </div>
              <input
                type="number"
                value={newCap}
                onChange={(e) => setNewCap(Number(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-xl border bg-transparent font-mono-num mt-1"
                style={{ borderColor: "var(--border-subtle)" }}
              />
            </div>
            <button type="button" onClick={handleCreate} className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer">
              Create Virtual Account
            </button>
          </div>
        </div>
      )}

      {/* Deposit / Withdraw Modal */}
      {fundMode && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setFundMode(null)}>
          <div
            className="w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">
                {fundMode === "deposit" ? "+ Add Virtual Money" : "Withdraw Virtual Money"}
              </div>
              <button type="button" onClick={() => setFundMode(null)}><X className="w-4 h-4" /></button>
            </div>
            <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Practice money only — no real payment or bank transfer.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {TOPUP_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setFundAmt(String(p))}
                  className="px-2.5 py-1 rounded-lg border font-mono-num text-[11px] font-semibold cursor-pointer"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  ₹{p.toLocaleString("en-IN")}
                </button>
              ))}
            </div>
            <input
              type="number"
              value={fundAmt}
              onChange={(e) => setFundAmt(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border bg-transparent font-mono-num text-sm font-bold"
              style={{ borderColor: "var(--border-subtle)" }}
            />
            <button
              type="button"
              onClick={handleFund}
              className={`w-full py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer ${
                fundMode === "deposit" ? "bg-emerald-600 hover:bg-emerald-700" : "bg-rose-600 hover:bg-rose-700"
              }`}
            >
              Confirm {fundMode === "deposit" ? "Virtual Deposit" : "Virtual Withdrawal"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
