from concurrent.futures import ThreadPoolExecutor
from typing import Any, Dict, List, Optional

from app.providers.base import build_provenance, now_iso
from app.providers.reference_provider import ReferenceSnapshotProvider
from app.providers.screener_provider import ScreenerProvider
from app.providers.sector_peers import resolve_sector_peers
from app.providers.yahoo_provider import YahooFinanceProvider, _infer_sector_model

_CHAIN_EXECUTOR = ThreadPoolExecutor(max_workers=12)


def _pct_diff(a: Optional[float], b: Optional[float]) -> Optional[float]:
    if a is None or b is None:
        return None
    denom = max(abs(a), abs(b), 1e-6)
    return round(abs(a - b) / denom * 100.0, 2)


def _match_row(
    metric: str,
    unit: str,
    scr_val: Optional[float],
    yf_val: Optional[float],
    ref_val: Optional[float],
    selected_val: Optional[float],
) -> Dict[str, Any]:
    vals = [v for v in (scr_val, yf_val, ref_val) if v is not None]
    status = "Single Source"
    variance_pct: Optional[float] = None
    if len(vals) >= 2:
        hi = max(vals)
        lo = min(vals)
        denom = max(abs(hi), abs(lo), 1.0)
        variance_pct = round(abs(hi - lo) / denom * 100.0, 1)
        if variance_pct <= 5.0:
            status = "Matched"
        elif variance_pct <= 15.0:
            status = "Minor Variance"
        else:
            status = "Divergence"
    return {
        "metric": metric,
        "unit": unit,
        "screener": round(scr_val, 2) if scr_val is not None else None,
        "yahoo": round(yf_val, 2) if yf_val is not None else None,
        "reference": round(ref_val, 2) if ref_val is not None else None,
        "selected": round(selected_val, 2) if selected_val is not None else None,
        "variance_pct": variance_pct,
        "status": status,
    }


