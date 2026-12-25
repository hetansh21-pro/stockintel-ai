import asyncio
import json
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, Response, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.cache import cache
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import get_current_user, get_optional_user
from app.engines.ai_research import answer_ai_financial_chat
from app.engines.pdf_intelligence import compare_extracted_documents, extract_pdf_intelligence
from app.engines.report_export import generate_research_pdf
from app.models.db_models import ResearchHistory, SavedScreen, UploadedDocument, User
from app.models.schemas import AIChatRequest, DCFInputs, LanguageCode, SavedScreenCreate
from app.providers.chain import provider_chain
from app.providers.logo_resolver import fetch_verified_company_logo
from app.providers.news_provider import enrich_news_item_bilingual, fetch_live_news
from app.providers.price_chart_provider import (
    get_batch_live_ticks,
    get_live_price_tick,
    get_stock_ohlcv,
    get_stock_price_history,
)
from app.services.stock_service import (
    compare_multiple_companies,
    get_full_stock_analysis,
    get_research_highlights,
    search_stocks_enriched,
)

router = APIRouter(prefix="/api", tags=["Stock Research & Intelligence"])


def _resolve_analysis(symbol: str):
    return get_full_stock_analysis(symbol, try_live=False) or get_full_stock_analysis(symbol, try_live=True)


@router.get("/health")
def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "cache_backend": cache.backend_name,
        "live_yahoo_enabled": settings.ENABLE_LIVE_YAHOO_FINANCE,
        "llm_provider": settings.LLM_PROVIDER,
    }


@router.get("/dashboard/overview")
def dashboard_overview(try_live: bool = Query(default=False)):
    dash_key = f"dash_overview:{int(try_live)}"
    cached = cache.get(dash_key)
    if cached is not None:
        return cached
    indices = provider_chain.get_indices(try_live=try_live)
    all_stocks = search_stocks_enriched(try_live=False)
    highlights = get_research_highlights(try_live=False, precomputed_stocks=all_stocks)
    payload = {
        "indices": indices,
        "research_highlights": highlights,
        "universe_summary": all_stocks,
    }
    cache.set(dash_key, payload, ttl_seconds=120)
    return payload


@router.get("/stocks/search")
def search_stocks(
    q: str = Query(default=""),
    sector: str = Query(default=""),
    industry: str = Query(default=""),
    try_live: bool = Query(default=False),
    include_live: bool = Query(default=True),
):
    results = search_stocks_enriched(
        query=q,
        sector=sector,
        industry=industry,
        try_live=try_live,
        include_external_search=include_live and bool(q.strip()),
    )
    return {"count": len(results), "results": results}


@router.get("/stocks/live-quotes")
def get_live_quotes_batch(symbols: str = Query(default="")):
    sym_list = [s.strip().upper() for s in symbols.split(",") if s.strip()]
    quotes = get_batch_live_ticks(sym_list)
    return {"count": len(quotes), "quotes": quotes}


@router.get("/stocks/{symbol}/price-history")
def get_price_history(symbol: str, range: str = Query(default="max")):
    return get_stock_price_history(symbol, range_key=range)


@router.get("/stocks/{symbol}/ohlcv")
def get_ohlcv_candles(
    symbol: str,
    interval: str = Query(default="1d"),
    range: str = Query(default=""),
    fresh: bool = Query(default=False),
):
    return get_stock_ohlcv(symbol, interval=interval, range_key=range, fresh=fresh)


@router.get("/stocks/{symbol}/live-tick")
def get_live_tick(symbol: str):
    return get_live_price_tick(symbol)


@router.get("/stocks/{symbol}/live-stream")
async def stream_live_ticks(symbol: str, request: Request, max_events: int = Query(default=1200, ge=1, le=2000)):
    """Server-Sent Events live price stream pushing sub-second updates (~450ms cadence) cleanly."""

    async def event_generator():
        last_sent_price = None
        last_heartbeat = 0
        for idx in range(max_events):
            if await request.is_disconnected():
                break
            tick = await asyncio.to_thread(get_live_price_tick, symbol)
            p = tick.get("price")
            if idx == 0 or p != last_sent_price or (idx - last_heartbeat >= 3):
                last_sent_price = p
                last_heartbeat = idx
                yield f"data: {json.dumps(tick)}\n\n"
            await asyncio.sleep(0.45)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/stocks/{symbol}")
def get_stock_detail(symbol: str, try_live: bool = Query(default=True)):
    analysis = get_full_stock_analysis(symbol, try_live=try_live)
    if not analysis:
        raise HTTPException(status_code=404, detail=f"Stock '{symbol}' not found in current market coverage.")
    return analysis


