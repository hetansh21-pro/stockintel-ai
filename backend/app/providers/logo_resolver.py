import base64
import hashlib
import os
import re
from pathlib import Path
from typing import Dict, Optional, Tuple

import httpx

from app.core.cache import cache

_DISK_CACHE_DIR = Path(__file__).resolve().parent.parent.parent / ".logo_cache"
try:
    _DISK_CACHE_DIR.mkdir(parents=True, exist_ok=True)
except Exception:
    pass

# Known generic placeholder hashes returned by DuckDuckGo (grey arrow circle) & Google (grey globe)
_PLACEHOLDER_HASHES = {
    "e5db88ea2322863ca17817b99d60006c625a31cff0dad49cf05d3c6d16a75c17",  # DuckDuckGo 404 PNG (1478B)
    "59bfe9bc385ad69f50793ce4a53397316d7a875a7148a63c16df9b674c6cda64",  # Google generic 16x16 globe (726B)
}

_KNOWN_DOMAINS: Dict[str, str] = {
    "TCS": "tata.com",
    "INFY": "infosys.com",
    "HCLTECH": "hcltech.com",
    "HDFCBANK": "hdfcbank.com",
    "ICICIBANK": "icicibank.com",
    "RELIANCE": "ril.com",
    "ITC": "itcportal.com",
    "HINDUNILVR": "hul.co.in",
    "SUNPHARMA": "sunpharma.com",
    "TATAMOTORS": "tatamotors.com",
    "BAJFINANCE": "bajajfinserv.in",
    "IDEA": "myvi.in",
    "SBIN": "sbi.co.in",
    "WIPRO": "wipro.com",
    "MARUTI": "marutisuzuki.com",
    "TITAN": "titan.co.in",
    "BHARTIARTL": "airtel.in",
    "LT": "larsentoubro.com",
    "AXISBANK": "axisbank.com",
    "KOTAKBANK": "kotak.com",
    "ASIANPAINT": "asianpaints.com",
    "ZOMATO": "zomato.com",
    "ETERNAL": "zomato.com",
    "ADANIENT": "adani.com",
    "TATASTEEL": "tatasteel.com",
    "TECHM": "techmahindra.com",
    "NTPC": "ntpc.co.in",
    "ONGC": "ongcindia.com",
    "POWERGRID": "powergrid.in",
    "ULTRACEMCO": "ultratechcement.com",
    "NESTLEIND": "nestle.in",
    "BAJAJFINSV": "bajajfinserv.in",
    "MOTHERSON": "motherson.com",
    "TRENT": "trentlimited.com",
    "DMART": "dmartindia.com",
    "VEDL": "vedantalimited.com",
    "HAL": "hal-india.co.in",
    "BEL": "bel-india.in",
    "COALINDIA": "coalindia.in",
    "JSWSTEEL": "jsw.in",
    "HINDALCO": "hindalco.com",
    "CIPLA": "cipla.com",
    "DRREDDY": "drreddys.com",
    "DIVISLAB": "divislabs.com",
    "BAJAJAUTO": "bajajauto.com",
    "BAJAJ-AUTO": "bajajauto.com",
    "M&M": "mahindra.com",
    "EICHERMOT": "eichermotors.com",
    "INDUSINDBK": "indusind.com",
    "ADANIPORTS": "adaniports.com",
    "GRASIM": "grasim.com",
    "TATAPOWER": "tatapower.com",
    "TATACONSUM": "tataconsumer.com",
    "PNB": "pnbindia.in",
    "BANKBARODA": "bankofbaroda.in",
    "CANBK": "canarabank.com",
    "INDIGO": "goindigo.in",
    "DLF": "dlf.in",
    "SIEMENS": "siemens.com",
    "ABB": "abb.com",
    "PIDILITIND": "pidilite.com",
    "HAVELLS": "havells.com",
    "IRCTC": "irctc.co.in",
    "SUZLON": "suzlon.com",
    "PAYTM": "paytm.com",
    "NYKAA": "nykaa.com",
    "POLICYBZR": "policybazaar.com",
    "RENTOMOJO": "rentomojo.com",
    "CARLINDIA": "carlsberg.com",
    "TEAMLEASE": "teamleasegroup.com",
    "QUESS": "quesscorp.com",
    "SIS": "sisindia.com",
}


