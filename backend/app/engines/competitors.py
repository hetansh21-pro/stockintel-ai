from typing import Any, Dict, List

from app.engines.fundamentals import analyze_fundamentals
from app.engines.management import analyze_management
from app.engines.ratios import calculate_all_ratios
from app.engines.red_flags import detect_red_flags
from app.engines.scoring import compute_fundamental_score
from app.engines.valuation import compute_valuation


INDUSTRY_PROFILES: Dict[str, Dict[str, Any]] = {
    "it_services": {
        "industry_growth": {"en": "Moderate structural growth (6–10% USD) led by Cloud, AI engineering, and BFSI tech spend.", "hi": "Cloud, AI aur digital modernization se 6–10% steady global growth."},
        "demand": {"en": "Global enterprise IT outsourcing; cyclical sensitivity to US/EU macro budgets.", "hi": "US aur Europe ke enterprise IT budgets par demand depend karti hai."},
        "competition": {"en": "High among Tier-1 Indian peers (TCS, Infosys, HCLTech, Wipro) and global consultancies (Accenture).", "hi": "TCS, Infosys, HCLTech aur Accenture ke beech stiff competition hai."},
        "pricing_power": {"en": "Moderate; higher in AI/cloud consulting, tighter in legacy maintenance renewals.", "hi": "AI/Cloud mein theek pricing power hai, legacy maintenance mein pressure rehta hai."},
        "entry_barriers": {"en": "High at enterprise scale due to talent pool, domain IP, and multi-year client trust.", "hi": "Bade scale par talent, trust aur long-term client relationships naye players ko rokte hain."},
        "risks": {"en": "US recession, GenAI pricing deflation, H-1B visa rules, and INR/USD currency swings.", "hi": "US slowdown, AI automation se billing rate pressure aur currency volatility."},
    },
    "banking": {
        "industry_growth": {"en": "11–14% systemic credit growth aligned with India's nominal GDP expansion.", "hi": "Bharat ki nominal GDP ke saath 11–14% steady credit growth."},
        "demand": {"en": "Strong retail, home loan, SME, and digital payments demand across urban & semi-urban India.", "hi": "Retail, home loans, SME aur digital credit mein strong demand."},
        "competition": {"en": "Intense deposit and prime-borrower competition among private banks, PSU banks, and NBFCs.", "hi": "Deposits aur good-quality borrowers ke liye private/PSU banks aur NBFCs mein kadak competition."},
        "pricing_power": {"en": "Governed by RBI repo cycle and low-cost CASA deposit franchise.", "hi": "CASA ratio aur RBI interest rate cycle se pricing power tay hoti hai."},
        "entry_barriers": {"en": "Very high due to RBI banking licenses, regulatory capital norms, and branch trust.", "hi": "RBI license, capital norms aur branch network ki wajah se entry barriers bahut high hain."},
        "risks": {"en": "Deposit mobilization lag, unsecured credit NPA cycle, and RBI regulatory tightening.", "hi": "Deposit growth slow hona, unsecured loans mein NPA badhna aur RBI rules."},
    },
    "fmcg": {
        "industry_growth": {"en": "Steady 7–10% nominal growth backed by rural recovery and premiumization.", "hi": "Rural demand aur premium products se 7–10% steady growth."},
        "demand": {"en": "Non-cyclical daily consumer staples with gradual urban-rural divergence.", "hi": "Daily-use products hone se demand recession-resistant rehti hai."},
        "competition": {"en": "Rising competition from D2C brands and regional challengers alongside established MNCs.", "hi": "D2C aur regional brands se competition badh raha hai."},
        "pricing_power": {"en": "High in strong category leaders (cigarettes, iconic soaps/foods), though raw material spikes can lag.", "hi": "Strong brands hone par pricing power achhi rehti hai, lekin commodity inflation short-term mein asar daalta hai."},
        "entry_barriers": {"en": "High distribution reach (7–9M outlets) and heavy brand-building spend.", "hi": "Lakho retail dukano tak pahunch aur brand trust banana naye players ke liye mushkil hai."},
        "risks": {"en": "Palm oil/tea/agri inflation, rural slowdown, and tobacco taxation policy.", "hi": "Raw material mehengai, rural demand mein kami aur tax policy changes."},
    },
    "pharma": {
        "industry_growth": {"en": "8–12% growth led by India chronic therapies and US specialty/complex generics.", "hi": "India chronic therapies aur US specialty drugs se 8–12% growth."},
        "demand": {"en": "Defensive healthcare demand; chronic lifestyle diseases drive multi-year volumes.", "hi": "Defensive healthcare demand jo economic cycle par kam depend karti hai."},
        "competition": {"en": "Moderate in branded Indian therapies; intense price erosion in commodity US generics.", "hi": "Branded Indian medicines mein stable hai, US generics mein price pressure rehta hai."},
        "pricing_power": {"en": "Strong in patented specialty drugs and branded chronic drugs; low in generic commodities.", "hi": "Specialty aur branded dawaiyon mein pricing power achhi hai."},
        "entry_barriers": {"en": "High due to R&D investment, USFDA compliance, and doctor prescription stickiness.", "hi": "R&D, USFDA approvals aur doctor trust high entry barriers banate hain."},
        "risks": {"en": "USFDA plant observations/import alerts, NLEM domestic price caps, and patent cliffs.", "hi": "USFDA inspection issues aur domestic price control rules."},
    },
    "auto_manufacturing": {
        "industry_growth": {"en": "6–10% cyclical growth led by SUV mix, EV transition, and freight cycle.", "hi": "SUV demand, EV transition aur freight cycle par aadharit 6–10% growth."},
        "demand": {"en": "Interest-rate and income sensitive; luxury segment depends on global macro (US/EU/China).", "hi": "Interest rates aur global luxury demand (JLR) par depend karta hai."},
        "competition": {"en": "High across PV/EVs with domestic and global OEM launches.", "hi": "PV aur EV segment mein tez competition hai."},
        "pricing_power": {"en": "Stronger in premium SUVs (Range Rover/Defender) than entry-level vehicles.", "hi": "Luxury SUVs mein pricing power achhi hai, mass cars mein kam."},
        "entry_barriers": {"en": "Very high due to manufacturing capex, dealership network, and R&D.", "hi": "Heavy factory capex aur service network bada entry barrier hai."},
        "risks": {"en": "Global trade tariffs, EV capex intensity, steel/aluminium costs, and auto cyclicality.", "hi": "Global tariffs, heavy EV capex aur commodity prices."},
    },
    "industrial_conglomerate": {
        "industry_growth": {"en": "8–12% blended growth across telecom ARPU, organized retail, and energy.", "hi": "Telecom, retail aur energy milakar 8–12% growth potential."},
        "demand": {"en": "Broad Indian consumption & digital adoption tailwinds plus global refining cycles.", "hi": "India ki consumption aur 5G/digital growth se support."},
        "competition": {"en": "Oligopolistic in telecom; fragmented-to-organized shift in retail.", "hi": "Telecom mein 3-player market hai; retail mein organized vs unorganized competition."},
        "pricing_power": {"en": "Improving in telecom; scale-driven in retail; commodity-linked in O2C.", "hi": "Telecom mein ARPU pricing power badh rahi hai, O2C global margins par chalta hai."},
        "entry_barriers": {"en": "Massive capital & spectrum/store-footprint barriers.", "hi": "Bhaari capital aur nationwide network sabse bada barrier hai."},
        "risks": {"en": "Heavy capex cycles, refining margin cyclicality, and regulatory spectrum/retail rules.", "hi": "Heavy capex aur refining cycles."},
    },
    "telecom_leveraged": {
        "industry_growth": {"en": "10–12% sector revenue growth driven by tariff hikes and data upgrades.", "hi": "Tariff hikes aur 4G/5G upgrades se sector revenue badh raha hai."},
        "demand": {"en": "Essential utility-like mobile data demand.", "hi": "Mobile data ek zaroori utility ban chuka hai."},
        "competition": {"en": "Dominated by two stronger balance-sheet leaders (Jio & Bharti Airtel).", "hi": "Jio aur Airtel ke strong balance sheets ke saamne tikna mushkil hai."},
        "pricing_power": {"en": "Sector-wide tariff hikes help, though market-share loss caps gains.", "hi": "Tariff hikes se madad milti hai lekin subscriber loss asar kam karta hai."},
        "entry_barriers": {"en": "Extreme spectrum & tower capex requirements.", "hi": "Spectrum aur network capex bahut zyada hai."},
        "risks": {"en": "Debt/AGR obligations, ongoing equity dilution, and 5G capex funding gaps.", "hi": "Bhaari karz, AGR dues aur network capex ke liye funding risk."},
    },
}


