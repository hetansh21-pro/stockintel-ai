from __future__ import annotations

import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import httpx
from bs4 import BeautifulSoup

from app.core.cache import cache

IST = timezone(timedelta(hours=5, minutes=30))
_RAW_YAHOO_COOLDOWN_UNTIL = 0.0
_HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
}
_LIVE_HTTP_CLIENT = httpx.Client(
    headers=_HEADERS,
    timeout=2.5,
    limits=httpx.Limits(max_keepalive_connections=12, max_connections=24),
)
_LIVE_ROUTE_CACHE: Dict[str, tuple[str, str]] = {}
_LIVE_TICK_MICRO_CACHE: Dict[str, tuple[float, Dict[str, Any]]] = {}

_RANGE_CONFIG: Dict[str, Dict[str, Any]] = {
    "1m": {"yf_range": "1y", "yf_interval": "1d", "days_slice": 30, "scr_days": 30},
    "6m": {"yf_range": "2y", "yf_interval": "1d", "days_slice": 185, "scr_days": 180},
    "1y": {"yf_range": "2y", "yf_interval": "1d", "days_slice": 366, "scr_days": 365},
    "3y": {"yf_range": "5y", "yf_interval": "1d", "days_slice": 1096, "scr_days": 1095},
    "5y": {"yf_range": "10y", "yf_interval": "1d", "days_slice": 1827, "scr_days": 1825},
    "10y": {"yf_range": "max", "yf_interval": "1wk", "days_slice": 3653, "scr_days": 3650},
    "max": {"yf_range": "max", "yf_interval": "1wk", "days_slice": 20000, "scr_days": 10000},
}


def _downsample(points: List[Dict[str, Any]], max_len: int = 280) -> List[Dict[str, Any]]:
    if len(points) <= max_len:
        return points
    step = (len(points) - 1) / (max_len - 1)
    out = []
    for i in range(max_len - 1):
        out.append(points[int(round(i * step))])
    out.append(points[-1])
    return out


def _fetch_screener_chart(symbol: str, days: int) -> Optional[Dict[str, Any]]:
    sym = symbol.strip().upper().replace(".NS", "").replace(".BO", "")
    cid_cache_key = f"scr:cid:{sym}"
    cid = cache.get(cid_cache_key)
    try:
        with httpx.Client(timeout=8.0, follow_redirects=True, headers=_HEADERS) as client:
            if not cid:
                for u in (
                    f"https://www.screener.in/company/{sym}/consolidated/",
                    f"https://www.screener.in/company/{sym}/",
                ):
                    r = client.get(u)
                    if r.status_code == 200:
                        soup = BeautifulSoup(r.text, "html.parser")
                        el = soup.find(attrs={"data-company-id": True})
                        if el and el.get("data-company-id"):
                            cid = str(el["data-company-id"]).strip()
                            cache.set(cid_cache_key, cid, ttl_seconds=86400)
                            break
                        m = re.search(r'data-company-id=["\'](\d+)["\']', r.text)
                        if m:
                            cid = m.group(1)
                            cache.set(cid_cache_key, cid, ttl_seconds=86400)
                            break
            if not cid:
                return None

            cr = client.get(
                f"https://www.screener.in/api/company/{cid}/chart/",
                params={"q": "Price-DMA50-DMA200-Volume", "days": str(days)},
            )
            if cr.status_code != 200:
                return None
            payload = cr.json()
            datasets = payload.get("datasets") or []
            price_map: Dict[str, float] = {}
            dma50_map: Dict[str, float] = {}
            dma200_map: Dict[str, float] = {}
            vol_map: Dict[str, float] = {}

            for ds in datasets:
                metric = (ds.get("metric") or ds.get("label") or "").lower()
                for pair in ds.get("values") or []:
                    if not isinstance(pair, list) or len(pair) < 2 or pair[1] is None:
                        continue
                    dt_str = str(pair[0])[:10]
                    try:
                        val = float(pair[1])
                    except Exception:
                        continue
                    if "dma50" in metric or "50 dma" in metric:
                        dma50_map[dt_str] = round(val, 2)
                    elif "dma200" in metric or "200 dma" in metric:
                        dma200_map[dt_str] = round(val, 2)
                    elif "volume" in metric:
                        vol_map[dt_str] = round(val, 0)
                    elif "price" in metric:
                        price_map[dt_str] = round(val, 2)

            if len(price_map) < 2:
                return None

            dates = sorted(price_map.keys())
            pts = [
                {
                    "date": d,
                    "price": price_map[d],
                    "dma50": dma50_map.get(d),
                    "dma200": dma200_map.get(d),
                    "volume": vol_map.get(d),
                }
                for d in dates
            ]
            return {"source": f"Screener.in Chart ({sym})", "points": pts}
    except Exception:
        return None