@router.post("/stocks/{symbol}/dcf")
def recalculate_dcf(symbol: str, assumptions: DCFInputs, try_live: bool = Query(default=False)):
    analysis = get_full_stock_analysis(symbol, try_live=try_live, custom_dcf=assumptions)
    if not analysis:
        raise HTTPException(status_code=404, detail=f"Stock '{symbol}' not found.")
    return analysis["valuation"]


@router.get("/compare")
def compare_stocks(
    symbols: str = Query(..., description="Comma-separated 2 to 5 stock symbols, e.g. TCS,INFY,HCLTECH"),
    try_live: bool = Query(default=False),
):
    sym_list = [s.strip().upper() for s in symbols.split(",") if s.strip()]
    return compare_multiple_companies(sym_list, try_live=try_live)


@router.post("/screener/filter")
def run_screener(
    filters: Dict[str, Any],
    try_live: bool = Query(default=False),
):
    stocks = search_stocks_enriched(try_live=try_live)
    filtered = []
    for s in stocks:
        if filters.get("sector") and filters["sector"].lower() not in s["sector"].lower():
            continue
        if filters.get("industry") and filters["industry"].lower() not in s["industry"].lower():
            continue
        if filters.get("min_market_cap") is not None and (s["market_cap_cr"] or 0) < float(filters["min_market_cap"]):
            continue
        if filters.get("max_market_cap") is not None and (s["market_cap_cr"] or 0) > float(filters["max_market_cap"]):
            continue
        if filters.get("max_pe") is not None and (s["pe_ratio"] is None or s["pe_ratio"] > float(filters["max_pe"])):
            continue
        if filters.get("min_pe") is not None and (s["pe_ratio"] is None or s["pe_ratio"] < float(filters["min_pe"])):
            continue
        if filters.get("max_pb") is not None and (s["pb_ratio"] is None or s["pb_ratio"] > float(filters["max_pb"])):
            continue
        if filters.get("min_roe") is not None and (s["roe_pct"] is None or s["roe_pct"] < float(filters["min_roe"])):
            continue
        if filters.get("min_roce") is not None and (s["roce_pct"] is None or s["roce_pct"] < float(filters["min_roce"])):
            continue
        if filters.get("min_sales_growth") is not None and (s["sales_growth_5y"] is None or s["sales_growth_5y"] < float(filters["min_sales_growth"])):
            continue
        if filters.get("min_profit_growth") is not None and (s["profit_growth_5y"] is None or s["profit_growth_5y"] < float(filters["min_profit_growth"])):
            continue
        if filters.get("max_de") is not None and (s["debt_to_equity"] is None or s["debt_to_equity"] > float(filters["max_de"])):
            continue
        if filters.get("min_opm") is not None and (s["opm_pct"] is None or s["opm_pct"] < float(filters["min_opm"])):
            continue
        if filters.get("min_div_yield") is not None and (s["dividend_yield_pct"] is None or s["dividend_yield_pct"] < float(filters["min_div_yield"])):
            continue
        if filters.get("min_promoter") is not None and (s["promoter_holding_pct"] is None or s["promoter_holding_pct"] < float(filters["min_promoter"])):
            continue
        if filters.get("max_pledge") is not None and (s["promoter_pledge_pct"] is None or s["promoter_pledge_pct"] > float(filters["max_pledge"])):
            continue
        if filters.get("min_fcf") is not None and (s["fcf_latest_cr"] is None or s["fcf_latest_cr"] < float(filters["min_fcf"])):
            continue
        if filters.get("min_score") is not None and (s["fundamental_score"] or 0) < float(filters["min_score"]):
            continue
        filtered.append(s)

    return {"count": len(filtered), "results": filtered}


@router.get("/screener/presets")
def get_screener_presets():
    return {
        "presets": [
            {"id": "high_roce", "name": {"en": "High ROCE Companies", "hi": "High ROCE Companies"}, "filters": {"min_roce": 20}},
            {"id": "low_debt", "name": {"en": "Low Debt Companies", "hi": "Kam Karz (Low Debt) Companies"}, "filters": {"max_de": 0.35}},
            {"id": "consistent_profit", "name": {"en": "Consistent Profit Growth", "hi": "Lagatar Profit Growth"}, "filters": {"min_profit_growth": 10}},
            {"id": "strong_fcf", "name": {"en": "Strong Cash Flow Companies", "hi": "Strong Free Cash Flow"}, "filters": {"min_fcf": 5000}},
            {"id": "dividend", "name": {"en": "Dividend Companies", "hi": "High Dividend Yield"}, "filters": {"min_div_yield": 1.5}},
            {"id": "improving_fundamentals", "name": {"en": "Improving Fundamentals", "hi": "Sudharte Fundamentals"}, "filters": {"min_score": 70, "min_sales_growth": 8}},
            {"id": "undervalued", "name": {"en": "Potentially Undervalued", "hi": "Reasonable / Undervalued"}, "filters": {"max_pe": 25, "min_score": 65}},
        ]
    }


