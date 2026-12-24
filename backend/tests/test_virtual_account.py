from __future__ import annotations

from datetime import datetime, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.virtual_account import (
    ClosePositionPayload,
    CreateAccountPayload,
    FundPayload,
    PlaceOrderPayload,
    add_virtual_money,
    close_position,
    create_account,
    get_account_dashboard,
    place_virtual_order,
    withdraw_virtual_money,
)
from app.core.database import Base
from app.models.db_models import User


def _make_session_and_user():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    db = SessionLocal()
    user = User(email="trader@example.com", password_hash="x", full_name="Trader")
    db.add(user)
    db.commit()
    db.refresh(user)
    return db, user


def test_scenario_1_buy_and_full_sell_exact_accounting(monkeypatch):
    """Test 1 & 4: Start ₹50,000 -> BUY 10 @ ₹100 -> SELL 10 @ ₹110 closes position, zero blocked capital."""
    monkeypatch.setattr("app.api.virtual_account._fetch_live_prices_safe", lambda syms: {})
    db, user = _make_session_and_user()
    acc_id = create_account(
        CreateAccountPayload(name="Test Acc", initial_capital=50000.0), user=user, db=db
    )["account"]["id"]

    place_virtual_order(
        acc_id,
        PlaceOrderPayload(symbol="RELIANCE", side="BUY", quantity=10, price=100.0),
        user=user,
        db=db,
    )
    d1 = get_account_dashboard(acc_id, user=user, db=db)
    assert len(d1["positions"]) == 1
    assert d1["positions"][0]["invested_capital"] == 1000.0
    assert d1["account"]["used_capital"] == 1000.0
    assert d1["account"]["available_balance"] < 49000.0  # deducted ₹1,000 + entry charges

    sell_res = place_virtual_order(
        acc_id,
        PlaceOrderPayload(symbol="RELIANCE", side="SELL", quantity=10, price=110.0),
        user=user,
        db=db,
    )
    assert sell_res["closed_qty"] == 10
    assert sell_res["opened_qty"] == 0

    d2 = get_account_dashboard(acc_id, user=user, db=db)
    assert len(d2["positions"]) == 0
    assert d2["account"]["used_capital"] == 0.0
    assert len(d2["trades"]) == 1
    tr = d2["trades"][0]
    assert tr["gross_pnl"] == 100.0
    assert round(tr["gross_pnl"] - tr["charges"], 2) == tr["net_pnl"]
    assert round(d2["account"]["available_balance"] - 50000.0, 2) == tr["net_pnl"]
    assert d2["summary"]["overall_pnl"] == tr["net_pnl"]
    assert d2["summary"]["today_pnl"] == tr["net_pnl"]
    assert tr["buy_price"] == 100.0
    assert tr["sell_price"] == 110.0
    assert tr["buy_value"] == 1000.0
    assert tr["sell_value"] == 1100.0
    assert tr["status_label"] == "Completed — Profit"
    db.close()


def test_scenario_2_partial_sell_and_remaining(monkeypatch):
    """Test 2: BUY 10 @ ₹100 -> SELL 4 @ ₹110 leaves 6 open with ₹600 invested & ₹40 gross realised."""
    monkeypatch.setattr("app.api.virtual_account._fetch_live_prices_safe", lambda syms: {"TCS": 110.0})
    db, user = _make_session_and_user()
    acc_id = create_account(
        CreateAccountPayload(name="Partial Acc", initial_capital=50000.0), user=user, db=db
    )["account"]["id"]

    place_virtual_order(
        acc_id,
        PlaceOrderPayload(symbol="TCS", side="BUY", quantity=10, price=100.0),
        user=user,
        db=db,
    )
    place_virtual_order(
        acc_id,
        PlaceOrderPayload(symbol="TCS", side="SELL", quantity=4, price=110.0),
        user=user,
        db=db,
    )
    d = get_account_dashboard(acc_id, user=user, db=db)
    assert len(d["positions"]) == 1
    assert d["positions"][0]["quantity"] == 6
    assert d["positions"][0]["invested_capital"] == 600.0
    assert d["positions"][0]["unrealized_pnl"] == 60.0
    assert len(d["trades"]) == 1
    tr = d["trades"][0]
    assert tr["quantity"] == 4
    assert tr["gross_pnl"] == 40.0
    assert round(tr["gross_pnl"] - tr["charges"], 2) == tr["net_pnl"]
    # Overall P&L = realized + unrealized (no double-counting)
    assert d["summary"]["overall_pnl"] == round(tr["net_pnl"] + 60.0, 2)

    # Close remaining 6 via position close endpoint
    pos_id = d["positions"][0]["id"]
    close_position(
        acc_id,
        pos_id,
        ClosePositionPayload(exit_price=110.0, quantity=6),
        user=user,
        db=db,
    )
    d_final = get_account_dashboard(acc_id, user=user, db=db)
    assert len(d_final["positions"]) == 0
    assert d_final["account"]["used_capital"] == 0.0
    assert len(d_final["trades"]) == 2
    total_net = round(sum(t["net_pnl"] for t in d_final["trades"]), 2)
    assert d_final["summary"]["overall_realized_pnl"] == total_net
    assert d_final["summary"]["overall_unrealized_pnl"] == 0.0
    assert d_final["summary"]["overall_pnl"] == total_net
    db.close()


