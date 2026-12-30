import logging
import os
import re
import threading
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.api import auth, charts, ipo, portfolio, stocks, virtual_account
from app.core.config import get_settings
from app.core.database import SessionLocal, init_db
from app.core.rate_limit import RateLimitMiddleware
from app.core.security import hash_password
from app.models.db_models import AlertEvent, PortfolioHolding, User, WatchlistItem
from app.models import virtual_account_models  # noqa: F401

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("ai_stock_intelligence")


def _seed_demo_account():
    db = SessionLocal()
    try:
        if db.query(User).count() > 0:
            return
        demo_user = User(
            email="demo@aistockintelligence.in",
            full_name="Demo Investor",
            password_hash=hash_password("DemoPass@123"),
            role="analyst",
            preferred_language="en",
            preferred_theme="dark",
        )
        db.add(demo_user)
        db.commit()
        db.refresh(demo_user)

        starter_holdings = [
            PortfolioHolding(user_id=demo_user.id, symbol="TCS", exchange="NSE", company_name="Tata Consultancy Services Limited", quantity=15, avg_buy_price=3420.0, buy_date="2024-06-15"),
            PortfolioHolding(user_id=demo_user.id, symbol="HDFCBANK", exchange="NSE", company_name="HDFC Bank Limited", quantity=35, avg_buy_price=1610.0, buy_date="2024-07-10"),
            PortfolioHolding(user_id=demo_user.id, symbol="ITC", exchange="NSE", company_name="ITC Limited", quantity=120, avg_buy_price=432.0, buy_date="2024-09-01"),
            PortfolioHolding(user_id=demo_user.id, symbol="SUNPHARMA", exchange="NSE", company_name="Sun Pharmaceutical Industries Limited", quantity=25, avg_buy_price=1540.0, buy_date="2024-08-20"),
        ]
        starter_watchlist = [
            WatchlistItem(user_id=demo_user.id, symbol="INFY", exchange="NSE", target_price_below=1600.0, target_pe_below=25.0, min_fundamental_score=70.0),
            WatchlistItem(user_id=demo_user.id, symbol="ICICIBANK", exchange="NSE", target_price_below=1280.0, min_fundamental_score=72.0),
            WatchlistItem(user_id=demo_user.id, symbol="RELIANCE", exchange="NSE", target_pe_below=26.0, max_debt_to_equity=0.6),
            WatchlistItem(user_id=demo_user.id, symbol="IDEA", exchange="NSE", min_fundamental_score=60.0, max_debt_to_equity=1.0),
        ]
        starter_alerts = [
            AlertEvent(
                user_id=demo_user.id,
                symbol="INFY",
                alert_type="VALUATION_THRESHOLD",
                severity="Low",
                title_en="Infosys entered target price watch zone",
                title_hi="Infosys aapke target price zone mein aa gaya hai",
                detail_en="Reference price Rs 1,570.65 is below your watchlist alert threshold of Rs 1,600.",
                detail_hi="Reference price Rs 1,570.65 aapke Rs 1,600 threshold ke neeche hai.",
            ),
            AlertEvent(
                user_id=demo_user.id,
                symbol="IDEA",
                alert_type="RED_FLAG_ALERT",
                severity="High",
                title_en="High-Risk Financial Red Flags Active on IDEA",
                title_hi="IDEA par High-Risk Financial Red Flags Active Hain",
                detail_en="Negative equity, high borrowings, and going-concern audit emphasis flagged in FY25 review.",
                detail_hi="Negative equity, bhaari karz aur auditor going-concern note FY25 mein flag hua hai.",
            ),
        ]
        db.add_all(starter_holdings + starter_watchlist + starter_alerts)
        db.commit()
        logger.info("Initialized default demo account (demo@aistockintelligence.in).")
    finally:
        db.close()


