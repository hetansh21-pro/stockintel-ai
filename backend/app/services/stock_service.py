from concurrent.futures import ThreadPoolExecutor
import time
from typing import Any, Dict, List, Optional

from app.core.cache import cache
from app.engines.ai_research import generate_ai_research_report
from app.engines.competitors import analyze_competitors, build_comparison_row
from app.engines.fundamentals import analyze_fundamentals
from app.engines.growth import analyze_growth
from app.engines.management import analyze_management
from app.engines.ratios import calculate_all_ratios
from app.engines.red_flags import detect_red_flags
from app.engines.scoring import compute_fundamental_score
from app.engines.simple_guide import generate_simple_beginner_guide
from app.engines.valuation import compute_valuation
from app.models.schemas import DCFInputs
from app.providers.chain import provider_chain
from app.providers.news_provider import enrich_news_item_bilingual, fetch_live_news
from app.providers.sector_peers import broad_sector_group, resolve_sector_peers

_PEER_EXECUTOR = ThreadPoolExecutor(max_workers=4)


def get_full_stock_analysis(
    symbol: str,
    try_live: bool = True,
    custom_dcf: Optional[DCFInputs] = None,
) -> Optional[Dict[str, Any]]:
    sym = symbol.strip().upper()
    cache_key = f"analysis:{sym}:{int(try_live)}"
    if custom_dcf is None:
        cached = cache.get(cache_key)
        if cached is not None:
            return cached

    company = provider_chain.get_company_bundle(sym, try_live=try_live)
    if not company:
        return None

    fundamentals = analyze_fundamentals(company)
    ratios = calculate_all_ratios(company)
    growth = analyze_growth(company, fundamentals)
    management = analyze_management(company)
    red_flags = detect_red_flags(company, fundamentals, ratios)
    score = compute_fundamental_score(company, fundamentals, ratios, management, red_flags)
    valuation = compute_valuation(company, fundamentals, ratios, custom_inputs=custom_dcf)

    primary_group = broad_sector_group(company.get("sector", ""), company.get("industry", ""))
    sector_peer_syms = resolve_sector_peers(
        sym,
        company.get("sector", ""),
        company.get("industry", ""),
        curated_symbols=provider_chain.list_symbols(),
        try_live=try_live,
        limit=4,
    )
    # Keep curated peers only if they belong to the same sector family
    curated_peers = company.get("peers", [])
    merged_peer_syms: List[str] = []
    for p_sym in sector_peer_syms + curated_peers:
        clean_p = p_sym.strip().upper()
        if clean_p and clean_p != sym and clean_p not in merged_peer_syms:
            merged_peer_syms.append(clean_p)
    merged_peer_syms = merged_peer_syms[:4]

    # Launch live company news in parallel while computing/fetching sector peers
    news_future = _PEER_EXECUTOR.submit(_build_stock_news, company, try_live)

    peer_bundles: List[Dict[str, Any]] = []
    if merged_peer_syms:
        curated_set = set(provider_chain.list_symbols())
        live_peer_budget = 2
        futures = []
        for p_sym in merged_peer_syms:
            # Avoid rate-limiting Screener on cloud IPs by using instant snapshots for reference peers
            # and capping live non-reference peer lookups to 2 per request.
            use_live_peer = bool(try_live and p_sym not in curated_set and live_peer_budget > 0)
            if use_live_peer:
                live_peer_budget -= 1
            futures.append((p_sym, _PEER_EXECUTOR.submit(provider_chain.get_company_bundle, p_sym, use_live_peer)))

        deadline = time.monotonic() + 5.0
        for p_sym, fut in futures:
            remaining = max(0.15, deadline - time.monotonic())
            try:
                pb = fut.result(timeout=remaining)
            except Exception:
                pb = provider_chain.get_company_bundle(p_sym, try_live=False)
            if not pb:
                continue
            if primary_group != "general":
                peer_group = broad_sector_group(pb.get("sector", ""), pb.get("industry", ""))
                # Ensure same-sector peers (allow rental_business_services <-> industrials_engineering within Industrials)
                if (
                    peer_group != primary_group
                    and not (
                        "industrial" in company.get("sector", "").lower()
                        and "industrial" in pb.get("sector", "").lower()
                    )
                    and not (
                        primary_group in ("rental_business_services", "aerospace_defense", "industrials_engineering")
                        and peer_group in ("rental_business_services", "aerospace_defense", "industrials_engineering")
                    )
                ):
                    continue
            peer_bundles.append(pb)
    competitors = analyze_competitors(company, peer_bundles)

    ai_report = generate_ai_research_report(
        company=company,
        fundamentals=fundamentals,
        ratios_bundle=ratios,
        growth=growth,
        management=management,
        red_flags=red_flags,
        score_result=score,
        valuation=valuation,
        competitors=competitors,
    )
    simple_guide = generate_simple_beginner_guide(
        company=company,
        fundamentals=fundamentals,
        ratios_bundle=ratios,
        growth=growth,
        management=management,
        red_flags=red_flags,
        score_result=score,
        valuation=valuation,
        ai_report=ai_report,
    )

    try:
        resolved_news = news_future.result(timeout=4.5)
    except Exception:
        resolved_news = _build_stock_news(company, try_live=False)

    result = {
        "company": {
            "symbol": company["symbol"],
            "bse_code": company["bse_code"],
            "isin": company["isin"],
            "company_name": company["company_name"],
            "short_name": company["short_name"],
            "exchange": company["exchange"],
            "market": company["market"],
            "sector": company["sector"],
            "industry": company["industry"],
            "sector_model": company["sector_model"],
            "logo_initials": company["logo_initials"],
            "logo_color": company["logo_color"],
            "website": company["website"],
            "nse_url": company["nse_url"],
            "bse_url": company["bse_url"],
            "current_price": company["current_price"],
            "prev_close": company["prev_close"],
            "daily_change_pct": company["daily_change_pct"],
            "week_52_high": company["week_52_high"],
            "week_52_low": company["week_52_low"],
            "shares_outstanding_cr": company["shares_outstanding_cr"],
            "about": company["about"],
            "business_model": company["business_model"],
            "products_services": company["products_services"],
            "moat": company["moat"],
            "screener_top_ratios": company.get("screener_top_ratios"),
            "provenance": company["provenance"],
        },
        "fundamentals": fundamentals,
        "ratios": ratios,
        "growth": growth,
        "management": management,
        "red_flags": red_flags,
        "score": score,
        "valuation": valuation,
        "competitors": competitors,
        "simple_guide": simple_guide,
        "ai_report": ai_report,
        "news": resolved_news,
    }

    if custom_dcf is None:
        # Avoid poison-caching a live Indian equity response for 10 min when Screener temporarily throttled
        is_degraded_in = bool(try_live and company.get("market") == "IN" and not company.get("screener_top_ratios"))
        cache.set(cache_key, result, ttl_seconds=15 if is_degraded_in else 600)
    return result


