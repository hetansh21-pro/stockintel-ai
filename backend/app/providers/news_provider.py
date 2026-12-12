from __future__ import annotations

import email.utils
import hashlib
import re
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.core.cache import cache

IST = timezone(timedelta(hours=5, minutes=30))

GOOGLE_NEWS_RSS = "https://news.google.com/rss/search"
USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)

CATEGORY_LABELS_HI: Dict[str, str] = {
    "Quarterly Results": "Timaahi Nateeje",
    "Dividend Announcements": "Dividend Ghoshaana",
    "New Contracts": "Naya Order / Contract",
    "Mergers & Acquisitions": "Acquisition / Deal",
    "Regulatory Updates": "Regulatory / Sarkari Update",
    "Company Announcements": "Company Update",
    "Industry News": "Market & Sector News",
}

IMPACT_LABELS_HI: Dict[str, str] = {
    "Positive": "Positive",
    "Negative": "Negative",
    "Neutral": "Neutral",
}


def _clean_headline(raw_title: str, source: str = "") -> Tuple[str, str]:
    title = re.sub(r"\s+", " ", (raw_title or "")).strip()
    extracted_source = (source or "").strip()
    if " - " in title:
        left, right = title.rsplit(" - ", 1)
        if len(right) <= 48 and len(left) >= 18:
            title = left.strip()
            if not extracted_source:
                extracted_source = right.strip()
    return title, extracted_source or "Financial Press"


def _classify_category(title: str, has_symbol: bool = False) -> str:
    t = title.lower()
    if any(k in t for k in ("q1", "q2", "q3", "q4", "quarter", "net profit", "pat ", "ebitda", "results", "earnings", "revenue")):
        return "Quarterly Results"
    if any(k in t for k in ("dividend", "bonus issue", "stock split", "ex-date", "record date")):
        return "Dividend Announcements"
    if any(k in t for k in ("contract", "order win", "wins order", "secures order", "bags ", "awarded", "mou ", "project", "agreement", "partnership")):
        return "New Contracts"
    if any(k in t for k in ("acquire", "acquisition", "merger", "demerger", "stake", "buyout", "joint venture", "subsidiary")):
        return "Mergers & Acquisitions"
    if any(k in t for k in ("sebi", "rbi", "regulatory", "penalty", "court", "tribunal", "nclt", "tax notice", "clearance", "govt", "government", "ministry", "policy", "tariff")):
        return "Regulatory Updates"
    if any(k in t for k in ("board", "agm", "fundrais", "qip", "ipo", "ceo", "cfo", "md ", "appoint", "resign", "launch", "capex", "expansion", "plant")):
        return "Company Announcements"
    return "Company Announcements" if has_symbol else "Industry News"


def _classify_impact(title: str) -> str:
    t = title.lower()
    pos_hits = sum(
        1
        for k in (
            "surge", "rally", "rises", "jumps", "gains", "soars", "up ", "higher",
            "profit up", "beat", "growth", "wins", "bags", "secures", "approval",
            "dividend", "upgrade", "expansion", "record high", "outperform", "strong",
        )
        if k in t
    )
    neg_hits = sum(
        1
        for k in (
            "falls", "drops", "slips", "plunges", "slump", "tumbles", "down ",
            "lower", "loss", "penalty", "probe", "sebi notice", "downgrade",
            "cuts", "decline", "misses", "resign", "default", "warning", "halt",
            "pressure", "weak",
        )
        if k in t
    )
    if pos_hits > neg_hits:
        return "Positive"
    if neg_hits > pos_hits:
        return "Negative"
    return "Neutral"


def _is_low_quality_quote_page(title: str) -> bool:
    t = title.lower()
    junk_markers = (
        "bids offers",
        "forecast news and live quotes",
        "stock price & chart",
        "live bse/nse",
        "market action -",
        "stock market live chart",
        "buy/sell ",
        "(tsx:",
        "(nyse:",
        "(nasdaq:",
    )
    return any(m in t for m in junk_markers)


