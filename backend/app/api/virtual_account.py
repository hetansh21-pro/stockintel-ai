from __future__ import annotations

import csv
import io
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.db_models import User
from app.models.virtual_account_models import (
    VirtualAccountLedger,
    VirtualOrder,
    VirtualPosition,
    VirtualTrade,
    VirtualTradingAccount,
)

IST = timezone(timedelta(hours=5, minutes=30))


def _to_ist_date(dt: Optional[datetime]):
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(IST).date()

router = APIRouter(prefix="/api/virtual-accounts", tags=["Virtual Trading Account"])

MAX_TOP_UP_AMOUNT = 10_000_000.0  # ₹1 Cr max single virtual practice top-up


def _calc_charges(order_value: float, side: str, brokerage_pct: float = 0.03, max_brokerage_rs: float = 20.0) -> Dict[str, float]:
    """Configurable simulated Indian equity intraday/delivery-style charge estimator."""
    val = max(0.0, float(order_value))
    brokerage = min(float(max_brokerage_rs), val * (float(brokerage_pct) / 100.0))
    stt = val * (0.00025 if side.upper() == "SELL" else 0.0)
    exchange_txn = val * 0.0000325
    sebi = val * 0.000001
    stamp_duty = val * (0.00003 if side.upper() == "BUY" else 0.0)
    gst = 0.18 * (brokerage + exchange_txn + sebi)
    total = brokerage + stt + exchange_txn + sebi + stamp_duty + gst
    return {
        "brokerage": round(brokerage, 2),
        "stt": round(stt, 2),
        "exchange_txn": round(exchange_txn, 2),
        "sebi": round(sebi, 2),
        "stamp_duty": round(stamp_duty, 2),
        "gst": round(gst, 2),
        "total": round(total, 2),
    }


def _add_ledger(
    db: Session,
    account: VirtualTradingAccount,
    *,
    tx_type: str,
    amount: float,
    prev_balance: float,
    new_balance: float,
    description: str,
    ref_symbol: Optional[str] = None,
    ref_id: Optional[str] = None,
) -> VirtualAccountLedger:
    entry = VirtualAccountLedger(
        account_id=account.id,
        user_id=account.user_id,
        tx_type=tx_type,
        amount=round(amount, 2),
        currency=account.base_currency,
        previous_balance=round(prev_balance, 2),
        new_balance=round(new_balance, 2),
        ref_symbol=ref_symbol,
        ref_id=ref_id,
        description=description,
    )
    db.add(entry)
    return entry


def _get_owned_account(db: Session, account_id: int, user: User) -> VirtualTradingAccount:
    acc = (
        db.query(VirtualTradingAccount)
        .filter(VirtualTradingAccount.id == account_id, VirtualTradingAccount.user_id == user.id)
        .first()
    )
    if not acc:
        raise HTTPException(status_code=404, detail="Virtual trading account not found.")
    return acc


def _compute_performance(trades: List[VirtualTrade]) -> Dict[str, Any]:
    total = len(trades)
    if total == 0:
        return {
            "total_trades": 0,
            "winning_trades": 0,
            "losing_trades": 0,
            "win_rate_pct": 0.0,
            "gross_profit": 0.0,
            "gross_loss": 0.0,
            "net_pnl": 0.0,
            "total_charges": 0.0,
            "avg_profit": 0.0,
            "avg_loss": 0.0,
            "profit_factor": 0.0,
            "max_drawdown": 0.0,
        }
    wins = [t for t in trades if t.net_pnl > 0]
    losses = [t for t in trades if t.net_pnl < 0]
    gross_profit = sum(max(0.0, t.gross_pnl) for t in trades)
    gross_loss = abs(sum(min(0.0, t.gross_pnl) for t in trades))
    net_pnl = sum(t.net_pnl for t in trades)
    total_charges = sum(t.charges for t in trades)
    profit_factor = round(gross_profit / gross_loss, 2) if gross_loss > 0 else (99.99 if gross_profit > 0 else 0.0)

    peak = 0.0
    eq = 0.0
    max_dd = 0.0
    for t in sorted(trades, key=lambda x: x.exit_at or datetime.min):
        eq += t.net_pnl
        if eq > peak:
            peak = eq
        dd = peak - eq
        if dd > max_dd:
            max_dd = dd

    return {
        "total_trades": total,
        "winning_trades": len(wins),
        "losing_trades": len(losses),
        "win_rate_pct": round((len(wins) / total) * 100.0, 2),
        "gross_profit": round(gross_profit, 2),
        "gross_loss": round(gross_loss, 2),
        "net_pnl": round(net_pnl, 2),
        "total_charges": round(total_charges, 2),
        "avg_profit": round(sum(t.net_pnl for t in wins) / len(wins), 2) if wins else 0.0,
        "avg_loss": round(abs(sum(t.net_pnl for t in losses) / len(losses)), 2) if losses else 0.0,
        "profit_factor": profit_factor,
        "max_drawdown": round(max_dd, 2),
    }


