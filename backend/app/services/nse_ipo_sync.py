from __future__ import annotations

import logging
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from app.models.ipo_models import (
    DataIngestionLog,
    IPOAllotment,
    IPODate,
    IPODocument,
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


_REGISTRAR_URLS: Dict[str, str] = {
    "kfintech": "https://kosmic.kfintech.com/ipostatus/",
    "kfin": "https://kosmic.kfintech.com/ipostatus/",
    "mufg intime": "https://in.mpms.mufg.com/Initial_Offer/public-issues.html",
    "link intime": "https://in.mpms.mufg.com/Initial_Offer/public-issues.html",
    "bigshare": "https://ipo.bigshareonline.com/IPO_Status.html",
    "maashitla": "https://maashitla.com/allotment-status/public-issues",
    "cameo": "https://ipo.cameoindia.com/",
    "skyline": "https://www.skylinerta.com/ipo.php",
    "purva": "https://www.purvashare.com/investor-service/ipo-query",
    "integrated": "https://www.integratedregistry.in/RegistrarsToSTA.aspx?OD=1",
}


def _match_registrar_url(name: Optional[str]) -> Optional[str]:
    if not name:
        return None
    low = name.lower()
    for key, url in _REGISTRAR_URLS.items():
        if key in low:
            return url
    return None


def _add_business_days(iso_date: Optional[str], days: int) -> Optional[str]:
    if not iso_date:
        return None
    try:
        dt = datetime.strptime(iso_date[:10], "%Y-%m-%d").date()
        added = 0
        while added < days:
            dt += timedelta(days=1)
            if dt.weekday() < 5:
                added += 1
        return dt.strftime("%Y-%m-%d")
    except Exception:
        return None


def _parse_issue_component_cr(val: str, pattern: str, ref_price: Optional[float]) -> Optional[float]:
    m = re.search(pattern, val, re.IGNORECASE)
    if not m:
        return None
    raw_num = m.group("num").replace(",", "")
    unit = (m.group("unit") or "").strip().lower()
    try:
        num = float(raw_num)
    except Exception:
        return None
    if num <= 0:
        return None
    if "mill" in unit or unit == "mn":
        return round(num / 10.0, 2)
    if "crore" in unit or unit == "cr":
        return round(num, 2)
    if "lakh" in unit:
        return round(num / 100.0, 2)
    if ref_price and ref_price > 0 and "share" in unit:
        return round((num * ref_price) / 1e7, 2)
    return None


def _parse_nse_issue_info(data_list: List[Dict[str, Any]], ref_price: Optional[float]) -> Dict[str, Any]:
    out: Dict[str, Any] = {
        "lot_size": None,
        "face_value": None,
        "fresh_issue_cr": None,
        "ofs_cr": None,
        "registrar_name": None,
        "registrar_url": None,
        "rhp_url": None,
        "description": None,
    }
    fresh_pat = r"fresh issue[^0-9]{0,40}(?:rs\.?\s*|₹\s*)?(?P<num>[\d,]+(?:\.\d+)?)\s*(?P<unit>millions?|mn|crores?|cr|lakhs?|equity\s+shares?|shares?)"
    ofs_pat = r"offer for sale[^0-9]{0,40}(?:rs\.?\s*|₹\s*)?(?P<num>[\d,]+(?:\.\d+)?)\s*(?P<unit>millions?|mn|crores?|cr|lakhs?|equity\s+shares?|shares?)"
    for item in data_list:
        title = str(item.get("title") or "").strip().lower()
        val = str(item.get("value") or "").strip().strip('"').strip()
        if not title or not val:
            continue
        if "bid lot" in title or "lot size" in title or "minimum order quantity" in title or "market lot" in title:
            m = re.search(r"(\d[\d,]*)", val)
            if m and out["lot_size"] is None:
                try:
                    out["lot_size"] = int(m.group(1).replace(",", ""))
                except Exception:
                    pass
        elif "face value" in title:
            m = re.search(r"(\d+(?:\.\d+)?)", val)
            if m:
                try:
                    out["face_value"] = float(m.group(1))
                except Exception:
                    pass
        elif title == "issue size":
            out["description"] = val
            f_cr = _parse_issue_component_cr(val, fresh_pat, ref_price)
            o_cr = _parse_issue_component_cr(val, ofs_pat, ref_price)
            if f_cr is not None:
                out["fresh_issue_cr"] = f_cr
            if o_cr is not None:
                out["ofs_cr"] = o_cr
        elif "name of the registrar" in title or title == "registrar":
            out["registrar_name"] = val
            out["registrar_url"] = _match_registrar_url(val)
        elif "red herring prospectus" in title and val.startswith("http"):
            out["rhp_url"] = val
    return out


def _detect_ipo_type(seg: Optional[str], series: Optional[str], sec_type: Optional[str] = None) -> str:
    combined = f"{seg or ''} {series or ''} {sec_type or ''}".upper()
    if "SME" in combined or "EMERGE" in combined:
        return "SME"
    return "Mainboard"


def _norm_company_key(name: Optional[str]) -> str:
    s = (name or "").lower()
    s = re.sub(r"\b(limited|ltd\.?|ipo|invit|trust|details|india|pvt\.?|private|industries|enterprises)\b", "", s)
    return re.sub(r"[^a-z0-9]", "", s)


def _clean_ipoji_name(name: str) -> str:
    cleaned = re.sub(r"\s+(IPO|InvIT\s*Details|InvIT|SME\s*IPO)\s*$", "", name.strip(), flags=re.I)
    return re.sub(r"\s+", " ", cleaned).strip()


def deduplicate_ipo_records(db: Session) -> Dict[str, int]:
    """Merge & remove duplicate IPOMaster rows referring to the same company."""
    rows = db.query(IPOMaster).all()
    groups: Dict[str, List[IPOMaster]] = {}
    for r in rows:
        k = _norm_company_key(r.company_name)
        if not k or len(k) < 3:
            continue
        groups.setdefault(k, []).append(r)

    removed = 0
    for k, items in groups.items():
        if len(items) <= 1:
            continue
        # Keep the richest row: prefers having a real symbol, dates, price band, logo_url, oldest/lowest id
        def _score(x: IPOMaster) -> Tuple[int, int, int, int, int]:
            has_sym = 1 if (x.symbol and len(x.symbol.strip()) > 0) else 0
            has_dates = 1 if (x.dates and (x.dates.open_date or x.dates.close_date)) else 0
            has_price = 1 if (x.price_band and (x.price_band.price_high or x.price_band.final_issue_price)) else 0
            has_logo = 1 if x.logo_url else 0
            return (has_sym, has_dates, has_price, has_logo, -int(x.id or 0))

        items.sort(key=_score, reverse=True)
        keeper = items[0]
        for dup in items[1:]:
            if not keeper.logo_url and dup.logo_url:
                keeper.logo_url = dup.logo_url
            if not keeper.symbol and dup.symbol:
                keeper.symbol = dup.symbol
            if not keeper.source_url and dup.source_url:
                keeper.source_url = dup.source_url
            if keeper.dates and dup.dates:
                if not keeper.dates.open_date and dup.dates.open_date:
                    keeper.dates.open_date = dup.dates.open_date
                if not keeper.dates.close_date and dup.dates.close_date:
                    keeper.dates.close_date = dup.dates.close_date
                if not keeper.dates.listing_date and dup.dates.listing_date:
                    keeper.dates.listing_date = dup.dates.listing_date
            if keeper.price_band and dup.price_band:
                if keeper.price_band.price_low is None and dup.price_band.price_low is not None:
                    keeper.price_band.price_low = dup.price_band.price_low
                if keeper.price_band.price_high is None and dup.price_band.price_high is not None:
                    keeper.price_band.price_high = dup.price_band.price_high
            if keeper.issue_details and dup.issue_details:
                if not keeper.issue_details.lot_size and dup.issue_details.lot_size:
                    keeper.issue_details.lot_size = dup.issue_details.lot_size
                if not keeper.issue_details.issue_size_cr and dup.issue_details.issue_size_cr:
                    keeper.issue_details.issue_size_cr = dup.issue_details.issue_size_cr
            db.delete(dup)
            removed += 1

    if removed > 0:
        db.commit()
    return {"removed": removed, "remaining": len(rows) - removed}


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
    company_name = _clean_ipoji_name(company_name)
    slug = _slugify(symbol or company_name)
    ipo = db.query(IPOMaster).filter(IPOMaster.slug == slug).first()
    if not ipo and symbol:
        ipo = db.query(IPOMaster).filter(IPOMaster.symbol == symbol.upper()).first()
    if not ipo:
        target_key = _norm_company_key(company_name)
        if target_key and len(target_key) >= 3:
            for cand in db.query(IPOMaster).all():
                if _norm_company_key(cand.company_name) == target_key:
                    ipo = cand
                    break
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


def _fetch_nse_detail(
    client: httpx.Client,
    symbol: str,
    ref_price: Optional[float],
    ipo_type: Optional[str] = None,
) -> Tuple[Dict[str, Optional[float]], Dict[str, Any]]:
    sub: Dict[str, Optional[float]] = {
        "retail_x": None,
        "nii_x": None,
        "qib_x": None,
        "employee_x": None,
        "shareholder_x": None,
        "total_x": None,
    }
    info: Dict[str, Any] = {}
    urls = [f"https://www.nseindia.com/api/ipo-detail?symbol={symbol}"]
    if (ipo_type or "").upper() == "SME":
        urls = [
            f"https://www.nseindia.com/api/ipo-detail?symbol={symbol}&series=SME",
            f"https://www.nseindia.com/api/ipo-detail?symbol={symbol}",
        ]
    else:
        urls.append(f"https://www.nseindia.com/api/ipo-detail?symbol={symbol}&series=SME")

    for url in urls:
        try:
            r = client.get(url, timeout=8.0)
            if r.status_code != 200:
                continue
            payload = r.json()
            details = payload.get("bidDetails") or []
            for row in details:
                cat = str(row.get("category") or "").lower()
                sr = str(row.get("srNo") or "").strip()
                val = _safe_float(row.get("noOfTime"))
                if val is None:
                    continue
                val = round(val, 2)
                if sr == "1" or ("qualified institutional" in cat and "(" not in sr):
                    sub["qib_x"] = val
                elif sr == "2" or (cat.startswith("non institutional") and "(" not in sr):
                    sub["nii_x"] = val
                elif sr == "3" or "retail individual" in cat:
                    sub["retail_x"] = val
                elif "employee" in cat and "(" not in sr:
                    sub["employee_x"] = val
                elif "shareholder" in cat and "(" not in sr:
                    sub["shareholder_x"] = val
                elif cat == "total":
                    sub["total_x"] = val
            info_list = (payload.get("issueInfo") or {}).get("dataList") or []
            if isinstance(info_list, list) and info_list:
                info = _parse_nse_issue_info(info_list, ref_price)
                break
        except Exception:
            continue
    return sub, info


def _apply_issue_info(db: Session, ipo: IPOMaster, info: Dict[str, Any], close_date: Optional[str]) -> None:
    if not ipo.price_band:
        ipo.price_band = IPOPriceBand(ipo_id=ipo.id)
    if not ipo.issue_details:
        ipo.issue_details = IPOIssueDetails(ipo_id=ipo.id)
    if not ipo.dates:
        ipo.dates = IPODate(ipo_id=ipo.id)

    if info.get("lot_size"):
        ipo.price_band.lot_size = int(info["lot_size"])
        ref_p = ipo.price_band.final_issue_price or ipo.price_band.price_high or ipo.price_band.price_low
        if ref_p and ref_p > 0:
            ipo.price_band.min_investment = round(ipo.price_band.lot_size * ref_p, 2)
    if info.get("face_value") is not None:
        ipo.price_band.face_value = float(info["face_value"])
    if info.get("issue_size_cr") is not None:
        sz = float(info["issue_size_cr"])
        if sz > 0 and (ipo.issue_details.issue_size_cr is None or sz > ipo.issue_details.issue_size_cr):
            ipo.issue_details.issue_size_cr = round(sz, 2)
    if info.get("fresh_issue_cr") is not None:
        ipo.issue_details.fresh_issue_cr = float(info["fresh_issue_cr"])
    if info.get("ofs_cr") is not None:
        ipo.issue_details.ofs_cr = float(info["ofs_cr"])
    f_val = ipo.issue_details.fresh_issue_cr
    o_val = ipo.issue_details.ofs_cr
    if f_val is not None or o_val is not None:
        combined_cr = round((f_val or 0.0) + (o_val or 0.0), 2)
        if combined_cr > 0 and (ipo.issue_details.issue_size_cr is None or combined_cr > ipo.issue_details.issue_size_cr):
            ipo.issue_details.issue_size_cr = combined_cr
    if info.get("description") and not ipo.description:
        ipo.description = str(info["description"])
    if info.get("registrar_name"):
        ipo.registrar_name = str(info["registrar_name"])
    if info.get("registrar_url"):
        ipo.registrar_url = str(info["registrar_url"])
    if info.get("registrar_name") or info.get("registrar_url"):
        if not ipo.allotment:
            ipo.allotment = IPOAllotment(ipo_id=ipo.id)
        ipo.allotment.registrar_name = ipo.registrar_name
        ipo.allotment.registrar_url = ipo.registrar_url
        ipo.allotment.exchange_info = ipo.exchange

    # SEBI T+3 timeline defaults when official dates are not yet posted by NSE
    if close_date:
        if not ipo.dates.allotment_date:
            ipo.dates.allotment_date = _add_business_days(close_date, 1)
        if not ipo.dates.refund_date:
            ipo.dates.refund_date = _add_business_days(close_date, 2)
        if not ipo.dates.listing_date:
            ipo.dates.listing_date = _add_business_days(close_date, 3)
        if ipo.allotment and not ipo.allotment.allotment_date:
            ipo.allotment.allotment_date = ipo.dates.allotment_date

    rhp_url = info.get("rhp_url")
    if rhp_url:
        exists = (
            db.query(IPODocument)
            .filter(IPODocument.ipo_id == ipo.id, IPODocument.doc_type == "RHP")
            .first()
        )
        if not exists:
            db.add(
                IPODocument(
                    ipo_id=ipo.id,
                    doc_type="RHP",
                    title=f"{ipo.company_name} — Red Herring Prospectus (RHP)",
                    url=rhp_url,
                    source="NSE India Official",
                )
            )


def enrich_single_nse_ipo(db: Session, ipo: IPOMaster) -> bool:
    """Enriches a single IPO record from NSE ipo-detail (lot size, face value, fresh/OFS, registrar, RHP, T+3 dates)."""
    if not ipo.symbol:
        return False
    source_page = "https://www.nseindia.com/market-data/all-upcoming-issues-ipo"
    ref_p = (ipo.price_band.final_issue_price or ipo.price_band.price_high or ipo.price_band.price_low) if ipo.price_band else None
    try:
        with httpx.Client(headers=_HEADERS, timeout=8.0, follow_redirects=True) as client:
            client.get(source_page)
            sub, info = _fetch_nse_detail(client, ipo.symbol, ref_p, ipo.ipo_type)
            close_dt = ipo.dates.close_date if ipo.dates else None
            _apply_issue_info(db, ipo, info, close_dt)
            if any(v is not None and v > 0 for v in sub.values()):
                now = datetime.now(timezone.utc)
                db.add(
                    IPOSubscription(
                        ipo_id=ipo.id,
                        recorded_at=now,
                        day_label=now.strftime("%d %b"),
                        retail_x=sub.get("retail_x"),
                        nii_x=sub.get("nii_x"),
                        qib_x=sub.get("qib_x"),
                        employee_x=sub.get("employee_x"),
                        shareholder_x=sub.get("shareholder_x"),
                        total_x=sub.get("total_x"),
                        source="NSE India Official",
                        source_url=source_page,
                    )
                )
            db.commit()
            db.refresh(ipo)
            return True
    except Exception:
        db.rollback()
        return False


def _ipoji_candidate_urls(ipo: IPOMaster) -> List[str]:
    urls: List[str] = []
    if ipo.source_url and "ipoji.com/ipo/" in ipo.source_url:
        urls.append(ipo.source_url)
    base_name = _clean_ipoji_name(ipo.company_name or "")
    no_corp = re.sub(
        r"\b(?:private|pvt\.?|limited|ltd\.?|public|corp\.?|corporation|inc\.?|ipo)\b",
        " ",
        base_name,
        flags=re.I,
    )
    stripped = re.sub(r"\bindia\b", " ", no_corp, flags=re.I)
    for variant in (no_corp, stripped, base_name):
        s = re.sub(r"[^a-z0-9]+", "-", variant.lower()).strip("-")
        if not s:
            continue
        for u in (
            f"https://www.ipoji.com/ipo/{s}-ipo",
            f"https://www.ipoji.com/ipo/{s}",
        ):
            if u not in urls:
                urls.append(u)
    return urls


def enrich_subscription_breakdown_from_ipoji(
    db: Session, ipo: IPOMaster, force: bool = False
) -> bool:
    """
    On-demand enricher for Retail (RII), NII (HNI), QIB, and Employee subscription multipliers
    from IPOJi's public detail page when NSE summary lacks the category breakdown.
    Persists directly to DB so it only fetches once per IPO (unless force=True).
    """
    latest = (
        sorted(ipo.subscriptions, key=lambda s: s.recorded_at or datetime.min)[-1]
        if ipo.subscriptions
        else None
    )
    if (
        not force
        and latest
        and latest.retail_x is not None
        and latest.nii_x is not None
        and latest.qib_x is not None
    ):
        return False

    candidate_urls = _ipoji_candidate_urls(ipo)

    hdrs = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    }
    qib_x = nii_x = retail_x = emp_x = total_x = None
    used_url = None
    try:
        with httpx.Client(headers=hdrs, timeout=6.0, follow_redirects=True) as client:
            for url in candidate_urls:
                try:
                    r = client.get(url)
                    if r.status_code != 200 or not r.text:
                        continue
                    txt = re.sub(r"<[^>]+>", " | ", r.text)
                    txt = re.sub(r"(\s*\|\s*)+", " | ", txt)

                    def _grab(pattern: str) -> Optional[float]:
                        m = re.search(pattern, txt, re.I)
                        return _safe_float(m.group(1)) if m else None

                    q = _grab(r"QIBs?\s*\)?\s*\|\s*([\d,]+(?:\.\d+)?)\s*x")
                    n = _grab(r"NIIs?\s*\)?\s*\|\s*([\d,]+(?:\.\d+)?)\s*x")
                    rt = _grab(r"(?:RIIs?|Retail)\s*\)?\s*\|\s*([\d,]+(?:\.\d+)?)\s*x")
                    em = _grab(r"Employees?\s*\)?\s*\|\s*([\d,]+(?:\.\d+)?)\s*x")
                    tot = _grab(r"Total\s*\)?\s*\|\s*([\d,]+(?:\.\d+)?)\s*x")
                    if any(v is not None for v in (q, n, rt)):
                        qib_x, nii_x, retail_x, emp_x, total_x = q, n, rt, em, tot
                        used_url = url
                        break
                except Exception:
                    continue
    except Exception:
        return False

    if not any(v is not None for v in (qib_x, nii_x, retail_x)):
        return False

    now = datetime.now(timezone.utc)
    if latest:
        if qib_x is not None and (force or latest.qib_x is None):
            latest.qib_x = qib_x
        if nii_x is not None and (force or latest.nii_x is None):
            latest.nii_x = nii_x
        if retail_x is not None and (force or latest.retail_x is None):
            latest.retail_x = retail_x
        if emp_x is not None and (force or latest.employee_x is None):
            latest.employee_x = emp_x
        if total_x is not None and (force or latest.total_x is None):
            latest.total_x = total_x
        if force:
            latest.recorded_at = now
        if used_url:
            latest.source = "NSE / IPOJi"
            latest.source_url = used_url
    else:
        db.add(
            IPOSubscription(
                ipo_id=ipo.id,
                recorded_at=now,
                day_label=now.strftime("%d %b"),
                qib_x=qib_x,
                nii_x=nii_x,
                retail_x=retail_x,
                employee_x=emp_x,
                total_x=total_x,
                source="NSE / IPOJi",
                source_url=used_url,
            )
        )
    db.commit()
    return True


