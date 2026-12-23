from __future__ import annotations

import logging
import re
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from app.models.ipo_models import (
    DataIngestionLog,
    IPODate,
    IPOIssueDetails,
    IPOListingResult,
    IPOMaster,
    IPOPriceBand,
    IPOSubscription,
)

logger = logging.getLogger("ai_stock_intelligence.nse_ipo_sync")

_HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept": "application/json,text/plain,*/*",
    "Accept-Language": "en-US,en;q=0.9",
    "Referer": "https://www.nseindia.com/market-data/all-upcoming-issues-ipo",
}

_LAST_SYNC_MONO = 0.0
_SYNC_COOLDOWN_SEC = 120.0
_SLUG_RE = re.compile(r"[^a-z0-9]+")
_PRICE_RE = re.compile(r"(\d+(?:\.\d+)?)")


def _slugify(text: str) -> str:
    return _SLUG_RE.sub("-", (text or "").strip().lower()).strip("-") or "ipo"


def _parse_nse_date(raw: Optional[str]) -> Optional[str]:
    if not raw or str(raw).strip() in ("", "-", "N/A", "null"):
        return None
    s = str(raw).strip().split(" ")[0]
    for fmt in ("%d-%b-%Y", "%d-%B-%Y", "%Y-%m-%d", "%d/%m/%Y"):
        try:
            return datetime.strptime(s.title(), fmt).strftime("%Y-%m-%d")
        except Exception:
            continue
    return None


def _derive_fy(iso_date: Optional[str]) -> Optional[str]:
    if not iso_date or len(iso_date) < 7:
        return None
    try:
        y = int(iso_date[:4])
        m = int(iso_date[5:7])
        fy_end = y + 1 if m >= 4 else y
        return f"FY{str(fy_end)[-2:]}"
    except Exception:
        return None


def _parse_price_band(raw: Optional[str]) -> Tuple[Optional[float], Optional[float]]:
    if not raw or str(raw).strip() in ("", "-", "N/A"):
        return None, None
    nums = [float(x) for x in _PRICE_RE.findall(str(raw).replace(",", ""))]
    if not nums:
        return None, None
    if len(nums) == 1:
        return nums[0], nums[0]
    return min(nums[0], nums[1]), max(nums[0], nums[1])


def _safe_float(raw: Any) -> Optional[float]:
    if raw is None:
        return None
    s = str(raw).replace(",", "").strip()
    if s in ("", "-", "N/A", "null", "None"):
        return None
    try:
        val = float(s)
        return val if val >= 0 else None
    except Exception:
        return None


def _detect_ipo_type(seg: Optional[str], series: Optional[str], sec_type: Optional[str] = None) -> str:
    combined = f"{seg or ''} {series or ''} {sec_type or ''}".upper()
    if "SME" in combined or "EMERGE" in combined:
        return "SME"
    return "Mainboard"


def _upsert_nse_ipo(
    db: Session,
    *,
    company_name: str,
    symbol: Optional[str],
    status: str,
    ipo_type: str,
    open_date: Optional[str],
    close_date: Optional[str],
    listing_date: Optional[str],
    price_low: Optional[float],
    price_high: Optional[float],
    final_issue_price: Optional[float],
    shares_offered: Optional[float],
    source_url: str,
    sub_breakdown: Optional[Dict[str, Optional[float]]] = None,
) -> IPOMaster:
    slug = _slugify(symbol or company_name)
    ipo = db.query(IPOMaster).filter(IPOMaster.slug == slug).first()
    if not ipo and symbol:
        ipo = db.query(IPOMaster).filter(IPOMaster.symbol == symbol.upper()).first()
    if not ipo:
        ipo = IPOMaster(slug=slug, company_name=company_name.strip())
        db.add(ipo)
        db.flush()

    ipo.company_name = company_name.strip()
    if symbol:
        ipo.symbol = symbol.strip().upper()
    ipo.ipo_type = ipo_type
    ipo.exchange = "NSE"
    ipo.status = status
    ipo.source_url = source_url
    ipo.verification_status = "verified"

    if not ipo.dates:
        ipo.dates = IPODate(ipo_id=ipo.id)
    if open_date:
        ipo.dates.open_date = open_date
    if close_date:
        ipo.dates.close_date = close_date
    if listing_date:
        ipo.dates.listing_date = listing_date
    fy = _derive_fy(listing_date or open_date or close_date)
    if fy:
        ipo.dates.financial_year = fy

    if not ipo.price_band:
        ipo.price_band = IPOPriceBand(ipo_id=ipo.id)
    if price_low is not None:
        ipo.price_band.price_low = price_low
    if price_high is not None:
        ipo.price_band.price_high = price_high
    if final_issue_price is not None:
        ipo.price_band.final_issue_price = final_issue_price

    if not ipo.issue_details:
        ipo.issue_details = IPOIssueDetails(ipo_id=ipo.id)
    if shares_offered is not None and shares_offered > 0:
        ipo.issue_details.total_shares = shares_offered
        ref_price = final_issue_price or price_high or price_low
        if ref_price and ref_price > 0:
            ipo.issue_details.issue_size_cr = round((shares_offered * ref_price) / 1e7, 2)

    if final_issue_price is not None and listing_date and status == "listed":
        if not ipo.listing_result:
            ipo.listing_result = IPOListingResult(ipo_id=ipo.id)
        ipo.listing_result.issue_price = final_issue_price
        ipo.listing_result.listing_date = listing_date
        ipo.listing_result.exchange_source = "NSE India Official"

    if sub_breakdown and any(v is not None for v in sub_breakdown.values()):
        now = datetime.now(timezone.utc)
        db.add(
            IPOSubscription(
                ipo_id=ipo.id,
                recorded_at=now,
                day_label=now.strftime("%d %b"),
                retail_x=sub_breakdown.get("retail_x"),
                nii_x=sub_breakdown.get("nii_x"),
                qib_x=sub_breakdown.get("qib_x"),
                employee_x=sub_breakdown.get("employee_x"),
                shareholder_x=sub_breakdown.get("shareholder_x"),
                total_x=sub_breakdown.get("total_x"),
                source="NSE India Official",
                source_url=source_url,
            )
        )

    return ipo


def _fetch_nse_bid_breakdown(client: httpx.Client, symbol: str) -> Dict[str, Optional[float]]:
    out: Dict[str, Optional[float]] = {
        "retail_x": None,
        "nii_x": None,
        "qib_x": None,
        "employee_x": None,
        "shareholder_x": None,
        "total_x": None,
    }
    try:
        r = client.get(f"https://www.nseindia.com/api/ipo-detail?symbol={symbol}", timeout=8.0)
        if r.status_code != 200:
            return out
        details = r.json().get("bidDetails") or []
        for row in details:
            cat = str(row.get("category") or "").lower()
            sr = str(row.get("srNo") or "").strip()
            val = _safe_float(row.get("noOfTime"))
            if val is None:
                continue
            val = round(val, 2)
            if sr == "1" or ("qualified institutional" in cat and "(" not in sr):
                out["qib_x"] = val
            elif sr == "2" or (cat.startswith("non institutional") and "(" not in sr):
                out["nii_x"] = val
            elif sr == "3" or "retail individual" in cat:
                out["retail_x"] = val
            elif "employee" in cat and "(" not in sr:
                out["employee_x"] = val
            elif "shareholder" in cat and "(" not in sr:
                out["shareholder_x"] = val
            elif cat == "total":
                out["total_x"] = val
    except Exception:
        pass
    return out


def sync_live_nse_ipos(db: Session, *, force: bool = False) -> Dict[str, Any]:
    """
    Fetches real live open, upcoming, and recent past/listed IPO disclosures directly
    from NSE India's public market-data APIs. Never fabricates missing fields.
    """
    global _LAST_SYNC_MONO
    now_mono = time.monotonic()
    if not force and _LAST_SYNC_MONO > 0 and (now_mono - _LAST_SYNC_MONO) < _SYNC_COOLDOWN_SEC:
        return {"status": "skipped_cooldown", "processed": 0}

    processed = 0
    errors: List[str] = []
    source_page = "https://www.nseindia.com/market-data/all-upcoming-issues-ipo"
    today_iso = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    try:
        with httpx.Client(headers=_HEADERS, timeout=10.0, follow_redirects=True) as client:
            client.get(source_page)

            # 1. Currently Open IPOs
            r_cur = client.get("https://www.nseindia.com/api/ipo-current-issue")
            if r_cur.status_code == 200:
                rows = r_cur.json() if isinstance(r_cur.json(), list) else []
                for row in rows:
                    name = (row.get("companyName") or "").strip()
                    sym = (row.get("symbol") or "").strip().upper() or None
                    if not name:
                        continue
                    p_low, p_high = _parse_price_band(row.get("issuePrice"))
                    sub = _fetch_nse_bid_breakdown(client, sym) if sym else {}
                    tot = _safe_float(row.get("noOfTime"))
                    if tot is not None and sub.get("total_x") is None:
                        sub["total_x"] = round(tot, 2)
                    _upsert_nse_ipo(
                        db,
                        company_name=name,
                        symbol=sym,
                        status="open",
                        ipo_type=_detect_ipo_type(row.get("segment"), row.get("series")),
                        open_date=_parse_nse_date(row.get("issueStartDate")),
                        close_date=_parse_nse_date(row.get("issueEndDate")),
                        listing_date=None,
                        price_low=p_low,
                        price_high=p_high,
                        final_issue_price=None,
                        shares_offered=_safe_float(row.get("issueSize") or row.get("noOfSharesOffered")),
                        source_url=source_page,
                        sub_breakdown=sub,
                    )
                    processed += 1
            else:
                errors.append(f"current-issue HTTP {r_cur.status_code}")

            # 2. Upcoming IPOs
            r_up = client.get("https://www.nseindia.com/api/all-upcoming-issues?category=ipo")
            if r_up.status_code == 200:
                rows = r_up.json() if isinstance(r_up.json(), list) else []
                for row in rows:
                    name = (row.get("companyName") or "").strip()
                    sym = (row.get("symbol") or "").strip().upper() or None
                    if not name:
                        continue
                    p_low, p_high = _parse_price_band(row.get("issuePrice"))
                    _upsert_nse_ipo(
                        db,
                        company_name=name,
                        symbol=sym,
                        status="upcoming",
                        ipo_type=_detect_ipo_type(row.get("segment"), row.get("series")),
                        open_date=_parse_nse_date(row.get("issueStartDate")),
                        close_date=_parse_nse_date(row.get("issueEndDate")),
                        listing_date=None,
                        price_low=p_low,
                        price_high=p_high,
                        final_issue_price=None,
                        shares_offered=_safe_float(row.get("issueSize")),
                        source_url=source_page,
                    )
                    processed += 1
            else:
                errors.append(f"upcoming-issues HTTP {r_up.status_code}")

            # 3. Recent Past / Closed / Listed IPOs (top 60 newest)
            r_past = client.get("https://www.nseindia.com/api/public-past-issues")
            if r_past.status_code == 200:
                rows = r_past.json() if isinstance(r_past.json(), list) else []
                for row in rows[:60]:
                    name = (row.get("company") or "").strip()
                    sym = (row.get("symbol") or "").strip().upper() or None
                    if not name:
                        continue
                    p_low, p_high = _parse_price_band(row.get("priceRange"))
                    final_p = _safe_float(row.get("issuePrice"))
                    list_dt = _parse_nse_date(row.get("listingDate"))
                    close_dt = _parse_nse_date(row.get("ipoEndDate"))
                    status = "listed" if (list_dt and list_dt <= today_iso) else "closed"
                    _upsert_nse_ipo(
                        db,
                        company_name=name,
                        symbol=sym,
                        status=status,
                        ipo_type=_detect_ipo_type(None, row.get("securityType"), row.get("securityType")),
                        open_date=_parse_nse_date(row.get("ipoStartDate")),
                        close_date=close_dt,
                        listing_date=list_dt,
                        price_low=p_low,
                        price_high=p_high,
                        final_issue_price=final_p,
                        shares_offered=None,
                        source_url=source_page,
                    )
                    processed += 1
            else:
                errors.append(f"public-past-issues HTTP {r_past.status_code}")

        status_str = "success" if processed > 0 and not errors else ("partial" if processed > 0 else "error")
        db.add(
            DataIngestionLog(
                source_name="NSE India Official",
                operation="live_sync",
                status=status_str,
                records_processed=processed,
                message="; ".join(errors) if errors else f"Synced {processed} live NSE IPO records.",
            )
        )
        db.commit()
        _LAST_SYNC_MONO = now_mono
        return {"status": status_str, "processed": processed, "errors": errors}
    except Exception as exc:
        logger.warning("NSE live IPO sync failed: %s", exc)
        db.rollback()
        return {"status": "error", "processed": processed, "errors": [str(exc)]}
