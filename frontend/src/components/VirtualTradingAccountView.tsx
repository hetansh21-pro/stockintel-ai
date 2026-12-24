"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Briefcase,
  Download,
  History,
  LayoutGrid,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldCheck,
  TrendingDown,
  TrendingUp,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatINR, getApiBase } from "@/lib/api";

type TabId = "overview" | "holding" | "trades" | "activity" | "analytics" | "settings";

const TABS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "holding", label: "Currently Holding", icon: Briefcase },
  { id: "trades", label: "Trade History", icon: History },
  { id: "activity", label: "Account Activity", icon: Activity },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
];

const START_CAPS = [10000, 25000, 50000, 100000, 200000, 500000, 1000000];
const TOPUP_PRESETS = [5000, 10000, 25000, 50000, 100000];

function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function pnlColor(v: number): string {
  if (v > 0) return "text-emerald-500";
  if (v < 0) return "text-rose-500";
  return "";
}

function formatSignedINR(v: number, decimals = 2): string {
  const num = Number(v) || 0;
  if (num > 0) return `+${formatINR(num, decimals)}`;
  if (num < 0) return `-${formatINR(Math.abs(num), decimals)}`;
  return formatINR(0, decimals);
}

export function VirtualTradingAccountView() {
  const { user, token, setAuthModalOpen } = useApp();
  const [accounts, setAccounts] = useState<any[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [dash, setDash] = useState<any>(null);
  const [tab, setTab] = useState<TabId>("overview");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Create Account modal state
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState("My Practice Account");
  const [newCap, setNewCap] = useState<number>(50000);
  const [newSegment] = useState("NSE Equity");

  // Deposit / Withdraw modal state
  const [fundMode, setFundMode] = useState<"deposit" | "withdraw" | null>(null);
  const [fundAmt, setFundAmt] = useState<string>("10000");

  // Close position modal (full or partial)
  const [closingPos, setClosingPos] = useState<any>(null);
  const [closeQty, setCloseQty] = useState<string>("");
  const [closePrice, setClosePrice] = useState<string>("");
  const [closingBusy, setClosingBusy] = useState(false);

  // Trade detail modal
  const [selectedTrade, setSelectedTrade] = useState<any>(null);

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
    async (id: number, showSpin = false) => {
      if (!token) return;
      if (showSpin) setRefreshing(true);
      setErr("");
      try {
        const res = await apiFetch(`/api/virtual-accounts/${id}`, {}, token);
        setDash(res);
        setEditName(res.account.name || "");
        setEditDefaultQty(String(res.account.default_qty ?? 10));
        setEditBrokPct(String(res.account.brokerage_pct ?? 0.03));
      } catch (e: any) {
        setErr(e?.message || "Failed to load account dashboard.");
      } finally {
        if (showSpin) setRefreshing(false);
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
            initial_capital: Math.max(1000, Number(newCap) || 50000),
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

  const openCloseModal = (pos: any) => {
    setClosingPos(pos);
    setCloseQty(String(pos.quantity));
    setClosePrice(String(pos.current_price ?? pos.avg_entry_price));
    setErr("");
  };

  const handleConfirmClose = async () => {
    if (!token || !activeId || !closingPos) return;
    const qty = Math.floor(Number(closeQty));
    const price = Number(closePrice);
    if (!Number.isFinite(qty) || qty < 1 || qty > closingPos.quantity) {
      setErr(`Quantity must be between 1 and ${closingPos.quantity}.`);
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setErr("Enter a valid exit price.");
      return;
    }
    setClosingBusy(true);
    setErr("");
    try {
      const res = await apiFetch<any>(
        `/api/virtual-accounts/${activeId}/positions/${closingPos.id}/close`,
        {
          method: "POST",
          body: JSON.stringify({ quantity: qty, exit_price: price }),
        },
        token
      );
      setClosingPos(null);
      const pnlStr = formatSignedINR(res.net_pnl);
      const remNote = res.remaining_qty > 0 ? ` (${res.remaining_qty} shares still open)` : " (fully closed)";
      setMsg(`Closed ${qty} ${closingPos.symbol} @ ${formatINR(price)} · Net P&L: ${pnlStr}${remNote}`);
      await loadDashboard(activeId);
      await loadAccounts();
    } catch (e: any) {
      setErr(e?.message || "Failed to close position.");
    } finally {
      setClosingBusy(false);
    }
  };

  const handleCancelOrder = async (orderId: number) => {
    if (!token || !activeId) return;
    try {
      await apiFetch(`/api/virtual-accounts/${activeId}/orders/${orderId}`, { method: "DELETE" }, token);
      setMsg(`Cancelled pending order #${orderId} and released reserved money.`);
      await loadDashboard(activeId);
      await loadAccounts();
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
      await loadAccounts();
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
        <h1 className="text-lg font-bold">My Trading Account</h1>
        <p className="text-xs" style={{ color: "var(--text-muted)" }}>
          Sign in to open your virtual trading account and clearly track your available money, today&apos;s profit/loss, overall profit/loss, holdings, and completed trades.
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
  const summary = dash?.summary || {};
  const perf = dash?.performance;
  const positions: any[] = dash?.positions || [];
  const pendingOrders: any[] = (dash?.orders || []).filter((o: any) => o.status === "PENDING");
  const trades: any[] = dash?.trades || [];

  const availableMoney = Number(summary.available_money ?? acc?.available_balance ?? 0);
  const todayRealized = Number(summary.today_realized_pnl ?? 0);
  const todayUnrealized = Number(summary.today_unrealized_pnl ?? 0);
  const todayPnl = Number(summary.today_pnl ?? 0);
  const overallRealized = Number(summary.overall_realized_pnl ?? acc?.realized_pnl ?? 0);
  const overallUnrealized = Number(summary.overall_unrealized_pnl ?? 0);
  const overallPnl = Number(summary.overall_pnl ?? 0);

  const renderHoldingCard = (p: any) => {
    const unr = Number(p.unrealized_pnl ?? 0);
    const isLong = p.side === "LONG";
    return (
      <div
        key={p.id}
        className="rounded-2xl border p-4 space-y-3"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm">{p.symbol}</span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  isLong ? "bg-emerald-500/15 text-emerald-500" : "bg-rose-500/15 text-rose-500"
                }`}
              >
                {isLong ? "BUY" : "SHORT"}
              </span>
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
              {p.quantity} share{p.quantity === 1 ? "" : "s"} · {p.exchange}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              Unrealised P&amp;L
            </div>
            <div className={`text-sm font-bold font-mono-num ${pnlColor(unr)}`}>
              {formatSignedINR(unr)}
            </div>
          </div>
        </div>

        <div
          className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t text-xs font-mono-num"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div>
            <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>
              {isLong ? "Bought at" : "Sold at"}
            </div>
            <div className="font-semibold mt-0.5">{formatINR(p.avg_entry_price)}</div>
          </div>
          <div>
            <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>
              Current Price{p.price_live ? "" : " (Entry)"}
            </div>
            <div className="font-semibold mt-0.5">{formatINR(p.current_price)}</div>
          </div>
          <div>
            <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Invested</div>
            <div className="font-semibold mt-0.5">{formatINR(p.invested_capital, 0)}</div>
          </div>
          <div>
            <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>Current Value</div>
            <div className="font-semibold mt-0.5">{formatINR(p.current_value, 0)}</div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Link
            href={`/charts?symbol=${encodeURIComponent(p.symbol)}`}
            className="px-3 py-1.5 rounded-xl border text-xs font-semibold hover:border-blue-500/60"
            style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
          >
            View Chart
          </Link>
          <button
            type="button"
            onClick={() => openCloseModal(p)}
            className="px-3 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
          >
            Close Position
          </button>
        </div>
      </div>
    );
  };

  const renderTradesList = (rows: any[]) => {
    if (rows.length === 0) {
      return (
        <div
          className="rounded-2xl border p-8 text-center text-xs"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
        >
          No completed trades yet. When you buy and sell a stock, your profit or loss will appear here.
        </div>
      );
    }

    return (
      <>
        {/* Desktop Table */}
        <div
          className="hidden md:block rounded-2xl border overflow-x-auto"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <table className="w-full text-xs text-left">
            <thead>
              <tr
                className="border-b text-[11px] uppercase whitespace-nowrap"
                style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}
              >
                <th className="py-2.5 px-4">Stock</th>
                <th className="py-2.5 px-3 text-right">BUY Price</th>
                <th className="py-2.5 px-3 text-right">SELL Price</th>
                <th className="py-2.5 px-3 text-right">Qty</th>
                <th className="py-2.5 px-3 text-right">Buy Value</th>
                <th className="py-2.5 px-3 text-right">Sell Value</th>
                <th className="py-2.5 px-3 text-right">Charges</th>
                <th className="py-2.5 px-3 text-right">Net Profit/Loss</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
              {rows.map((tr: any) => {
                const net = Number(tr.net_pnl ?? 0);
                const buyP = Number(tr.buy_price ?? (tr.side === "LONG" ? tr.entry_price : tr.exit_price));
                const sellP = Number(tr.sell_price ?? (tr.side === "LONG" ? tr.exit_price : tr.entry_price));
                const buyV = Number(tr.buy_value ?? buyP * tr.quantity);
                const sellV = Number(tr.sell_value ?? sellP * tr.quantity);
                const statusLabel = tr.status_label || (net > 0 ? "Completed — Profit" : net < 0 ? "Completed — Loss" : "Completed — Break-even");
                return (
                  <tr
                    key={tr.id}
                    onClick={() => setSelectedTrade(tr)}
                    className="cursor-pointer hover:bg-black/5 dark:hover:bg-white/5 transition"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold">{tr.symbol}</div>
                      {tr.side === "SHORT" && (
                        <span className="text-[10px] font-bold text-rose-500">SHORT</span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono-num text-right">{formatINR(buyP)}</td>
                    <td className="py-3 px-3 font-mono-num text-right">{formatINR(sellP)}</td>
                    <td className="py-3 px-3 font-mono-num text-right">{tr.quantity}</td>
                    <td className="py-3 px-3 font-mono-num text-right">{formatINR(buyV, 0)}</td>
                    <td className="py-3 px-3 font-mono-num text-right">{formatINR(sellV, 0)}</td>
                    <td className="py-3 px-3 font-mono-num text-right" style={{ color: "var(--text-muted)" }}>
                      {formatINR(tr.charges)}
                    </td>
                    <td className={`py-3 px-3 font-mono-num text-right font-bold ${pnlColor(net)}`}>
                      {formatSignedINR(net)}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                      {formatShortDate(tr.exit_at)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          net > 0
                            ? "bg-emerald-500/15 text-emerald-500"
                            : net < 0
                            ? "bg-rose-500/15 text-rose-500"
                            : "bg-slate-500/15 text-slate-400"
                        }`}
                      >
                        {statusLabel}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden space-y-2.5">
          {rows.map((tr: any) => {
            const net = Number(tr.net_pnl ?? 0);
            const buyP = Number(tr.buy_price ?? (tr.side === "LONG" ? tr.entry_price : tr.exit_price));
            const sellP = Number(tr.sell_price ?? (tr.side === "LONG" ? tr.exit_price : tr.entry_price));
            const buyV = Number(tr.buy_value ?? buyP * tr.quantity);
            const sellV = Number(tr.sell_value ?? sellP * tr.quantity);
            const statusLabel = tr.status_label || (net > 0 ? "Completed — Profit" : net < 0 ? "Completed — Loss" : "Completed — Break-even");
            return (
              <div
                key={tr.id}
                onClick={() => setSelectedTrade(tr)}
                className="rounded-2xl border p-3.5 space-y-2 cursor-pointer active:scale-[0.99] transition"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-sm">{tr.symbol}</span>
                      {tr.side === "SHORT" && (
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-rose-500/15 text-rose-500">
                          SHORT
                        </span>
                      )}
                    </div>
                    <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                      {tr.quantity} shares · {formatShortDate(tr.exit_at)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className={`font-bold font-mono-num text-sm ${pnlColor(net)}`}>
                      {formatSignedINR(net)}
                    </div>
                    <div
                      className={`text-[10px] font-semibold ${pnlColor(net)}`}
                    >
                      {statusLabel}
                    </div>
                  </div>
                </div>
                <div
                  className="grid grid-cols-3 gap-2 pt-2 border-t text-[11px] font-mono-num"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <div>
                    <div className="text-[9px] font-sans" style={{ color: "var(--text-muted)" }}>BUY</div>
                    <div>{formatINR(buyP)}</div>
                    <div className="text-[9px]" style={{ color: "var(--text-muted)" }}>{formatINR(buyV, 0)}</div>
                  </div>
                  <div>
                    <div className="text-[9px] font-sans" style={{ color: "var(--text-muted)" }}>SELL</div>
                    <div>{formatINR(sellP)}</div>
                    <div className="text-[9px]" style={{ color: "var(--text-muted)" }}>{formatINR(sellV, 0)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[9px] font-sans" style={{ color: "var(--text-muted)" }}>Charges</div>
                    <div>{formatINR(tr.charges)}</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </>
    );
  };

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
                VIRTUAL · PRACTICE
              </span>
            </div>
            <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              Simple virtual money trading account. Track your cash, today&apos;s P&amp;L, overall P&amp;L, and completed trades.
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
          {activeId && (
            <button
              type="button"
              onClick={() => loadDashboard(activeId, true)}
              title="Refresh live prices & balances"
              className="p-2 rounded-xl border cursor-pointer hover:border-blue-500/60"
              style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            </button>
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
                  setFundAmt("10000");
                  setFundMode("deposit");
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                <span>Add Virtual Money</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFundAmt("5000");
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
            Choose your starting virtual money (₹10,000 – ₹10,00,000 or custom) and start practicing with NSE/BSE simulated trading.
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
          {/* Pill Tabs (6 clean tabs) */}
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
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition ${
                    active ? "bg-blue-600 text-white shadow-sm" : "hover:bg-black/5 dark:hover:bg-white/5"
                  }`}
                  style={active ? undefined : { color: "var(--text-muted)" }}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                  {t.id === "holding" && positions.length > 0 && (
                    <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${active ? "bg-white/20" : "bg-blue-500/15 text-blue-500"}`}>
                      {positions.length}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* 1. OVERVIEW — ONLY 3 MAIN FINANCIAL CARDS */}
          {tab === "overview" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                {/* A. Available Money */}
                <div
                  className="rounded-2xl border p-5 space-y-1.5"
                  style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                      Available Money
                    </span>
                    <Wallet className="w-4 h-4 text-emerald-500" />
                  </div>
                  <div className="text-3xl font-bold font-mono-num tracking-tight">
                    {formatINR(availableMoney, 0)}
                  </div>
                  <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                    Ready to buy new stocks
                  </div>
                </div>

                {/* B. Today's Profit/Loss */}
                <div
                  className="rounded-2xl border p-5 space-y-1.5"
                  style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                      Today&apos;s Profit/Loss
                    </span>
                    {todayPnl >= 0 ? (
                      <TrendingUp className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-rose-500" />
                    )}
                  </div>
                  <div className={`text-3xl font-bold font-mono-num tracking-tight ${pnlColor(todayPnl)}`}>
                    {formatSignedINR(todayPnl, 2)}
                  </div>
                  <div className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                    Realised: {formatSignedINR(todayRealized, 0)} · Open today: {formatSignedINR(todayUnrealized, 0)}
                  </div>
                </div>

                {/* C. Overall Profit/Loss */}
                <div
                  className="rounded-2xl border p-5 space-y-1.5"
                  style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                      Overall Profit/Loss
                    </span>
                    {overallPnl >= 0 ? (
                      <TrendingUp className="w-4 h-4 text-emerald-500" />
                    ) : (
                      <TrendingDown className="w-4 h-4 text-rose-500" />
                    )}
                  </div>
                  <div className={`text-3xl font-bold font-mono-num tracking-tight ${pnlColor(overallPnl)}`}>
                    {formatSignedINR(overallPnl, 2)}
                  </div>
                  <div className="text-[11px] font-mono-num" style={{ color: "var(--text-muted)" }}>
                    Realised: {formatSignedINR(overallRealized, 0)} · Open: {formatSignedINR(overallUnrealized, 0)}
                  </div>
                </div>
              </div>

              <div
                className="rounded-xl border px-3.5 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  Deposits &amp; withdrawals never affect your Profit/Loss.
                </span>
                <Link href="/charts" className="text-blue-500 font-bold hover:underline">
                  Open Charts to Trade →
                </Link>
              </div>

              {/* Currently Holding Section */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold">
                    Currently Holding ({positions.length})
                  </h2>
                  {positions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setTab("holding")}
                      className="text-xs text-blue-500 font-semibold hover:underline cursor-pointer"
                    >
                      View all →
                    </button>
                  )}
                </div>
                {positions.length === 0 ? (
                  <div
                    className="rounded-2xl border p-6 text-center text-xs"
                    style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
                  >
                    You don&apos;t hold any open stocks right now.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {positions.map(renderHoldingCard)}
                  </div>
                )}
              </div>

              {/* Recent Completed Trades */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold">
                    Recent Completed Trades ({trades.length})
                  </h2>
                  {trades.length > 5 && (
                    <button
                      type="button"
                      onClick={() => setTab("trades")}
                      className="text-xs text-blue-500 font-semibold hover:underline cursor-pointer"
                    >
                      View full history →
                    </button>
                  )}
                </div>
                {renderTradesList(trades.slice(0, 5))}
              </div>
            </div>
          )}

          {/* 2. CURRENTLY HOLDING */}
          {tab === "holding" && (
            <div className="space-y-4">
              {positions.length === 0 ? (
                <div
                  className="rounded-2xl border p-8 text-center text-xs"
                  style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
                >
                  No active open positions right now. Closed positions automatically move to Trade History.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {positions.map(renderHoldingCard)}
                </div>
              )}

              {pendingOrders.length > 0 && (
                <div className="space-y-2 pt-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                    Pending Orders ({pendingOrders.length})
                  </h3>
                  <div
                    className="rounded-2xl border overflow-x-auto"
                    style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                  >
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b text-[11px] uppercase" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}>
                          <th className="py-2.5 px-4">Order</th>
                          <th className="py-2.5 px-3">Type</th>
                          <th className="py-2.5 px-3">Side</th>
                          <th className="py-2.5 px-3 text-right">Qty</th>
                          <th className="py-2.5 px-3 text-right">Price</th>
                          <th className="py-2.5 px-4 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                        {pendingOrders.map((o: any) => (
                          <tr key={o.id}>
                            <td className="py-2.5 px-4 font-bold">#{o.id} · {o.symbol}</td>
                            <td className="py-2.5 px-3">{o.order_type}</td>
                            <td className={`py-2.5 px-3 font-bold ${o.side === "BUY" ? "text-emerald-500" : "text-rose-500"}`}>{o.side}</td>
                            <td className="py-2.5 px-3 font-mono-num text-right">{o.quantity}</td>
                            <td className="py-2.5 px-3 font-mono-num text-right">{formatINR(o.order_price)}</td>
                            <td className="py-2.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={() => handleCancelOrder(o.id)}
                                className="text-rose-500 font-semibold hover:underline cursor-pointer"
                              >
                                Cancel
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 3. TRADE HISTORY */}
          {tab === "trades" && (
            <div className="space-y-2.5">
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                Click any completed trade to view its full entry/exit timestamps, gross P&amp;L, charges, and chart link.
              </div>
              {renderTradesList(trades)}
            </div>
          )}

          {/* 4. ACCOUNT ACTIVITY (detailed ledger + fund summary lives here) */}
          {tab === "activity" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono-num">
                {[
                  { k: "Initial Capital", v: formatINR(acc.initial_capital, 0) },
                  { k: "Total Added", v: `+${formatINR(acc.total_added, 0)}` },
                  { k: "Total Withdrawn", v: formatINR(acc.total_withdrawn, 0) },
                  { k: "Invested in Holdings", v: formatINR(acc.used_capital, 0) },
                ].map((x) => (
                  <div
                    key={x.k}
                    className="rounded-xl border p-3"
                    style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
                  >
                    <div className="text-[10px] font-sans" style={{ color: "var(--text-muted)" }}>{x.k}</div>
                    <div className="font-bold mt-0.5">{x.v}</div>
                  </div>
                ))}
              </div>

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
              <div
                className="rounded-2xl border overflow-x-auto"
                style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
              >
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr
                      className="border-b text-[11px] uppercase"
                      style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}
                    >
                      <th className="py-2.5 px-4">Type</th>
                      <th className="py-2.5 px-3">Description</th>
                      <th className="py-2.5 px-3 text-right">Amount</th>
                      <th className="py-2.5 px-3 text-right">Balance After</th>
                      <th className="py-2.5 px-4">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {(dash.ledger || []).map((l: any) => (
                      <tr key={l.id}>
                        <td className="py-2.5 px-4 font-bold whitespace-nowrap">{l.tx_type}</td>
                        <td className="py-2.5 px-3" style={{ color: "var(--text-secondary)" }}>{l.description}</td>
                        <td className={`py-2.5 px-3 font-mono-num text-right font-bold ${pnlColor(l.amount)}`}>
                          {formatSignedINR(l.amount)}
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-right">{formatINR(l.new_balance)}</td>
                        <td className="py-2.5 px-4 whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                          {formatShortDate(l.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 5. ANALYTICS */}
          {tab === "analytics" && perf && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {[
                { k: "Total Trades", v: perf.total_trades, cls: "" },
                { k: "Wins / Losses", v: `${perf.winning_trades} / ${perf.losing_trades}`, cls: "" },
                { k: "Win Rate", v: `${perf.win_rate_pct}%`, cls: "text-blue-500" },
                { k: "Profit Factor", v: perf.profit_factor, cls: "" },
                { k: "Gross Profit", v: formatSignedINR(perf.gross_profit, 0), cls: "text-emerald-500" },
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

          {/* 6. SETTINGS */}
          {tab === "settings" && (
            <div
              className="rounded-2xl border p-5 space-y-4 max-w-xl"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <div className="space-y-3 text-xs">
                <label className="block space-y-1">
                  <span style={{ color: "var(--text-muted)" }}>Account Name</span>
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border bg-transparent"
                    style={{ borderColor: "var(--border-subtle)" }}
                  />
                </label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span style={{ color: "var(--text-muted)" }}>Default Quantity</span>
                    <input
                      type="number"
                      value={editDefaultQty}
                      onChange={(e) => setEditDefaultQty(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border bg-transparent font-mono-num"
                      style={{ borderColor: "var(--border-subtle)" }}
                    />
                  </label>
                  <label className="block space-y-1">
                    <span style={{ color: "var(--text-muted)" }}>Brokerage (%)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={editBrokPct}
                      onChange={(e) => setEditBrokPct(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border bg-transparent font-mono-num"
                      style={{ borderColor: "var(--border-subtle)" }}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold cursor-pointer"
                >
                  Save Settings
                </button>
              </div>
              <div className="pt-4 border-t space-y-2" style={{ borderColor: "var(--border-subtle)" }}>
                <div className="text-xs font-bold text-rose-500">Reset Virtual Account</div>
                <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  Clears open positions, pending orders, and trade history, and resets available money to {formatINR(acc.initial_capital, 0)}. Activity ledger keeps a reset record.
                </p>
                {!confirmReset ? (
                  <button
                    type="button"
                    onClick={() => setConfirmReset(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/40 text-rose-500 text-xs font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Account</span>
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleResetAccount}
                      className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Confirm Reset
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="px-3 py-2 rounded-xl border text-xs cursor-pointer"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Create Account Modal */}
      {showCreate && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setShowCreate(false)}
        >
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
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border bg-transparent"
                style={{ borderColor: "var(--border-subtle)" }}
              />
            </label>
            <div className="space-y-1.5 text-xs">
              <span style={{ color: "var(--text-muted)" }}>Starting Virtual Money (INR)</span>
              <div className="flex flex-wrap gap-1.5">
                {START_CAPS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewCap(c)}
                    className={`px-2.5 py-1 rounded-lg border font-mono-num text-[11px] font-semibold cursor-pointer ${
                      newCap === c ? "bg-blue-600 text-white border-blue-600" : ""
                    }`}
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
            <button
              type="button"
              onClick={handleCreate}
              className="w-full py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold cursor-pointer"
            >
              Create Virtual Account
            </button>
          </div>
        </div>
      )}

      {/* Deposit / Withdraw Modal */}
      {fundMode && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setFundMode(null)}
        >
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
              {fundMode === "deposit"
                ? "Increases available money only. Never changes your Profit/Loss."
                : `Available to withdraw: ${formatINR(availableMoney, 0)}. Never changes your Profit/Loss.`}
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

      {/* Close Position Modal (Full or Partial) */}
      {closingPos && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setClosingPos(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold">
                Close {closingPos.symbol} ({closingPos.side === "LONG" ? "SELL" : "BUY BACK"})
              </div>
              <button type="button" onClick={() => setClosingPos(null)}><X className="w-4 h-4" /></button>
            </div>
            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              Open: {closingPos.quantity} shares · Entry: {formatINR(closingPos.avg_entry_price)}
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="block space-y-1">
                <span style={{ color: "var(--text-muted)" }}>Quantity (max {closingPos.quantity})</span>
                <input
                  type="number"
                  min={1}
                  max={closingPos.quantity}
                  value={closeQty}
                  onChange={(e) => setCloseQty(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border bg-transparent font-mono-num font-bold"
                  style={{ borderColor: "var(--border-subtle)" }}
                />
              </label>
              <label className="block space-y-1">
                <span style={{ color: "var(--text-muted)" }}>Exit Price (₹)</span>
                <input
                  type="number"
                  step="0.05"
                  value={closePrice}
                  onChange={(e) => setClosePrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border bg-transparent font-mono-num font-bold"
                  style={{ borderColor: "var(--border-subtle)" }}
                />
              </label>
            </div>
            {(() => {
              const q = Math.max(0, Math.min(closingPos.quantity, Math.floor(Number(closeQty) || 0)));
              const p = Number(closePrice) || 0;
              const estGross =
                closingPos.side === "LONG"
                  ? (p - closingPos.avg_entry_price) * q
                  : (closingPos.avg_entry_price - p) * q;
              return q > 0 && p > 0 ? (
                <div
                  className="rounded-xl border p-3 text-xs flex items-center justify-between font-mono-num"
                  style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
                >
                  <span className="font-sans" style={{ color: "var(--text-muted)" }}>Est. Gross P&amp;L</span>
                  <span className={`font-bold ${pnlColor(estGross)}`}>{formatSignedINR(estGross)}</span>
                </div>
              ) : null;
            })()}
            <button
              type="button"
              disabled={closingBusy}
              onClick={handleConfirmClose}
              className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {closingBusy ? "Closing…" : "Confirm Close Position"}
            </button>
          </div>
        </div>
      )}

      {/* Completed Trade Detail Modal */}
      {selectedTrade && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setSelectedTrade(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border p-5 space-y-4 shadow-2xl"
            style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-base font-bold">{selectedTrade.symbol}</div>
                <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                  {selectedTrade.side === "LONG" ? "Long Trade (BUY → SELL)" : "Short Trade (SELL → BUY)"} · {selectedTrade.quantity} shares
                </div>
              </div>
              <button type="button" onClick={() => setSelectedTrade(null)}><X className="w-4 h-4" /></button>
            </div>

            <div className="rounded-xl border p-3.5 text-center" style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}>
              <div className="text-[10px] uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                Net Profit / Loss
              </div>
              <div className={`text-2xl font-bold font-mono-num mt-0.5 ${pnlColor(selectedTrade.net_pnl)}`}>
                {formatSignedINR(selectedTrade.net_pnl)}
              </div>
            </div>

            <div className="space-y-2 text-xs font-mono-num">
              {[
                { k: "Entry Date & Time", v: formatDateTime(selectedTrade.entry_at), sans: true },
                { k: "Exit Date & Time", v: formatDateTime(selectedTrade.exit_at), sans: true },
                { k: "BUY Price", v: formatINR(selectedTrade.buy_price ?? (selectedTrade.side === "LONG" ? selectedTrade.entry_price : selectedTrade.exit_price)) },
                { k: "SELL Price", v: formatINR(selectedTrade.sell_price ?? (selectedTrade.side === "LONG" ? selectedTrade.exit_price : selectedTrade.entry_price)) },
                { k: "Quantity", v: String(selectedTrade.quantity) },
                { k: "Gross Profit/Loss", v: formatSignedINR(selectedTrade.gross_pnl), cls: pnlColor(selectedTrade.gross_pnl) },
                { k: "Charges (Brokerage + Taxes)", v: `-${formatINR(selectedTrade.charges)}`, cls: "text-rose-500" },
                { k: "Net Profit/Loss", v: formatSignedINR(selectedTrade.net_pnl), cls: pnlColor(selectedTrade.net_pnl) },
              ].map((row) => (
                <div
                  key={row.k}
                  className="flex items-center justify-between py-1.5 border-b"
                  style={{ borderColor: "var(--border-subtle)" }}
                >
                  <span className="font-sans" style={{ color: "var(--text-muted)" }}>{row.k}</span>
                  <span className={`font-semibold ${row.sans ? "font-sans text-[11px]" : ""} ${row.cls || ""}`}>
                    {row.v}
                  </span>
                </div>
              ))}
            </div>

            <Link
              href={`/charts?symbol=${encodeURIComponent(selectedTrade.symbol)}&showTrade=1`}
              className="block w-full text-center py-2.5 rounded-xl bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
            >
              View {selectedTrade.symbol} Trade on Chart →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
