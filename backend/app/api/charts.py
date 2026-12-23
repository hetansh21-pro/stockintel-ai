import json
import re
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import get_current_user
from app.models.db_models import (
    ChartDrawingRecord,
    ChartWorkspace,
    IndicatorTemplate,
    PriceAlertRule,
    TradingJournalEntry,
    User,
)

router = APIRouter(prefix="/api/charts", tags=["Charts, Drawings, Templates & Journal"])

_HTML_TAG_RE = re.compile(r"<[^>]+>")


def _sanitize_text(val: Optional[str], max_len: int = 240) -> Optional[str]:
    if val is None:
        return None
    cleaned = _HTML_TAG_RE.sub("", val).strip()
    return cleaned[:max_len]


class DrawingSyncItem(BaseModel):
    id: str = Field(..., min_length=1, max_length=64)
    tool: str = Field(..., min_length=1, max_length=32)
    points: List[Dict[str, float]] = Field(default_factory=list)
    p1: Optional[Dict[str, float]] = None
    p2: Optional[Dict[str, float]] = None
    p3: Optional[Dict[str, float]] = None
    color: str = Field(default="#2962ff", max_length=32)
    lineWidth: float = Field(default=2, ge=1, le=8)
    lineStyle: str = Field(default="solid", max_length=16)
    opacity: float = Field(default=1.0, ge=0.1, le=1.0)
    text: Optional[str] = Field(default=None, max_length=240)
    locked: bool = False
    visible: bool = True
    fibLevels: Optional[List[float]] = None
    extra: Optional[Dict[str, Any]] = None