def _translate_headline_to_hinglish(headline: str) -> str:
    """
    Create a natural, accurate Hinglish headline using unambiguous multi-word phrase
    translations while preserving exact company names, numbers, and quote phrasing.
    """
    hi = headline.strip()
    replacements = [
        (r"\bquarterly results\b", "Timaahi Nateeje (Quarterly Results)"),
        (r"\bnet profit\b", "Net Profit (Shuddh Munafa)"),
        (r"\bshares jump\b", "share uchhle"),
        (r"\bshares surge\b", "share mein tezi aayi"),
        (r"\bshares rise\b", "share badhe"),
        (r"\bshares gain\b", "share badhe"),
        (r"\bshares fall\b", "share gire"),
        (r"\bshares drop\b", "share gire"),
        (r"\bshares slip\b", "share phisle"),
        (r"\bstock surges\b", "stock mein tezi aayi"),
        (r"\bstock jumps\b", "stock uchhla"),
        (r"\bstock falls\b", "stock gira"),
        (r"\bwins order\b", "ko mila naya order"),
        (r"\bbags order\b", "ko mila naya order"),
        (r"\bsecures order\b", "ko mila naya order"),
        (r"\bshould you buy\b", "kya kharidna chahiye"),
    ]
    for pattern, repl in replacements:
        hi = re.sub(pattern, repl, hi, flags=re.IGNORECASE)
    return hi


def _build_why_it_matters(category: str, impact: str, symbol: str) -> Dict[str, str]:
    target = symbol or "listed Indian equities"
    target_hi = symbol or "Indian stocks"

    if category == "Quarterly Results":
        if impact == "Positive":
            return {
                "en": f"Strong quarterly earnings momentum for {target} supports margin visibility and can justify valuation multiples if cash flows keep pace.",
                "hi": f"{target_hi} ke mazboot timaahi (quarterly) nateeje aage ki kamai aur margins par bharosa badhate hain; cash flow match hona zaroori hai.",
            }
        if impact == "Negative":
            return {
                "en": f"Soft or pressured quarterly performance in {target} requires checking whether margin compression is temporary or structural.",
                "hi": f"{target_hi} ke kamzor quarterly nateejo mein dekhna hoga ki margin par dabav aarzi (temporary) hai ya lamba chal sakta hai.",
            }
        return {
            "en": f"Latest quarterly update for {target}; track YoY revenue growth, OPM %, and management guidance.",
            "hi": f"{target_hi} ka latest quarterly update; YoY sales growth, OPM % aur management guidance zaroor check karein.",
        }

    if category == "New Contracts":
        return {
            "en": f"New orders improve future revenue visibility for {target}, though actual impact depends on execution timeline and margins.",
            "hi": f"Naye order se {target_hi} ki aane wali kamai (revenue visibility) behtar hoti hai, lekin asli fayda margin aur timely delivery par nirbhar hai.",
        }

    if category == "Dividend Announcements":
        return {
            "en": f"Dividend / capital return reflects board confidence in cash reserves for {target}; verify dividend yield and FCF payout sustainability.",
            "hi": f"Dividend ya shareholder payout {target_hi} ke cash flow confidence ko dikhata hai; yield aur Free Cash Flow coverage check karein.",
        }

    if category == "Mergers & Acquisitions":
        return {
            "en": f"M&A or stake activity can alter {target}'s growth trajectory and balance sheet leverage; check deal valuation and debt funding.",
            "hi": f"Acquisition ya stake deal se {target_hi} ki growth aur karz (debt) dono badal sakte hain; deal price aur funding par nazar rakhein.",
        }

    if category == "Regulatory Updates":
        return {
            "en": f"Policy or regulatory developments can directly affect compliance costs, taxation, or operating licenses for {target}.",
            "hi": f"Sarkari ya regulatory badlav {target_hi} ke compliance kharch, tax ya business rules par seedha asar daal sakte hain.",
        }

    if impact == "Positive":
        return {
            "en": f"Constructive market update for {target}; validate whether fundamental drivers align with long-term earnings.",
            "hi": f"{target_hi} ke liye yeh ek positive market update hai; long-term nivesh se pehle fundamentals aur valuation zaroor check karein.",
        }
    if impact == "Negative":
        return {
            "en": f"Cautionary development for {target}; monitor potential near-term volatility, debt impact, or governance disclosures.",
            "hi": f"{target_hi} ke liye savdhaani wala update hai; short-term utaar-chadhav, karz ya risk factors par nazar rakhein.",
        }
    return {
        "en": f"Relevant market update for {target}; track alongside official NSE/BSE filings and quarterly financials.",
        "hi": f"{target_hi} se judi taaza khabar; official NSE/BSE filings aur agle quarterly results ke saath mila kar dekhein.",
    }