def _clean_domain(domain: str) -> str:
    d = domain.strip().lower()
    if d.startswith("http://") or d.startswith("https://"):
        d = d.split("://", 1)[1]
    d = d.split("/", 1)[0].removeprefix("www.")
    if not d or "nseindia.com" in d or "bseindia.com" in d:
        return ""
    return d


def _is_valid_icon(status_code: int, content: bytes, content_type: str) -> bool:
    if status_code != 200 or not content or len(content) < 64:
        return False
    ct = (content_type or "").lower()
    if "html" in ct or "text/" in ct:
        return False
    digest = hashlib.sha256(content).hexdigest()
    if digest in _PLACEHOLDER_HASHES:
        return False
    return True


def _clean_company_query(name: str, sym: str) -> str:
    raw = (name or "").strip()
    if raw:
        cleaned = re.sub(
            r"\b(ltd\.?|limited|pvt\.?|private|corp\.?|corporation|inc\.?|co\.?|plc|india)\b",
            "",
            raw,
            flags=re.I,
        )
        cleaned = re.sub(r"\s+", " ", cleaned).strip(" ,.-")
        if len(cleaned) >= 3:
            return cleaned
    return re.sub(r"[^A-Za-z0-9 ]", "", sym).strip()


def _clearbit_result_matches(query: str, cand_name: str, cand_domain: str) -> bool:
    """Strictly verify Clearbit suggestion actually matches the queried Indian company (prevents wrong logos)."""
    stop = {"ltd", "limited", "pvt", "private", "india", "inc", "corp", "co", "the", "of", "and", "group", "holdings", "industries"}
    q_tokens = [t for t in re.findall(r"[a-z0-9]+", query.lower()) if len(t) >= 3 and t not in stop]
    if not q_tokens:
        return False
    hay = f"{cand_name} {cand_domain}".lower()
    # First distinctive word must appear in candidate name or domain
    first_tok = q_tokens[0]
    if first_tok not in hay:
        return False
    # If query has 2+ distinctive words, require at least half to match
    if len(q_tokens) >= 2:
        hits = sum(1 for t in q_tokens if t in hay)
        return hits >= 2 or (first_tok in cand_domain.lower() and len(first_tok) >= 5)
    return True