def test_scenario_3_open_position_unrealized_separate(monkeypatch):
    """Test 3: Open position shows unrealised P&L separately without changing realised P&L."""
    monkeypatch.setattr("app.api.virtual_account._fetch_live_prices_safe", lambda syms: {"HDFCBANK": 895.0})
    db, user = _make_session_and_user()
    acc_id = create_account(
        CreateAccountPayload(name="Unrealized", initial_capital=50000.0), user=user, db=db
    )["account"]["id"]
    place_virtual_order(
        acc_id,
        PlaceOrderPayload(symbol="HDFCBANK", side="BUY", quantity=10, price=870.0),
        user=user,
        db=db,
    )
    d = get_account_dashboard(acc_id, user=user, db=db)
    assert d["summary"]["overall_realized_pnl"] == 0.0
    assert d["summary"]["overall_unrealized_pnl"] == 250.0
    assert d["summary"]["overall_pnl"] == 250.0
    assert d["positions"][0]["current_value"] == 8950.0
    assert d["positions"][0]["invested_capital"] == 8700.0
    db.close()


def test_scenarios_5_and_6_deposit_withdraw_no_pnl_impact(monkeypatch):
    """Test 5 & 6: Adding ₹10,000 or withdrawing ₹5,000 never changes trading P&L."""
    monkeypatch.setattr("app.api.virtual_account._fetch_live_prices_safe", lambda syms: {})
    db, user = _make_session_and_user()
    acc_id = create_account(
        CreateAccountPayload(name="Cashflow", initial_capital=50000.0), user=user, db=db
    )["account"]["id"]
    add_virtual_money(acc_id, FundPayload(amount=10000.0), user=user, db=db)
    withdraw_virtual_money(acc_id, FundPayload(amount=5000.0), user=user, db=db)
    d = get_account_dashboard(acc_id, user=user, db=db)
    assert d["summary"]["available_money"] == 55000.0
    assert d["summary"]["overall_pnl"] == 0.0
    assert d["summary"]["today_pnl"] == 0.0
    db.close()


def test_scenario_7_losing_trade_exact_loss(monkeypatch):
    """Test 7: Losing trade deducts exact loss and charges."""
    monkeypatch.setattr("app.api.virtual_account._fetch_live_prices_safe", lambda syms: {})
    db, user = _make_session_and_user()
    acc_id = create_account(
        CreateAccountPayload(name="LossAcc", initial_capital=50000.0), user=user, db=db
    )["account"]["id"]
    place_virtual_order(
        acc_id,
        PlaceOrderPayload(symbol="INFY", side="BUY", quantity=10, price=1500.0),
        user=user,
        db=db,
    )
    place_virtual_order(
        acc_id,
        PlaceOrderPayload(symbol="INFY", side="SELL", quantity=10, price=1480.0),
        user=user,
        db=db,
    )
    d = get_account_dashboard(acc_id, user=user, db=db)
    tr = d["trades"][0]
    assert tr["gross_pnl"] == -200.0
    assert tr["net_pnl"] == round(-200.0 - tr["charges"], 2)
    assert tr["status_label"] == "Completed — Loss"
    assert round(d["summary"]["available_money"] - 50000.0, 2) == tr["net_pnl"]
    db.close()


def test_scenario_8_short_trade_accounting(monkeypatch):
    """Short selling opens SHORT, BUY closes SHORT, buy/sell values and P&L accurate."""
    monkeypatch.setattr("app.api.virtual_account._fetch_live_prices_safe", lambda syms: {})
    db, user = _make_session_and_user()
    acc_id = create_account(
        CreateAccountPayload(name="ShortAcc", initial_capital=50000.0), user=user, db=db
    )["account"]["id"]
    place_virtual_order(
        acc_id,
        PlaceOrderPayload(symbol="SBIN", side="SELL", quantity=10, price=800.0),
        user=user,
        db=db,
    )
    d1 = get_account_dashboard(acc_id, user=user, db=db)
    assert d1["positions"][0]["side"] == "SHORT"
    place_virtual_order(
        acc_id,
        PlaceOrderPayload(symbol="SBIN", side="BUY", quantity=10, price=780.0),
        user=user,
        db=db,
    )
    d2 = get_account_dashboard(acc_id, user=user, db=db)
    assert len(d2["positions"]) == 0
    tr = d2["trades"][0]
    assert tr["gross_pnl"] == 200.0
    assert tr["sell_price"] == 800.0
    assert tr["buy_price"] == 780.0
    assert tr["sell_value"] == 8000.0
    assert tr["buy_value"] == 7800.0
    assert round(d2["summary"]["available_money"] - 50000.0, 2) == tr["net_pnl"]
    db.close()
