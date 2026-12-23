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
}

_OHLCV_CONFIG: Dict[str, Dict[str, Any]] = {
    "5m": {"yf_interval": "5m", "default_range": "1mo", "ttl": 60, "intraday": True},
    "15m": {"yf_interval": "15m", "default_range": "1mo", "ttl": 60, "intraday": True},
    "1h": {"yf_interval": "60m", "default_range": "6mo", "ttl": 120, "intraday": True},
    "1d": {"yf_interval": "1d", "default_range": "2y", "ttl": 300, "intraday": False},
    "1wk": {"yf_interval": "1wk", "default_range": "max", "ttl": 600, "intraday": False},
    "1mo": {"yf_interval": "1mo", "default_range": "max", "ttl": 900, "intraday": False},
}


def get_stock_ohlcv(symbol: str, interval: str = "1d", range_key: str = "") -> Dict[str, Any]:
    """
    Returns full TradingView-ready OHLCV candlesticks (`time`, `date`, `open`, `high`, `low`, `close`, `volume`)
    without destructive downsampling so technical indicators & Bar Replay practice operate on real bars.
    """
    sym_raw = symbol.strip().upper()
    iv = (interval or "1d").strip().lower()
    if iv not in _OHLCV_CONFIG:
        iv = "1d"
    cfg = _OHLCV_CONFIG[iv]
    rk = (range_key or cfg["default_range"]).strip().lower()
    valid_ranges = {"5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "max"}
    if rk not in valid_ranges:
        rk = cfg["default_range"]

    cache_key = f"ohlcv:{sym_raw}:{iv}:{rk}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    mapped = _INDEX_ALIASES.get(sym_raw)
    if mapped:
        candidates = [mapped]
    elif sym_raw.startswith("^") or "." in sym_raw:
        candidates = [sym_raw]
    else:
        clean = sym_raw.replace(".NS", "").replace(".BO", "")
        candidates = [f"{clean}.NS", f"{clean}.BO"]

    candles: List[Dict[str, Any]] = []
    used_source = "Unavailable"
    is_intraday = bool(cfg["intraday"])

    global _RAW_YAHOO_COOLDOWN_UNTIL
    if time.monotonic() >= _RAW_YAHOO_COOLDOWN_UNTIL:
        for ticker in candidates:
            for host in ("query2.finance.yahoo.com", "query1.finance.yahoo.com"):
                try:
                    r = httpx.get(
                        f"https://{host}/v8/finance/chart/{ticker}",
                        params={"range": rk, "interval": cfg["yf_interval"]},
                        headers={"User-Agent": _HEADERS["User-Agent"]},
                        timeout=7.0,
                    )
                    if r.status_code == 429:
                        _RAW_YAHOO_COOLDOWN_UNTIL = time.monotonic() + 300.0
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

                    seen_keys = set()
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

                        dt_ist = datetime.fromtimestamp(ts, tz=IST)
                        # lightweight-charts: intraday uses IST-shifted Unix seconds so axis shows 09:15..15:30 IST cleanly;
                        # daily+ uses YYYY-MM-DD business day strings (no weekend/DST shifts).
                        t_val: Any = (int(ts) + 19800) if is_intraday else dt_ist.strftime("%Y-%m-%d")
                        if t_val in seen_keys:
                            continue
                        seen_keys.add(t_val)
                        parsed.append({
                            "time": t_val,
                            "date": dt_ist.strftime("%Y-%m-%d %H:%M") if is_intraday else dt_ist.strftime("%Y-%m-%d"),
                            "open": o_val,
                            "high": h_val,
                            "low": l_val,
                            "close": c_val,
                            "volume": v_val,
                        })

                    if len(parsed) >= 5:
                        candles = parsed[-1000:]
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
                seen_keys = set()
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
                        unix_s = int(ts_idx.timestamp())
                        dt_ist = datetime.fromtimestamp(unix_s, tz=IST)
                        t_val: Any = (unix_s + 19800) if is_intraday else dt_ist.strftime("%Y-%m-%d")
                        if t_val in seen_keys:
                            continue
                        seen_keys.add(t_val)
                        parsed_yf.append({
                            "time": t_val,
                            "date": dt_ist.strftime("%Y-%m-%d %H:%M") if is_intraday else dt_ist.strftime("%Y-%m-%d"),
                            "open": o_val,
                            "high": h_val,
                            "low": l_val,
                            "close": c_val,
                            "volume": v_val,
                        })
                    except Exception:
                        continue
                if len(parsed_yf) >= 5:
                    candles = parsed_yf[-1000:]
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

    latest = candles[-1] if candles else None
    prev = candles[-2] if len(candles) >= 2 else latest
    change_pct = (
        round(((latest["close"] - prev["close"]) / prev["close"]) * 100.0, 2)
        if (latest and prev and prev["close"] > 0)
        else 0.0
    )

    out = {
        "symbol": sym_raw,
        "interval": iv,
        "range": rk,
        "is_intraday": is_intraday,
        "source": used_source,
        "count": len(candles),
        "latest_close": latest["close"] if latest else None,
        "change_pct": change_pct,
        "candles": candles,
    }
    if candles:
        cache.set(cache_key, out, ttl_seconds=cfg["ttl"])
    return out


def get_live_price_tick(symbol: str) -> Dict[str, Any]:
    """
    Lightweight live price tick for second-by-second chart updates in Live Mode.
    Short 1s cache avoids duplicate bursts while keeping live market ticks moving smoothly.
    """
    sym_raw = symbol.strip().upper()
    cache_key = f"live_tick:{sym_raw}"
    cached = cache.get(cache_key)
    if cached is not None:
        return cached

    mapped = _INDEX_ALIASES.get(sym_raw)
    if mapped:
        candidates = [mapped]
    elif sym_raw.startswith("^") or "." in sym_raw:
        candidates = [sym_raw]
    else:
        clean = sym_raw.replace(".NS", "").replace(".BO", "")
        candidates = [f"{clean}.NS", f"{clean}.BO"]

    global _RAW_YAHOO_COOLDOWN_UNTIL
    if time.monotonic() >= _RAW_YAHOO_COOLDOWN_UNTIL:
        for ticker in candidates:
            for host in ("query2.finance.yahoo.com", "query1.finance.yahoo.com"):
                try:
                    r = httpx.get(
                        f"https://{host}/v8/finance/chart/{ticker}",
                        params={"range": "1d", "interval": "1m"},
                        headers={"User-Agent": _HEADERS["User-Agent"]},
                        timeout=3.0,
                    )
                    if r.status_code == 429:
                        _RAW_YAHOO_COOLDOWN_UNTIL = time.monotonic() + 300.0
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
                        "timestamp_ist": datetime.now(IST).strftime("%H:%M:%S"),
                        "source": f"Yahoo Live ({ticker})",
                    }
                    cache.set(cache_key, out, ttl_seconds=1)
                    return out
                except Exception:
                    continue
            if time.monotonic() < _RAW_YAHOO_COOLDOWN_UNTIL:
                break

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
                    "timestamp_ist": datetime.now(IST).strftime("%H:%M:%S"),
                    "source": f"Yahoo Live ({ticker})",
                }
                cache.set(cache_key, out, ttl_seconds=1)
                return out
    except Exception:
        pass

    return {"symbol": sym_raw, "price": None, "source": "Unavailable"}