@router.get("/screener/saved")
def list_saved_screens(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.query(SavedScreen).filter(SavedScreen.user_id == current_user.id).order_by(SavedScreen.created_at.desc()).all()
    return [
        {"id": r.id, "name": r.name, "description": r.description, "filters": json.loads(r.filters_json), "created_at": r.created_at}
        for r in rows
    ]


@router.post("/screener/saved")
def save_screen(payload: SavedScreenCreate, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = SavedScreen(
        user_id=current_user.id,
        name=payload.name,
        description=payload.description,
        filters_json=json.dumps(payload.filters),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "name": row.name, "description": row.description, "filters": payload.filters}


@router.delete("/screener/saved/{screen_id}")
def delete_saved_screen(screen_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    row = db.query(SavedScreen).filter(SavedScreen.id == screen_id, SavedScreen.user_id == current_user.id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Saved screen not found.")
    db.delete(row)
    db.commit()
    return {"deleted": True}


@router.get("/news")
def get_market_news(
    symbol: str = Query(default=""),
    category: str = Query(default=""),
    live: bool = Query(default=True),
    refresh: bool = Query(default=False),
):
    sym_clean = symbol.strip().upper()
    all_news: List[Dict[str, Any]] = []
    seen_ids = set()
    seen_heads = set()
    has_live = False

    if live:
        cname = ""
        if sym_clean:
            bundle = provider_chain.get_company_bundle(sym_clean, try_live=True)
            if bundle:
                cname = bundle.get("short_name") or bundle.get("company_name") or sym_clean
        live_items = fetch_live_news(
            symbol=sym_clean,
            company_name=cname,
            limit=30 if not sym_clean else 18,
            force_refresh=refresh,
        )
        for item in live_items:
            clean = {k: v for k, v in item.items() if k != "_sort_ts"}
            head_k = (clean.get("headline") or "")[:40].lower()
            if clean["id"] in seen_ids or head_k in seen_heads:
                continue
            seen_ids.add(clean["id"])
            seen_heads.add(head_k)
            all_news.append(clean)
            has_live = True

    if not all_news or sym_clean:
        symbols = [sym_clean] if sym_clean else provider_chain.list_symbols()
        for sym in symbols:
            analysis = _resolve_analysis(sym) if sym_clean else get_full_stock_analysis(sym, try_live=False)
            if not analysis:
                continue
            for item in analysis.get("news", []):
                enriched = enrich_news_item_bilingual({k: v for k, v in item.items() if k != "_sort_ts"})
                head_k = (enriched.get("headline") or "")[:40].lower()
                if enriched["id"] in seen_ids or head_k in seen_heads:
                    continue
                seen_ids.add(enriched["id"])
                seen_heads.add(head_k)
                all_news.append(enriched)

    if category and category.lower() != "all":
        all_news = [n for n in all_news if category.lower() in (n.get("category") or "").lower()]

    all_news.sort(key=lambda x: (x.get("is_live_news", False), x.get("date", "")), reverse=True)
    return {"count": len(all_news), "is_live": has_live, "items": all_news}


@router.post("/ai/chat")
async def ai_financial_chat(payload: AIChatRequest):
    analysis = _resolve_analysis(payload.symbol)
    if not analysis:
        raise HTTPException(status_code=404, detail=f"Stock '{payload.symbol}' not found.")
    company = provider_chain.get_company_bundle(payload.symbol, try_live=True)
    return await answer_ai_financial_chat(
        question=payload.question,
        language=payload.language,
        company=company,
        full_analysis=analysis,
    )


@router.post("/research/history/{symbol}")
def save_research_snapshot(
    symbol: str,
    language: LanguageCode = Query(default="en"),
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    analysis = _resolve_analysis(symbol)
    if not analysis:
        raise HTTPException(status_code=404, detail="Stock not found.")
    rec = ResearchHistory(
        user_id=current_user.id if current_user else None,
        symbol=analysis["company"]["symbol"],
        language=language,
        overall_score=analysis["score"]["overall_score"],
        research_label=analysis["ai_report"]["research_label"],
        investment_stance=analysis["ai_report"]["investment_stance"],
        intrinsic_value_base=analysis["valuation"]["dcf"]["intrinsic_value_per_share"],
        current_price=analysis["company"]["current_price"],
        data_timestamp=analysis["company"]["provenance"]["retrieved_at"],
        report_json=json.dumps({
            "score": analysis["score"]["overall_score"],
            "quality_only_score": analysis["score"]["quality_only_score"],
            "pe": analysis["ratios"]["pe_ratio"],
            "roe": analysis["ratios"]["roe_pct"],
            "de": analysis["ratios"]["debt_to_equity"],
            "red_flags": len(analysis["red_flags"]),
        }),
    )
    db.add(rec)
    db.commit()
    db.refresh(rec)
    return {"id": rec.id, "symbol": rec.symbol, "created_at": rec.created_at}


@router.get("/research/history/{symbol}")
def get_research_history(
    symbol: str,
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    q = db.query(ResearchHistory).filter(ResearchHistory.symbol == symbol.upper())
    if current_user:
        q = q.filter((ResearchHistory.user_id == current_user.id) | (ResearchHistory.user_id.is_(None)))
    else:
        q = q.filter(ResearchHistory.user_id.is_(None))
    rows = q.order_by(ResearchHistory.created_at.desc()).limit(20).all()
    items = []
    for r in rows:
        items.append({
            "id": r.id,
            "symbol": r.symbol,
            "language": r.language,
            "overall_score": r.overall_score,
            "research_label": r.research_label,
            "investment_stance": r.investment_stance,
            "intrinsic_value_base": r.intrinsic_value_base,
            "current_price": r.current_price,
            "data_timestamp": r.data_timestamp,
            "metrics": json.loads(r.report_json),
            "created_at": r.created_at,
        })
    return {"items": items}


@router.post("/logo/clear-cache")
def clear_company_logo_cache():
    from app.providers.logo_resolver import clear_logo_caches

    res = clear_logo_caches()
    return {"ok": True, **res}


@router.get("/logo/{symbol}")
def get_company_logo(
    symbol: str,
    request: Request,
    domain: str = Query(default=""),
    name: str = Query(default=""),
    v: str = Query(default=""),
):
    import hashlib

    resolved = fetch_verified_company_logo(symbol, domain, name)
    if not resolved:
        return Response(
            status_code=404,
            headers={"Cache-Control": "public, max-age=120"},
        )
    img_bytes, media_type = resolved
    etag = f'"{hashlib.sha256(img_bytes).hexdigest()[:16]}"'
    headers = {
        "ETag": etag,
        "Cache-Control": "public, max-age=3600, must-revalidate",
    }
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)
    return Response(
        content=img_bytes,
        media_type=media_type,
        headers=headers,
    )


@router.get("/reports/{symbol}/pdf")
def download_research_pdf(symbol: str, lang: LanguageCode = Query(default="en")):
    analysis = _resolve_analysis(symbol)
    if not analysis:
        raise HTTPException(status_code=404, detail="Stock not found.")
    pdf_bytes = generate_research_pdf(analysis, language=lang)
    filename = f"{symbol.upper()}_Research_Report_{lang.upper()}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/documents/upload")
async def upload_and_analyze_pdf(
    file: UploadFile = File(...),
    symbol: str = Form(default=""),
    doc_type: str = Form(default="Annual Report"),
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF documents are supported.")
    raw_bytes = await file.read()
    if len(raw_bytes) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="PDF exceeds 15 MB upload limit.")

    extracted = extract_pdf_intelligence(
        pdf_bytes=raw_bytes,
        filename=file.filename,
        doc_type=doc_type,
        symbol=symbol.upper() if symbol else None,
    )
    pages_payload = extracted.pop("pages", [])
    doc = UploadedDocument(
        user_id=current_user.id if current_user else None,
        symbol=symbol.upper() if symbol else None,
        doc_type=doc_type,
        filename=file.filename,
        page_count=extracted["page_count"],
        extracted_summary_json=json.dumps(extracted),
        raw_pages_json=json.dumps(pages_payload),
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)
    return {"id": doc.id, **extracted}


@router.get("/documents")
def list_uploaded_documents(
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    q = db.query(UploadedDocument)
    if current_user:
        q = q.filter((UploadedDocument.user_id == current_user.id) | (UploadedDocument.user_id.is_(None)))
    else:
        q = q.filter(UploadedDocument.user_id.is_(None))
    rows = q.order_by(UploadedDocument.created_at.desc()).limit(25).all()
    return [
        {"id": r.id, **json.loads(r.extracted_summary_json), "created_at": r.created_at}
        for r in rows
    ]


@router.get("/documents/compare")
def compare_uploaded_docs(doc_a_id: int, doc_b_id: int, db: Session = Depends(get_db)):
    da = db.query(UploadedDocument).filter(UploadedDocument.id == doc_a_id).first()
    db_row = db.query(UploadedDocument).filter(UploadedDocument.id == doc_b_id).first()
    if not da or not db_row:
        raise HTTPException(status_code=404, detail="One or both documents not found.")
    return compare_extracted_documents(
        json.loads(da.extracted_summary_json),
        json.loads(db_row.extracted_summary_json),
    )