class DrawingBulkSyncPayload(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    timeframe: str = Field(..., min_length=1, max_length=16)
    drawings: List[DrawingSyncItem] = Field(default_factory=list, max_length=250)


class TemplateCreatePayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    config: Dict[str, Any] = Field(default_factory=dict)


class AlertRulePayload(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    timeframe: str = Field(default="1d", max_length=16)
    condition: str = Field(..., pattern="^(cross_above|cross_below|rsi_above|rsi_below|pct_move)$")
    trigger_value: float
    notes: Optional[str] = Field(default=None, max_length=240)


class JournalCreatePayload(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=32)
    timeframe: str = Field(default="1d", max_length=16)
    side: str = Field(..., pattern="^(LONG|SHORT)$")
    qty: float = Field(..., gt=0)
    entry_price: float = Field(..., gt=0)
    exit_price: Optional[float] = Field(default=None, gt=0)
    stop_loss: Optional[float] = Field(default=None, gt=0)
    target_price: Optional[float] = Field(default=None, gt=0)
    pnl: Optional[float] = None
    strategy: Optional[str] = Field(default=None, max_length=64)
    reason: Optional[str] = Field(default=None, max_length=500)
    notes: Optional[str] = Field(default=None, max_length=1000)
    status: str = Field(default="OPEN", pattern="^(OPEN|CLOSED)$")


class WorkspaceCreatePayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    layout: str = Field(default="single", pattern="^(single|two|four)$")
    config: Dict[str, Any] = Field(default_factory=dict)


def _serialize_drawing(rec: ChartDrawingRecord) -> Dict[str, Any]:
    anchors = json.loads(rec.anchor_points_json) if rec.anchor_points_json else {}
    style = json.loads(rec.style_json) if rec.style_json else {}
    return {
        "id": rec.client_id,
        "tool": rec.drawing_type,
        "locked": rec.is_locked,
        "visible": rec.is_visible,
        **anchors,
        **style,
        "updatedAt": rec.updated_at.isoformat() if rec.updated_at else None,
    }


@router.get("/drawings")
def get_chart_drawings(
    symbol: str = Query(..., min_length=1, max_length=32),
    timeframe: str = Query(..., min_length=1, max_length=16),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sym = symbol.strip().upper()
    tf = timeframe.strip().lower()
    rows = (
        db.query(ChartDrawingRecord)
        .filter(
            ChartDrawingRecord.user_id == current_user.id,
            ChartDrawingRecord.symbol == sym,
            ChartDrawingRecord.timeframe == tf,
        )
        .order_by(ChartDrawingRecord.id.asc())
        .all()
    )
    return {"symbol": sym, "timeframe": tf, "drawings": [_serialize_drawing(r) for r in rows]}


@router.put("/drawings")
def sync_chart_drawings(
    payload: DrawingBulkSyncPayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sym = payload.symbol.strip().upper()
    tf = payload.timeframe.strip().lower()

    db.query(ChartDrawingRecord).filter(
        ChartDrawingRecord.user_id == current_user.id,
        ChartDrawingRecord.symbol == sym,
        ChartDrawingRecord.timeframe == tf,
    ).delete(synchronize_session=False)

    created: List[Dict[str, Any]] = []
    for item in payload.drawings:
        anchors: Dict[str, Any] = {}
        if item.p1 is not None:
            anchors["p1"] = item.p1
        if item.p2 is not None:
            anchors["p2"] = item.p2
        if item.p3 is not None:
            anchors["p3"] = item.p3
        if item.points:
            anchors["points"] = item.points[:600]

        style: Dict[str, Any] = {
            "color": item.color,
            "lineWidth": item.lineWidth,
            "lineStyle": item.lineStyle,
            "opacity": item.opacity,
        }
        if item.text is not None:
            style["text"] = _sanitize_text(item.text, 240)
        if item.fibLevels is not None:
            style["fibLevels"] = item.fibLevels[:20]
        if item.extra is not None:
            style["extra"] = item.extra

        rec = ChartDrawingRecord(
            client_id=item.id,
            user_id=current_user.id,
            symbol=sym,
            timeframe=tf,
            drawing_type=item.tool,
            anchor_points_json=json.dumps(anchors),
            style_json=json.dumps(style),
            is_locked=bool(item.locked),
            is_visible=bool(item.visible),
        )
        db.add(rec)
        created.append(rec)

    db.commit()
    return {"status": "saved", "symbol": sym, "timeframe": tf, "count": len(created)}


@router.get("/templates")
def list_templates(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(IndicatorTemplate)
        .filter(IndicatorTemplate.user_id == current_user.id)
        .order_by(IndicatorTemplate.created_at.desc())
        .all()
    )
    return {
        "templates": [
            {
                "id": r.id,
                "name": r.name,
                "config": json.loads(r.config_json) if r.config_json else {},
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.post("/templates")
def save_template(
    payload: TemplateCreatePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    clean_name = _sanitize_text(payload.name, 120) or "Custom Template"
    rec = IndicatorTemplate(
        user_id=current_user.id,
        name=clean_name,
        config_json=json.dumps(payload.config),
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {
        "id": rec.id,
        "name": rec.name,
        "config": payload.config,
    }


@router.delete("/templates/{template_id}")
def delete_template(
    template_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = (
        db.query(IndicatorTemplate)
        .filter(IndicatorTemplate.id == template_id, IndicatorTemplate.user_id == current_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Template not found.")
    db.delete(rec)
    db.commit()
    return {"status": "deleted"}


@router.get("/alerts")
def list_price_alerts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(PriceAlertRule)
        .filter(PriceAlertRule.user_id == current_user.id)
        .order_by(PriceAlertRule.created_at.desc())
        .all()
    )
    return {
        "alerts": [
            {
                "id": r.id,
                "symbol": r.symbol,
                "timeframe": r.timeframe,
                "condition": r.condition,
                "trigger_value": r.trigger_value,
                "notes": r.notes,
                "is_active": r.is_active,
                "triggered_at": r.triggered_at.isoformat() if r.triggered_at else None,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ]
    }


@router.post("/alerts")
def create_price_alert(
    payload: AlertRulePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = PriceAlertRule(
        user_id=current_user.id,
        symbol=payload.symbol.strip().upper(),
        timeframe=payload.timeframe.strip().lower(),
        condition=payload.condition,
        trigger_value=payload.trigger_value,
        notes=_sanitize_text(payload.notes, 240),
        is_active=True,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {
        "id": rec.id,
        "symbol": rec.symbol,
        "timeframe": rec.timeframe,
        "condition": rec.condition,
        "trigger_value": rec.trigger_value,
        "notes": rec.notes,
        "is_active": rec.is_active,
    }


@router.delete("/alerts/{alert_id}")
def delete_price_alert(
    alert_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = (
        db.query(PriceAlertRule)
        .filter(PriceAlertRule.id == alert_id, PriceAlertRule.user_id == current_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Alert not found.")
    db.delete(rec)
    db.commit()
    return {"status": "deleted"}


@router.get("/journal")
def list_journal(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(TradingJournalEntry)
        .filter(TradingJournalEntry.user_id == current_user.id)
        .order_by(TradingJournalEntry.created_at.desc())
        .all()
    )
    closed = [r for r in rows if r.status == "CLOSED" and r.pnl is not None]
    wins = [r for r in closed if (r.pnl or 0) > 0]
    total_pnl = round(sum(float(r.pnl or 0) for r in closed), 2)
    win_rate = round((len(wins) / len(closed)) * 100.0, 1) if closed else 0.0
    return {
        "entries": [
            {
                "id": r.id,
                "symbol": r.symbol,
                "timeframe": r.timeframe,
                "side": r.side,
                "qty": r.qty,
                "entry_price": r.entry_price,
                "exit_price": r.exit_price,
                "stop_loss": r.stop_loss,
                "target_price": r.target_price,
                "pnl": r.pnl,
                "strategy": r.strategy,
                "reason": r.reason,
                "notes": r.notes,
                "status": r.status,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
            for r in rows
        ],
        "stats": {
            "total_entries": len(rows),
            "closed_trades": len(closed),
            "win_rate": win_rate,
            "total_pnl": total_pnl,
        },
    }


@router.post("/journal")
def add_journal_entry(
    payload: JournalCreatePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    computed_pnl = payload.pnl
    if computed_pnl is None and payload.exit_price is not None:
        raw = (
            (payload.exit_price - payload.entry_price) * payload.qty
            if payload.side == "LONG"
            else (payload.entry_price - payload.exit_price) * payload.qty
        )
        computed_pnl = round(raw, 2)

    rec = TradingJournalEntry(
        user_id=current_user.id,
        symbol=payload.symbol.strip().upper(),
        timeframe=payload.timeframe.strip().lower(),
        side=payload.side,
        qty=payload.qty,
        entry_price=payload.entry_price,
        exit_price=payload.exit_price,
        stop_loss=payload.stop_loss,
        target_price=payload.target_price,
        pnl=computed_pnl,
        strategy=_sanitize_text(payload.strategy, 64),
        reason=_sanitize_text(payload.reason, 500),
        notes=_sanitize_text(payload.notes, 1000),
        status="CLOSED" if payload.exit_price is not None else payload.status,
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "symbol": rec.symbol, "pnl": rec.pnl, "status": rec.status}


@router.delete("/journal/{entry_id}")
def delete_journal_entry(
    entry_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = (
        db.query(TradingJournalEntry)
        .filter(TradingJournalEntry.id == entry_id, TradingJournalEntry.user_id == current_user.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Journal entry not found.")
    db.delete(rec)
    db.commit()
    return {"status": "deleted"}


@router.get("/workspaces")
def list_workspaces(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ChartWorkspace)
        .filter(ChartWorkspace.user_id == current_user.id)
        .order_by(ChartWorkspace.updated_at.desc())
        .all()
    )
    return {
        "workspaces": [
            {
                "id": r.id,
                "name": r.name,
                "layout": r.layout,
                "config": json.loads(r.config_json) if r.config_json else {},
                "updated_at": r.updated_at.isoformat() if r.updated_at else None,
            }
            for r in rows
        ]
    }


@router.post("/workspaces")
def save_workspace(
    payload: WorkspaceCreatePayload,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    rec = ChartWorkspace(
        user_id=current_user.id,
        name=_sanitize_text(payload.name, 120) or "Workspace",
        layout=payload.layout,
        config_json=json.dumps(payload.config),
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "name": rec.name, "layout": rec.layout}