def enrich_news_item_bilingual(item: Dict[str, Any]) -> Dict[str, Any]:
    """Ensure every news item carries English + Hinglish translations cleanly."""
    out = dict(item)
    symbol = (out.get("symbol") or "MARKET").upper()
    source = out.get("source") or "Financial Press"
    date_str = out.get("published_at") or out.get("date") or ""
    headline = out.get("headline") or ""
    category = out.get("category") or _classify_category(headline, has_symbol=symbol != "MARKET")
    hi_headline = _translate_headline_to_hinglish(headline)
    cat_hi = CATEGORY_LABELS_HI.get(category, category)

    if "headline_bi" not in out:
        out["headline_bi"] = {
            "en": headline,
            "hi": f"[{cat_hi}] {hi_headline}",
        }
    if "category_bi" not in out:
        out["category_bi"] = {"en": category, "hi": cat_hi}

    facts_en = out.get("verified_facts") or f"Published by {source} ({date_str}): {headline}."
    if "verified_facts_bi" not in out:
        out["verified_facts_bi"] = {
            "en": facts_en,
            "hi": f"{source} ({date_str}) ki report ke mutabik: {hi_headline}.",
        }
    if "ai_interpretation" not in out or not isinstance(out["ai_interpretation"], dict):
        impact = _classify_impact(headline)
        out["ai_interpretation"] = {
            "impact": impact,
            "why_it_matters": _build_why_it_matters(category, impact, symbol),
        }
    return out


def _guess_symbol_from_title(title: str) -> Tuple[str, str]:
    t = title.upper()
    symbol_map = [
        ("RELIANCE", "RELIANCE", "Reliance Industries"),
        ("TCS", "TCS", "Tata Consultancy Services"),
        ("HDFC BANK", "HDFCBANK", "HDFC Bank"),
        ("HDFCBANK", "HDFCBANK", "HDFC Bank"),
        ("INFOSYS", "INFY", "Infosys"),
        ("INFY", "INFY", "Infosys"),
        ("ICICI BANK", "ICICIBANK", "ICICI Bank"),
        ("ICICIBANK", "ICICIBANK", "ICICI Bank"),
        ("SBI", "SBIN", "State Bank of India"),
        ("STATE BANK", "SBIN", "State Bank of India"),
        ("BHARTI AIRTEL", "BHARTIARTL", "Bharti Airtel"),
        ("AIRTEL", "BHARTIARTL", "Bharti Airtel"),
        ("ITC", "ITC", "ITC"),
        ("L&T", "LT", "Larsen & Toubro"),
        ("LARSEN", "LT", "Larsen & Toubro"),
        ("VEDANTA", "VEDL", "Vedanta"),
        ("VEDL", "VEDL", "Vedanta"),
        ("TATA MOTORS", "TATAMOTORS", "Tata Motors"),
        ("TATA STEEL", "TATASTEEL", "Tata Steel"),
        ("WIPRO", "WIPRO", "Wipro"),
        ("HCL TECH", "HCLTECH", "HCL Technologies"),
        ("SUN PHARMA", "SUNPHARMA", "Sun Pharma"),
        ("MARUTI", "MARUTI", "Maruti Suzuki"),
        ("BAJAJ FINANCE", "BAJFINANCE", "Bajaj Finance"),
        ("ADANI", "ADANIENT", "Adani Group"),
        ("NIFTY", "NIFTY50", "Indian Market"),
        ("SENSEX", "SENSEX", "Indian Market"),
    ]
    for needle, sym, cname in symbol_map:
        if needle in t:
            return sym, cname
    return "MARKET", "Indian Equities"


