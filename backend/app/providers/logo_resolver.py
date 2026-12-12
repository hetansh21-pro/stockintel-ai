import base64
import hashlib
from typing import Dict, Optional, Tuple

import httpx

from app.core.cache import cache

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


def fetch_verified_company_logo(symbol: str, domain: str = "") -> Optional[Tuple[bytes, str]]:
    sym = symbol.strip().upper().replace(".NS", "").replace(".BO", "")
    dom = _KNOWN_DOMAINS.get(sym) or _clean_domain(domain)
    if not dom:
        return None

    cache_key = f"logo_v2:{sym}:{dom}"
    cached = cache.get(cache_key)
    if cached is not None:
        if cached == "__NONE__":
            return None
        return base64.b64decode(cached["b64"]), cached["ct"]

    candidates = [
        f"https://t0.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://{dom}&size=128",
        f"https://unavatar.io/{dom}?fallback=false",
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
                            cache_key,
                            {"b64": base64.b64encode(resp.content).decode("ascii"), "ct": media_type},
                            ttl_seconds=86400,
                        )
                        return resp.content, media_type
                except Exception:
                    continue
    except Exception:
        pass

    cache.set(cache_key, "__NONE__", ttl_seconds=3600)
    return None