def build_comparison_row(company: Dict[str, Any]) -> Dict[str, Any]:
    fund = analyze_fundamentals(company)
    rat = calculate_all_ratios(company)
    mgmt = analyze_management(company)
    rf = detect_red_flags(company, fund, rat)
    sc = compute_fundamental_score(company, fund, rat, mgmt, rf)
    val = compute_valuation(company, fund, rat)

    cagrs = fund["cagrs"]
    cf_m = fund["cash_flow_metrics"]
    latest_pnl = (fund.get("annual_pnl") or [{}])[-1]
    latest_bs = (fund.get("balance_sheet") or [{}])[-1]
    latest_cf = (fund.get("cash_flow") or [{}])[-1]
    ratios_by_key = {r["key"]: r.get("current_value") for r in rat.get("ratios", [])}

    dcf = val.get("dcf", {})
    mos = dcf.get("margin_of_safety_pct", 0.0)
    high_flags = [f for f in rf if f.get("risk_level") == "High"]

    # Derive stance quickly matching ai_research logic
    q_score = sc.get("quality_only_score", 50.0)
    latest_np = latest_pnl.get("net_profit") or 0.0
    if sc.get("data_coverage_pct", 0) < 60:
        stance = "INSUFFICIENT DATA"
    elif len(high_flags) >= 2 or latest_np < 0 or q_score < 42:
        stance = "AVOID / HIGH RISK"
    elif q_score >= 72:
        if mos >= 15 and val["valuation_status"] == "Potentially Undervalued":
            stance = "BUY CANDIDATE"
        elif val["valuation_status"] == "Potentially Overvalued" or mos <= -18:
            stance = "WAIT FOR BETTER VALUATION"
        else:
            stance = "WATCHLIST" if mos < 5 else "BUY CANDIDATE"
    elif q_score >= 52:
        stance = "WAIT FOR BETTER VALUATION" if val["valuation_status"] == "Potentially Overvalued" else "WATCHLIST"
    else:
        stance = "AVOID / HIGH RISK"

    return {
        "symbol": company["symbol"],
        "short_name": company["short_name"],
        "company_name": company["company_name"],
        "exchange": company.get("exchange", "NSE"),
        "website": company.get("website", ""),
        "logo_initials": company.get("logo_initials", company["symbol"][:3]),
        "logo_color": company.get("logo_color", "#4f46e5"),
        "sector": company["sector"],
        "industry": company["industry"],
        "current_price": company["current_price"],
        "daily_change_pct": company.get("daily_change_pct", 0.0),
        "market_cap_cr": rat["market_cap_cr"],
        "enterprise_value_cr": rat.get("enterprise_value_cr"),
        "revenue_latest_cr": latest_pnl.get("revenue"),
        "net_profit_latest_cr": latest_pnl.get("net_profit"),
        "revenue_growth_3y_pct": cagrs.get("revenue_3y"),
        "revenue_growth_5y_pct": cagrs.get("revenue_5y"),
        "profit_growth_3y_pct": cagrs.get("profit_3y"),
        "profit_growth_5y_pct": cagrs.get("profit_5y"),
        "roe_pct": rat["roe_pct"],
        "roce_pct": rat["roce_pct"],
        "roa_pct": rat["roa_pct"],
        "debt_to_equity": rat["debt_to_equity"],
        "interest_coverage": rat["interest_coverage"],
        "net_debt_cr": latest_bs.get("net_debt"),
        "pe_ratio": rat["pe_ratio"],
        "pb_ratio": rat["pb_ratio"],
        "ev_ebitda": rat["ev_ebitda"],
        "peg_ratio": ratios_by_key.get("peg"),
        "dividend_yield_pct": rat.get("dividend_yield_pct"),
        "opm_pct": rat["opm_pct"],
        "ebitda_margin_pct": ratios_by_key.get("ebitda_margin"),
        "npm_pct": rat["npm_pct"],
        "ocf_latest_cr": cf_m.get("latest_ocf_cr"),
        "fcf_latest_cr": cf_m.get("latest_fcf_cr"),
        "ocf_to_np_pct": latest_cf.get("ocf_to_net_profit_pct"),
        "overall_score": sc["overall_score"],
        "quality_only_score": sc["quality_only_score"],
        "management_score": mgmt["management_quality_score_100"],
        "promoter_holding_pct": mgmt["shareholding"]["promoter_pct"],
        "promoter_pledge_pct": mgmt["shareholding"]["promoter_pledge_pct"],
        "red_flags_count": len(rf),
        "valuation_status": val["valuation_status"],
        "dcf_base_value": dcf.get("intrinsic_value_per_share"),
        "margin_of_safety_pct": mos,
        "investment_stance": stance,
        "strengths": sc.get("strengths", [])[:2],
        "weaknesses": sc.get("weaknesses", [])[:2],
    }