def _discover_domain_for_symbol(sym: str, name: str = "") -> str:
    """Auto-discover a company's official website domain once via Clearbit Autocomplete, Screener.in, or Yahoo Finance."""
    dom_cache_key = f"logo_dom_v3:{sym}"
    cached_dom = cache.get(dom_cache_key)
    if cached_dom is not None:
        return "" if cached_dom == "__NONE__" else str(cached_dom)

    dom_file = _DISK_CACHE_DIR / f"{re.sub(r'[^A-Z0-9_-]', '', sym)}.dom"
    try:
        if dom_file.exists():
            txt = dom_file.read_text(encoding="utf-8").strip()
            if txt and txt != "__NONE__":
                cache.set(dom_cache_key, txt, ttl_seconds=86400 * 30)
                return txt
    except Exception:
        pass

    discovered = ""

    # 1. Fast & reliable on cloud servers: Clearbit Autocomplete API (~120ms, no rate limit)
    q_primary = _clean_company_query(name, sym)
    queries = [q_primary]
    words = q_primary.split()
    if len(words) >= 3:
        queries.append(" ".join(words[:2]))
    try:
        with httpx.Client(
            timeout=3.0,
            follow_redirects=True,
            headers={"User-Agent": "Mozilla/5.0"},
        ) as client:
            for q in queries:
                if not q or q.isdigit():
                    continue
                try:
                    r = client.get(
                        "https://autocomplete.clearbit.com/v1/companies/suggest",
                        params={"query": q},
                    )
                    if r.status_code == 200:
                        items = r.json() or []
                        if isinstance(items, list) and items:
                            for cand in items[:4]:
                                c_name = str(cand.get("name") or "")
                                c_dom = _clean_domain(str(cand.get("domain") or ""))
                                if c_dom and _clearbit_result_matches(q, c_name, c_dom):
                                    discovered = c_dom
                                    break
                            if discovered:
                                break
                except Exception:
                    continue
    except Exception:
        pass

    # 2. Try Screener.in company page header website link
    if not discovered:
        try:
            with httpx.Client(
                timeout=3.5,
                follow_redirects=True,
                headers={"User-Agent": "Mozilla/5.0"},
            ) as client:
                r = client.get(f"https://www.screener.in/company/{sym}/")
                if r.status_code == 200 and r.text:
                    m = re.search(r'<div class="company-links[^"]*"[^>]*>(.*?)</div>', r.text, re.S | re.I)
                    if m:
                        for href in re.findall(r'href="(https?://[^"]+)"', m.group(1)):
                            cleaned = _clean_domain(href)
                            if cleaned and not any(
                                skip in cleaned
                                for skip in ("screener.in", "bseindia.com", "nseindia.com", "sebi.gov.in")
                            ):
                                discovered = cleaned
                                break
        except Exception:
            pass

    # 3. Try Yahoo Finance info.website for NSE then BSE
    if not discovered:
        try:
            import yfinance as yf  # type: ignore

            for suffix in (".NS", ".BO"):
                try:
                    info = yf.Ticker(f"{sym}{suffix}").info or {}
                    w = _clean_domain(str(info.get("website") or ""))
                    if w:
                        discovered = w
                        break
                except Exception:
                    continue
        except Exception:
            pass

    if discovered:
        cache.set(dom_cache_key, discovered, ttl_seconds=86400 * 30)
        try:
            dom_file.write_text(discovered, encoding="utf-8")
        except Exception:
            pass
    else:
        # Short negative TTL so transient network blips never hide a logo for hours
        cache.set(dom_cache_key, "__NONE__", ttl_seconds=300)
    return discovered


def _load_disk_logo(sym: str) -> Optional[Tuple[bytes, str]]:
    safe = re.sub(r"[^A-Z0-9_-]", "", sym)
    meta_file = _DISK_CACHE_DIR / f"{safe}.ct"
    img_file = _DISK_CACHE_DIR / f"{safe}.img"
    try:
        if meta_file.exists() and img_file.exists():
            ct = meta_file.read_text(encoding="utf-8").strip() or "image/png"
            data = img_file.read_bytes()
            if len(data) >= 64:
                return data, ct
    except Exception:
        pass
    return None


def _save_disk_logo(sym: str, content: bytes, media_type: str) -> None:
    safe = re.sub(r"[^A-Z0-9_-]", "", sym)
    try:
        (_DISK_CACHE_DIR / f"{safe}.img").write_bytes(content)
        (_DISK_CACHE_DIR / f"{safe}.ct").write_text(media_type, encoding="utf-8")
    except Exception:
        pass


def clear_logo_caches() -> Dict[str, int]:
    """Clear all in-memory and persistent disk logo caches so every logo re-fetches fresh."""
    removed_files = 0
    try:
        if _DISK_CACHE_DIR.exists():
            for f in _DISK_CACHE_DIR.iterdir():
                if f.is_file():
                    try:
                        f.unlink()
                        removed_files += 1
                    except Exception:
                        pass
    except Exception:
        pass
    try:
        # Clear all logo_ keys from in-memory cache if backed by a dict
        store = getattr(cache, "_store", None) or getattr(cache, "_data", None)
        if isinstance(store, dict):
            keys = [k for k in list(store.keys()) if str(k).startswith("logo_")]
            for k in keys:
                store.pop(k, None)
    except Exception:
        pass
    return {"removed_disk_files": removed_files}