def _fetch_yahoo_v8_chart(symbol: str, yf_range: str, yf_interval: str, days_slice: int) -> Optional[Dict[str, Any]]:
    clean_sym = symbol.strip().upper().replace(".NS", "").replace(".BO", "")
    candidates = [symbol.upper()] if "." in symbol else [f"{clean_sym}.NS", f"{clean_sym}.BO"]

    for ticker in candidates:
        for host in ("query2.finance.yahoo.com", "query1.finance.yahoo.com"):
            try:
                r = httpx.get(
                    f"https://{host}/v8/finance/chart/{ticker}",
                    params={"range": yf_range, "interval": yf_interval},
                    headers={"User-Agent": _HEADERS["User-Agent"]},
                    timeout=5.0,
                )
                if r.status_code == 200:
                    break
            except Exception:
                r = None
        else:
            continue
        if r is None or r.status_code != 200:
            continue
        try:
            res_list = ((r.json().get("chart") or {}).get("result") or [])
            if not res_list:
                continue
            res = res_list[0]
            timestamps = res.get("timestamp") or []
            quote = ((res.get("indicators") or {}).get("quote") or [{}])[0]
            closes = quote.get("close") or []
            vols = quote.get("volume") or []
            if len(timestamps) < 2 or len(closes) < 2:
                continue

            raw_pts: List[Dict[str, Any]] = []
            for idx, ts in enumerate(timestamps):
                c_val = closes[idx] if idx < len(closes) else None
                if c_val is None:
                    continue
                try:
                    p = round(float(c_val), 2)
                except Exception:
                    continue
                if p <= 0:
                    continue
                v_raw = vols[idx] if idx < len(vols) else None
                try:
                    vol = round(float(v_raw), 0) if v_raw is not None else None
                except Exception:
                    vol = None
                dt = datetime.fromtimestamp(ts, tz=IST).strftime("%Y-%m-%d")
                raw_pts.append({"date": dt, "price": p, "volume": vol})

            if len(raw_pts) < 2:
                continue

            # Moving averages (daily uses 50/200 bars; weekly approximates 10/40 weeks)
            w50 = 50 if yf_interval == "1d" else 10
            w200 = 200 if yf_interval == "1d" else 40
            prices_only = [pt["price"] for pt in raw_pts]
            for i in range(len(raw_pts)):
                if i + 1 >= min(w50, len(raw_pts)) and i + 1 >= w50:
                    raw_pts[i]["dma50"] = round(sum(prices_only[i - w50 + 1 : i + 1]) / w50, 2)
                else:
                    raw_pts[i]["dma50"] = None
                if i + 1 >= w200:
                    raw_pts[i]["dma200"] = round(sum(prices_only[i - w200 + 1 : i + 1]) / w200, 2)
                else:
                    raw_pts[i]["dma200"] = None

            if days_slice < 15000:
                cutoff = (datetime.now(IST) - timedelta(days=days_slice)).strftime("%Y-%m-%d")
                sliced = [pt for pt in raw_pts if pt["date"] >= cutoff]
                if len(sliced) >= 2:
                    raw_pts = sliced

            return {"source": f"Yahoo Finance Historical Chart ({ticker})", "points": raw_pts}
        except Exception:
            continue
    return None


def get_stock_price_history(symbol: str, range_key: str = "max") -> Dict[str, Any]:
    sym = symbol.strip().upper()
    rk = (range_key or "max").strip().lower()
    if rk not in _RANGE_CONFIG:
        rk = "max"
    cfg = _RANGE_CONFIG[rk]

    cache_key = f"price_hist:{sym}:{rk}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    # Prefer Screener.in chart first (reliable on cloud & India-adjusted with true 50/200 DMA),
    # or Yahoo v8 chart (longest launch history back to early 2000s / IPO date).
    # Wait: for "max" since launch, Yahoo max goes all the way back to listing (e.g. 2002 for TCS),
    # while Screener max is ~10-15Y. Try Yahoo v8 first, fallback to Screener!
    chart = _fetch_yahoo_v8_chart(sym, cfg["yf_range"], cfg["yf_interval"], cfg["days_slice"])
    if not chart:
        chart = _fetch_screener_chart(sym, cfg["scr_days"])

    if not chart or not chart.get("points"):
        return {
            "symbol": sym,
            "range": rk,
            "source": "Unavailable",
            "points": [],
            "earliest_date": None,
            "earliest_price": None,
            "latest_date": None,
            "latest_price": None,
            "return_pct": None,
            "high_in_range": None,
            "low_in_range": None,
            "latest_dma50": None,
            "latest_dma200": None,
            "trend_note": {
                "en": "Live price history chart is temporarily unavailable for this symbol.",
                "hi": "Is stock ka live price history chart abhi available nahi ho paaya.",
            },
        }

    full_pts = chart["points"]
    sampled = _downsample(full_pts, max_len=280)
    earliest = full_pts[0]
    latest = full_pts[-1]
    prices = [pt["price"] for pt in full_pts]
    ret_pct = (
        round(((latest["price"] - earliest["price"]) / earliest["price"]) * 100.0, 2)
        if earliest["price"] > 0
        else None
    )
    dma50 = latest.get("dma50")
    dma200 = latest.get("dma200")
    cur_p = latest["price"]

    if dma200 is not None:
        above_200 = cur_p >= dma200
        trend_en = (
            f"Since {earliest['date']} (Rs {earliest['price']:,.2f}), price changed {ret_pct:+.1f}% to Rs {cur_p:,.2f}. "
            f"Stock is trading {'ABOVE' if above_200 else 'BELOW'} its 200-DMA (Rs {dma200:,.0f}), indicating a "
            f"{'positive long-term trend' if above_200 else 'weak / cautious long-term trend'}."
        )
        trend_hi = (
            f"{earliest['date']} (Rs {earliest['price']:,.2f}) se lekar abhi tak (Rs {cur_p:,.2f}) stock ne "
            f"{ret_pct:+.1f}% ka return diya hai. Share abhi apni 200-DMA (Rs {dma200:,.0f}) ke "
            f"{'UPAR chal raha hai — matlab lamba trend positive/bullish hai' if above_200 else 'NEECHE chal raha hai — matlab abhi trend kamzor ya consolidation mein hai'}."
        )
    else:
        trend_en = f"From {earliest['date']} (Rs {earliest['price']:,.2f}) to {latest['date']} (Rs {cur_p:,.2f}): {ret_pct:+.1f}% move."
        trend_hi = f"{earliest['date']} (Rs {earliest['price']:,.2f}) se {latest['date']} (Rs {cur_p:,.2f}) tak kul badlav: {ret_pct:+.1f}%."

    result = {
        "symbol": sym,
        "range": rk,
        "source": chart["source"],
        "points": sampled,
        "earliest_date": earliest["date"],
        "earliest_price": earliest["price"],
        "latest_date": latest["date"],
        "latest_price": cur_p,
        "return_pct": ret_pct,
        "high_in_range": max(prices),
        "low_in_range": min(prices),
        "latest_dma50": dma50,
        "latest_dma200": dma200,
        "trend_note": {"en": trend_en, "hi": trend_hi},
    }
    cache.set(cache_key, result, ttl_seconds=900)
    return result


