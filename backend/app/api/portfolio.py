from collections import defaultdict
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.db_models import AlertEvent, PortfolioHolding, User, WatchlistItem
from app.models.schemas import (
    PortfolioHoldingCreate,
    PortfolioHoldingUpdate,
    WatchlistItemCreate,
)
from app.services.stock_service import get_full_stock_analysis

router = APIRouter(prefix="/api", tags=["Portfolio, Watchlist & Alerts"])


def _resolve_analysis(symbol: str):
    return get_full_stock_analysis(symbol, try_live=False) or get_full_stock_analysis(symbol, try_live=True)


@router.get("/portfolio")
def get_portfolio(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    holdings = db.query(PortfolioHolding).filter(PortfolioHolding.user_id == current_user.id).all()
    enriched: List[Dict[str, Any]] = []
    total_invested = 0.0
    total_current = 0.0
    total_prev_close_val = 0.0
    sector_map: Dict[str, float] = defaultdict(float)

    for h in holdings:
        analysis = _resolve_analysis(h.symbol)
        cur_price = analysis["company"]["current_price"] if analysis else h.avg_buy_price
        prev_close = analysis["company"]["prev_close"] if analysis else cur_price
        sector = analysis["company"]["sector"] if analysis else "Other"
        score = analysis["score"]["overall_score"] if analysis else None
        red_flags_cnt = len(analysis["red_flags"]) if analysis else 0
        val_status = analysis["valuation"]["valuation_status"] if analysis else "Unknown"

        invested = round(h.quantity * h.avg_buy_price, 2)
        current_val = round(h.quantity * cur_price, 2)
        prev_val = round(h.quantity * prev_close, 2)
        pnl = round(current_val - invested, 2)
        pnl_pct = round((pnl / invested) * 100.0, 2) if invested > 0 else 0.0
        daily_change = round(current_val - prev_val, 2)

        total_invested += invested
        total_current += current_val
        total_prev_close_val += prev_val
        sector_map[sector] += current_val

        enriched.append({
            "id": h.id,
            "symbol": h.symbol,
            "exchange": h.exchange,
            "company_name": h.company_name,
            "website": analysis["company"].get("website", "") if analysis else "",
            "logo_initials": analysis["company"].get("logo_initials", h.symbol[:3]) if analysis else h.symbol[:3],
            "sector": sector,
            "quantity": h.quantity,
            "avg_buy_price": h.avg_buy_price,
            "current_price": cur_price,
            "invested_amount": invested,
            "current_value": current_val,
            "profit_loss": pnl,
            "return_pct": pnl_pct,
            "daily_change": daily_change,
            "fundamental_score": score,
            "valuation_status": val_status,
            "red_flags_count": red_flags_cnt,
            "buy_date": h.buy_date,
            "notes": h.notes,
        })

    total_pnl = round(total_current - total_invested, 2)
    total_return_pct = round((total_pnl / total_invested) * 100.0, 2) if total_invested > 0 else 0.0
    daily_change_total = round(total_current - total_prev_close_val, 2)
    daily_change_pct = round((daily_change_total / total_prev_close_val) * 100.0, 2) if total_prev_close_val > 0 else 0.0

    sorted_by_ret = sorted(enriched, key=lambda x: x["return_pct"], reverse=True)
    sector_allocation = [
        {"sector": sec, "value": round(val, 2), "pct": round((val / total_current) * 100.0, 1) if total_current > 0 else 0.0}
        for sec, val in sector_map.items()
    ]

    high_risk_weight = sum(x["current_value"] for x in enriched if (x["red_flags_count"] or 0) >= 2 or (x["fundamental_score"] or 100) < 45)
    risk_summary = {
        "concentration_top_holding_pct": round(max((x["current_value"] / total_current) * 100.0 for x in enriched), 1) if enriched and total_current > 0 else 0.0,
        "high_risk_exposure_pct": round((high_risk_weight / total_current) * 100.0, 1) if total_current > 0 else 0.0,
        "weighted_fundamental_score": round(
            sum((x["fundamental_score"] or 0) * x["current_value"] for x in enriched) / total_current, 1
        ) if enriched and total_current > 0 else None,
    }

    return {
        "summary": {
            "total_value": round(total_current, 2),
            "invested_amount": round(total_invested, 2),
            "total_profit_loss": total_pnl,
            "total_return_pct": total_return_pct,
            "daily_change": daily_change_total,
            "daily_change_pct": daily_change_pct,
            "holdings_count": len(enriched),
        },
        "holdings": enriched,
        "best_performers": sorted_by_ret[:3],
        "worst_performers": list(reversed(sorted_by_ret[-3:])) if sorted_by_ret else [],
        "sector_allocation": sector_allocation,
        "risk_summary": risk_summary,
    }


@router.post("/portfolio")
def add_portfolio_holding(
    payload: PortfolioHoldingCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sym = payload.symbol.strip().upper()
    analysis = _resolve_analysis(sym)
    if not analysis:
        raise HTTPException(status_code=404, detail=f"Stock '{sym}' not found.")

    row = PortfolioHolding(
        user_id=current_user.id,
        symbol=sym,
        exchange=payload.exchange,
        company_name=analysis["company"]["company_name"],
        quantity=payload.quantity,
        avg_buy_price=payload.avg_buy_price,
        buy_date=payload.buy_date,
        notes=payload.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "symbol": row.symbol}


@router.patch("/portfolio/{holding_id}")
def update_portfolio_holding(
    holding_id: int,
    payload: PortfolioHoldingUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(PortfolioHolding).filter(PortfolioHolding.id == holding_id, PortfolioHolding.user_id == current_user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Holding not found.")
    if payload.quantity is not None:
        row.quantity = payload.quantity
    if payload.avg_buy_price is not None:
        row.avg_buy_price = payload.avg_buy_price
    if payload.buy_date is not None:
        row.buy_date = payload.buy_date
    if payload.notes is not None:
        row.notes = payload.notes
    db.commit()
    return {"updated": True}


@router.delete("/portfolio/{holding_id}")
def delete_portfolio_holding(
    holding_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(PortfolioHolding).filter(PortfolioHolding.id == holding_id, PortfolioHolding.user_id == current_user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Holding not found.")
    db.delete(row)
    db.commit()
    return {"deleted": True}


@router.get("/watchlist")
def get_watchlist(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    items = db.query(WatchlistItem).filter(WatchlistItem.user_id == current_user.id).all()
    results = []
    triggered_alerts = []

    for w in items:
        analysis = _resolve_analysis(w.symbol)
        if not analysis:
            continue
        c = analysis["company"]
        r = analysis["ratios"]
        s = analysis["score"]
        v = analysis["valuation"]

        alerts_hit = []
        if w.target_price_below and c["current_price"] <= w.target_price_below:
            alerts_hit.append(f"Price Rs {c['current_price']} <= target Rs {w.target_price_below}")
        if w.target_pe_below and r["pe_ratio"] and r["pe_ratio"] <= w.target_pe_below:
            alerts_hit.append(f"P/E {r['pe_ratio']}x <= target {w.target_pe_below}x")
        if w.min_fundamental_score and s["overall_score"] < w.min_fundamental_score:
            alerts_hit.append(f"Fundamental Score {s['overall_score']} < min {w.min_fundamental_score}")
        if w.max_debt_to_equity is not None and r["debt_to_equity"] is not None and r["debt_to_equity"] > w.max_debt_to_equity:
            alerts_hit.append(f"D/E {r['debt_to_equity']}x > max {w.max_debt_to_equity}x")

        if alerts_hit:
            triggered_alerts.append({"symbol": w.symbol, "alerts": alerts_hit})

        results.append({
            "id": w.id,
            "symbol": w.symbol,
            "company_name": c["company_name"],
            "short_name": c["short_name"],
            "website": c.get("website", ""),
            "logo_initials": c.get("logo_initials", w.symbol[:3]),
            "exchange": w.exchange,
            "current_price": c["current_price"],
            "daily_change_pct": c["daily_change_pct"],
            "pe_ratio": r["pe_ratio"],
            "market_cap_cr": r["market_cap_cr"],
            "fundamental_score": s["overall_score"],
            "valuation_status": v["valuation_status"],
            "debt_to_equity": r["debt_to_equity"],
            "latest_quarter": analysis["fundamentals"]["quarterly_analyzer"]["latest_quarter"],
            "target_price_below": w.target_price_below,
            "target_pe_below": w.target_pe_below,
            "min_fundamental_score": w.min_fundamental_score,
            "max_debt_to_equity": w.max_debt_to_equity,
            "alert_on_quarterly_results": w.alert_on_quarterly_results,
            "triggered_alerts": alerts_hit,
            "notes": w.notes,
        })

    return {"items": results, "triggered_alerts": triggered_alerts}


@router.post("/watchlist")
def add_watchlist_item(
    payload: WatchlistItemCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sym = payload.symbol.strip().upper()
    analysis = _resolve_analysis(sym)
    if not analysis:
        raise HTTPException(status_code=404, detail=f"Stock '{sym}' not found.")
    existing = db.query(WatchlistItem).filter(WatchlistItem.user_id == current_user.id, WatchlistItem.symbol == sym).first()
    if existing:
        existing.target_price_below = payload.target_price_below
        existing.target_pe_below = payload.target_pe_below
        existing.min_fundamental_score = payload.min_fundamental_score
        existing.max_debt_to_equity = payload.max_debt_to_equity
        existing.alert_on_quarterly_results = payload.alert_on_quarterly_results
        existing.notes = payload.notes
        db.commit()
        return {"id": existing.id, "symbol": sym, "updated": True}

    row = WatchlistItem(
        user_id=current_user.id,
        symbol=sym,
        exchange=payload.exchange,
        target_price_below=payload.target_price_below,
        target_pe_below=payload.target_pe_below,
        min_fundamental_score=payload.min_fundamental_score,
        max_debt_to_equity=payload.max_debt_to_equity,
        alert_on_quarterly_results=payload.alert_on_quarterly_results,
        notes=payload.notes,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "symbol": sym}


@router.delete("/watchlist/{item_id}")
def delete_watchlist_item(
    item_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = db.query(WatchlistItem).filter(WatchlistItem.id == item_id, WatchlistItem.user_id == current_user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Watchlist item not found.")
    db.delete(row)
    db.commit()
    return {"deleted": True}


@router.get("/alerts")
def list_alerts(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(AlertEvent).filter(AlertEvent.user_id == current_user.id).order_by(AlertEvent.created_at.desc()).limit(30).all()
    return {
        "items": [
            {
                "id": a.id,
                "symbol": a.symbol,
                "alert_type": a.alert_type,
                "severity": a.severity,
                "title": {"en": a.title_en, "hi": a.title_hi},
                "detail": {"en": a.detail_en, "hi": a.detail_hi},
                "is_read": a.is_read,
                "created_at": a.created_at,
            }
            for a in rows
        ]
    }