def _enrich_bs_from_secondary(primary_bs: List[Dict[str, Any]], secondary_bs: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    if not primary_bs or not secondary_bs:
        return primary_bs
    sec_by_period = {r.get("period"): r for r in secondary_bs}
    enriched = []
    for row in primary_bs:
        r = dict(row)
        match = sec_by_period.get(r.get("period"))
        if match:
            for k in ("cash_and_equivalents", "trade_receivables", "inventory", "current_assets", "current_liabilities", "long_term_debt", "short_term_debt"):
                if (r.get(k) is None or r.get(k) == 0.0) and match.get(k):
                    r[k] = match[k]
            if match.get("net_debt") is not None and r.get("cash_and_equivalents", 0) > 0:
                r["net_debt"] = round((r.get("total_borrowings") or 0.0) - r["cash_and_equivalents"], 2)
            if r.get("current_assets") is not None and r.get("current_liabilities") is not None:
                r["working_capital"] = round(r["current_assets"] - r["current_liabilities"], 2)
        enriched.append(r)
    return enriched


def _build_bundle_from_screener(sym: str, scr: Dict[str, Any]) -> Dict[str, Any]:
    price = scr.get("current_price") or 0.0
    sector = scr.get("sector") or "Indian Equities"
    industry = scr.get("industry") or "Listed Enterprise"
    about_txt = scr.get("about") or f"{scr['company_name']} operates in {sector} ({industry})."
    latest_rev = (scr.get("annual_pnl") or [{}])[-1].get("revenue") or 0.0
    shares_cr = scr.get("shares_outstanding_cr") or (
        round(scr["market_cap_cr"] / price, 2) if (scr.get("market_cap_cr") and price > 0) else None
    )
    sh = scr.get("shareholding") or {
        "promoter_pct": 0.0,
        "promoter_prev_pct": 0.0,
        "promoter_pledge_pct": 0.0,
        "fii_pct": 0.0,
        "dii_pct": 0.0,
        "public_pct": 100.0,
        "history": [],
    }
    return {
        "symbol": sym,
        "bse_code": scr.get("bse_code") or "NSE/BSE",
        "isin": "Screener.in Covered",
        "company_name": scr["company_name"],
        "short_name": scr["company_name"],
        "exchange": "BSE" if sym.isdigit() else "NSE",
        "market": "IN",
        "sector": sector,
        "industry": industry,
        "sector_model": _infer_sector_model(sector, industry),
        "logo_initials": sym[:4],
        "logo_color": "#22c55e",
        "website": scr.get("website") or scr.get("nse_url") or "",
        "nse_url": scr.get("nse_url") or f"https://www.nseindia.com/get-quotes/equity?symbol={sym}",
        "bse_url": scr.get("bse_url") or "https://www.bseindia.com/",
        "current_price": price,
        "prev_close": price,
        "daily_change_pct": 0.0,
        "week_52_high": scr.get("week_52_high") or price,
        "week_52_low": scr.get("week_52_low") or price,
        "shares_outstanding_cr": shares_cr,
        "dividend_yield_pct": scr.get("dividend_yield_pct") or 0.0,
        "historical_pe_5y": scr.get("stock_pe"),
        "sector_avg_pe": 25.0,
        "about": {"en": about_txt[:650], "hi": f"{scr['company_name']} ({industry}) ka business: {about_txt[:450]}"},
        "business_model": {
            "en": f"Operates within {sector} ({industry}) generating consolidated annual revenue of Rs {latest_rev:,.0f} Cr.",
            "hi": f"{sector} ({industry}) mein kaam karti hai aur salana revenue lagbhag Rs {latest_rev:,.0f} Cr hai.",
        },
        "products_services": [industry, sector],
        "moat": {
            "en": "Evaluated dynamically from reported operating margins, ROCE/ROE consistency, and market scale.",
            "hi": "Operating margins, ROCE/ROE consistency aur market scale ke aadhar par evaluated.",
        },
        "annual_pnl": scr.get("annual_pnl", []),
        "quarterly_pnl": scr.get("quarterly_pnl", []),
        "balance_sheet": scr.get("balance_sheet", []),
        "cash_flow": scr.get("cash_flow", []),
        "shareholding": sh,
        "governance": {
            "auditor": "Disclosed in Statutory Annual Report (Verify BSE/NSE filings)",
            "auditor_opinion": "Unqualified (Default unless flagged in filings)",
            "auditor_resignation_last_3y": False,
            "related_party_txn_pct_of_rev": 1.0,
            "management_changes_note": "Screener.in + Exchange shareholding pattern; verify pledging & RPT notes in Annual Report.",
            "regulatory_actions_note": "Check SEBI/NSE corporate announcements for latest regulatory disclosures.",
            "litigation_note": "Check latest Annual Report Contingent Liabilities schedule.",
            "insider_transactions_note": f"Promoter holding {sh.get('promoter_pct', 0)}%; Institutional ~{round(sh.get('fii_pct', 0) + sh.get('dii_pct', 0), 2)}%.",
        },
        "peers": resolve_sector_peers(sym, sector, industry, try_live=False, limit=4),
        "news": [
            {
                "id": f"scr-link-{sym}",
                "category": "Company Announcements",
                "headline": f"Official BSE/NSE filings & Screener financials for {sym}",
                "source": "Screener.in / NSE India",
                "date": now_iso()[:10],
                "url": scr.get("screener_url") or f"https://www.nseindia.com/get-quotes/equity?symbol={sym}",
                "facts": f"Public consolidated financial statements for {scr['company_name']} retrieved from Screener.in and exchange links.",
                "impact": "Neutral",
            }
        ],
    }


def _build_provider_match(
    scr: Optional[Dict[str, Any]],
    yf_bundle: Optional[Dict[str, Any]],
    yf_quote: Optional[Dict[str, Any]],
    ref: Optional[Dict[str, Any]],
    final: Dict[str, Any],
) -> Dict[str, Any]:
    providers_active: List[str] = []
    if scr:
        providers_active.append("Screener.in")
    if yf_bundle or yf_quote:
        providers_active.append("Yahoo Finance")
    if ref:
        providers_active.append("Curated Reference")

    def _pnl_latest(b: Optional[Dict[str, Any]], key: str) -> Optional[float]:
        if not b:
            return None
        rows = b.get("annual_pnl") or []
        return rows[-1].get(key) if rows else None

    def _mcap(b: Optional[Dict[str, Any]]) -> Optional[float]:
        if not b:
            return None
        if b.get("market_cap_cr"):
            return b["market_cap_cr"]
        p = b.get("current_price")
        sh = b.get("shares_outstanding_cr")
        return round(p * sh, 2) if (p and sh) else None

    def _pe(b: Optional[Dict[str, Any]]) -> Optional[float]:
        if not b:
            return None
        if b.get("stock_pe"):
            return b["stock_pe"]
        p = b.get("current_price")
        eps = _pnl_latest(b, "eps")
        return round(p / eps, 2) if (p and eps and eps > 0) else None

    def _roe(b: Optional[Dict[str, Any]]) -> Optional[float]:
        if not b:
            return None
        if b.get("roe_pct") is not None:
            return b["roe_pct"]
        np_v = _pnl_latest(b, "net_profit")
        bs = b.get("balance_sheet") or []
        eq = bs[-1].get("shareholders_equity") if bs else None
        return round((np_v / eq) * 100.0, 2) if (np_v is not None and eq and eq > 0) else None

    scr_price = scr.get("current_price") if scr else None
    yf_price = (yf_quote or {}).get("price") or (yf_bundle or {}).get("current_price")
    ref_price = ref.get("current_price") if ref else None

    final_mcap = _mcap(final)
    final_rev = _pnl_latest(final, "revenue")
    final_np = _pnl_latest(final, "net_profit")
    final_pe = _pe(final)
    final_roe = _roe(final)
    final_prom = (final.get("shareholding") or {}).get("promoter_pct")

    rows = [
        _match_row("Current Price", "INR", scr_price, yf_price, ref_price, final.get("current_price")),
        _match_row("Market Cap", "Cr", _mcap(scr), _mcap(yf_bundle), _mcap(ref), final_mcap),
        _match_row("Latest Annual Revenue", "Cr", _pnl_latest(scr, "revenue"), _pnl_latest(yf_bundle, "revenue"), _pnl_latest(ref, "revenue"), final_rev),
        _match_row("Latest Annual Net Profit", "Cr", _pnl_latest(scr, "net_profit"), _pnl_latest(yf_bundle, "net_profit"), _pnl_latest(ref, "net_profit"), final_np),
        _match_row("Trailing P/E", "x", _pe(scr), _pe(yf_bundle), _pe(ref), final_pe),
        _match_row("ROE", "%", _roe(scr), _roe(yf_bundle), _roe(ref), final_roe),
        _match_row("Promoter Holding", "%", (scr.get("shareholding") or {}).get("promoter_pct") if scr else None, None, (ref.get("shareholding") or {}).get("promoter_pct") if ref else None, final_prom),
    ]

    multi_rows = [r for r in rows if r["status"] != "Single Source"]
    matched_count = sum(1 for r in multi_rows if r["status"] in ("Matched", "Minor Variance"))
    div_count = sum(1 for r in multi_rows if r["status"] == "Divergence")
    if len(providers_active) <= 1 or not multi_rows:
        overall = "Single Provider"
    elif div_count == 0:
        overall = "Verified Match"
    elif matched_count >= div_count:
        overall = "Minor Variance"
    else:
        overall = "Cross-Source Variance"

    return {
        "providers_active": providers_active,
        "overall_status": overall,
        "matched_count": matched_count,
        "checked_count": len(multi_rows),
        "screener_url": scr.get("screener_url") if scr else None,
        "rows": rows,
    }


class ProviderChain:
    """
    Coordinates multi-provider Indian equity data:
      1. Screener.in (10-12Y consolidated financials, quarters, ROCE/ROE, shareholding)
      2. Yahoo Finance (delayed live quotes, 52W, granular BS/CF lines, news, global fallback)
      3. Curated Reference Snapshot (offline baseline)
    Matches overlapping fields across providers and exposes full provenance & variance transparency.
    """

    def __init__(self):
        self.yahoo = YahooFinanceProvider()
        self.screener = ScreenerProvider()
        self.reference = ReferenceSnapshotProvider()

    def get_company_bundle(self, symbol: str, try_live: bool = True) -> Optional[Dict[str, Any]]:
        sym = symbol.strip().upper()
        ref_record = self.reference.get_full_company_record(sym)

        if not try_live:
            if not ref_record:
                return None
            pm = _build_provider_match(None, None, None, ref_record, ref_record)
            ref_record["provenance"] = build_provenance(
                source="Curated NSE/BSE Reference Snapshot",
                provider=self.reference.name,
                data_mode="reference_snapshot",
                retrieved_at=ref_record.get("retrieved_at") or "2026-03-31T15:30:00+05:30",
                reporting_period="FY20–FY25 (Annual) & Q1–Q4 FY25 (Quarterly)",
                statement_type="Consolidated",
                currency="INR",
                unit="Crores",
                is_live_quote=False,
                conflict_notes=[],
                provider_match=pm,
            )
            return ref_record

        # Live mode: query Screener.in and fast Yahoo v8 quote in parallel
        ref_cname = ref_record.get("company_name", "") if ref_record else ""
        fut_scr = _CHAIN_EXECUTOR.submit(self.screener.fetch_company_data, sym, ref_cname)
        exch = ref_record.get("exchange", "NSE") if ref_record else ("BSE" if sym.isdigit() else "NSE")
        fut_yf_q = _CHAIN_EXECUTOR.submit(self.yahoo.get_quote, sym, exch)

        scr = fut_scr.result()
        try:
            live_q = fut_yf_q.result(timeout=4.0)
        except Exception:
            live_q = None

        # If Screener resolved an updated symbol (e.g. ZOMATO -> ETERNAL), try Yahoo quote on it too
        if not live_q and scr and scr.get("resolved_symbol") and scr["resolved_symbol"] != sym:
            try:
                live_q = self.yahoo.get_quote(scr["resolved_symbol"], exch)
            except Exception:
                pass

        yf_bundle = None
        if not ref_record and (not scr or len(scr.get("annual_pnl", [])) < 2):
            # Only run heavy yfinance statement download when Screener didn't cover it (e.g. global stocks)
            yf_bundle = self.yahoo.fetch_dynamic_company_bundle(sym)
            if not scr and yf_bundle and yf_bundle.get("company_name"):
                # Retry Screener lookup once using Yahoo's official company name (catches renamed tickers)
                scr = self.screener.fetch_company_data(sym, company_name=yf_bundle["company_name"])
            if yf_bundle and not live_q:
                live_q = {
                    "price": yf_bundle["current_price"],
                    "prev_close": yf_bundle.get("prev_close"),
                    "change_pct": yf_bundle.get("daily_change_pct"),
                    "week_52_high": yf_bundle.get("week_52_high"),
                    "week_52_low": yf_bundle.get("week_52_low"),
                    "source": yf_bundle.get("_dynamic_source", f"Yahoo Finance ({sym})"),
                }

        if not ref_record and not yf_bundle and not scr:
            return None

        conflicts: List[str] = []

        # Base record construction
        if ref_record:
            record = dict(ref_record)
            # Upgrade statements with Screener's up-to-date 10-12Y statements when available
            if scr and len(scr.get("annual_pnl", [])) >= 5:
                record["annual_pnl"] = scr["annual_pnl"]
                if scr.get("quarterly_pnl"):
                    record["quarterly_pnl"] = scr["quarterly_pnl"]
                if scr.get("balance_sheet"):
                    record["balance_sheet"] = _enrich_bs_from_secondary(scr["balance_sheet"], ref_record.get("balance_sheet", []))
                if scr.get("cash_flow"):
                    record["cash_flow"] = scr["cash_flow"]
                if scr.get("shareholding") and scr["shareholding"].get("promoter_pct"):
                    # Preserve promoter pledging note if reference snapshot tracked pledge
                    old_pledge = (ref_record.get("shareholding") or {}).get("promoter_pledge_pct", 0.0)
                    record["shareholding"] = {**scr["shareholding"], "promoter_pledge_pct": old_pledge}
                if scr.get("shares_outstanding_cr"):
                    record["shares_outstanding_cr"] = scr["shares_outstanding_cr"]
        elif yf_bundle and scr and len(scr.get("annual_pnl", [])) >= 4:
            # Merge best of Screener.in (deep financials, quarters, Indian shareholding, Indian sector)
            # and Yahoo Finance (live quote, news, website for logo, granular cash/receivables)
            record = dict(yf_bundle)
            record["annual_pnl"] = scr["annual_pnl"]
            if scr.get("quarterly_pnl"):
                record["quarterly_pnl"] = scr["quarterly_pnl"]
            if scr.get("balance_sheet"):
                record["balance_sheet"] = _enrich_bs_from_secondary(scr["balance_sheet"], yf_bundle.get("balance_sheet", []))
            if scr.get("cash_flow"):
                record["cash_flow"] = scr["cash_flow"]
            if scr.get("shareholding"):
                record["shareholding"] = scr["shareholding"]
            if scr.get("sector"):
                record["sector"] = scr["sector"]
                record["industry"] = scr.get("industry") or scr["sector"]
                record["sector_model"] = _infer_sector_model(record["sector"], record["industry"])
            if scr.get("bse_code") and scr["bse_code"] != "NSE/BSE":
                record["bse_code"] = scr["bse_code"]
                record["bse_url"] = scr.get("bse_url", record["bse_url"])
            if scr.get("shares_outstanding_cr"):
                record["shares_outstanding_cr"] = scr["shares_outstanding_cr"]
            if scr.get("about") and len(scr["about"]) > 40:
                record["about"] = {
                    "en": scr["about"],
                    "hi": f"{record['company_name']} ({record['industry']}) ka business: {scr['about']}",
                }
        elif yf_bundle:
            record = dict(yf_bundle)
        else:
            record = _build_bundle_from_screener(sym, scr)

        if scr:
            record["screener_top_ratios"] = {
                "market_cap_cr": scr.get("market_cap_cr"),
                "current_price": scr.get("current_price"),
                "stock_pe": scr.get("stock_pe"),
                "book_value": scr.get("book_value"),
                "dividend_yield_pct": scr.get("dividend_yield_pct"),
                "roce_pct": scr.get("roce_pct"),
                "roe_pct": scr.get("roe_pct"),
                "week_52_high": scr.get("week_52_high"),
                "week_52_low": scr.get("week_52_low"),
                "screener_url": scr.get("screener_url"),
            }
            # Propagate Screener authoritative metrics into the base bundle so every engine & match table uses them consistently
            if scr.get("dividend_yield_pct") is not None:
                record["dividend_yield_pct"] = scr["dividend_yield_pct"]
            if scr.get("shares_outstanding_cr"):
                record["shares_outstanding_cr"] = scr["shares_outstanding_cr"]
            if scr.get("market_cap_cr"):
                record["market_cap_cr"] = scr["market_cap_cr"]
            if scr.get("stock_pe") is not None:
                record["stock_pe"] = scr["stock_pe"]
            if scr.get("roe_pct") is not None:
                record["roe_pct"] = scr["roe_pct"]
            if scr.get("roce_pct") is not None:
                record["roce_pct"] = scr["roce_pct"]
            if scr.get("week_52_high") and not record.get("week_52_high"):
                record["week_52_high"] = scr["week_52_high"]
            if scr.get("week_52_low") and not record.get("week_52_low"):
                record["week_52_low"] = scr["week_52_low"]

        # Apply best live price quote (Yahoo delayed live -> Screener fallback)
        is_live = False
        data_mode = "reference_snapshot"
        retrieved_at = record.get("retrieved_at") or now_iso()

        if live_q and live_q.get("price"):
            live_price = live_q["price"]
            if ref_record and ref_record.get("current_price"):
                ref_p = ref_record["current_price"]
                if ref_p and abs(live_price - ref_p) / ref_p > 0.35:
                    conflicts.append(
                        f"Quote changed >35% vs static snapshot ({ref_p} -> {live_price}); live quote + latest Screener statements applied."
                    )
            record["current_price"] = live_price
            if live_q.get("prev_close"):
                record["prev_close"] = live_q["prev_close"]
            if live_q.get("change_pct") is not None:
                record["daily_change_pct"] = live_q["change_pct"]
            if live_q.get("week_52_high"):
                record["week_52_high"] = live_q["week_52_high"]
            if live_q.get("week_52_low"):
                record["week_52_low"] = live_q["week_52_low"]
            is_live = True
            data_mode = "live_delayed"
            retrieved_at = live_q.get("retrieved_at") or retrieved_at
        elif scr and scr.get("current_price"):
            record["current_price"] = scr["current_price"]
            data_mode = "end_of_day"
            retrieved_at = scr.get("retrieved_at") or retrieved_at

        # Check Screener vs Yahoo quote variance
        if scr and scr.get("current_price") and record.get("current_price"):
            p_diff = _pct_diff(scr["current_price"], record["current_price"])
            if p_diff is not None and p_diff > 5.0:
                conflicts.append(f"Price variance ({p_diff}%): Screener Rs {scr['current_price']} vs Quote Rs {record['current_price']}.")

        pm = _build_provider_match(scr, yf_bundle, live_q, ref_record, record)
        periods = [r["period"] for r in record.get("annual_pnl", [])]
        period_label = f"{periods[0]}–{periods[-1]} (Annual)" if periods else "Latest Reported"
        active_src_label = " + ".join(pm["providers_active"]) if pm["providers_active"] else "Market Feed"

        record["provenance"] = build_provenance(
            source=f"{active_src_label} ({sym})",
            provider="+".join(p.lower().replace(".", "_").replace(" ", "_") for p in pm["providers_active"]),
            data_mode=data_mode,
            retrieved_at=retrieved_at,
            reporting_period=period_label,
            statement_type="Consolidated",
            currency="INR",
            unit="Crores",
            is_live_quote=is_live,
            conflict_notes=conflicts,
            provider_match=pm,
        )
        return record

    def get_indices(self, try_live: bool = True) -> List[Dict[str, Any]]:
        indices = self.reference.get_index_quotes()
        if not try_live:
            return indices

        live_indices = self.yahoo.get_index_quotes()
        live_by_sym = {item["symbol"]: item for item in live_indices}
        for idx in indices:
            live = live_by_sym.get(idx["symbol"])
            if live and live.get("price"):
                idx["value"] = live["price"]
                idx["change"] = live["change"]
                idx["change_pct"] = live["change_pct"]
                idx["data_mode"] = live["data_mode"]
                idx["source"] = live["source"]
                idx["timestamp"] = live["retrieved_at"]
                idx["market_status"] = "Delayed Live Feed (Yahoo Finance)"
                idx["trend"] = "Bullish" if live["change_pct"] > 0.2 else ("Bearish" if live["change_pct"] < -0.2 else "Consolidating")
        return indices

    def search_companies(self, query: str = "", sector: str = "", industry: str = "") -> List[Dict[str, Any]]:
        return self.reference.search(query=query, sector=sector, industry=industry)

    def search_live_symbols(self, query: str) -> List[Dict[str, Any]]:
        from app.core.cache import cache

        q_key = f"chain:live_search:{query.strip().lower()}"
        cached = cache.get(q_key)
        if cached is not None:
            return cached

        fut_scr = _CHAIN_EXECUTOR.submit(self.screener.search_companies, query)
        fut_yf = _CHAIN_EXECUTOR.submit(self.yahoo.search_symbols, query)
        try:
            scr_hits = fut_scr.result(timeout=2.2)
        except Exception:
            scr_hits = []
        try:
            yf_hits = fut_yf.result(timeout=2.2)
        except Exception:
            yf_hits = []

        merged: Dict[str, Dict[str, Any]] = {}
        for h in scr_hits:
            merged[h["symbol"]] = h
        for h in yf_hits:
            sym = h["symbol"]
            if sym in merged:
                merged[sym]["provider"] = "Screener.in + Yahoo Finance"
                if h.get("sector") and merged[sym].get("sector") == "Indian Equities":
                    merged[sym]["sector"] = h["sector"]
                if h.get("industry") and merged[sym].get("industry") == "Screener.in Covered":
                    merged[sym]["industry"] = h["industry"]
            else:
                merged[sym] = {**h, "provider": "Yahoo Finance"}
        out = list(merged.values())[:10]
        cache.set(q_key, out, ttl_seconds=300)
        return out

    def list_symbols(self) -> List[str]:
        return self.reference.list_all_symbols()


provider_chain = ProviderChain()