_INDEX_ALIASES: Dict[str, str] = {
    "NIFTY": "^NSEI",
    "NIFTY50": "^NSEI",
    "NIFTY 50": "^NSEI",
    "SENSEX": "^BSESN",
    "BANKNIFTY": "^NSEBANK",
    "NIFTYBANK": "^NSEBANK",
    "NIFTY BANK": "^NSEBANK",
    "NIFTYIT": "^CNXIT",
    "NIFTY IT": "^CNXIT",
    "CNXIT": "^CNXIT",
    "CNXFIN": "NIFTY_FIN_SERVICE.NS",
    "CNXFINANCE": "NIFTY_FIN_SERVICE.NS",
    "NIFTYFIN": "NIFTY_FIN_SERVICE.NS",
    "FINNIFTY": "NIFTY_FIN_SERVICE.NS",
    "INDIAVIX": "^INDIAVIX",
    "INDIA VIX": "^INDIAVIX",
    # Renamed / demerged NSE equities so historical & live charts always resolve
    "TATAMOTORS": "TMPV.NS",
    "TATAMTRDVR": "TMPV.NS",
    "ZOMATO": "ETERNAL.NS",
    "HDFC": "HDFCBANK.NS",
    "LTI": "LTIM.NS",
    "MINDTREE": "LTIM.NS",
    "SRTRANSFIN": "SHRIRAMFIN.NS",
    # Crypto / Digital Currencies (24/7 live via Yahoo Finance)
    "BTC": "BTC-USD",
    "BITCOIN": "BTC-USD",
    "ETH": "ETH-USD",
    "ETHEREUM": "ETH-USD",
    "SOL": "SOL-USD",
    "SOLANA": "SOL-USD",
    "BNB": "BNB-USD",
    "XRP": "XRP-USD",
    "RIPPLE": "XRP-USD",
    "DOGE": "DOGE-USD",
    "DOGECOIN": "DOGE-USD",
    "ADA": "ADA-USD",
    "CARDANO": "ADA-USD",
    "DOT": "DOT-USD",
    "AVAX": "AVAX-USD",
    "LINK": "LINK-USD",
    "LTC": "LTC-USD",
    "SHIB": "SHIB-USD",
    "TRX": "TRX-USD",
    "MATIC": "POL-USD",
    "POL": "POL-USD",
    # Forex & Global Commodities
    "GOLD": "GC=F",
    "XAUUSD": "GC=F",
    "SILVER": "SI=F",
    "XAGUSD": "SI=F",
    "CRUDEOIL": "CL=F",
    "OIL": "CL=F",
    "USDINR": "USDINR=X",
    "EURUSD": "EURUSD=X",
    "GBPUSD": "GBPUSD=X",
}


def _is_crypto_or_fx(ticker: str) -> bool:
    t = (ticker or "").upper()
    return t.endswith("-USD") or t.endswith("-INR") or t.endswith("-USDT") or t.endswith("=X") or t.endswith("=F")


def _resolve_yf_candidates(sym_raw: str) -> List[str]:
    mapped = _INDEX_ALIASES.get(sym_raw)
    if mapped:
        return [mapped]
    if sym_raw.startswith("^") or "." in sym_raw or _is_crypto_or_fx(sym_raw):
        return [sym_raw]
    clean = sym_raw.replace(".NS", "").replace(".BO", "")
    # Prefer NSE/BSE for Indian equities, then bare ticker for US/international stocks (AAPL, NVDA, TSLA, etc.)
    return [f"{clean}.NS", f"{clean}.BO", clean]

_OHLCV_CONFIG: Dict[str, Dict[str, Any]] = {
    "1m": {"yf_interval": "1m", "default_range": "7d", "ttl": 5, "intraday": True, "bucket_min": 0, "group_n": 1},
    "2m": {"yf_interval": "2m", "default_range": "1mo", "ttl": 8, "intraday": True, "bucket_min": 0, "group_n": 1},
    "5m": {"yf_interval": "5m", "default_range": "1mo", "ttl": 10, "intraday": True, "bucket_min": 0, "group_n": 1},
    "15m": {"yf_interval": "15m", "default_range": "1mo", "ttl": 12, "intraday": True, "bucket_min": 0, "group_n": 1},
    "30m": {"yf_interval": "30m", "default_range": "1mo", "ttl": 20, "intraday": True, "bucket_min": 0, "group_n": 1},
    "1h": {"yf_interval": "60m", "default_range": "6mo", "ttl": 25, "intraday": True, "bucket_min": 0, "group_n": 1},
    "1d": {"yf_interval": "1d", "default_range": "2y", "ttl": 45, "intraday": False, "bucket_min": 0, "group_n": 1},
    "1wk": {"yf_interval": "1wk", "default_range": "max", "ttl": 180, "intraday": False, "bucket_min": 0, "group_n": 1},
    "1mo": {"yf_interval": "1mo", "default_range": "max", "ttl": 300, "intraday": False, "bucket_min": 0, "group_n": 1},
}