def _serialize_account(acc: VirtualTradingAccount) -> Dict[str, Any]:
    net_contributed = acc.initial_capital + acc.total_added - acc.total_withdrawn
    equity = acc.available_balance + acc.reserved_funds + acc.used_capital
    return_pct = (acc.realized_pnl / net_contributed * 100.0) if net_contributed > 0 else 0.0
    return {
        "id": acc.id,
        "name": acc.name,
        "account_type": acc.account_type,
        "base_currency": acc.base_currency,
        "segment": acc.segment,
        "initial_capital": round(acc.initial_capital, 2),
        "total_added": round(acc.total_added, 2),
        "total_withdrawn": round(acc.total_withdrawn, 2),
        "net_contributed": round(net_contributed, 2),
        "available_balance": round(acc.available_balance, 2),
        "reserved_funds": round(acc.reserved_funds, 2),
        "used_capital": round(acc.used_capital, 2),
        "realized_pnl": round(acc.realized_pnl, 2),
        "total_charges": round(acc.total_charges, 2),
        "account_equity": round(equity, 2),
        "return_pct": round(return_pct, 2),
        "default_qty": acc.default_qty,
        "brokerage_pct": acc.brokerage_pct,
        "max_brokerage_rs": acc.max_brokerage_rs,
        "is_active": acc.is_active,
        "created_at": acc.created_at.isoformat() if acc.created_at else None,
        "updated_at": acc.updated_at.isoformat() if acc.updated_at else None,
    }


class CreateAccountPayload(BaseModel):
    name: str = Field(default="Virtual Practice Account", min_length=2, max_length=120)
    segment: str = Field(default="NSE Equity", max_length=32)
    initial_capital: float = Field(default=100000.0, ge=1000.0, le=MAX_TOP_UP_AMOUNT)
    default_qty: int = Field(default=10, ge=1, le=100000)


class FundPayload(BaseModel):
    amount: float = Field(..., gt=0.0, le=MAX_TOP_UP_AMOUNT)
    note: Optional[str] = Field(default=None, max_length=200)