def _sync_ipos_with_ipoji_safety():
    from concurrent.futures import ThreadPoolExecutor
    from datetime import datetime, timezone
    from app.models.ipo_models import IPOMaster, IPOProfileSnapshot
    from app.services.ipoji_profile import fetch_ipoji_full_profile
    from app.services.nse_ipo_sync import (
        _sync_from_ipoji_fallback,
        deduplicate_ipo_records,
        enrich_ipo_details_from_ipoji,
        sync_live_nse_ipos,
    )

    db = SessionLocal()
    try:
        sync_live_nse_ipos(db, force=False)
        listed_cnt = db.query(IPOMaster).filter(IPOMaster.status == "listed").count()
        if listed_cnt < 5:
            today_iso = datetime.now(timezone.utc).date().isoformat()
            _sync_from_ipoji_fallback(db, today_iso)
            deduplicate_ipo_records(db)

        # Pre-warm full inner company data (Details, Lot Size, Reservation, Valuations, Financials,
        # Subscription, Risks, About, Promoters, Peers) into PostgreSQL + Redis so opening ANY IPO is instant!
        existing_snaps = {s.slug for s in db.query(IPOProfileSnapshot.slug).all()}
        priority_slugs = [
            row.slug
            for row in db.query(IPOMaster)
            .filter(IPOMaster.status.in_(("open", "closed", "upcoming", "listed")))
            .all()
            if row.slug not in existing_snaps
        ][:20]
    except Exception:
        priority_slugs = []
        try:
            db.rollback()
        except Exception:
            pass
    finally:
        db.close()

    if priority_slugs:
        def _prewarm_one(s_slug: str) -> None:
            s_db = SessionLocal()
            try:
                obj = s_db.query(IPOMaster).filter(IPOMaster.slug == s_slug).first()
                if obj:
                    enrich_ipo_details_from_ipoji(s_db, obj)
                    fetch_ipoji_full_profile(obj)
            except Exception:
                try:
                    s_db.rollback()
                except Exception:
                    pass
            finally:
                s_db.close()

        try:
            with ThreadPoolExecutor(max_workers=4) as pool:
                list(pool.map(_prewarm_one, priority_slugs))
        except Exception:
            pass


def _warm_caches():
    import time

    try:
        from app.api.stocks import dashboard_overview
        from app.providers.news_provider import fetch_live_news

        _sync_ipos_with_ipoji_safety()
        dashboard_overview(try_live=True)
        fetch_live_news(limit=24)
    except Exception:
        pass

    # Periodic automatic background refresh every 20 min — user never needs to click Sync manually
    while True:
        time.sleep(1200)
        try:
            _sync_ipos_with_ipoji_safety()
        except Exception:
            pass


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    _seed_demo_account()
    if "PYTEST_CURRENT_TEST" not in os.environ:
        threading.Thread(target=_warm_caches, daemon=True).start()
    yield


settings = get_settings()
app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="AI-Powered Stock Research, Fundamental Analysis & Investment Intelligence Platform",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(RateLimitMiddleware)


@app.middleware("http")
async def collapse_duplicate_slashes(request: Request, call_next):
    raw_path = request.scope.get("path", "")
    if "//" in raw_path:
        request.scope["path"] = re.sub(r"/+", "/", raw_path)
    return await call_next(request)


app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$|^https://[a-zA-Z0-9-]+\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(stocks.router)
app.include_router(portfolio.router)
app.include_router(charts.router)
app.include_router(ipo.router)
app.include_router(virtual_account.router)


@app.get("/")
@app.get("/health")
def root_status():
    from app.core.cache import cache as _cache

    db_kind = "postgresql" if not settings.DATABASE_URL.startswith("sqlite") else "sqlite"
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "database_backend": db_kind,
        "cache_backend": _cache.backend_name,
        "health": "/api/health",
        "docs": "/docs",
        "message": "StockIntel AI Backend API is live. Connect your Vercel frontend via NEXT_PUBLIC_API_URL.",
    }