def _build_stock_news(company: Dict[str, Any], try_live: bool = True) -> List[Dict[str, Any]]:
    items: List[Dict[str, Any]] = []
    seen_heads = set()

    if try_live:
        live_items = fetch_live_news(
            symbol=company["symbol"],
            company_name=company.get("short_name") or company.get("company_name") or company["symbol"],
            limit=8,
        )
        for ln in live_items:
            clean = {k: v for k, v in ln.items() if k != "_sort_ts"}
            items.append(clean)
            seen_heads.add((clean.get("headline") or "")[:40].lower())

    for n in company.get("news", []):
        head_key = (n.get("headline") or "")[:40].lower()
        if head_key in seen_heads:
            continue
        impact = n.get("impact", "Neutral")
        why_en = (
            "Supports long-term earnings visibility and investor confidence."
            if impact == "Positive"
            else ("Increases balance-sheet or dilution monitoring priority." if impact == "Negative" else "Important operational update to track alongside next quarterly numbers.")
        )
        why_hi = (
            "Long-term earnings aur investor confidence ke liye positive sanket."
            if impact == "Positive"
            else ("Balance sheet aur dilution par dhyan rakhna zaroori hai." if impact == "Negative" else "Agle quarterly numbers ke saath is update ko track karein.")
        )
        items.append(
            enrich_news_item_bilingual({
                "id": n["id"],
                "symbol": company["symbol"],
                "company_name": company["short_name"],
                "category": n["category"],
                "headline": n["headline"],
                "source": n["source"],
                "date": n["date"],
                "published_at": n["date"],
                "url": n["url"],
                "verified_facts": n["facts"],
                "ai_interpretation": {
                    "impact": impact,
                    "why_it_matters": {"en": why_en, "hi": why_hi},
                },
                "is_live_news": False,
            })
        )
    items.sort(key=lambda x: x.get("date", ""), reverse=True)
    return items[:12]