def _fetch_tradingview_nse_logo(sym: str, name: str = "") -> Optional[Tuple[bytes, str]]:
    """Fetch crisp official vector SVG logo from TradingView's public NSE/BSE symbol CDN."""
    if not sym and not name:
        return None
    try:
        with httpx.Client(
            timeout=3.5,
            follow_redirects=True,
            headers={"Origin": "https://www.tradingview.com", "User-Agent": "Mozilla/5.0"},
        ) as client:
            queries = [sym]
            alias_tv = {
                "TATAMOTORS": "TMPV",
                "TATAMTRDVR": "TMPV",
                "ZOMATO": "ETERNAL",
                "HDFC": "HDFCBANK",
                "LTI": "LTIM",
                "MINDTREE": "LTIM",
                "SRTRANSFIN": "SHRIRAMFIN",
                "BITCOIN": "BTCUSD",
                "ETHEREUM": "ETHUSD",
                "SOLANA": "SOLUSD",
            }
            if sym in alias_tv:
                queries.insert(0, alias_tv[sym])
            base_crypto = re.sub(r"-(USD|INR|USDT)$", "", sym)
            is_crypto = base_crypto != sym
            if is_crypto:
                queries.insert(0, f"{base_crypto}USD")
                queries.append(base_crypto)
            if sym.isdigit() and name:
                cleaned_n = _clean_company_query(name, sym)
                if cleaned_n and cleaned_n not in queries:
                    queries.append(cleaned_n)
            exch_list = ("CRYPTO", "BINANCE", "COINBASE") if is_crypto else ("NSE", "BSE", "NASDAQ", "NYSE", "CRYPTO")
            for q in queries:
                for exch in exch_list:
                    try:
                        r = client.get(
                            "https://symbol-search.tradingview.com/symbol_search/v3/",
                            params={"text": q, "exchange": exch, "search_type": "crypto" if exch in ("CRYPTO", "BINANCE", "COINBASE") else "stocks"},
                        )
                        if r.status_code != 200:
                            continue
                        items = (r.json() or {}).get("symbols") or []
                        for item in items:
                            it_sym = re.sub(r"<[^>]+>", "", str(item.get("symbol") or "")).strip().upper()
                            logoid = str(item.get("logoid") or "").strip()
                            if not logoid:
                                continue
                            if it_sym == sym or it_sym == q.upper() or (is_crypto and it_sym.startswith(base_crypto)) or sym.isdigit():
                                svg_url = f"https://s3-symbol-logo.tradingview.com/{logoid}--big.svg"
                                sr = client.get(svg_url)
                                ct = sr.headers.get("Content-Type", "image/svg+xml").split(";")[0].strip()
                                if sr.status_code == 200 and sr.content and len(sr.content) >= 64:
                                    return sr.content, (ct or "image/svg+xml")
                    except Exception:
                        continue
            # Fallback 1b: Newly listed subsidiaries often have logoid=None on NSE/BSE
            # even though the parent/global brand has a crisp official vector SVG on TradingView.
            brand_q = _clean_company_query(name, sym)
            if brand_q and len(brand_q) >= 4 and not brand_q.isdigit() and not is_crypto:
                brand_tok = re.findall(r"[a-z0-9]+", brand_q.lower())[0] if re.findall(r"[a-z0-9]+", brand_q.lower()) else ""
                if len(brand_tok) >= 5:
                    try:
                        r = client.get(
                            "https://symbol-search.tradingview.com/symbol_search/v3/",
                            params={"text": brand_tok, "search_type": "stocks"},
                        )
                        if r.status_code == 200:
                            for item in ((r.json() or {}).get("symbols") or [])[:12]:
                                logoid = str(item.get("logoid") or "").strip()
                                desc = re.sub(r"<[^>]+>", "", str(item.get("description") or "")).lower()
                                it_sym = re.sub(r"<[^>]+>", "", str(item.get("symbol") or "")).lower()
                                if logoid and (brand_tok in desc.split()[0:2] or desc.startswith(brand_tok) or it_sym.startswith(brand_tok)):
                                    svg_url = f"https://s3-symbol-logo.tradingview.com/{logoid}--big.svg"
                                    sr = client.get(svg_url)
                                    ct = sr.headers.get("Content-Type", "image/svg+xml").split(";")[0].strip()
                                    if sr.status_code == 200 and sr.content and len(sr.content) >= 64:
                                        return sr.content, (ct or "image/svg+xml")
                    except Exception:
                        pass
    except Exception:
        pass
    return None