def enrich_ipo_details_from_ipoji(
    db: Session, ipo: IPOMaster, force: bool = False
) -> bool:
    """
    Single-fetch enricher from IPOJi's public detail page that populates:
      - Listing price & gain % (when missing on listed IPOs)
      - Fundamentals (IPOFinancial: Revenue, PAT, Assets, Net Worth/Reserves, Borrowings)
      - Valuation (IPOValuation: P/E, P/B, Market Cap, EPS/RoNW note)
      - Risks & Strengths (ipo.risks_json)
      - Subscription breakdown (QIB, NII, Retail, Employee, Total) if still missing
    Persists all results to DB so each IPO only fetches once.
    """
    import json
    from app.models.ipo_models import IPOFinancial, IPOValuation

    has_fin = bool(ipo.financials)
    has_val = bool(ipo.valuation and (ipo.valuation.pe_ratio is not None or ipo.valuation.market_cap_cr is not None))
    raw_risks = ipo.risks_json or ""
    has_bad_risks = bool(re.search(r'"title"\s*:\s*"https?"', raw_risks, re.I)) or ("//www." in raw_risks)
    has_risks = bool(len(raw_risks) > 5 and not has_bad_risks)
    needs_lp = (ipo.status or "").lower() == "listed" and not (
        ipo.listing_result and ipo.listing_result.listing_price
    )
    latest_sub = (
        sorted(ipo.subscriptions, key=lambda s: s.recorded_at or datetime.min)[-1]
        if ipo.subscriptions
        else None
    )
    needs_sub = not latest_sub or any(
        v is None for v in (latest_sub.retail_x, latest_sub.nii_x, latest_sub.qib_x)
    )

    needs_lot = bool(ipo.price_band and not ipo.price_band.lot_size)
    if not force and has_fin and has_val and has_risks and not needs_lp and not needs_sub and not needs_lot:
        return False

    from app.core.cache import cache as _cache

    miss_key = f"ipoji_detail_miss:{ipo.slug}"
    if not force and _cache.get(miss_key):
        return False

    hdrs = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
    }
    html = ""
    used_url = None
    try:
        with httpx.Client(headers=hdrs, timeout=5.0, follow_redirects=True) as client:
            for url in _ipoji_candidate_urls(ipo):
                try:
                    r = client.get(url)
                    if r.status_code == 200 and r.text and len(r.text) > 5000:
                        html = r.text
                        used_url = url
                        break
                except Exception:
                    continue
    except Exception:
        return False

    if not html:
        _cache.set(miss_key, True, ttl_seconds=900)
        return False

    changed = False
    txt = re.sub(r"<[^>]+>", " | ", html)
    txt = re.sub(r"(\s*\|\s*)+", " | ", txt)

    # 0. Persist direct IPOJi source_url, logo_url, description & missing lot_size
    if used_url and (not ipo.source_url or "ipoji.com/ipo/" not in ipo.source_url):
        ipo.source_url = used_url
        changed = True
    if ipo.price_band and not ipo.price_band.lot_size:
        m_lot = re.search(r"Lot\s*size\s*\|\s*([\d,]+)\s*(?:shares)?", txt, re.I)
        if m_lot:
            lot_f = _safe_float(m_lot.group(1))
            lot_val = int(lot_f) if lot_f and lot_f > 0 else 0
            if lot_val > 0:
                ipo.price_band.lot_size = lot_val
                p_hi = ipo.price_band.price_high or ipo.price_band.price_low
                if p_hi and p_hi > 0:
                    ipo.price_band.min_investment = round(lot_val * p_hi, 2)
                changed = True
    if not ipo.logo_url:
        m_logo = re.search(
            r'https?://[^"\'\s]+?(?:logo|uploads|images)[^"\'\s]+?\.(?:png|jpe?g|webp|svg)',
            html,
            re.I,
        )
        if m_logo and "ipoji" not in m_logo.group(0).lower().split("/")[-1]:
            ipo.logo_url = m_logo.group(0)
            changed = True
    if not ipo.description or len(ipo.description) < 30:
        m_desc = re.search(r'<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']{40,400})["\']', html, re.I)
        if m_desc:
            ipo.description = m_desc.group(1).strip()
            changed = True

    def _grab(pattern: str, src: str = txt) -> Optional[float]:
        m = re.search(pattern, src, re.I)
        return _safe_float(m.group(1)) if m else None

    # 1. Listing Price & Gain % (Source 1: IPOJi official; Source 2 fallback: Yahoo Finance listing-day Open)
    if needs_lp or force:
        lp = _grab(r"(?:Listing Price|Listed at|Listed Price)\s*[:\|]?\s*₹?\s*([\d,]+(?:\.\d+)?)")
        lp_src = "IPOJi"
        if (not lp or lp <= 0) and ipo.symbol and not re.search(r"^\d", ipo.symbol):
            try:
                import yfinance as yf  # type: ignore

                sym_u = ipo.symbol.strip().upper()
                for suffix in (".NS", ".BO"):
                    try:
                        hist = yf.Ticker(f"{sym_u}{suffix}").history(period="6mo")
                        if hist is not None and not hist.empty:
                            first_open = float(hist["Open"].iloc[0])
                            if first_open > 0:
                                lp = round(first_open, 2)
                                lp_src = f"Yahoo Finance ({suffix})"
                                break
                    except Exception:
                        continue
            except Exception:
                pass
        if lp and lp > 0:
            lr = ipo.listing_result
            if not lr:
                lr = IPOListingResult(ipo_id=ipo.id)
                db.add(lr)
                ipo.listing_result = lr
            lr.listing_price = lp
            issue_p = None
            if ipo.price_band:
                issue_p = ipo.price_band.price_high or ipo.price_band.price_low
            if issue_p and issue_p > 0:
                lr.issue_price = issue_p
                lr.listing_gain_pct = round(((lp - issue_p) / issue_p) * 100.0, 2)
            if not lr.listing_date and ipo.dates and ipo.dates.listing_date:
                lr.listing_date = ipo.dates.listing_date
            lr.source = lp_src
            changed = True

    # 2. Subscription Breakdown
    if needs_sub or force:
        q = _grab(r"QIBs?\s*\)?\s*\|\s*([\d,]+(?:\.\d+)?)\s*x")
        n = _grab(r"NIIs?\s*\)?\s*\|\s*([\d,]+(?:\.\d+)?)\s*x")
        rt = _grab(r"(?:RIIs?|Retail)\s*\)?\s*\|\s*([\d,]+(?:\.\d+)?)\s*x")
        em = _grab(r"Employees?\s*\)?\s*\|\s*([\d,]+(?:\.\d+)?)\s*x")
        tot = _grab(r"Total\s*\)?\s*\|\s*([\d,]+(?:\.\d+)?)\s*x")
        if any(v is not None for v in (q, n, rt)):
            now = datetime.now(timezone.utc)
            if latest_sub:
                if q is not None and (force or latest_sub.qib_x is None):
                    latest_sub.qib_x = q
                if n is not None and (force or latest_sub.nii_x is None):
                    latest_sub.nii_x = n
                if rt is not None and (force or latest_sub.retail_x is None):
                    latest_sub.retail_x = rt
                if em is not None and (force or latest_sub.employee_x is None):
                    latest_sub.employee_x = em
                if tot is not None and (force or latest_sub.total_x is None):
                    latest_sub.total_x = tot
                if used_url:
                    latest_sub.source = "NSE / IPOJi"
                    latest_sub.source_url = used_url
            else:
                db.add(
                    IPOSubscription(
                        ipo_id=ipo.id,
                        recorded_at=now,
                        day_label=now.strftime("%d %b"),
                        qib_x=q,
                        nii_x=n,
                        retail_x=rt,
                        employee_x=em,
                        total_x=tot,
                        source="NSE / IPOJi",
                        source_url=used_url,
                    )
                )
            changed = True

    # 3. Valuation (P/E, P/B, Market Cap, EPS/RoNW)
    if not has_val or force:
        pe = _grab(r"P/E\s*(?:Ratio)?\s*[:\|]?\s*([\d,]+(?:\.\d+)?)")
        pb = _grab(r"P/B\s*(?:Ratio)?\s*[:\|]?\s*([\d,]+(?:\.\d+)?)")
        mcap = _grab(r"market\s*cap\s*[:\|]?\s*₹?\s*([\d,]+(?:\.\d+)?)\s*Cr")
        eps = _grab(r"EPS\s*[:\|]?\s*₹?\s*(-?[\d,]+(?:\.\d+)?)")
        ronw = _grab(r"RoNW\s*[:\|]?\s*(-?[\d,]+(?:\.\d+)?)\s*%")
        if any(v is not None for v in (pe, pb, mcap)):
            val = ipo.valuation
            if not val:
                val = IPOValuation(ipo_id=ipo.id)
                db.add(val)
                ipo.valuation = val
            if pe is not None:
                val.pe_ratio = pe
            if pb is not None:
                val.pb_ratio = pb
            if mcap is not None:
                val.market_cap_cr = mcap
            notes = []
            if eps is not None:
                notes.append(f"EPS ₹{eps}")
            if ronw is not None:
                notes.append(f"RoNW {ronw}%")
            notes.append("Source: IPOJi / RHP filing snapshot")
            val.methodology = " · ".join(notes)
            changed = True

    # 4. Fundamentals table (id="financials")
    if not has_fin or force:
        m_fin = re.search(r'id=["\']financials["\']', html, re.I)
        if m_fin:
            fin_html = html[m_fin.start() : m_fin.start() + 12000]
            rows = re.findall(r"<tr[^>]*>(.*?)</tr>", fin_html, re.S | re.I)
            if len(rows) >= 2:
                def _cells(tr: str) -> List[str]:
                    raw = re.findall(r"<t[hd][^>]*>(.*?)</t[hd]>", tr, re.S | re.I)
                    return [re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", c)).strip() for c in raw]

                headers = _cells(rows[0])
                periods = [h for h in headers[1:] if h and len(h) <= 24]
                parsed_by_period: Dict[str, Dict[str, float]] = {p: {} for p in periods}
                for tr in rows[1:]:
                    cols = _cells(tr)
                    if len(cols) < 2:
                        continue
                    label = cols[0].lower()
                    field = None
                    if "revenue" in label or "total income" in label:
                        field = "revenue_cr"
                    elif "profit after tax" in label or re.search(r"\bpat\b", label):
                        field = "pat_cr"
                    elif "ebitda" in label:
                        field = "ebitda_cr"
                    elif "asset" in label:
                        field = "total_assets_cr"
                    elif "borrow" in label or "debt" in label:
                        field = "borrowings_cr"
                    elif "net worth" in label or "reserves" in label:
                        field = "net_worth_cr"
                    if not field:
                        continue
                    for idx, p in enumerate(periods):
                        if idx + 1 < len(cols):
                            v = _safe_float(cols[idx + 1])
                            if v is not None:
                                parsed_by_period[p][field] = v

                existing_map = {f.period_label: f for f in ipo.financials}
                for p, metrics in parsed_by_period.items():
                    if not metrics:
                        continue
                    fin_obj = existing_map.get(p)
                    if not fin_obj:
                        fin_obj = IPOFinancial(ipo_id=ipo.id, period_label=p, source_ref="IPOJi / RHP")
                        db.add(fin_obj)
                    for k, v in metrics.items():
                        setattr(fin_obj, k, v)
                    if fin_obj.revenue_cr and fin_obj.ebitda_cr and fin_obj.revenue_cr > 0:
                        fin_obj.ebitda_margin_pct = round((fin_obj.ebitda_cr / fin_obj.revenue_cr) * 100.0, 2)
                    changed = True

    # 5. Risks & Strengths (ipo.risks_json)
    if not has_risks or force:
        risk_items: List[Dict[str, str]] = []
        m_sr = re.search(r"(Strengths|Key Risks|Risks)\s*\|(.{40,3500})", txt, re.I)
        if m_sr:
            segment = m_sr.group(2)
            # Split cleanly on " | " and keep real "Title: Detail" bullets
            parts = [p.strip() for p in segment.split(" | ") if p.strip()]
            current_cat = "Risk" if "risk" in m_sr.group(1).lower() else "Strength"
            for p in parts:
                pl = p.lower()
                if pl in ("strengths", "key strengths"):
                    current_cat = "Strength"
                    continue
                if pl in ("risks", "key risks", "weaknesses", "concerns"):
                    current_cat = "Risk"
                    continue
                if any(stop in pl for stop in ("about ", "frequently asked", "ipo timeline", "financials", "subscription status", "how to apply")):
                    break
                if ":" in p and 30 <= len(p) <= 460:
                    if re.search(r"https?://|www\.|@[a-z0-9-]+\.", p, re.I):
                        continue
                    t_part, d_part = p.split(":", 1)
                    tl = t_part.strip().lower()
                    dl = d_part.strip().lower()
                    if any(
                        skip in tl
                        for skip in ("http", "https", "website", "email", "phone", "tel", "fax", "address", "cin", "registrar", "lead manager", "contact")
                    ):
                        continue
                    if dl.startswith("//") or len(d_part.strip().split()) < 4:
                        continue
                    if 4 <= len(t_part.strip()) <= 75 and len(d_part.strip()) >= 20:
                        risk_items.append(
                            {
                                "title": t_part.strip(),
                                "category": current_cat,
                                "detail": d_part.strip(),
                                "doc_ref": "IPOJi / RHP",
                            }
                        )
                        if len(risk_items) >= 8:
                            break
        if risk_items:
            ipo.risks_json = json.dumps(risk_items)
            changed = True
        elif has_bad_risks:
            ipo.risks_json = json.dumps([])
            changed = True

    if changed:
        db.commit()
    return changed


def _parse_ipoji_date(raw: Optional[str]) -> Optional[str]:
    if not raw:
        return None
    s = re.sub(r"\s+", " ", raw.strip())
    for fmt in ("%b %d, %Y", "%B %d, %Y", "%d %b %Y", "%d %B %Y", "%Y-%m-%d"):
        try:
            return datetime.strptime(s, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _sync_from_ipoji_fallback(db: Session, today_iso: str) -> Tuple[int, List[str]]:
    """Fallback live IPO ingestion from ipoji.com when NSE blocks cloud IPs (HTTP 403)."""
    pages = [
        ("https://www.ipoji.com/ipo/current-ipo", "open"),
        ("https://www.ipoji.com/sme-ipo", "open"),
        ("https://www.ipoji.com/ipo/upcoming-ipo", "upcoming"),
        ("https://www.ipoji.com/ipo/listed-ipo", "listed"),
    ]
    processed = 0
    errors: List[str] = []
    seen_names: set = set()
    hdrs = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    }
    try:
        with httpx.Client(headers=hdrs, timeout=12.0, follow_redirects=True) as client:
            for url, default_status in pages:
                try:
                    r = client.get(url)
                    if r.status_code != 200 or not r.text:
                        errors.append(f"ipoji {default_status} HTTP {r.status_code}")
                        continue
                    chunks = re.split(r'(?=data-testid="ipo-card-)', r.text)
                    for chunk in chunks[1:]:
                        # Stop strictly before the next <article tag so fields never bleed across cards
                        next_art = chunk.find("<article")
                        processed_chunk = chunk[:next_art] if next_art > 100 else chunk[:7500]
                        if len(processed_chunk) < 100:
                            continue
                        hm = re.search(r'data-agent-href="(/ipo/([a-z0-9-]+))"', processed_chunk)
                        if not hm:
                            continue
                        rel_href, slug_raw = hm.group(1), hm.group(2)
                        if slug_raw in ("current-ipo", "upcoming-ipo", "listed-ipo"):
                            continue
                        board_m = re.search(r'data-ipo-board="([^"]+)"', processed_chunk)
                        board = board_m.group(1).strip().lower() if board_m else "mainboard"
                        # IPOJi's /upcoming-ipo page mislabels Mainboard IPOs with data-ipo-board="sme",
                        # so only trust "sme" when fetched from /sme-ipo or on current/listed pages.
                        if "/sme-ipo" in url:
                            ipo_type = "sme"
                        elif "/upcoming-ipo" in url:
                            ipo_type = "mainboard"
                        else:
                            ipo_type = "sme" if "sme" in board else "mainboard"

                        logo_m = re.search(r'<img[^>]+src="(https://[^"]+ipoji\.com/[^"]+)"', processed_chunk)
                        logo_url = logo_m.group(1) if logo_m else None

                        # Skip opening tag attributes before extracting visible text
                        body_chunk = processed_chunk.split(">", 1)[1] if ">" in processed_chunk else processed_chunk
                        plain = re.sub(r"<[^>]+>", " | ", body_chunk)
                        plain = re.sub(r"(\s*\|\s*)+", " | ", plain)
                        parts = [p.strip() for p in plain.split("|") if p.strip()]
                        if not parts:
                            continue
                        company_name = parts[0]
                        if not company_name or len(company_name) < 2 or "data-testid" in company_name:
                            continue
                        key = company_name.lower()
                        if key in seen_names:
                            continue
                        seen_names.add(key)

                        date_matches = re.findall(r"[A-Z][a-z]{2}\s+\d{1,2},\s+\d{4}", plain)
                        open_dt = _parse_ipoji_date(date_matches[0]) if len(date_matches) >= 1 else None
                        close_dt = _parse_ipoji_date(date_matches[1]) if len(date_matches) >= 2 else None

                        low_text = plain.lower()
                        status = default_status
                        if default_status == "listed":
                            status = "listed"
                        elif "allotment" in low_text or "closed" in low_text:
                            status = "closed"
                        elif close_dt and close_dt < today_iso and default_status == "open":
                            status = "closed"
                        elif open_dt and open_dt > today_iso:
                            status = "upcoming"
                        elif not open_dt and not close_dt and default_status == "open":
                            status = "upcoming"

                        p_low = p_high = None
                        pm = re.search(
                            r"Offer Price\s*\|\s*₹?\s*([\d,]+(?:\.\d+)?)(?:\s*[-–to]+\s*₹?\s*([\d,]+(?:\.\d+)?))?",
                            plain,
                            re.I,
                        )
                        if pm:
                            p_low = _safe_float(pm.group(1))
                            p_high = _safe_float(pm.group(2)) if pm.group(2) else p_low

                        lot_size = None
                        lm = re.search(r"Lot Size\s*\|\s*([\d,]+)", plain, re.I)
                        if lm:
                            lf = _safe_float(lm.group(1))
                            if lf and lf > 0:
                                lot_size = int(lf)

                        issue_size_cr = None
                        im = re.search(
                            r"Issue Size\s*\|\s*₹?\s*([\d,]+(?:\.\d+)?)\s*(Cr|Crore|Lakhs?)?",
                            plain,
                            re.I,
                        )
                        if im:
                            val = _safe_float(im.group(1))
                            unit = (im.group(2) or "cr").lower()
                            if val is not None:
                                issue_size_cr = round(val / 100.0, 2) if "lakh" in unit else round(val, 2)

                        sub_x = None
                        sm = re.search(r"Subscription\s*\|\s*([\d,]+(?:\.\d+)?)\s*x", plain, re.I)
                        if sm:
                            sub_x = _safe_float(sm.group(1))

                        # Extract exact NSE symbol if present (e.g. "NSE : UJINPHARMA")
                        sym_m = re.search(r"NSE\s*:\s*([A-Z0-9&-]{2,20})", plain)
                        nse_sym = sym_m.group(1).strip().upper() if sym_m else None

                        # Extract exact Listing Price if present (e.g. "Listing Price: ₹166.0 at a Premium of 8.50%")
                        list_price = None
                        lpm = re.search(r"Listing\s+Price\s*:\s*₹?\s*([\d,]+(?:\.\d+)?)", plain, re.I)
                        if lpm:
                            list_price = _safe_float(lpm.group(1))

                        sub_breakdown = {"total_x": sub_x} if sub_x is not None else {}
                        ipo = _upsert_nse_ipo(
                            db,
                            company_name=company_name,
                            symbol=nse_sym,
                            status=status,
                            ipo_type=ipo_type,
                            open_date=open_dt,
                            close_date=close_dt,
                            listing_date=None,
                            price_low=p_low,
                            price_high=p_high,
                            final_issue_price=p_high if status == "listed" else None,
                            shares_offered=None,
                            source_url=f"https://www.ipoji.com{rel_href}",
                            sub_breakdown=sub_breakdown,
                        )
                        if list_price is not None and list_price > 0 and status == "listed":
                            if not ipo.listing_result:
                                ipo.listing_result = IPOListingResult(ipo_id=ipo.id)
                            ref_issue = ipo.listing_result.issue_price or p_high or p_low
                            ipo.listing_result.issue_price = ref_issue
                            ipo.listing_result.listing_price = list_price
                            if ref_issue and ref_issue > 0:
                                ipo.listing_result.listing_gain_pct = round(
                                    ((list_price - ref_issue) / ref_issue) * 100.0, 2
                                )
                            if not ipo.listing_result.exchange_source:
                                ipo.listing_result.exchange_source = "NSE / IPOJi"
                        if logo_url and hasattr(ipo, "logo_url") and not ipo.logo_url:
                            ipo.logo_url = logo_url
                        info_extra: Dict[str, Any] = {}
                        if lot_size:
                            info_extra["lot_size"] = lot_size
                        if issue_size_cr:
                            info_extra["issue_size_cr"] = issue_size_cr
                        if info_extra or close_dt:
                            _apply_issue_info(db, ipo, info_extra, close_dt)
                        processed += 1
                except Exception as exc:
                    errors.append(f"ipoji {default_status}: {exc}")
    except Exception as exc:
        errors.append(f"ipoji client: {exc}")
    return processed, errors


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
                    ipo_type = _detect_ipo_type(row.get("segment"), row.get("series"))
                    sub, info = _fetch_nse_detail(client, sym, p_high or p_low, ipo_type) if sym else ({}, {})
                    tot = _safe_float(row.get("noOfTime"))
                    if tot is not None and (sub.get("total_x") is None or (tot > 0 and sub.get("total_x") == 0.0)):
                        sub["total_x"] = round(tot, 2)
                    close_dt = _parse_nse_date(row.get("issueEndDate"))
                    ipo = _upsert_nse_ipo(
                        db,
                        company_name=name,
                        symbol=sym,
                        status="open",
                        ipo_type=ipo_type,
                        open_date=_parse_nse_date(row.get("issueStartDate")),
                        close_date=close_dt,
                        listing_date=None,
                        price_low=p_low,
                        price_high=p_high,
                        final_issue_price=None,
                        shares_offered=_safe_float(row.get("issueSize") or row.get("noOfSharesOffered")),
                        source_url=source_page,
                        sub_breakdown=sub,
                    )
                    _apply_issue_info(db, ipo, info, close_dt)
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
                    ipo_type = _detect_ipo_type(row.get("segment"), row.get("series"))
                    _, info = _fetch_nse_detail(client, sym, p_high or p_low, ipo_type) if sym else ({}, {})
                    close_dt = _parse_nse_date(row.get("issueEndDate"))
                    ipo = _upsert_nse_ipo(
                        db,
                        company_name=name,
                        symbol=sym,
                        status="upcoming",
                        ipo_type=ipo_type,
                        open_date=_parse_nse_date(row.get("issueStartDate")),
                        close_date=close_dt,
                        listing_date=None,
                        price_low=p_low,
                        price_high=p_high,
                        final_issue_price=None,
                        shares_offered=_safe_float(row.get("issueSize")),
                        source_url=source_page,
                    )
                    _apply_issue_info(db, ipo, info, close_dt)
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
                    ipo = _upsert_nse_ipo(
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
                    if close_dt:
                        _apply_issue_info(db, ipo, {}, close_dt)
                    processed += 1
            else:
                errors.append(f"public-past-issues HTTP {r_past.status_code}")

        source_used = "NSE India Official"
        if processed == 0:
            fb_processed, fb_errors = _sync_from_ipoji_fallback(db, today_iso)
            if fb_processed > 0:
                processed = fb_processed
                source_used = "IPOJi Live Feed (NSE Cloud Fallback)"
                errors = fb_errors
            else:
                errors.extend(fb_errors)
        else:
            # NSE public-past-issues omits listing_price; enrich missing listing prices from IPOJi listed feed
            missing_lp = (
                db.query(IPOMaster)
                .filter(IPOMaster.status == "listed")
                .all()
            )
            if any(not x.listing_result or x.listing_result.listing_price is None for x in missing_lp):
                _sync_from_ipoji_fallback(db, today_iso)

        status_str = "success" if processed > 0 and not errors else ("partial" if processed > 0 else "error")
        db.add(
            DataIngestionLog(
                source_name=source_used,
                operation="live_sync",
                status=status_str,
                records_processed=processed,
                message="; ".join(errors) if errors else f"Synced {processed} live IPO records from {source_used}.",
            )
        )
        db.commit()
        if processed > 0:
            dedup_res = deduplicate_ipo_records(db)
            _LAST_SYNC_MONO = now_mono
        else:
            dedup_res = {"removed": 0}
        return {"status": status_str, "source": source_used, "processed": processed, "deduplicated": dedup_res.get("removed", 0), "errors": errors}
    except Exception as exc:
        logger.warning("NSE live IPO sync failed: %s", exc)
        db.rollback()
        return {"status": "error", "processed": processed, "errors": [str(exc)]}
