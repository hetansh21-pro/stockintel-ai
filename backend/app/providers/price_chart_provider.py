from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

import httpx
from bs4 import BeautifulSoup

from app.core.cache import cache

IST = timezone(timedelta(hours=5, minutes=30))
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
        try:
            r = httpx.get(
                f"https://query1.finance.yahoo.com/v8/finance/chart/{ticker}",
                params={"range": yf_range, "interval": yf_interval},
                headers={"User-Agent": _HEADERS["User-Agent"]},
                timeout=6.0,
            )
            if r.status_code != 200:
                continue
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