_YF_INTERVAL_MINUTES: Dict[str, int] = {
    "1m": 1,
    "2m": 2,
    "5m": 5,
    "15m": 15,
    "30m": 30,
    "60m": 60,
}


_FIXED_NSE_HOLIDAYS_MMDD = {"01-26", "05-01", "08-15", "10-02", "12-25"}
_MOVABLE_NSE_HOLIDAYS = {
    # 2025
    "2025-02-26", "2025-03-14", "2025-03-31", "2025-04-10", "2025-04-14",
    "2025-04-18", "2025-08-27", "2025-10-21", "2025-10-22", "2025-11-05",
    # 2026
    "2026-02-15", "2026-03-03", "2026-03-20", "2026-03-26", "2026-03-31",
    "2026-04-03", "2026-04-14", "2026-05-27", "2026-06-26", "2026-09-14",
    "2026-10-20", "2026-11-08", "2026-11-10", "2026-11-24",
    # 2027
    "2027-03-06", "2027-03-10", "2027-03-22", "2027-03-26", "2027-04-14",
    "2027-04-15", "2027-04-19", "2027-09-04", "2027-10-09", "2027-10-29",
    "2027-11-14",
}


def _is_nse_trading_day(dt_ist: datetime) -> bool:
    if dt_ist.weekday() >= 5:
        return False
    ds = dt_ist.strftime("%Y-%m-%d")
    if ds in _MOVABLE_NSE_HOLIDAYS or ds[5:10] in _FIXED_NSE_HOLIDAYS_MMDD:
        return False
    return True


def _is_nse_session_open_now() -> bool:
    now_ist = datetime.now(IST)
    if not _is_nse_trading_day(now_ist):
        return False
    mins = now_ist.hour * 60 + now_ist.minute
    return 555 <= mins < 930