def _best_by(rows: List[Dict[str, Any]], key: str, higher_better: bool = True):
    valid = [r for r in rows if r.get(key) is not None]
    if not valid:
        return None
    return max(valid, key=lambda r: r[key]) if higher_better else min(valid, key=lambda r: r[key])


def analyze_competitors(
    primary_company: Dict[str, Any],
    peer_companies: List[Dict[str, Any]],
) -> Dict[str, Any]:
    all_companies = [primary_company] + [p for p in peer_companies if p["symbol"] != primary_company["symbol"]]
    table = [build_comparison_row(c) for c in all_companies]
    if len(table) > 2:
        # Keep searched company first; rank same-sector peers by Fundamental Score & Market Cap (best peers first)
        primary_row = table[0]
        sorted_peers = sorted(
            table[1:],
            key=lambda r: (r.get("overall_score") or 0.0, r.get("market_cap_cr") or 0.0),
            reverse=True,
        )
        table = [primary_row] + sorted_peers

    insights_en: List[str] = []
    insights_hi: List[str] = []
    category_highlights: List[Dict[str, Any]] = []

    if len(table) >= 2:
        best_roe = _best_by(table, "roe_pct", True)
        best_roce = _best_by(table, "roce_pct", True)
        best_growth = _best_by(table, "profit_growth_3y_pct", True)
        safest_de = _best_by(table, "debt_to_equity", False)
        cheapest_pe = _best_by([r for r in table if (r.get("pe_ratio") or 0) > 0], "pe_ratio", False)
        best_mos = _best_by(table, "margin_of_safety_pct", True)
        best_score = _best_by(table, "overall_score", True)
        best_mgmt = _best_by(table, "management_score", True)

        if best_roe:
            category_highlights.append({
                "pillar": {"en": "Profitability Leader", "hi": "Profitability Leader"},
                "winner": best_roe["short_name"],
                "symbol": best_roe["symbol"],
                "detail": {
                    "en": f"Leads in ROE ({best_roe['roe_pct']}%) and ROCE ({best_roce['roce_pct'] if best_roce else best_roe['roce_pct']}%).",
                    "hi": f"Sabse strong ROE ({best_roe['roe_pct']}%) aur operating efficiency.",
                },
            })
            insights_en.append(f"Profitability: {best_roe['short_name']} leads capital efficiency with {best_roe['roe_pct']}% ROE and {best_roe['opm_pct']}% operating margin.")
            insights_hi.append(f"Profitability: {best_roe['short_name']} ({best_roe['roe_pct']}% ROE, {best_roe['opm_pct']}% OPM) capital efficiency mein sabse aage hai.")

        if best_growth:
            category_highlights.append({
                "pillar": {"en": "Growth Momentum", "hi": "Growth Speed"},
                "winner": best_growth["short_name"],
                "symbol": best_growth["symbol"],
                "detail": {
                    "en": f"3Y Net Profit CAGR at {best_growth['profit_growth_3y_pct']}% (Revenue 3Y CAGR: {best_growth['revenue_growth_3y_pct']}%).",
                    "hi": f"3-year Profit CAGR {best_growth['profit_growth_3y_pct']}% aur Revenue CAGR {best_growth['revenue_growth_3y_pct']}%.",
                },
            })
            insights_en.append(f"Growth: {best_growth['short_name']} delivered the strongest 3Y profit compounding at {best_growth['profit_growth_3y_pct']}% CAGR.")
            insights_hi.append(f"Growth: {best_growth['short_name']} ne 3 saal mein {best_growth['profit_growth_3y_pct']}% CAGR se sabse tez profit growth dikhayi hai.")

        if safest_de:
            category_highlights.append({
                "pillar": {"en": "Balance Sheet Safety", "hi": "Balance Sheet Suraksha"},
                "winner": safest_de["short_name"],
                "symbol": safest_de["symbol"],
                "detail": {
                    "en": f"Lowest Debt-to-Equity at {safest_de['debt_to_equity']}x with OCF of Rs {safest_de['ocf_latest_cr'] or 0:,.0f} Cr.",
                    "hi": f"Sabse kam Debt-to-Equity ({safest_de['debt_to_equity']}x) aur OCF Rs {safest_de['ocf_latest_cr'] or 0:,.0f} Cr.",
                },
            })
            insights_en.append(f"Balance Sheet: {safest_de['short_name']} carries the lowest leverage (Debt/Equity {safest_de['debt_to_equity']}x).")
            insights_hi.append(f"Balance Sheet: {safest_de['short_name']} par sabse kam karz (D/E {safest_de['debt_to_equity']}x) hai.")

        if cheapest_pe:
            category_highlights.append({
                "pillar": {"en": "Valuation Comfort", "hi": "Valuation Comfort"},
                "winner": cheapest_pe["short_name"],
                "symbol": cheapest_pe["symbol"],
                "detail": {
                    "en": f"Trades at lowest P/E ({cheapest_pe['pe_ratio']}x); DCF Margin of Safety: {best_mos['margin_of_safety_pct'] if best_mos else cheapest_pe['margin_of_safety_pct']}%.",
                    "hi": f"Sabse kam P/E ({cheapest_pe['pe_ratio']}x) par available; DCF MoS {cheapest_pe['margin_of_safety_pct']}%.",
                },
            })
            insights_en.append(f"Valuation: {cheapest_pe['short_name']} trades at the lowest trailing P/E ({cheapest_pe['pe_ratio']}x), while DCF Margin of Safety favors {best_mos['short_name'] if best_mos else cheapest_pe['short_name']} ({best_mos['margin_of_safety_pct'] if best_mos else cheapest_pe['margin_of_safety_pct']}%).")
            insights_hi.append(f"Valuation: {cheapest_pe['short_name']} sabse saste P/E ({cheapest_pe['pe_ratio']}x) par hai, aur DCF Margin of Safety {best_mos['short_name'] if best_mos else cheapest_pe['short_name']} ({best_mos['margin_of_safety_pct'] if best_mos else cheapest_pe['margin_of_safety_pct']}%) mein behtar hai.")

        if best_score and best_mgmt:
            insights_en.append(f"Overall & Governance: {best_score['short_name']} scores {best_score['overall_score']}/100 overall ({best_score['investment_stance']}), with {best_mgmt['short_name']} scoring {best_mgmt['management_score']}/100 on governance.")
            insights_hi.append(f"Overall Quality: {best_score['short_name']} ka score {best_score['overall_score']}/100 ({best_score['investment_stance']}) hai aur governance mein {best_mgmt['short_name']} ({best_mgmt['management_score']}/100) strong hai.")

    if not insights_en:
        insights_en.append("Compare profitability, leverage, cash generation, and valuation multiples jointly before drawing conclusions.")
        insights_hi.append("Kisi ek metric se nahi, balki profitability, karz, cash flow aur valuation sabko milakar compare karein.")

    industry_profile = INDUSTRY_PROFILES.get(
        primary_company.get("sector_model", "industrial_conglomerate"),
        INDUSTRY_PROFILES["industrial_conglomerate"],
    )

    sector_name = primary_company.get("sector", "")
    industry_name = primary_company.get("industry", "")

    return {
        "primary_symbol": primary_company["symbol"],
        "sector": sector_name,
        "industry": industry_name,
        "sector_comparison_note": {
            "en": f"Comparing {primary_company['short_name']} strictly within {sector_name} ({industry_name}) against top-ranked sector peers.",
            "hi": f"{primary_company['short_name']} ki tulna sirf {sector_name} ({industry_name}) sector ke best peers ke saath ki gayi hai.",
        },
        "comparison_table": table,
        "category_highlights": category_highlights,
        "industry_analysis": {
            **industry_profile,
            "moat": primary_company.get("moat"),
        },
        "balanced_ai_comparison": {
            "en": " ".join(insights_en) + " Note: No single ratio determines a superior investment; business quality, risk flags, and valuation must be weighed together.",
            "hi": " ".join(insights_hi) + " Note: Sirf ek number dekh kar winner tay nahi kiya ja sakta; business quality, red flags aur valuation dono zaroori hain.",
        },
    }