def search_stocks_enriched(
    query: str = "",
    sector: str = "",
    industry: str = "",
    try_live: bool = False,
    include_external_search: bool = False,
) -> List[Dict[str, Any]]:
    is_full_catalog = not query and not sector and not industry and not include_external_search
    if is_full_catalog:
        cached_cat = cache.get("catalog_enriched")
        if cached_cat is not None:
            return cached_cat

    matches = provider_chain.search_companies(query=query, sector=sector, industry=industry)
    results = []
    seen_symbols = set()
    for comp in matches:
        # Keep search cards fast using cached/snapshot fundamentals without triggering 60+ peer scrapes
        analysis = get_full_stock_analysis(comp["symbol"], try_live=False)
        if not analysis:
            continue
        c = analysis["company"]
        seen_symbols.add(c["symbol"])
        r = analysis["ratios"]
        s = analysis["score"]
        v = analysis["valuation"]
        results.append({
            "symbol": c["symbol"],
            "bse_code": c["bse_code"],
            "isin": c["isin"],
            "company_name": c["company_name"],
            "short_name": c["short_name"],
            "exchange": c["exchange"],
            "market": c["market"],
            "sector": c["sector"],
            "industry": c["industry"],
            "logo_initials": c["logo_initials"],
            "logo_color": c["logo_color"],
            "website": c.get("website", ""),
            "current_price": c["current_price"],
            "daily_change_pct": c["daily_change_pct"],
            "market_cap_cr": r["market_cap_cr"],
            "pe_ratio": r["pe_ratio"],
            "pb_ratio": r["pb_ratio"],
            "roe_pct": r["roe_pct"],
            "roce_pct": r["roce_pct"],
            "debt_to_equity": r["debt_to_equity"],
            "opm_pct": r["opm_pct"],
            "dividend_yield_pct": r["dividend_yield_pct"],
            "sales_growth_5y": analysis["fundamentals"]["cagrs"].get("revenue_5y"),
            "profit_growth_5y": analysis["fundamentals"]["cagrs"].get("profit_5y"),
            "promoter_holding_pct": analysis["management"]["shareholding"]["promoter_pct"],
            "promoter_pledge_pct": analysis["management"]["shareholding"]["promoter_pledge_pct"],
            "fcf_latest_cr": analysis["fundamentals"]["cash_flow_metrics"].get("latest_fcf_cr"),
            "fundamental_score": s["overall_score"],
            "quality_only_score": s["quality_only_score"],
            "valuation_status": v["valuation_status"],
            "research_label": analysis["ai_report"]["research_label"],
            "investment_stance": analysis["ai_report"]["investment_stance"],
            "data_mode": c["provenance"]["data_mode"],
            "last_updated": c["provenance"]["retrieved_at"],
            "red_flags_count": len(analysis["red_flags"]),
        })

    if is_full_catalog:
        cache.set("catalog_enriched", results, ttl_seconds=600)

    if include_external_search and len(query.strip()) >= 2:
        live_hits = provider_chain.search_live_symbols(query)
        for hit in live_hits:
            if hit["symbol"] in seen_symbols:
                continue
            seen_symbols.add(hit["symbol"])
            cached_live = cache.get(f"analysis:{hit['symbol']}:1")
            if cached_live:
                c2 = cached_live["company"]
                r2 = cached_live["ratios"]
                s2 = cached_live["score"]
                results.append({
                    **hit,
                    "current_price": c2.get("current_price"),
                    "daily_change_pct": c2.get("daily_change_pct"),
                    "market_cap_cr": r2.get("market_cap_cr"),
                    "pe_ratio": r2.get("pe_ratio"),
                    "fundamental_score": s2.get("overall_score"),
                    "data_mode": c2["provenance"]["data_mode"],
                    "last_updated": c2["provenance"]["retrieved_at"],
                })
            else:
                results.append({
                    **hit,
                    "current_price": None,
                    "daily_change_pct": None,
                    "market_cap_cr": None,
                    "pe_ratio": None,
                    "fundamental_score": None,
                    "data_mode": "live_delayed",
                    "last_updated": "Click to load live NSE/BSE analysis",
                })

    return results


def get_research_highlights(
    try_live: bool = False,
    precomputed_stocks: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    all_stocks = precomputed_stocks if precomputed_stocks is not None else search_stocks_enriched(try_live=try_live)
    improving = [s for s in all_stocks if (s["profit_growth_5y"] or 0) >= 12 and s["quality_only_score"] >= 70]
    declining_prof = [s for s in all_stocks if (s["profit_growth_5y"] or 0) < 8 or (s["roe_pct"] or 0) <= 0]
    increasing_debt = [s for s in all_stocks if (s["debt_to_equity"] is None or s["debt_to_equity"] > 0.8)]
    strong_cash = [s for s in all_stocks if (s["fcf_latest_cr"] or 0) > 10000]
    unusual_changes = [s for s in all_stocks if s["red_flags_count"] >= 1]
    return {
        "improving_fundamentals": improving[:4],
        "declining_profitability": declining_prof[:4],
        "increasing_debt": increasing_debt[:4],
        "strong_cash_flows": strong_cash[:4],
        "unusual_financial_changes": unusual_changes[:4],
    }


def compare_multiple_companies(symbols: List[str], try_live: bool = False) -> Dict[str, Any]:
    bundles = []
    for sym in symbols[:5]:
        b = provider_chain.get_company_bundle(sym, try_live=try_live)
        if b is None and not try_live:
            b = provider_chain.get_company_bundle(sym, try_live=True)
        if b:
            bundles.append(b)
    if len(bundles) < 2:
        return {"rows": [], "summary": {"en": "Select 2 to 5 valid stocks to compare.", "hi": "Compare karne ke liye 2 se 5 stocks chunein."}}

    rows = [build_comparison_row(b) for b in bundles]
    comp_analysis = analyze_competitors(bundles[0], bundles[1:])
    return {
        "rows": rows,
        "category_highlights": comp_analysis.get("category_highlights", []),
        "balanced_ai_comparison": comp_analysis["balanced_ai_comparison"],
    }
