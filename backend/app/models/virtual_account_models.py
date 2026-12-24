from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
)
from sqlalchemy.orm import relationship

from app.core.database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class VirtualTradingAccount(Base):
    __tablename__ = "virtual_trading_accounts"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(120), nullable=False, default="Virtual Practice Account")
    account_type = Column(String(32), nullable=False, default="virtual")
    base_currency = Column(String(8), nullable=False, default="INR")
    segment = Column(String(32), nullable=False, default="NSE Equity")
    initial_capital = Column(Float, nullable=False, default=100000.0)
    total_added = Column(Float, nullable=False, default=0.0)
    total_withdrawn = Column(Float, nullable=False, default=0.0)
    available_balance = Column(Float, nullable=False, default=100000.0)
    reserved_funds = Column(Float, nullable=False, default=0.0)
    used_capital = Column(Float, nullable=False, default=0.0)
    realized_pnl = Column(Float, nullable=False, default=0.0)
    total_charges = Column(Float, nullable=False, default=0.0)
    default_qty = Column(Integer, nullable=False, default=10)
    brokerage_pct = Column(Float, nullable=False, default=0.03)  # simulated % per leg
    max_brokerage_rs = Column(Float, nullable=False, default=20.0)
    is_active = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)

    ledger = relationship("VirtualAccountLedger", back_populates="account", cascade="all, delete-orphan")
    positions = relationship("VirtualPosition", back_populates="account", cascade="all, delete-orphan")
    orders = relationship("VirtualOrder", back_populates="account", cascade="all, delete-orphan")
    trades = relationship("VirtualTrade", back_populates="account", cascade="all, delete-orphan")


class VirtualAccountLedger(Base):
    """Immutable financial ledger for every virtual capital & trading event."""

    __tablename__ = "virtual_account_ledger"

    id = Column(Integer, primary_key=True, index=True)
    account_id = Column(
        Integer, ForeignKey("virtual_trading_accounts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(Integer, nullable=False, index=True)
    tx_type = Column(String(40), nullable=False, index=True)
    amount = Column(Float, nullable=False)
    currency = Column(String(8), nullable=False, default="INR")
    previous_balance = Column(Float, nullable=False)
    new_balance = Column(Float, nullable=False)
    ref_symbol = Column(String(32), nullable=True)
    ref_id = Column(String(64), nullable=True)
    description = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False, index=True)

    account = relationship("VirtualTradingAccount", back_populates="ledger")


class VirtualPosition(Base):
    __tablename__ = "virtual_positions"

    id = Column(Integer, primary_key=True, index=True)
    account_id = Column(
        Integer, ForeignKey("virtual_trading_accounts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    symbol = Column(String(32), nullable=False, index=True)
    exchange = Column(String(16), nullable=False, default="NSE")
    side = Column(String(12), nullable=False)  # LONG | SHORT
    quantity = Column(Integer, nullable=False)
    avg_entry_price = Column(Float, nullable=False)
    invested_capital = Column(Float, nullable=False)
    stop_loss = Column(Float, nullable=True)
    target = Column(Float, nullable=True)
    status = Column(String(16), nullable=False, default="OPEN", index=True)  # OPEN | CLOSED
    is_replay = Column(Boolean, nullable=False, default=False)
    opened_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False)
    closed_at = Column(DateTime(timezone=True), nullable=True)
    exit_price = Column(Float, nullable=True)
    realized_pnl = Column(Float, nullable=True)
    charges = Column(Float, nullable=False, default=0.0)

    account = relationship("VirtualTradingAccount", back_populates="positions")


class VirtualOrder(Base):
    __tablename__ = "virtual_orders"

    id = Column(Integer, primary_key=True, index=True)
    account_id = Column(
        Integer, ForeignKey("virtual_trading_accounts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    symbol = Column(String(32), nullable=False, index=True)
    exchange = Column(String(16), nullable=False, default="NSE")
    side = Column(String(12), nullable=False)  # BUY | SELL
    order_type = Column(String(16), nullable=False, default="MARKET")  # MARKET | LIMIT | SL
    quantity = Column(Integer, nullable=False)
    filled_quantity = Column(Integer, nullable=False, default=0)
    order_price = Column(Float, nullable=False)
    avg_exec_price = Column(Float, nullable=True)
    stop_loss = Column(Float, nullable=True)
    target = Column(Float, nullable=True)
    reserved_amount = Column(Float, nullable=False, default=0.0)
    charges = Column(Float, nullable=False, default=0.0)
    status = Column(String(24), nullable=False, default="PENDING", index=True)
    is_replay = Column(Boolean, nullable=False, default=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False, index=True)
    updated_at = Column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False)

    account = relationship("VirtualTradingAccount", back_populates="orders")


class VirtualTrade(Base):
    __tablename__ = "virtual_trades"

    id = Column(Integer, primary_key=True, index=True)
    account_id = Column(
        Integer, ForeignKey("virtual_trading_accounts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    symbol = Column(String(32), nullable=False, index=True)
    exchange = Column(String(16), nullable=False, default="NSE")
    side = Column(String(12), nullable=False)  # LONG | SHORT
    quantity = Column(Integer, nullable=False)
    entry_price = Column(Float, nullable=False)
    exit_price = Column(Float, nullable=False)
    stop_loss = Column(Float, nullable=True)
    target = Column(Float, nullable=True)
    gross_pnl = Column(Float, nullable=False)
    charges = Column(Float, nullable=False, default=0.0)
    net_pnl = Column(Float, nullable=False)
    is_replay = Column(Boolean, nullable=False, default=False)
    entry_at = Column(DateTime(timezone=True), nullable=False)
    exit_at = Column(DateTime(timezone=True), default=_utcnow, nullable=False, index=True)

    account = relationship("VirtualTradingAccount", back_populates="trades")
