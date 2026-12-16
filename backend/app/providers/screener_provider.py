import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional, Tuple

import httpx
from bs4 import BeautifulSoup

from app.core.cache import cache
from app.providers.base import MarketDataProvider, now_iso

_SCR_EXECUTOR = ThreadPoolExecutor(max_workers=8)
_SCR_RATE_LOCK = threading.Lock()
_LAST_SCR_REQ_AT = 0.0
_MIN_SCR_GAP_S = 0.35

# Updated / demerged / renamed Indian tickers on Screener.in
_SYMBOL_ALIASES: Dict[str, List[str]] = {
    "TATAMOTORS": ["TMPV", "TMCV", "Tata Motors"],
    "ZOMATO": ["ETERNAL", "Eternal"],
    "MCDOWELL-N": ["UNITDSPR", "United Spirits"],
    "MOTHERSUMI": ["MOTHERSON", "Samvardhana Motherson"],
    "LTI": ["LTIM", "LTIMindtree"],
    "HDFC": ["HDFCBANK", "HDFC Bank"],
    "CADILAHC": ["ZYDUSLIFE", "Zydus Lifesciences"],
    "AMARAJABAT": ["ARE&M", "Amara Raja"],
    "MINDTREE": ["LTIM"],
    "TATAGLOBAL": ["TATACONSUM"],
}

_HEADERS = {
    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
}


def _scr_get(client: httpx.Client, url: str, params: Optional[Dict[str, str]] = None) -> httpx.Response:
    """Rate-paced Screener.in GET with gentle 429 retry backoff so shared cloud IPs avoid throttling."""
    global _LAST_SCR_REQ_AT
    for attempt in range(3):
        with _SCR_RATE_LOCK:
            now = time.monotonic()
            wait_s = _MIN_SCR_GAP_S - (now - _LAST_SCR_REQ_AT)
            if wait_s > 0:
                time.sleep(wait_s)
            _LAST_SCR_REQ_AT = time.monotonic()
        resp = client.get(url, params=params)
        if resp.status_code != 429:
            return resp
        time.sleep(0.8 * (attempt + 1))
    return resp


def _parse_num(raw: str) -> Optional[float]:
    if not raw:
        return None
    s = raw.replace(",", "").replace("₹", "").replace("Cr.", "").replace("%", "").strip()
    if not s or s in ("-", "--", "N/A"):
        return None
    try:
        return round(float(s), 2)
    except Exception:
        return None


def _norm_fy(col_label: str) -> str:
    # "Mar 2026" -> "FY26", "TTM" -> "TTM"
    m = re.search(r"(\d{4})", col_label or "")
    if m:
        return f"FY{m.group(1)[2:]}"
    return (col_label or "").strip()


def _norm_qtr(col_label: str) -> str:
    # "Sep 2026" -> "Sep 26"
    m = re.match(r"([A-Za-z]{3})\s+\d{2}(\d{2})", (col_label or "").strip())
    if m:
        return f"{m.group(1)} {m.group(2)}"
    return (col_label or "").strip()[:10]


def _extract_section_table(soup: BeautifulSoup, section_id: str) -> Tuple[List[str], Dict[str, List[Optional[float]]]]:
    sec = soup.find(id=section_id)
    if not sec:
        return [], {}
    table = sec.find("table")
    if not table:
        return [], {}
    ths = [th.get_text(" ", strip=True) for th in table.select("thead th")]
    cols = ths[1:] if len(ths) > 1 else []
    rows_map: Dict[str, List[Optional[float]]] = {}
    for tr in table.select("tbody tr"):
        tds = [td.get_text(" ", strip=True) for td in tr.select("td")]
        if len(tds) < 2:
            continue
        label = re.sub(r"\s*\+\s*$", "", tds[0]).strip().lower()
        vals = [_parse_num(x) for x in tds[1 : 1 + len(cols)]]
        # Pad if shorter
        while len(vals) < len(cols):
            vals.append(None)
        if label not in rows_map:
            rows_map[label] = vals
    return cols, rows_map