def _snap_ist_bucket_start(ist_sec: int, bucket_min: int) -> int:
    """Aligns an IST-shifted timestamp cleanly to NSE session candle open (09:15 IST + k * bucket_min)."""
    day_start = (ist_sec // 86400) * 86400
    mins_in_day = (ist_sec - day_start) // 60
    if mins_in_day >= 555:
        b_idx = (mins_in_day - 555) // bucket_min
        return day_start + (555 + b_idx * bucket_min) * 60
    step_sec = bucket_min * 60
    return (ist_sec // step_sec) * step_sec


def _resolve_interval_config(interval: str) -> tuple[str, Dict[str, Any]]:
    raw = (interval or "1d").strip().lower()
    if raw == "60m":
        raw = "1h"
    if raw == "1w":
        raw = "1wk"
    if raw in _OHLCV_CONFIG:
        return raw, _OHLCV_CONFIG[raw]

    m = re.match(r"^(\d+)(m|h|d|wk|w|mo)$", raw)
    if not m:
        return "1d", _OHLCV_CONFIG["1d"]

    qty = max(1, int(m.group(1)))
    unit = m.group(2)
    if unit == "w":
        unit = "wk"

    if unit == "m":
        qty = min(qty, 240)
        if qty == 60:
            return "1h", _OHLCV_CONFIG["1h"]
        if f"{qty}m" in _OHLCV_CONFIG:
            k = f"{qty}m"
            return k, _OHLCV_CONFIG[k]
        if qty % 60 == 0 and qty // 60 <= 24:
            return f"{qty}m", {"yf_interval": "60m", "default_range": "6mo", "ttl": 120, "intraday": True, "bucket_min": qty, "group_n": 1}
        if qty % 30 == 0:
            return f"{qty}m", {"yf_interval": "30m", "default_range": "1mo", "ttl": 90, "intraday": True, "bucket_min": qty, "group_n": 1}
        if qty % 15 == 0:
            return f"{qty}m", {"yf_interval": "15m", "default_range": "1mo", "ttl": 60, "intraday": True, "bucket_min": qty, "group_n": 1}
        if qty % 5 == 0:
            return f"{qty}m", {"yf_interval": "5m", "default_range": "1mo", "ttl": 60, "intraday": True, "bucket_min": qty, "group_n": 1}
        if qty % 2 == 0 and qty <= 24:
            return f"{qty}m", {"yf_interval": "2m", "default_range": "1mo", "ttl": 45, "intraday": True, "bucket_min": qty, "group_n": 1}
        return f"{qty}m", {"yf_interval": "1m", "default_range": "7d", "ttl": 30, "intraday": True, "bucket_min": qty, "group_n": 1}

    if unit == "h":
        qty = min(qty, 24)
        if qty == 1:
            return "1h", _OHLCV_CONFIG["1h"]
        return f"{qty}h", {"yf_interval": "60m", "default_range": "6mo", "ttl": 120, "intraday": True, "bucket_min": qty * 60, "group_n": 1}

    if unit == "d":
        qty = min(qty, 30)
        if qty == 1:
            return "1d", _OHLCV_CONFIG["1d"]
        return f"{qty}d", {"yf_interval": "1d", "default_range": "5y", "ttl": 300, "intraday": False, "bucket_min": 0, "group_n": qty}

    if unit == "wk":
        qty = min(qty, 12)
        if qty == 1:
            return "1wk", _OHLCV_CONFIG["1wk"]
        return f"{qty}wk", {"yf_interval": "1wk", "default_range": "max", "ttl": 600, "intraday": False, "bucket_min": 0, "group_n": qty}

    # unit == "mo"
    qty = min(qty, 12)
    if qty == 1:
        return "1mo", _OHLCV_CONFIG["1mo"]
    return f"{qty}mo", {"yf_interval": "1mo", "default_range": "max", "ttl": 900, "intraday": False, "bucket_min": 0, "group_n": qty}


def _aggregate_candles(candles: List[Dict[str, Any]], bucket_min: int, group_n: int, is_intraday: bool) -> List[Dict[str, Any]]:
    """Resamples base OHLCV bars into custom higher timeframes (IST session-aligned for intraday)."""
    if not candles:
        return []
    if is_intraday and bucket_min > 0:
        out: List[Dict[str, Any]] = []
        cur_bucket: Optional[int] = None
        acc: Optional[Dict[str, Any]] = None
        for bar in candles:
            t_sec = int(bar["time"])
            day_start = (t_sec // 86400) * 86400
            mins_in_day = (t_sec - day_start) // 60
            # Align to IST market open 09:15 (555 min) when inside normal session
            if mins_in_day >= 555:
                offset_mins = mins_in_day - 555
                b_idx = offset_mins // bucket_min
                b_start = day_start + (555 + b_idx * bucket_min) * 60
            else:
                step_sec = bucket_min * 60
                b_start = (t_sec // step_sec) * step_sec
            if cur_bucket != b_start or acc is None:
                if acc is not None:
                    out.append(acc)
                dt_label = datetime.fromtimestamp(b_start - 19800, tz=IST).strftime("%Y-%m-%d %H:%M")
                cur_bucket = b_start
                acc = {
                    "time": b_start,
                    "date": dt_label,
                    "open": bar["open"],
                    "high": bar["high"],
                    "low": bar["low"],
                    "close": bar["close"],
                    "volume": float(bar.get("volume") or 0.0),
                }
            else:
                acc["high"] = max(acc["high"], bar["high"])
                acc["low"] = min(acc["low"], bar["low"])
                acc["close"] = bar["close"]
                acc["volume"] = round(acc["volume"] + float(bar.get("volume") or 0.0), 0)
        if acc is not None:
            out.append(acc)
        return out

    if not is_intraday and group_n > 1:
        out = []
        for idx in range(0, len(candles), group_n):
            chunk = candles[idx : idx + group_n]
            if not chunk:
                continue
            out.append({
                "time": chunk[0]["time"],
                "date": chunk[0]["date"],
                "open": chunk[0]["open"],
                "high": max(c["high"] for c in chunk),
                "low": min(c["low"] for c in chunk),
                "close": chunk[-1]["close"],
                "volume": round(sum(float(c.get("volume") or 0.0) for c in chunk), 0),
            })
        return out

    return candles


def get_stock_ohlcv(symbol: str, interval: str = "1d", range_key: str = "", fresh: bool = False) -> Dict[str, Any]:
    """
    Returns full TradingView-ready OHLCV candlesticks (`time`, `date`, `open`, `high`, `low`, `close`, `volume`)
    supporting standard & custom timeframes (`1m`..`240m`, `1h`..`24h`, `1d`..`30d`, `1wk`, `1mo`) so
    technical indicators & Bar Replay practice operate on real bars.
    """
    sym_raw = symbol.strip().upper()
    iv, cfg = _resolve_interval_config(interval)
    rk = (range_key or cfg["default_range"]).strip().lower()
    valid_ranges = {"5d", "7d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "max"}
    if rk not in valid_ranges:
        rk = cfg["default_range"]
    # Respect Yahoo range caps per base resolution so custom smaller intervals don't fail
    if cfg["yf_interval"] == "1m" and rk not in {"5d", "7d"}:
        rk = "7d"
    elif cfg["yf_interval"] in {"2m", "5m", "15m", "30m"} and rk not in {"5d", "7d", "1mo"}:
        rk = "1mo"
    elif cfg["yf_interval"] == "60m" and rk in {"2y", "5y", "10y", "max"}:
        rk = "1y"

    cache_key = f"ohlcv:{sym_raw}:{iv}:{rk}"
    if not fresh:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    candidates = _resolve_yf_candidates(sym_raw)
    is_crypto_fx = any(_is_crypto_or_fx(c) for c in candidates[:1])

    candles: List[Dict[str, Any]] = []
    used_source = "Unavailable"
    is_intraday = bool(cfg["intraday"])
    base_min = _YF_INTERVAL_MINUTES.get(cfg["yf_interval"], 1) if is_intraday else 0

    def _append_snapped_bar(target_list: List[Dict[str, Any]], key_map: Dict[Any, int], unix_s: int, o_val: float, h_val: float, l_val: float, c_val: float, v_val: float) -> None:
        if is_intraday:
            t_val: Any = _snap_ist_bucket_start(int(unix_s) + 19800, base_min)
            d_str = datetime.fromtimestamp(int(t_val) - 19800, tz=IST).strftime("%Y-%m-%d %H:%M")
        else:
            dt_ist = datetime.fromtimestamp(unix_s, tz=IST)
            t_val = dt_ist.strftime("%Y-%m-%d")
            d_str = t_val

        existing_idx = key_map.get(t_val)
        if existing_idx is not None:
            ex = target_list[existing_idx]
            ex["high"] = max(ex["high"], h_val)
            ex["low"] = min(ex["low"], l_val)
            ex["close"] = c_val
            ex["volume"] = max(ex["volume"], v_val) if is_intraday else v_val
            return

        key_map[t_val] = len(target_list)
        target_list.append({
            "time": t_val,
            "date": d_str,
            "open": o_val,
            "high": h_val,
            "low": l_val,
            "close": c_val,
            "volume": v_val,
        })

    global _RAW_YAHOO_COOLDOWN_UNTIL
    if time.monotonic() >= _RAW_YAHOO_COOLDOWN_UNTIL:
        for ticker in candidates:
            for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
                try:
                    r = _LIVE_HTTP_CLIENT.get(
                        f"https://{host}/v8/finance/chart/{ticker}",
                        params={"range": rk, "interval": cfg["yf_interval"]},
                        timeout=6.0,
                    )
                    if r.status_code == 429:
                        _RAW_YAHOO_COOLDOWN_UNTIL = time.monotonic() + 180.0
                        break
                    if r.status_code != 200:
                        continue
                    res_list = (r.json().get("chart") or {}).get("result") or []
                    if not res_list:
                        continue
                    res = res_list[0]
                    timestamps = res.get("timestamp") or []
                    quote = ((res.get("indicators") or {}).get("quote") or [{}])[0]
                    opens = quote.get("open") or []
                    highs = quote.get("high") or []
                    lows = quote.get("low") or []
                    closes = quote.get("close") or []
                    vols = quote.get("volume") or []

                    key_map: Dict[Any, int] = {}
                    parsed: List[Dict[str, Any]] = []
                    for i, ts in enumerate(timestamps):
                        c_raw = closes[i] if i < len(closes) else None
                        if c_raw is None:
                            continue
                        try:
                            c_val = round(float(c_raw), 2)
                            if c_val <= 0:
                                continue
                            o_val = round(float(opens[i]), 2) if (i < len(opens) and opens[i] is not None) else c_val
                            h_val = round(float(highs[i]), 2) if (i < len(highs) and highs[i] is not None) else max(o_val, c_val)
                            l_val = round(float(lows[i]), 2) if (i < len(lows) and lows[i] is not None) else min(o_val, c_val)
                            h_val = max(h_val, o_val, c_val)
                            l_val = min(l_val, o_val, c_val)
                            v_raw = vols[i] if i < len(vols) else None
                            v_val = max(0.0, round(float(v_raw), 0)) if v_raw is not None else 0.0
                        except Exception:
                            continue
                        _append_snapped_bar(parsed, key_map, int(ts), o_val, h_val, l_val, c_val, v_val)

                    if len(parsed) >= 5:
                        candles = parsed
                        used_source = f"Yahoo Finance ({ticker})"
                        break
                except Exception:
                    continue
            if candles or time.monotonic() < _RAW_YAHOO_COOLDOWN_UNTIL:
                break

    # Layer 2: yfinance (curl_cffi impersonation) if raw chart HTTP throttled
    if not candles:
        try:
            import yfinance as yf  # type: ignore

            for ticker in candidates:
                hist = yf.Ticker(ticker).history(period=rk, interval=cfg["yf_interval"])
                if hist is None or hist.empty:
                    continue
                key_map_yf: Dict[Any, int] = {}
                parsed_yf: List[Dict[str, Any]] = []
                for ts_idx, row in hist.iterrows():
                    try:
                        c_val = round(float(row["Close"]), 2)
                        if c_val <= 0:
                            continue
                        o_val = round(float(row["Open"]), 2)
                        h_val = max(o_val, c_val, round(float(row["High"]), 2))
                        l_val = min(o_val, c_val, round(float(row["Low"]), 2))
                        v_val = max(0.0, round(float(row.get("Volume", 0) or 0), 0))
                        _append_snapped_bar(parsed_yf, key_map_yf, int(ts_idx.timestamp()), o_val, h_val, l_val, c_val, v_val)
                    except Exception:
                        continue
                if len(parsed_yf) >= 5:
                    candles = parsed_yf
                    used_source = f"Yahoo Finance ({ticker})"
                    break
        except Exception:
            pass

    # Layer 3: Fallback to Screener closing curve for daily+ if Yahoo was unreachable
    if not candles and not is_intraday and not sym_raw.startswith("^") and sym_raw not in _INDEX_ALIASES:
        scr = _fetch_screener_chart(sym_raw, 1825)
        if scr and scr.get("points"):
            pts = scr["points"]
            prev_c = pts[0]["price"]
            seen_d = set()
            for pt in pts:
                d = pt["date"]
                if d in seen_d:
                    continue
                seen_d.add(d)
                c_val = pt["price"]
                o_val = prev_c
                candles.append({
                    "time": d,
                    "date": d,
                    "open": o_val,
                    "high": max(o_val, c_val),
                    "low": min(o_val, c_val),
                    "close": c_val,
                    "volume": pt.get("volume") or 0.0,
                })
                prev_c = c_val
            used_source = scr["source"]

    if candles and (cfg.get("bucket_min", 0) > 0 or cfg.get("group_n", 1) > 1):
        candles = _aggregate_candles(
            candles,
            bucket_min=int(cfg.get("bucket_min", 0)),
            group_n=int(cfg.get("group_n", 1)),
            is_intraday=is_intraday,
        )
    if candles:
        deduped: Dict[Any, Dict[str, Any]] = {}
        for bar in candles:
            deduped[bar["time"]] = bar
        candles = sorted(
            deduped.values(),
            key=lambda c: int(c["time"]) if is_intraday else str(c["time"]),
        )[-1200:]

    is_indian_session = used_source.endswith(".NS)") or used_source.endswith(".BO)") or sym_raw in {
        "NIFTY", "NIFTY50", "NIFTY 50", "SENSEX", "BANKNIFTY", "NIFTYBANK", "NIFTYIT", "CNXIT", "CNXFIN", "FINNIFTY", "INDIAVIX"
    }
    if candles and is_intraday and is_indian_session and not is_crypto_fx:
        # Remove any stale holiday/weekend zero-range bars Yahoo occasionally emits for NSE/BSE
        candles = [
            b for b in candles
            if _is_nse_trading_day(datetime.fromtimestamp(int(b["time"]) - 19800, tz=IST))
        ] or candles

    should_fold_live = is_crypto_fx or (is_indian_session and _is_nse_session_open_now())
    if candles and is_intraday and should_fold_live:
        step_min_live = int(cfg.get("bucket_min", 0)) or _YF_INTERVAL_MINUTES.get(cfg["yf_interval"], 1)
        try:
            live_q = get_live_price_tick(sym_raw)
            live_p = float(live_q.get("price") or 0)
            mkt_ist = int(live_q.get("market_time_ist") or 0)
            if live_p > 0 and mkt_ist > 0 and step_min_live > 0:
                live_bucket = _snap_ist_bucket_start(mkt_ist, step_min_live)
                mkt_dt = datetime.fromtimestamp(mkt_ist - 19800, tz=IST)
                mkt_mins = mkt_dt.hour * 60 + mkt_dt.minute
                tail_bar = candles[-1]
                tail_t = int(tail_bar["time"])
                if _is_nse_trading_day(mkt_dt) and 555 <= mkt_mins < 930:
                    if live_bucket > tail_t:
                        candles.append({
                            "time": live_bucket,
                            "date": datetime.fromtimestamp(live_bucket - 19800, tz=IST).strftime("%Y-%m-%d %H:%M"),
                            "open": live_p,
                            "high": live_p,
                            "low": live_p,
                            "close": live_p,
                            "volume": 0.0,
                        })
                    elif live_bucket == tail_t:
                        tail_bar["high"] = max(float(tail_bar["high"]), live_p)
                        tail_bar["low"] = min(float(tail_bar["low"]), live_p)
                        tail_bar["close"] = live_p
        except Exception:
            pass

    latest = candles[-1] if candles else None
    prev = candles[-2] if len(candles) >= 2 else latest
    change_pct = (
        round(((latest["close"] - prev["close"]) / prev["close"]) * 100.0, 2)
        if (latest and prev and prev["close"] > 0)
        else 0.0
    )

    step_min = int(cfg.get("bucket_min", 0)) or (_YF_INTERVAL_MINUTES.get(cfg["yf_interval"], 0) if is_intraday else 0)
    out = {
        "symbol": sym_raw,
        "interval": iv,
        "range": rk,
        "is_intraday": is_intraday,
        "step_seconds": step_min * 60 if is_intraday else 0,
        "source": used_source,
        "count": len(candles),
        "latest_close": latest["close"] if latest else None,
        "change_pct": change_pct,
        "candles": candles,
    }
    if candles:
        effective_ttl = min(int(cfg["ttl"]), 4) if is_intraday else int(cfg["ttl"])
        cache.set(cache_key, out, ttl_seconds=effective_ttl)
    return out


def get_live_price_tick(symbol: str) -> Dict[str, Any]:
    """
    Ultra-low-latency live price tick using a persistent HTTP keep-alive pool, cached
    exchange route (.NS/.BO), and 350ms micro-cache (~75-130ms warm upstream round-trip).
    """
    sym_raw = symbol.strip().upper()
    now_mono = time.monotonic()
    micro = _LIVE_TICK_MICRO_CACHE.get(sym_raw)
    if micro is not None and now_mono < micro[0]:
        return micro[1]

    candidates = _resolve_yf_candidates(sym_raw)
    is_crypto_fx = any(_is_crypto_or_fx(c) for c in candidates[:1])

    global _RAW_YAHOO_COOLDOWN_UNTIL
    preferred = _LIVE_ROUTE_CACHE.get(sym_raw)
    attempts: List[tuple[str, str]] = []
    if preferred:
        attempts.append(preferred)
    for ticker in candidates:
        for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
            pair = (ticker, host)
            if pair not in attempts:
                attempts.append(pair)

    if now_mono >= _RAW_YAHOO_COOLDOWN_UNTIL:
        for ticker, host in attempts:
            try:
                r = _LIVE_HTTP_CLIENT.get(
                    f"https://{host}/v8/finance/chart/{ticker}",
                    params={"range": "1d", "interval": "5m"},
                )
                if r.status_code == 429:
                    _RAW_YAHOO_COOLDOWN_UNTIL = time.monotonic() + 180.0
                    break
                if r.status_code != 200:
                    continue
                res_list = (r.json().get("chart") or {}).get("result") or []
                if not res_list:
                    continue
                res = res_list[0]
                meta = res.get("meta") or {}
                quote = ((res.get("indicators") or {}).get("quote") or [{}])[0]
                closes = [float(x) for x in (quote.get("close") or []) if x is not None]
                highs = [float(x) for x in (quote.get("high") or []) if x is not None]
                lows = [float(x) for x in (quote.get("low") or []) if x is not None]
                opens = [float(x) for x in (quote.get("open") or []) if x is not None]
                vols = [float(x) for x in (quote.get("volume") or []) if x is not None]

                price = meta.get("regularMarketPrice") or (closes[-1] if closes else None)
                if not price or float(price) <= 0:
                    continue
                p_val = round(float(price), 2)
                prev_close = meta.get("chartPreviousClose") or meta.get("previousClose") or p_val
                prev_val = round(float(prev_close), 2)
                chg = round(p_val - prev_val, 2)
                chg_pct = round((chg / prev_val) * 100.0, 2) if prev_val > 0 else 0.0
                day_high = round(float(meta.get("regularMarketDayHigh") or (max(highs) if highs else p_val)), 2)
                day_low = round(float(meta.get("regularMarketDayLow") or (min(lows) if lows else p_val)), 2)
                day_open = round(float(opens[0]) if opens else p_val, 2)
                day_vol = round(float(meta.get("regularMarketVolume") or sum(vols)), 0)

                mkt_unix = int(meta.get("regularMarketTime") or time.time())
                mkt_dt_ist = datetime.fromtimestamp(mkt_unix, tz=IST)
                out = {
                    "symbol": sym_raw,
                    "price": p_val,
                    "open": day_open,
                    "high": max(day_high, p_val),
                    "low": min(day_low, p_val),
                    "prev_close": prev_val,
                    "volume": day_vol,
                    "change": chg,
                    "change_pct": chg_pct,
                    "market_time_ist": mkt_unix + 19800,
                    "market_date": mkt_dt_ist.strftime("%Y-%m-%d"),
                    "timestamp_ist": mkt_dt_ist.strftime("%H:%M:%S"),
                    "source": f"Yahoo Live ({ticker})",
                }
                _LIVE_ROUTE_CACHE[sym_raw] = (ticker, host)
                _LIVE_TICK_MICRO_CACHE[sym_raw] = (time.monotonic() + 0.35, out)
                return out
            except Exception:
                continue

    # Layer 2 fast fallback via yfinance fast_info
    try:
        import yfinance as yf  # type: ignore

        for ticker in candidates:
            fi = getattr(yf.Ticker(ticker), "fast_info", None)
            if not fi:
                continue
            lp = fi.get("lastPrice") or fi.get("regularMarketPrice")
            if lp and float(lp) > 0:
                p_val = round(float(lp), 2)
                prev_val = round(float(fi.get("previousClose") or p_val), 2)
                chg = round(p_val - prev_val, 2)
                chg_pct = round((chg / prev_val) * 100.0, 2) if prev_val > 0 else 0.0
                now_unix = int(time.time())
                now_ist = datetime.fromtimestamp(now_unix, tz=IST)
                out = {
                    "symbol": sym_raw,
                    "price": p_val,
                    "open": round(float(fi.get("open") or p_val), 2),
                    "high": round(float(fi.get("dayHigh") or p_val), 2),
                    "low": round(float(fi.get("dayLow") or p_val), 2),
                    "prev_close": prev_val,
                    "volume": round(float(fi.get("lastVolume") or 0), 0),
                    "change": chg,
                    "change_pct": chg_pct,
                    "market_time_ist": now_unix + 19800,
                    "market_date": now_ist.strftime("%Y-%m-%d"),
                    "timestamp_ist": now_ist.strftime("%H:%M:%S"),
                    "source": f"Yahoo Live ({ticker})",
                }
                _LIVE_TICK_MICRO_CACHE[sym_raw] = (time.monotonic() + 0.45, out)
                return out
    except Exception:
        pass

    return {"symbol": sym_raw, "price": None, "source": "Unavailable"}


_BATCH_QUOTES_MICRO_CACHE: Dict[str, tuple[float, Dict[str, Dict[str, Any]]]] = {}


def get_batch_live_ticks(symbols: List[str]) -> Dict[str, Dict[str, Any]]:
    """
    Fetches live watchlist quotes in ONE bulk yfinance session (~0.7-1.4s for 15+ symbols,
    avoiding parallel Yahoo 429 rate-limits) with per-symbol fallback for BSE-only scripts.
    """
    clean_syms: List[str] = []
    seen = set()
    for s in symbols:
        k = (s or "").strip().upper()
        if k and k not in seen:
            seen.add(k)
            clean_syms.append(k)
    clean_syms = clean_syms[:40]
    if not clean_syms:
        return {}

    cache_key = ",".join(clean_syms)
    now_mono = time.monotonic()
    cached = _BATCH_QUOTES_MICRO_CACHE.get(cache_key)
    if cached is not None and now_mono < cached[0]:
        return cached[1]

    sym_to_yf: Dict[str, str] = {}
    for sym in clean_syms:
        mapped = _INDEX_ALIASES.get(sym)
        if mapped:
            sym_to_yf[sym] = mapped
        elif sym.startswith("^") or "." in sym:
            sym_to_yf[sym] = sym
        else:
            clean = sym.replace(".NS", "").replace(".BO", "")
            sym_to_yf[sym] = f"{clean}.NS"

    yf_tickers = list(dict.fromkeys(sym_to_yf.values()))
    results: Dict[str, Dict[str, Any]] = {}
    now_ist_str = datetime.now(IST).strftime("%H:%M:%S")

    try:
        import yfinance as yf  # type: ignore

        bulk = yf.download(
            tickers=yf_tickers,
            period="5d",
            interval="1d",
            group_by="ticker",
            progress=False,
            threads=True,
        )
        single = len(yf_tickers) == 1
        for sym, ytk in sym_to_yf.items():
            try:
                sub = bulk if single else bulk[ytk]
                sub = sub.dropna(subset=["Close"])
                if sub.empty:
                    continue
                last_row = sub.iloc[-1]
                c_val = round(float(last_row["Close"]), 2)
                if c_val <= 0:
                    continue
                prev_val = round(float(sub.iloc[-2]["Close"]), 2) if len(sub) >= 2 else c_val
                chg = round(c_val - prev_val, 2)
                chg_pct = round((chg / prev_val) * 100.0, 2) if prev_val > 0 else 0.0
                results[sym] = {
                    "symbol": sym,
                    "price": c_val,
                    "open": round(float(last_row.get("Open") or c_val), 2),
                    "high": round(float(last_row.get("High") or c_val), 2),
                    "low": round(float(last_row.get("Low") or c_val), 2),
                    "prev_close": prev_val,
                    "volume": max(0.0, round(float(last_row.get("Volume") or 0), 0)),
                    "change": chg,
                    "change_pct": chg_pct,
                    "timestamp_ist": now_ist_str,
                    "source": f"Yahoo Live ({ytk})",
                }
            except Exception:
                continue
    except Exception:
        pass

    # Fallback sequentially only for symbols missing from NSE bulk (e.g. BSE-only)
    for sym in clean_syms:
        if sym not in results:
            results[sym] = get_live_price_tick(sym)

    _BATCH_QUOTES_MICRO_CACHE[cache_key] = (time.monotonic() + 1.8, results)
    return results