def fetch_verified_company_logo(symbol: str, domain: str = "", name: str = "") -> Optional[Tuple[bytes, str]]:
    sym = symbol.strip().upper().replace(".NS", "").replace(".BO", "")
    if not sym:
        return None

    # Fast path: in-memory cache by symbol
    sym_cache_key = f"logo_v8:{sym}"
    cached = cache.get(sym_cache_key)
    if cached is not None:
        if cached == "__NONE__":
            return None
        return base64.b64decode(cached["b64"]), cached["ct"]

    # Second fast path: persistent disk cache (survives restarts/reloads) — skip stale tiny favicons if v8 miss
    disk = _load_disk_logo(sym)
    if disk is not None:
        data, ct = disk
        is_tiny_raster = "svg" not in (ct or "").lower() and len(data) < 600
        if not is_tiny_raster:
            cache.set(
                sym_cache_key,
                {"b64": base64.b64encode(data).decode("ascii"), "ct": ct},
                ttl_seconds=86400 * 30,
            )
            return data, ct

    # Layer 1: TradingView NSE/BSE official vector SVG logo CDN (covers nearly every Indian stock)
    tv_logo = _fetch_tradingview_nse_logo(sym, name=name)
    if tv_logo is not None:
        data, media_type = tv_logo
        cache.set(
            sym_cache_key,
            {"b64": base64.b64encode(data).decode("ascii"), "ct": media_type},
            ttl_seconds=86400 * 30,
        )
        _save_disk_logo(sym, data, media_type)
        return data, media_type

    # Layer 2: Known domains -> passed domain -> Clearbit Autocomplete -> Screener.in -> Yahoo Finance
    dom = _KNOWN_DOMAINS.get(sym) or _clean_domain(domain) or _discover_domain_for_symbol(sym, name=name)
    if not dom:
        cache.set(sym_cache_key, "__NONE__", ttl_seconds=300)
        return None

    candidates = [
        f"https://unavatar.io/{dom}?fallback=false",
        f"https://t0.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://{dom}&size=128",
        f"https://www.google.com/s2/favicons?domain={dom}&sz=128",
        f"https://icons.duckduckgo.com/ip3/{dom}.ico",
        f"https://www.{dom}/favicon.ico",
    ]

    try:
        with httpx.Client(timeout=4.0, follow_redirects=True, headers={"User-Agent": "Mozilla/5.0"}) as client:
            for url in candidates:
                try:
                    resp = client.get(url)
                    ct = resp.headers.get("Content-Type", "image/png").split(";")[0].strip()
                    if _is_valid_icon(resp.status_code, resp.content, ct):
                        media_type = ct or "image/png"
                        cache.set(
                            sym_cache_key,
                            {"b64": base64.b64encode(resp.content).decode("ascii"), "ct": media_type},
                            ttl_seconds=86400 * 30,
                        )
                        _save_disk_logo(sym, resp.content, media_type)
                        return resp.content, media_type
                except Exception:
                    continue
    except Exception:
        pass

    cache.set(sym_cache_key, "__NONE__", ttl_seconds=300)
    return None