class PlaceOrderPayload(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    exchange: str = Field(default="NSE", max_length=16)
    side: str = Field(..., pattern="^(BUY|SELL)$")
    order_type: str = Field(default="MARKET", pattern="^(MARKET|LIMIT|SL)$")
    quantity: int = Field(..., ge=1, le=100000)
    price: float = Field(..., gt=0.0)
    stop_loss: Optional[float] = Field(default=None, gt=0.0)
    target: Optional[float] = Field(default=None, gt=0.0)
    is_replay: bool = False


class UpdatePositionPayload(BaseModel):
    stop_loss: Optional[float] = Field(default=None, gt=0.0)
    target: Optional[float] = Field(default=None, gt=0.0)


class ClosePositionPayload(BaseModel):
    exit_price: float = Field(..., gt=0.0)
    quantity: Optional[int] = Field(default=None, ge=1, le=100000)


def _sync_used_capital(db: Session, acc: VirtualTradingAccount) -> float:
    open_rows = (
        db.query(VirtualPosition)
        .filter(VirtualPosition.account_id == acc.id, VirtualPosition.status == "OPEN")
        .all()
    )
    used = round(sum(float(p.invested_capital or 0.0) for p in open_rows), 2)
    acc.used_capital = used
    return used


def _close_position_qty(
    db: Session,
    acc: VirtualTradingAccount,
    pos: VirtualPosition,
    close_qty: int,
    exit_p: float,
    *,
    reason: str = "Closed",
) -> Tuple[VirtualTrade, Dict[str, float]]:
    """
    Close `close_qty` shares of an OPEN position using weighted-average cost accounting.
    Correctly splits entry charges pro-rata, computes exact gross/net P&L, updates
    available_balance (crediting proceeds - exit_charges for LONG, or margin + gross_pnl - exit_charges
    for SHORT), marks full closes CLOSED (zeroing invested_capital) or reduces partial closes.
    """
    close_qty = int(close_qty)
    exit_p = round(float(exit_p), 2)
    is_full = close_qty >= pos.quantity
    if is_full:
        close_qty = pos.quantity

    alloc_invested = round(pos.invested_capital, 2) if is_full else round(pos.avg_entry_price * close_qty, 2)
    alloc_entry_charges = (
        round(pos.charges, 2) if is_full else round(pos.charges * (close_qty / pos.quantity), 2)
    )
    exit_val = round(exit_p * close_qty, 2)
    close_side = "SELL" if pos.side == "LONG" else "BUY"
    exit_charges_info = _calc_charges(exit_val, close_side, acc.brokerage_pct, acc.max_brokerage_rs)
    exit_charges = exit_charges_info["total"]
    total_leg_charges = round(alloc_entry_charges + exit_charges, 2)

    if pos.side == "LONG":
        gross_pnl = round(exit_val - alloc_invested, 2)
        cash_credit = round(exit_val - exit_charges, 2)
    else:
        gross_pnl = round(alloc_invested - exit_val, 2)
        cash_credit = round(alloc_invested + gross_pnl - exit_charges, 2)

    net_pnl = round(gross_pnl - total_leg_charges, 2)

    prev = acc.available_balance
    acc.available_balance = round(prev + cash_credit, 2)
    acc.used_capital = round(max(0.0, acc.used_capital - alloc_invested), 2)
    acc.realized_pnl = round(acc.realized_pnl + net_pnl, 2)
    acc.total_charges = round(acc.total_charges + exit_charges, 2)

    now = datetime.now(timezone.utc)
    if is_full:
        pos.status = "CLOSED"
        pos.quantity = close_qty
        pos.exit_price = exit_p
        pos.realized_pnl = round((pos.realized_pnl or 0.0) + net_pnl, 2)
        pos.charges = total_leg_charges
        pos.closed_at = now
    else:
        pos.quantity = pos.quantity - close_qty
        pos.invested_capital = round(max(0.0, pos.invested_capital - alloc_invested), 2)
        pos.charges = round(max(0.0, pos.charges - alloc_entry_charges), 2)
        pos.realized_pnl = round((pos.realized_pnl or 0.0) + net_pnl, 2)

    trade = VirtualTrade(
        account_id=acc.id,
        symbol=pos.symbol,
        exchange=pos.exchange,
        side=pos.side,
        quantity=close_qty,
        entry_price=round(pos.avg_entry_price, 2),
        exit_price=exit_p,
        stop_loss=pos.stop_loss,
        target=pos.target,
        gross_pnl=gross_pnl,
        charges=total_leg_charges,
        net_pnl=net_pnl,
        is_replay=pos.is_replay,
        entry_at=pos.opened_at,
        exit_at=now,
    )
    db.add(trade)
    db.flush()

    _add_ledger(
        db,
        acc,
        tx_type="REALISED_PROFIT" if net_pnl >= 0 else "REALISED_LOSS",
        amount=cash_credit,
        prev_balance=prev,
        new_balance=acc.available_balance,
        ref_symbol=pos.symbol,
        ref_id=f"TRD-{trade.id}",
        description=(
            f"{reason} {pos.side} {close_qty} {pos.symbol} @ ₹{exit_p:.2f} "
            f"(Entry ₹{pos.avg_entry_price:.2f}, Gross ₹{gross_pnl:+.2f}, Charges ₹{total_leg_charges:.2f}, Net ₹{net_pnl:+.2f})."
        ),
    )
    return trade, {
        "exit_charges": exit_charges,
        "entry_charges": alloc_entry_charges,
        "total_charges": total_leg_charges,
        "cash_credit": cash_credit,
        "gross_pnl": gross_pnl,
        "net_pnl": net_pnl,
        "remaining_qty": 0 if is_full else pos.quantity,
    }


def _fetch_live_prices_safe(symbols: List[str]) -> Dict[str, float]:
    clean = list({(s or "").strip().upper() for s in symbols if (s or "").strip()})
    if not clean:
        return {}
    try:
        from app.providers.price_chart_provider import get_batch_live_ticks

        raw = get_batch_live_ticks(clean) or {}
        out: Dict[str, float] = {}
        for k, v in raw.items():
            if isinstance(v, dict):
                p = v.get("price") or v.get("ltp") or v.get("last_price")
                if p is not None:
                    try:
                        pf = float(p)
                        if pf > 0:
                            out[k.strip().upper()] = round(pf, 2)
                    except (TypeError, ValueError):
                        pass
        return out
    except Exception:
        return {}


class UpdateSettingsPayload(BaseModel):
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    segment: Optional[str] = Field(default=None, max_length=32)
    default_qty: Optional[int] = Field(default=None, ge=1, le=100000)
    brokerage_pct: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    max_brokerage_rs: Optional[float] = Field(default=None, ge=0.0, le=500.0)


class ResetAccountPayload(BaseModel):
    new_capital: Optional[float] = Field(default=None, ge=1000.0, le=MAX_TOP_UP_AMOUNT)


class UpdatePendingOrderPayload(BaseModel):
    order_price: float = Field(..., gt=0.0)
    stop_loss: Optional[float] = Field(default=None, gt=0.0)
    target: Optional[float] = Field(default=None, gt=0.0)


@router.get("")
def list_accounts(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = (
        db.query(VirtualTradingAccount)
        .filter(VirtualTradingAccount.user_id == user.id)
        .order_by(VirtualTradingAccount.created_at.asc())
        .all()
    )
    return {
        "virtual_notice": "All balances and funds are virtual practice money with zero real monetary value.",
        "accounts": [_serialize_account(a) for a in rows],
    }


@router.post("")
def create_account(payload: CreateAccountPayload, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cap = round(float(payload.initial_capital), 2)
    acc = VirtualTradingAccount(
        user_id=user.id,
        name=payload.name.strip(),
        segment=payload.segment.strip() or "NSE Equity",
        initial_capital=cap,
        available_balance=cap,
        default_qty=payload.default_qty,
    )
    db.add(acc)
    db.flush()
    _add_ledger(
        db,
        acc,
        tx_type="INITIAL_CAPITAL",
        amount=cap,
        prev_balance=0.0,
        new_balance=cap,
        description=f"Virtual trading account '{acc.name}' created with ₹{cap:,.2f} practice capital.",
    )
    db.commit()
    db.refresh(acc)
    return {"account": _serialize_account(acc)}


@router.get("/{account_id}")
def get_account_dashboard(account_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    acc = _get_owned_account(db, account_id, user)
    open_positions = (
        db.query(VirtualPosition)
        .filter(VirtualPosition.account_id == acc.id, VirtualPosition.status == "OPEN")
        .order_by(VirtualPosition.opened_at.desc())
        .all()
    )
    orders = (
        db.query(VirtualOrder)
        .filter(VirtualOrder.account_id == acc.id)
        .order_by(VirtualOrder.created_at.desc())
        .limit(100)
        .all()
    )
    all_trades = (
        db.query(VirtualTrade)
        .filter(VirtualTrade.account_id == acc.id)
        .order_by(VirtualTrade.exit_at.desc())
        .all()
    )
    trades = all_trades[:200]
    ledger = (
        db.query(VirtualAccountLedger)
        .filter(VirtualAccountLedger.account_id == acc.id)
        .order_by(VirtualAccountLedger.created_at.desc(), VirtualAccountLedger.id.desc())
        .limit(200)
        .all()
    )

    live_prices = _fetch_live_prices_safe([p.symbol for p in open_positions])
    today_ist = datetime.now(IST).date()

    serialized_positions: List[Dict[str, Any]] = []
    overall_unrealized = 0.0
    today_unrealized = 0.0
    has_live_prices = False
    for p in open_positions:
        sym_key = p.symbol.strip().upper()
        live_p = live_prices.get(sym_key)
        price_live = live_p is not None and live_p > 0
        if price_live:
            has_live_prices = True
        cur_price = round(live_p, 2) if price_live else round(p.avg_entry_price, 2)
        cur_value = round(cur_price * p.quantity, 2)
        if p.side == "LONG":
            unr = round((cur_price - p.avg_entry_price) * p.quantity, 2)
        else:
            unr = round((p.avg_entry_price - cur_price) * p.quantity, 2)
        overall_unrealized += unr
        if _to_ist_date(p.opened_at) == today_ist:
            today_unrealized += unr
        serialized_positions.append(
            {
                "id": p.id,
                "symbol": p.symbol,
                "exchange": p.exchange,
                "side": p.side,
                "quantity": p.quantity,
                "avg_entry_price": round(p.avg_entry_price, 2),
                "invested_capital": round(p.invested_capital, 2),
                "current_price": cur_price,
                "current_value": cur_value,
                "unrealized_pnl": unr,
                "price_live": price_live,
                "entry_charges": round(p.charges, 2),
                "stop_loss": p.stop_loss,
                "target": p.target,
                "status": p.status,
                "is_replay": p.is_replay,
                "opened_at": p.opened_at.isoformat() if p.opened_at else None,
            }
        )

    # Compute exact P&L across ALL completed trades (never affected by deposits/withdrawals)
    overall_realized = round(sum(float(t.net_pnl or 0.0) for t in all_trades), 2)
    today_realized = round(
        sum(float(t.net_pnl or 0.0) for t in all_trades if _to_ist_date(t.exit_at) == today_ist),
        2,
    )
    overall_unrealized = round(overall_unrealized, 2)
    today_unrealized = round(today_unrealized, 2)
    today_pnl = round(today_realized + today_unrealized, 2)
    overall_pnl = round(overall_realized + overall_unrealized, 2)

    # Keep used_capital strictly synced with actual OPEN positions
    actual_used = round(sum(float(p.invested_capital or 0.0) for p in open_positions), 2)
    if abs(acc.used_capital - actual_used) > 0.01:
        acc.used_capital = actual_used
        db.commit()

    def _serialize_trade(t: VirtualTrade) -> Dict[str, Any]:
        is_long = t.side == "LONG"
        buy_p = round(t.entry_price if is_long else t.exit_price, 2)
        sell_p = round(t.exit_price if is_long else t.entry_price, 2)
        buy_v = round(buy_p * t.quantity, 2)
        sell_v = round(sell_p * t.quantity, 2)
        if t.net_pnl > 0:
            status_label = "Completed — Profit"
        elif t.net_pnl < 0:
            status_label = "Completed — Loss"
        else:
            status_label = "Completed — Break-even"
        return {
            "id": t.id,
            "symbol": t.symbol,
            "exchange": t.exchange,
            "side": t.side,
            "quantity": t.quantity,
            "entry_price": round(t.entry_price, 2),
            "exit_price": round(t.exit_price, 2),
            "buy_price": buy_p,
            "sell_price": sell_p,
            "buy_value": buy_v,
            "sell_value": sell_v,
            "stop_loss": t.stop_loss,
            "target": t.target,
            "gross_pnl": round(t.gross_pnl, 2),
            "charges": round(t.charges, 2),
            "net_pnl": round(t.net_pnl, 2),
            "status_label": status_label,
            "is_replay": t.is_replay,
            "entry_at": t.entry_at.isoformat() if t.entry_at else None,
            "exit_at": t.exit_at.isoformat() if t.exit_at else None,
        }

    return {
        "virtual_notice": "Virtual Practice Account — No real money, deposits, withdrawals, or broker orders.",
        "account": _serialize_account(acc),
        "summary": {
            "available_money": round(acc.available_balance, 2),
            "today_realized_pnl": today_realized,
            "today_unrealized_pnl": today_unrealized,
            "today_pnl": today_pnl,
            "overall_realized_pnl": overall_realized,
            "overall_unrealized_pnl": overall_unrealized,
            "overall_pnl": overall_pnl,
            "open_positions_count": len(serialized_positions),
            "has_live_prices": has_live_prices,
            "timezone": "Asia/Kolkata",
        },
        "performance": _compute_performance(all_trades),
        "positions": serialized_positions,
        "orders": [
            {
                "id": o.id,
                "symbol": o.symbol,
                "exchange": o.exchange,
                "side": o.side,
                "order_type": o.order_type,
                "quantity": o.quantity,
                "filled_quantity": o.filled_quantity,
                "order_price": round(o.order_price, 2),
                "avg_exec_price": round(o.avg_exec_price, 2) if o.avg_exec_price is not None else None,
                "stop_loss": o.stop_loss,
                "target": o.target,
                "charges": round(o.charges, 2),
                "status": o.status,
                "is_replay": o.is_replay,
                "created_at": o.created_at.isoformat() if o.created_at else None,
            }
            for o in orders
        ],
        "trades": [_serialize_trade(t) for t in trades],
        "ledger": [
            {
                "id": l.id,
                "tx_type": l.tx_type,
                "amount": round(l.amount, 2),
                "currency": l.currency,
                "previous_balance": round(l.previous_balance, 2),
                "new_balance": round(l.new_balance, 2),
                "ref_symbol": l.ref_symbol,
                "ref_id": l.ref_id,
                "description": l.description,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
            for l in ledger
        ],
    }


@router.post("/{account_id}/deposit")
def add_virtual_money(account_id: int, payload: FundPayload, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    acc = _get_owned_account(db, account_id, user)
    amt = round(float(payload.amount), 2)
    prev = acc.available_balance
    acc.available_balance = round(prev + amt, 2)
    acc.total_added = round(acc.total_added + amt, 2)
    _add_ledger(
        db,
        acc,
        tx_type="VIRTUAL_DEPOSIT",
        amount=amt,
        prev_balance=prev,
        new_balance=acc.available_balance,
        description=payload.note or f"Added ₹{amt:,.2f} virtual practice money.",
    )
    db.commit()
    db.refresh(acc)
    return {"account": _serialize_account(acc), "message": f"Added ₹{amt:,.2f} virtual money."}


@router.post("/{account_id}/withdraw")
def withdraw_virtual_money(account_id: int, payload: FundPayload, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    acc = _get_owned_account(db, account_id, user)
    amt = round(float(payload.amount), 2)
    if amt > acc.available_balance + 1e-6:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot withdraw ₹{amt:,.2f}. Available balance is ₹{acc.available_balance:,.2f}.",
        )
    prev = acc.available_balance
    acc.available_balance = round(max(0.0, prev - amt), 2)
    acc.total_withdrawn = round(acc.total_withdrawn + amt, 2)
    _add_ledger(
        db,
        acc,
        tx_type="VIRTUAL_WITHDRAWAL",
        amount=-amt,
        prev_balance=prev,
        new_balance=acc.available_balance,
        description=payload.note or f"Withdrew ₹{amt:,.2f} unused virtual practice money.",
    )
    db.commit()
    db.refresh(acc)
    return {"account": _serialize_account(acc), "message": f"Withdrew ₹{amt:,.2f} virtual money."}


@router.post("/{account_id}/orders")
def place_virtual_order(account_id: int, payload: PlaceOrderPayload, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    acc = _get_owned_account(db, account_id, user)
    sym = payload.symbol.strip().upper()
    exec_price = round(float(payload.price), 2)
    req_qty = int(payload.quantity)

    # For MARKET orders, check if there is an existing opposite OPEN position to close/reduce first
    # so SELL closes LONG (and BUY closes SHORT) instead of creating duplicate opposing positions.
    opposite_side = "SHORT" if payload.side == "BUY" else "LONG"
    opposite_pos = None
    if payload.order_type == "MARKET":
        opposite_pos = (
            db.query(VirtualPosition)
            .filter(
                VirtualPosition.account_id == acc.id,
                VirtualPosition.symbol == sym,
                VirtualPosition.side == opposite_side,
                VirtualPosition.status == "OPEN",
            )
            .order_by(VirtualPosition.opened_at.asc())
            .first()
        )

    close_qty = min(req_qty, opposite_pos.quantity) if opposite_pos else 0
    open_qty = req_qty - close_qty

    order_val_full = round(exec_price * req_qty, 2)
    charges_full = _calc_charges(order_val_full, payload.side, acc.brokerage_pct, acc.max_brokerage_rs)

    # Only require upfront available balance for any NEW position quantity being opened
    if payload.order_type != "MARKET":
        total_req = round(order_val_full + charges_full["total"], 2)
        if total_req > acc.available_balance + 1e-6:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient virtual balance. Required ₹{total_req:,.2f} (incl. ₹{charges_full['total']:.2f} est. charges), available ₹{acc.available_balance:,.2f}.",
            )
    elif open_qty > 0:
        open_val_check = round(exec_price * open_qty, 2)
        open_charges_check = _calc_charges(open_val_check, payload.side, acc.brokerage_pct, acc.max_brokerage_rs)
        est_credit_from_close = 0.0
        if opposite_pos and close_qty > 0:
            close_val_est = round(exec_price * close_qty, 2)
            close_charges_est = _calc_charges(close_val_est, payload.side, acc.brokerage_pct, acc.max_brokerage_rs)["total"]
            if opposite_pos.side == "LONG":
                est_credit_from_close = max(0.0, close_val_est - close_charges_est)
            else:
                alloc_inv_est = round(opposite_pos.avg_entry_price * close_qty, 2)
                gross_est = alloc_inv_est - close_val_est
                est_credit_from_close = max(0.0, alloc_inv_est + gross_est - close_charges_est)
        total_req_open = round(open_val_check + open_charges_check["total"], 2)
        if total_req_open > acc.available_balance + est_credit_from_close + 1e-6:
            raise HTTPException(
                status_code=400,
                detail=f"Insufficient virtual balance. Required ₹{total_req_open:,.2f} (incl. ₹{open_charges_check['total']:.2f} est. charges), available ₹{acc.available_balance + est_credit_from_close:,.2f}.",
            )

    order = VirtualOrder(
        account_id=acc.id,
        symbol=sym,
        exchange=payload.exchange.strip().upper(),
        side=payload.side,
        order_type=payload.order_type,
        quantity=req_qty,
        order_price=exec_price,
        stop_loss=payload.stop_loss,
        target=payload.target,
        charges=charges_full["total"],
        is_replay=payload.is_replay,
    )

    prev = acc.available_balance
    if payload.order_type != "MARKET":
        total_req = round(order_val_full + charges_full["total"], 2)
        order.status = "PENDING"
        order.reserved_amount = total_req
        acc.available_balance = round(prev - total_req, 2)
        acc.reserved_funds = round(acc.reserved_funds + total_req, 2)
        db.add(order)
        db.flush()
        _add_ledger(
            db,
            acc,
            tx_type="ORDER_RESERVE",
            amount=-total_req,
            prev_balance=prev,
            new_balance=acc.available_balance,
            ref_symbol=sym,
            ref_id=f"ORD-{order.id}",
            description=f"Reserved funds for {payload.order_type} {payload.side} {req_qty} {sym} @ ₹{exec_price:.2f}.",
        )
        db.commit()
        return {"order_id": order.id, "status": order.status, "charges": charges_full, "account": _serialize_account(acc)}

    # MARKET order executes immediately at supplied price (simulated)
    order.status = "FILLED"
    order.filled_quantity = req_qty
    order.avg_exec_price = exec_price
    db.add(order)
    db.flush()

    closed_trade_info = None
    if opposite_pos and close_qty > 0:
        trade_obj, closed_trade_info = _close_position_qty(
            db,
            acc,
            opposite_pos,
            close_qty,
            exec_price,
            reason=f"Sold (via {payload.side})" if opposite_pos.side == "LONG" else f"Covered (via {payload.side})",
        )
        closed_trade_info["trade_id"] = trade_obj.id

    if open_qty > 0:
        open_val = round(exec_price * open_qty, 2)
        open_charges = _calc_charges(open_val, payload.side, acc.brokerage_pct, acc.max_brokerage_rs)
        open_total_req = round(open_val + open_charges["total"], 2)
        prev_open = acc.available_balance
        acc.available_balance = round(prev_open - open_total_req, 2)
        acc.used_capital = round(acc.used_capital + open_val, 2)
        acc.total_charges = round(acc.total_charges + open_charges["total"], 2)

        pos_side = "LONG" if payload.side == "BUY" else "SHORT"
        existing = (
            db.query(VirtualPosition)
            .filter(
                VirtualPosition.account_id == acc.id,
                VirtualPosition.symbol == sym,
                VirtualPosition.side == pos_side,
                VirtualPosition.status == "OPEN",
            )
            .first()
        )
        if existing:
            new_qty = existing.quantity + open_qty
            new_inv = round(existing.invested_capital + open_val, 2)
            existing.quantity = new_qty
            existing.invested_capital = new_inv
            existing.avg_entry_price = round(new_inv / new_qty, 2)
            existing.charges = round(existing.charges + open_charges["total"], 2)
            if payload.stop_loss is not None:
                existing.stop_loss = payload.stop_loss
            if payload.target is not None:
                existing.target = payload.target
        else:
            db.add(
                VirtualPosition(
                    account_id=acc.id,
                    symbol=sym,
                    exchange=order.exchange,
                    side=pos_side,
                    quantity=open_qty,
                    avg_entry_price=exec_price,
                    invested_capital=open_val,
                    stop_loss=payload.stop_loss,
                    target=payload.target,
                    is_replay=payload.is_replay,
                    charges=open_charges["total"],
                )
            )

        _add_ledger(
            db,
            acc,
            tx_type="BUY_EXECUTION" if payload.side == "BUY" else "SHORT_OPEN",
            amount=-open_val,
            prev_balance=prev_open,
            new_balance=round(prev_open - open_val, 2),
            ref_symbol=sym,
            ref_id=f"ORD-{order.id}",
            description=f"Simulated {payload.side} {open_qty} {sym} @ ₹{exec_price:.2f}.",
        )
        _add_ledger(
            db,
            acc,
            tx_type="CHARGES",
            amount=-open_charges["total"],
            prev_balance=round(prev_open - open_val, 2),
            new_balance=acc.available_balance,
            ref_symbol=sym,
            ref_id=f"ORD-{order.id}",
            description=f"Simulated charges (Brokerage ₹{open_charges['brokerage']}, STT ₹{open_charges['stt']}, GST ₹{open_charges['gst']}).",
        )

    _sync_used_capital(db, acc)
    db.commit()
    db.refresh(acc)
    return {
        "order_id": order.id,
        "status": order.status,
        "closed_qty": close_qty,
        "opened_qty": open_qty,
        "closed_trade": closed_trade_info,
        "charges": charges_full,
        "account": _serialize_account(acc),
    }


@router.patch("/{account_id}/positions/{pos_id}")
def update_position_levels(
    account_id: int,
    pos_id: int,
    payload: UpdatePositionPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    acc = _get_owned_account(db, account_id, user)
    pos = db.query(VirtualPosition).filter(VirtualPosition.id == pos_id, VirtualPosition.account_id == acc.id).first()
    if not pos or pos.status != "OPEN":
        raise HTTPException(status_code=404, detail="Open position not found.")
    pos.stop_loss = payload.stop_loss
    pos.target = payload.target
    db.commit()
    return {"ok": True, "position_id": pos.id, "stop_loss": pos.stop_loss, "target": pos.target}


@router.post("/{account_id}/positions/{pos_id}/close")
def close_position(
    account_id: int,
    pos_id: int,
    payload: ClosePositionPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    acc = _get_owned_account(db, account_id, user)
    pos = db.query(VirtualPosition).filter(VirtualPosition.id == pos_id, VirtualPosition.account_id == acc.id).first()
    if not pos or pos.status != "OPEN":
        raise HTTPException(status_code=404, detail="Open position not found.")

    close_qty = payload.quantity if payload.quantity is not None else pos.quantity
    if close_qty < 1 or close_qty > pos.quantity:
        raise HTTPException(
            status_code=400,
            detail=f"Close quantity must be between 1 and {pos.quantity}.",
        )

    trade, info = _close_position_qty(db, acc, pos, close_qty, payload.exit_price, reason="Closed")
    _sync_used_capital(db, acc)
    db.commit()
    db.refresh(acc)
    return {
        "trade_id": trade.id,
        "closed_qty": close_qty,
        "remaining_qty": info["remaining_qty"],
        "net_pnl": info["net_pnl"],
        "gross_pnl": info["gross_pnl"],
        "charges": info["total_charges"],
        "account": _serialize_account(acc),
    }


@router.patch("/{account_id}/orders/{order_id}")
def update_pending_order(
    account_id: int,
    order_id: int,
    payload: UpdatePendingOrderPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Modify a PENDING order's price (e.g. from dragging an order line on the chart). Never executes the order."""
    acc = _get_owned_account(db, account_id, user)
    order = db.query(VirtualOrder).filter(VirtualOrder.id == order_id, VirtualOrder.account_id == acc.id).first()
    if not order or order.status != "PENDING":
        raise HTTPException(status_code=404, detail="Pending order not found.")

    new_price = round(float(payload.order_price), 2)
    new_val = round(new_price * order.quantity, 2)
    new_charges = _calc_charges(new_val, order.side, acc.brokerage_pct, acc.max_brokerage_rs)["total"]
    new_reserved = round(new_val + new_charges, 2)
    delta = round(new_reserved - order.reserved_amount, 2)

    if delta > acc.available_balance + 1e-6:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient virtual balance to raise order price. Additional ₹{delta:,.2f} required, ₹{acc.available_balance:,.2f} available.",
        )

    prev = acc.available_balance
    acc.available_balance = round(max(0.0, prev - delta), 2)
    acc.reserved_funds = round(max(0.0, acc.reserved_funds + delta), 2)
    old_price = order.order_price
    order.order_price = new_price
    order.charges = new_charges
    order.reserved_amount = new_reserved
    if payload.stop_loss is not None:
        order.stop_loss = round(float(payload.stop_loss), 2)
    if payload.target is not None:
        order.target = round(float(payload.target), 2)

    if abs(delta) >= 0.01:
        _add_ledger(
            db,
            acc,
            tx_type="ORDER_MODIFY",
            amount=-delta,
            prev_balance=prev,
            new_balance=acc.available_balance,
            ref_symbol=order.symbol,
            ref_id=f"ORD-{order.id}",
            description=f"Modified pending {order.order_type} {order.side} {order.quantity} {order.symbol} from ₹{old_price:.2f} to ₹{new_price:.2f}.",
        )
    db.commit()
    db.refresh(acc)
    return {
        "ok": True,
        "order_id": order.id,
        "order_price": order.order_price,
        "reserved_amount": order.reserved_amount,
        "charges": order.charges,
        "account": _serialize_account(acc),
    }


@router.delete("/{account_id}/orders/{order_id}")
def cancel_pending_order(account_id: int, order_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    acc = _get_owned_account(db, account_id, user)
    order = db.query(VirtualOrder).filter(VirtualOrder.id == order_id, VirtualOrder.account_id == acc.id).first()
    if not order or order.status != "PENDING":
        raise HTTPException(status_code=404, detail="Pending order not found.")
    prev = acc.available_balance
    acc.available_balance = round(prev + order.reserved_amount, 2)
    acc.reserved_funds = round(max(0.0, acc.reserved_funds - order.reserved_amount), 2)
    order.status = "CANCELLED"
    _add_ledger(
        db,
        acc,
        tx_type="ORDER_CANCELLED",
        amount=order.reserved_amount,
        prev_balance=prev,
        new_balance=acc.available_balance,
        ref_symbol=order.symbol,
        ref_id=f"ORD-{order.id}",
        description=f"Cancelled pending {order.order_type} {order.side} {order.quantity} {order.symbol}; funds released.",
    )
    db.commit()
    return {"ok": True, "account": _serialize_account(acc)}


@router.patch("/{account_id}/settings")
def update_account_settings(
    account_id: int,
    payload: UpdateSettingsPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    acc = _get_owned_account(db, account_id, user)
    if payload.name is not None:
        acc.name = payload.name.strip()
    if payload.segment is not None:
        acc.segment = payload.segment.strip()
    if payload.default_qty is not None:
        acc.default_qty = payload.default_qty
    if payload.brokerage_pct is not None:
        acc.brokerage_pct = payload.brokerage_pct
    if payload.max_brokerage_rs is not None:
        acc.max_brokerage_rs = payload.max_brokerage_rs
    db.commit()
    db.refresh(acc)
    return {"account": _serialize_account(acc)}


@router.post("/{account_id}/reset")
def reset_virtual_account(
    account_id: int,
    payload: ResetAccountPayload,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    acc = _get_owned_account(db, account_id, user)
    new_cap = round(float(payload.new_capital or acc.initial_capital), 2)
    prev = acc.available_balance

    db.query(VirtualPosition).filter(VirtualPosition.account_id == acc.id).delete()
    db.query(VirtualOrder).filter(VirtualOrder.account_id == acc.id).delete()
    db.query(VirtualTrade).filter(VirtualTrade.account_id == acc.id).delete()

    acc.initial_capital = new_cap
    acc.total_added = 0.0
    acc.total_withdrawn = 0.0
    acc.available_balance = new_cap
    acc.reserved_funds = 0.0
    acc.used_capital = 0.0
    acc.realized_pnl = 0.0
    acc.total_charges = 0.0

    _add_ledger(
        db,
        acc,
        tx_type="ACCOUNT_RESET",
        amount=new_cap,
        prev_balance=prev,
        new_balance=new_cap,
        description=f"Account reset to ₹{new_cap:,.2f} virtual practice capital.",
    )
    db.commit()
    db.refresh(acc)
    return {"account": _serialize_account(acc)}


@router.get("/{account_id}/ledger/csv")
def export_ledger_csv(account_id: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    acc = _get_owned_account(db, account_id, user)
    rows = (
        db.query(VirtualAccountLedger)
        .filter(VirtualAccountLedger.account_id == acc.id)
        .order_by(VirtualAccountLedger.created_at.desc(), VirtualAccountLedger.id.desc())
        .all()
    )
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["TX_ID", "Timestamp", "Type", "Symbol", "Amount_INR", "Prev_Balance", "New_Balance", "Ref_ID", "Description"])
    for r in rows:
        w.writerow([
            r.id,
            r.created_at.isoformat() if r.created_at else "",
            r.tx_type,
            r.ref_symbol or "",
            r.amount,
            r.previous_balance,
            r.new_balance,
            r.ref_id or "",
            r.description or "",
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="virtual-account-{acc.id}-statement.csv"'},
    )