def _parse_pub_datetime(pub_raw: str) -> Tuple[datetime, str, str]:
    try:
        dt = email.utils.parsedate_to_datetime(pub_raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        dt_ist = dt.astimezone(IST)
        return dt_ist, dt_ist.strftime("%Y-%m-%d"), dt_ist.strftime("%Y-%m-%d %H:%M IST")
    except Exception:
        now = datetime.now(IST)
        return now, now.strftime("%Y-%m-%d"), now.strftime("%Y-%m-%d %H:%M IST")


def _fetch_google_news_rss(query: str, max_items: int = 12) -> List[Dict[str, Any]]:
    url = f"{GOOGLE_NEWS_RSS}?q={urllib.parse.quote(query)}&hl=en-IN&gl=IN&ceid=IN:en"
    try:
        resp = httpx.get(url, headers={"User-Agent": USER_AGENT}, timeout=6.5, follow_redirects=True)
        if resp.status_code != 200:
            return []
        root = ET.fromstring(resp.text)
    except Exception:
        return []

    rows: List[Dict[str, Any]] = []
    for item in root.findall("./channel/item")[: max_items * 2]:
        raw_title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        pub_raw = (item.findtext("pubDate") or "").strip()
        src_el = item.find("source")
        src_name = src_el.text.strip() if src_el is not None and src_el.text else ""
        headline, clean_source = _clean_headline(raw_title, src_name)
        if not headline or not link or _is_low_quality_quote_page(headline):
            continue
        dt_ist, date_iso, published_at = _parse_pub_datetime(pub_raw)
        rows.append(
            {
                "headline": headline,
                "url": link,
                "source": clean_source,
                "date": date_iso,
                "published_at": published_at,
                "_sort_ts": dt_ist.timestamp(),
            }
        )
        if len(rows) >= max_items:
            break
    return rows


def _fetch_yfinance_news(symbol: str, max_items: int = 8) -> List[Dict[str, Any]]:
    try:
        import yfinance as yf
    except Exception:
        return []

    rows: List[Dict[str, Any]] = []
    clean_sym = symbol.upper().replace(".NS", "").replace(".BO", "")
    for suffix in (".NS", ".BO"):
        try:
            raw_news = yf.Ticker(f"{clean_sym}{suffix}").news or []
        except Exception:
            raw_news = []
        if not raw_news:
            continue
        for entry in raw_news[:max_items]:
            content = entry.get("content") if isinstance(entry.get("content"), dict) else {}
            title = (content.get("title") or entry.get("title") or "").strip()
            provider = (
                (content.get("provider") or {}).get("displayName")
                if isinstance(content.get("provider"), dict)
                else None
            ) or entry.get("publisher") or "Yahoo Finance"
            link = (
                (content.get("canonicalUrl") or {}).get("url")
                if isinstance(content.get("canonicalUrl"), dict)
                else None
            ) or (
                (content.get("clickThroughUrl") or {}).get("url")
                if isinstance(content.get("clickThroughUrl"), dict)
                else None
            ) or entry.get("link") or ""

            pub_raw = content.get("pubDate") or entry.get("providerPublishTime")
            if isinstance(pub_raw, (int, float)):
                dt_ist = datetime.fromtimestamp(pub_raw, tz=IST)
            elif isinstance(pub_raw, str) and pub_raw:
                try:
                    dt_ist = datetime.fromisoformat(pub_raw.replace("Z", "+00:00")).astimezone(IST)
                except Exception:
                    dt_ist = datetime.now(IST)
            else:
                dt_ist = datetime.now(IST)

            if not title or not link:
                continue
            rows.append(
                {
                    "headline": title,
                    "url": link,
                    "source": str(provider),
                    "date": dt_ist.strftime("%Y-%m-%d"),
                    "published_at": dt_ist.strftime("%Y-%m-%d %H:%M IST"),
                    "_sort_ts": dt_ist.timestamp(),
                }
            )
        if rows:
            break
    return rows


def fetch_live_news(
    symbol: str = "",
    company_name: str = "",
    limit: int = 24,
    force_refresh: bool = False,
) -> List[Dict[str, Any]]:
    """
    Fetch real, up-to-date daily Indian stock news from Google News India RSS
    (and Yahoo Finance when a specific NSE/BSE symbol is requested).
    Cached for 15 minutes so news updates automatically every day without hammering feeds.
    """
    sym_upper = symbol.strip().upper()
    cache_key = f"live_news:{sym_upper or 'MARKET'}:{limit}"
    if not force_refresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    raw_rows: List[Dict[str, Any]] = []
    if sym_upper:
        search_term = company_name.strip() or sym_upper
        if sym_upper not in search_term.upper():
            query = f'("{search_term}" OR {sym_upper}) (results OR profit OR dividend OR order OR stock) India when:14d'
        else:
            query = f'"{search_term}" (results OR profit OR dividend OR order OR stock) India when:14d'
        raw_rows.extend(_fetch_google_news_rss(query, max_items=limit))
        if len(raw_rows) < 4:
            fallback_q = f'"{search_term}" India business news when:45d'
            raw_rows.extend(_fetch_google_news_rss(fallback_q, max_items=limit))
        raw_rows.extend(_fetch_yfinance_news(sym_upper, max_items=8))
    else:
        queries = [
            "Sensex Nifty Indian stock market news today when:3d",
            "Indian companies NSE BSE quarterly profit dividend order win acquisition India when:5d",
        ]
        for q in queries:
            raw_rows.extend(_fetch_google_news_rss(q, max_items=max(10, limit // 2 + 4)))

    seen_keys = set()
    normalized: List[Dict[str, Any]] = []
    raw_rows.sort(key=lambda r: r.get("_sort_ts", 0), reverse=True)

    for r in raw_rows:
        headline = r["headline"]
        dedupe_key = re.sub(r"[^a-z0-9]", "", headline.lower())[:56]
        if not dedupe_key or dedupe_key in seen_keys:
            continue
        seen_keys.add(dedupe_key)

        if sym_upper:
            item_sym = sym_upper
            item_cname = company_name or sym_upper
        else:
            item_sym, item_cname = _guess_symbol_from_title(headline)

        category = _classify_category(headline, has_symbol=bool(sym_upper))
        impact = _classify_impact(headline)
        digest = hashlib.md5(f"{item_sym}:{headline}:{r['date']}".encode("utf-8")).hexdigest()[:10]
        base_item = {
            "id": f"live-{item_sym.lower()}-{digest}",
            "symbol": item_sym,
            "company_name": item_cname,
            "category": category,
            "headline": headline,
            "source": r["source"],
            "date": r["date"],
            "published_at": r["published_at"],
            "url": r["url"],
            "verified_facts": f"Reported by {r['source']} ({r['published_at']}): {headline}.",
            "ai_interpretation": {
                "impact": impact,
                "why_it_matters": _build_why_it_matters(category, impact, item_sym if item_sym != "MARKET" else "Indian equities"),
            },
            "is_live_news": True,
            "_sort_ts": r.get("_sort_ts", 0),
        }
        normalized.append(enrich_news_item_bilingual(base_item))
        if len(normalized) >= limit:
            break

    cache.set(cache_key, normalized, ttl_seconds=900)
    return normalized