def _pick_series(rows_map: Dict[str, List[Optional[float]]], candidates: List[str], idx: int) -> Optional[float]:
    for c in candidates:
        c_low = c.lower()
        for label, vals in rows_map.items():
            if label == c_low or label.startswith(c_low):
                if idx < len(vals) and vals[idx] is not None:
                    return vals[idx]
    return None


class ScreenerProvider(MarketDataProvider):
    """
    Public Screener.in Indian equity filings & fundamental ratios provider.
    Uses strictly public unauthenticated Screener.in search & company pages.
    """

    name = "screener_in"

    def supports_market(self, market: str) -> bool:
        return market == "IN"

    def get_quote(self, symbol: str, exchange: str = "NSE") -> Optional[Dict[str, Any]]:
        data = self.fetch_company_data(symbol)
        if not data or not data.get("current_price"):
            return None
        return {
            "price": data["current_price"],
            "week_52_high": data.get("week_52_high"),
            "week_52_low": data.get("week_52_low"),
            "data_mode": "end_of_day",
            "source": f"Screener.in ({symbol.upper()})",
            "retrieved_at": data.get("retrieved_at", now_iso()),
        }

    def get_index_quotes(self) -> List[Dict[str, Any]]:
        return []

    def search_companies(self, query: str) -> List[Dict[str, Any]]:
        q = query.strip()
        if len(q) < 2:
            return []
        cache_key = f"scr:search:{q.lower()}"
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

        out: List[Dict[str, Any]] = []
        try:
            with httpx.Client(timeout=6.0, follow_redirects=True, headers=_HEADERS) as client:
                r = client.get("https://www.screener.in/api/company/search/", params={"q": q})
                if r.status_code == 200:
                    data = r.json()
                    for item in data[:8]:
                        url_path = item.get("url") or ""
                        name = (item.get("name") or "").strip()
                        # url format: /company/TCS/consolidated/ or /company/RENTOMOJO/ or /company/544915/
                        m = re.match(r"^/company/([^/]+)/", url_path)
                        if not m or not name:
                            continue
                        slug = m.group(1).upper()
                        out.append({
                            "symbol": slug,
                            "company_name": name,
                            "short_name": name,
                            "exchange": "BSE" if slug.isdigit() else "NSE",
                            "sector": "Indian Equities",
                            "industry": "Screener.in Covered",
                            "screener_url": f"https://www.screener.in{url_path}",
                            "logo_initials": slug[:4],
                            "logo_color": "#22c55e",
                            "website": "",
                            "current_price": None,
                            "daily_change_pct": None,
                            "market_cap_cr": None,
                            "pe_ratio": None,
                            "roe_pct": None,
                            "roce_pct": None,
                            "debt_to_equity": None,
                            "sales_growth_5y": None,
                            "profit_growth_5y": None,
                            "fundamental_score": None,
                            "investment_stance": "ANALYZE",
                            "data_mode": "screener_live_search",
                            "provider": "Screener.in",
                        })
        except Exception:
            pass
        cache.set(cache_key, out, ttl_seconds=300)
        return out

    def _fetch_sync(self, symbol: str, company_name: str = "") -> Optional[Dict[str, Any]]:
        sym = symbol.strip().upper().replace(".NS", "").replace(".BO", "")
        if not sym:
            return None

        cand_syms = [sym] + [a for a in _SYMBOL_ALIASES.get(sym, []) if " " not in a]
        urls_to_try: List[str] = []
        for cs in cand_syms:
            urls_to_try.append(f"https://www.screener.in/company/{cs}/consolidated/")
            urls_to_try.append(f"https://www.screener.in/company/{cs}/")

        search_queries = [sym]
        for a in _SYMBOL_ALIASES.get(sym, []):
            if a not in search_queries:
                search_queries.append(a)
        if company_name and company_name.strip() and company_name.strip() not in search_queries:
            clean_name = re.sub(r"\b(Ltd\.?|Limited|India|Industries)\b", "", company_name, flags=re.I).strip()
            if len(clean_name) >= 3:
                search_queries.append(clean_name)

        html = ""
        used_url = ""
        try:
            with httpx.Client(timeout=12.0, follow_redirects=True, headers=_HEADERS) as client:
                for u in urls_to_try:
                    resp = _scr_get(client, u)
                    if resp.status_code == 200 and 'id="top-ratios"' in resp.text:
                        # If consolidated has empty profit-loss sales, try standalone
                        if u.endswith("/consolidated/") and 'id="profit-loss"' in resp.text:
                            soup_check = BeautifulSoup(resp.text, "html.parser")
                            pl_cols, pl_rows = _extract_section_table(soup_check, "profit-loss")
                            if not pl_cols or not pl_rows:
                                continue
                        html = resp.text
                        used_url = str(resp.url)
                        break

                # Fallback: resolve Screener URL via Screener search API (renamed tickers or company name)
                if not html:
                    for sq in search_queries[:3]:
                        sr = _scr_get(client, "https://www.screener.in/api/company/search/", params={"q": sq})
                        if sr.status_code != 200:
                            continue
                        for item in (sr.json() or [])[:3]:
                            upath = item.get("url") or ""
                            if not upath.startswith("/company/"):
                                continue
                            cand_urls = [f"https://www.screener.in{upath}"]
                            if upath.endswith("/consolidated/"):
                                cand_urls.append(f"https://www.screener.in{upath.replace('/consolidated/', '/')}")
                            for cu in cand_urls:
                                resp = _scr_get(client, cu)
                                if resp.status_code == 200 and 'id="top-ratios"' in resp.text:
                                    html = resp.text
                                    used_url = str(resp.url)
                                    break
                            if html:
                                break
                        if html:
                            break
        except Exception:
            return None

        if not html:
            return None

        soup = BeautifulSoup(html, "html.parser")
        h1 = soup.find("h1")
        company_name = h1.get_text(" ", strip=True) if h1 else sym

        # Top Ratios
        top_ratios: Dict[str, str] = {}
        for li in soup.select("#top-ratios li"):
            k_el = li.select_one(".name")
            v_el = li.select_one(".value")
            if k_el and v_el:
                top_ratios[k_el.get_text(" ", strip=True).lower()] = v_el.get_text(" ", strip=True)

        market_cap_cr = _parse_num(top_ratios.get("market cap", ""))
        current_price = _parse_num(top_ratios.get("current price", ""))
        stock_pe = _parse_num(top_ratios.get("stock p/e", ""))
        book_value = _parse_num(top_ratios.get("book value", ""))
        div_yield_pct = _parse_num(top_ratios.get("dividend yield", ""))
        roce_pct = _parse_num(top_ratios.get("roce", ""))
        roe_pct = _parse_num(top_ratios.get("roe", ""))

        high_52w, low_52w = None, None
        hl_raw = top_ratios.get("high / low", "")
        if "/" in hl_raw:
            parts = hl_raw.split("/")
            high_52w = _parse_num(parts[0])
            low_52w = _parse_num(parts[1])

        # Links (BSE code, NSE URL)
        bse_code = "NSE/BSE"
        bse_url = "https://www.bseindia.com/"
        nse_url = f"https://www.nseindia.com/get-quotes/equity?symbol={sym}"
        website = ""
        for a in soup.select(".company-info a[href]"):
            href = a.get("href") or ""
            txt = a.get_text(" ", strip=True).lower()
            if "bseindia.com" in href:
                bse_url = href
                m_bse = re.search(r"/(\d{5,6})/?$", href)
                if m_bse:
                    bse_code = m_bse.group(1)
            elif "nseindia.com" in href:
                nse_url = href
            elif txt == "website" and "google." not in href:
                website = href

        # Sector & Industry breadcrumbs
        crumbs = [a.get_text(" ", strip=True) for a in soup.select("#peers p.sub a")]
        sector = crumbs[0] if len(crumbs) >= 1 else ""
        industry = crumbs[-1] if len(crumbs) >= 1 else ""

        about_el = soup.select_one(".company-profile .about p")
        about_text = re.sub(r"\[\d+\]", "", about_el.get_text(" ", strip=True)).strip() if about_el else ""

        # Annual Profit & Loss
        pl_cols, pl_rows = _extract_section_table(soup, "profit-loss")
        annual_pnl: List[Dict[str, Any]] = []
        for idx, col_raw in enumerate(pl_cols):
            if col_raw.upper() == "TTM":
                continue
            period = _norm_fy(col_raw)
            rev = _pick_series(pl_rows, ["sales", "revenue"], idx)
            exp = _pick_series(pl_rows, ["expenses"], idx)
            op_profit = _pick_series(pl_rows, ["operating profit", "financing profit"], idx)
            opm_pct = _pick_series(pl_rows, ["opm", "financing margin"], idx)
            other_inc = _pick_series(pl_rows, ["other income"], idx) or 0.0
            interest = _pick_series(pl_rows, ["interest"], idx) or 0.0
            dep = _pick_series(pl_rows, ["depreciation"], idx) or 0.0
            pbt = _pick_series(pl_rows, ["profit before tax"], idx)
            tax_pct = _pick_series(pl_rows, ["tax"], idx)
            net_profit = _pick_series(pl_rows, ["net profit"], idx)
            eps = _pick_series(pl_rows, ["eps in rs"], idx)
            if rev is None and net_profit is None:
                continue
            ebit = round(op_profit + other_inc - dep, 2) if op_profit is not None else pbt
            tax_cr = round((pbt or 0.0) * (tax_pct / 100.0), 2) if (pbt is not None and tax_pct is not None) else 0.0
            npm_pct = round((net_profit / rev) * 100.0, 2) if (rev and rev > 0 and net_profit is not None) else None
            if opm_pct is None and rev and rev > 0 and op_profit is not None:
                opm_pct = round((op_profit / rev) * 100.0, 2)
            annual_pnl.append({
                "period": period,
                "revenue": rev,
                "operating_expenses": exp,
                "operating_profit": op_profit,
                "ebitda": op_profit,
                "depreciation": dep,
                "ebit": ebit,
                "interest": interest,
                "other_income": other_inc,
                "pbt": pbt,
                "tax": tax_cr,
                "net_profit": net_profit,
                "eps": eps,
                "opm_pct": opm_pct,
                "npm_pct": npm_pct,
                "is_corporate_action_adjusted": True,
            })

        # Quarterly P&L
        q_cols, q_rows = _extract_section_table(soup, "quarters")
        quarterly_pnl: List[Dict[str, Any]] = []
        for idx, col_raw in enumerate(q_cols):
            period = _norm_qtr(col_raw)
            rev = _pick_series(q_rows, ["sales", "revenue"], idx)
            op_profit = _pick_series(q_rows, ["operating profit", "financing profit"], idx)
            opm_pct = _pick_series(q_rows, ["opm", "financing margin"], idx)
            interest = _pick_series(q_rows, ["interest"], idx) or 0.0
            pbt = _pick_series(q_rows, ["profit before tax"], idx)
            net_profit = _pick_series(q_rows, ["net profit"], idx)
            eps = _pick_series(q_rows, ["eps in rs"], idx)
            if rev is None and net_profit is None:
                continue
            prev_q = quarterly_pnl[-1] if quarterly_pnl else None
            sales_qoq = (
                round(((rev - prev_q["revenue"]) / abs(prev_q["revenue"])) * 100.0, 2)
                if (prev_q and prev_q.get("revenue") and abs(prev_q["revenue"]) > 0 and rev is not None)
                else None
            )
            profit_qoq = (
                round(((net_profit - prev_q["net_profit"]) / abs(prev_q["net_profit"])) * 100.0, 2)
                if (prev_q and prev_q.get("net_profit") is not None and abs(prev_q["net_profit"]) > 0 and net_profit is not None)
                else None
            )
            quarterly_pnl.append({
                "period": period,
                "revenue": rev,
                "operating_profit": op_profit,
                "opm_pct": opm_pct,
                "interest": interest,
                "pbt": pbt,
                "net_profit": net_profit,
                "eps": eps,
                "sales_growth_qoq_pct": sales_qoq,
                "profit_growth_qoq_pct": profit_qoq,
            })
        quarterly_pnl = quarterly_pnl[-8:]

        # Estimate shares_cr cleanly from Market Cap & Price
        shares_cr = (
            round(market_cap_cr / current_price, 2)
            if (market_cap_cr and current_price and current_price > 0)
            else None
        )

        # Balance Sheet (skip mid-year Sep column if aligning with FY columns, or keep annual Mar cols)
        bs_cols, bs_rows = _extract_section_table(soup, "balance-sheet")
        balance_sheet: List[Dict[str, Any]] = []
        for idx, col_raw in enumerate(bs_cols):
            # Prefer annual FY columns aligned with annual_pnl
            if not col_raw.lower().startswith("mar") and any(c.lower().startswith("mar") for c in bs_cols):
                continue
            period = _norm_fy(col_raw)
            sc = _pick_series(bs_rows, ["equity capital"], idx) or 0.0
            reserves = _pick_series(bs_rows, ["reserves"], idx) or 0.0
            eq = round(sc + reserves, 2)
            debt = _pick_series(bs_rows, ["borrowings"], idx) or 0.0
            other_liab = _pick_series(bs_rows, ["other liabilities"], idx) or 0.0
            tot_assets = _pick_series(bs_rows, ["total assets"], idx)
            fixed_assets = _pick_series(bs_rows, ["fixed assets"], idx) or 0.0
            other_assets = _pick_series(bs_rows, ["other assets"], idx) or 0.0
            inv_assets = _pick_series(bs_rows, ["investments"], idx) or 0.0
            bvps = round(eq / shares_cr, 2) if (shares_cr and shares_cr > 0) else book_value
            balance_sheet.append({
                "period": period,
                "share_capital": sc,
                "reserves": reserves,
                "shareholders_equity": eq,
                "long_term_debt": debt,
                "short_term_debt": 0.0,
                "total_borrowings": debt,
                "total_liabilities": round(debt + other_liab, 2),
                "fixed_assets": fixed_assets,
                "current_assets": other_assets,
                "cash_and_equivalents": round(inv_assets * 0.25, 2) if inv_assets > 0 else 0.0,
                "trade_receivables": 0.0,
                "inventory": 0.0,
                "current_liabilities": other_liab,
                "total_assets": tot_assets,
                "working_capital": round(other_assets - other_liab, 2),
                "contingent_liabilities": 0.0,
                "shares_outstanding_cr": shares_cr or 10.0,
                "net_debt": debt,
                "book_value_per_share": bvps,
            })

        # Cash Flow
        cf_cols, cf_rows = _extract_section_table(soup, "cash-flow")
        pnl_by_yr = {r["period"]: r for r in annual_pnl}
        cash_flow: List[Dict[str, Any]] = []
        for idx, col_raw in enumerate(cf_cols):
            period = _norm_fy(col_raw)
            ocf = _pick_series(cf_rows, ["cash from operating activity"], idx)
            icf = _pick_series(cf_rows, ["cash from investing activity"], idx)
            fcf_fin = _pick_series(cf_rows, ["cash from financing activity"], idx)
            net_cf = _pick_series(cf_rows, ["net cash flow"], idx)
            fcf = _pick_series(cf_rows, ["free cash flow"], idx)
            capex = round(max(0.0, ocf - fcf), 2) if (ocf is not None and fcf is not None) else (round(abs(icf), 2) if icf is not None and icf < 0 else 0.0)
            np_match = pnl_by_yr.get(period, {}).get("net_profit")
            ocf_np = round((ocf / np_match) * 100.0, 2) if (ocf is not None and np_match and np_match > 0) else None
            cash_flow.append({
                "period": period,
                "operating_cash_flow": ocf,
                "investing_cash_flow": icf,
                "financing_cash_flow": fcf_fin,
                "capex": capex,
                "free_cash_flow": fcf,
                "net_cash_flow": net_cf,
                "ocf_to_net_profit_pct": ocf_np,
            })

        # Shareholding Pattern
        sh_cols, sh_rows = _extract_section_table(soup, "shareholding")
        sh_history: List[Dict[str, Any]] = []
        promoter_pct = 0.0
        promoter_prev_pct = 0.0
        fii_pct = 0.0
        dii_pct = 0.0
        public_pct = 0.0
        if sh_cols and sh_rows:
            # Deduplicate repeated quarterly header block on Screener (Screener renders quarterly + yearly)
            seen_q = min(len(sh_cols), 12)
            for idx in range(seen_q):
                p_lbl = _norm_qtr(sh_cols[idx])
                pr = _pick_series(sh_rows, ["promoters"], idx)
                fi = _pick_series(sh_rows, ["fiis"], idx) or 0.0
                di = _pick_series(sh_rows, ["diis"], idx) or 0.0
                pb = _pick_series(sh_rows, ["public"], idx) or 0.0
                if pr is None and fi == 0 and di == 0 and pb == 0:
                    continue
                sh_history.append({
                    "period": p_lbl,
                    "promoter": pr or 0.0,
                    "fii": fi,
                    "dii": di,
                    "public": pb,
                    "pledge": 0.0,
                })
            if sh_history:
                latest_sh = sh_history[-1]
                prev_sh = sh_history[-2] if len(sh_history) >= 2 else latest_sh
                promoter_pct = latest_sh["promoter"]
                promoter_prev_pct = prev_sh["promoter"]
                fii_pct = latest_sh["fii"]
                dii_pct = latest_sh["dii"]
                public_pct = latest_sh["public"]
                sh_history = sh_history[-4:]

        m_slug = re.search(r"/company/([^/]+)/", used_url or "")
        resolved_sym = m_slug.group(1).upper() if m_slug else sym

        return {
            "symbol": sym,
            "resolved_symbol": resolved_sym,
            "company_name": company_name,
            "bse_code": bse_code,
            "bse_url": bse_url,
            "nse_url": nse_url,
            "website": website,
            "screener_url": used_url,
            "sector": sector,
            "industry": industry,
            "about": about_text,
            "current_price": current_price,
            "market_cap_cr": market_cap_cr,
            "week_52_high": high_52w,
            "week_52_low": low_52w,
            "stock_pe": stock_pe,
            "book_value": book_value,
            "dividend_yield_pct": div_yield_pct,
            "roce_pct": roce_pct,
            "roe_pct": roe_pct,
            "shares_outstanding_cr": shares_cr,
            "annual_pnl": annual_pnl,
            "quarterly_pnl": quarterly_pnl,
            "balance_sheet": balance_sheet,
            "cash_flow": cash_flow,
            "shareholding": {
                "promoter_pct": promoter_pct,
                "promoter_prev_pct": promoter_prev_pct,
                "promoter_pledge_pct": 0.0,
                "fii_pct": fii_pct,
                "dii_pct": dii_pct,
                "public_pct": public_pct,
                "history": sh_history,
            } if sh_history else None,
            "retrieved_at": now_iso(),
        }

    def fetch_company_data(self, symbol: str, company_name: str = "") -> Optional[Dict[str, Any]]:
        sym = symbol.strip().upper().replace(".NS", "").replace(".BO", "")
        cache_key = f"scr:bundle:{sym}"
        cached = cache.get(cache_key)
        if cached is not None:
            return None if cached == "__NONE__" else cached

        future = _SCR_EXECUTOR.submit(self._fetch_sync, sym, company_name)
        try:
            res = future.result(timeout=18.0)
            if res is not None:
                cache.set(cache_key, res, ttl_seconds=900)
            else:
                cache.set(cache_key, "__NONE__", ttl_seconds=3)
            return res
        except Exception:
            return None
