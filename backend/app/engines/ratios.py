from typing import Any, Dict, List, Optional

from app.engines.fundamentals import calc_cagr


SECTOR_BENCHMARKS: Dict[str, Dict[str, float]] = {
    "it_services": {
        "roe": 22.0,
        "roce": 26.0,
        "roa": 16.0,
        "ebitda_margin": 24.0,
        "opm": 22.0,
        "npm": 16.0,
        "pe": 27.5,
        "pb": 7.5,
        "ev_ebitda": 18.0,
        "ps": 4.8,
        "current_ratio": 2.2,
        "debt_to_equity": 0.15,
        "interest_coverage": 25.0,
        "asset_turnover": 1.35,
    },
    "banking": {
        "roe": 15.0,
        "roce": 11.0,
        "roa": 1.6,
        "ebitda_margin": 42.0,
        "opm": 42.0,
        "npm": 19.0,
        "pe": 17.5,
        "pb": 2.6,
        "ev_ebitda": 0.0,
        "ps": 4.2,
        "current_ratio": 0.0,
        "debt_to_equity": 6.5,
        "interest_coverage": 1.5,
        "asset_turnover": 0.09,
    },
    "fmcg": {
        "roe": 28.0,
        "roce": 35.0,
        "roa": 18.0,
        "ebitda_margin": 25.0,
        "opm": 24.0,
        "npm": 16.5,
        "pe": 42.0,
        "pb": 12.0,
        "ev_ebitda": 28.0,
        "ps": 7.5,
        "current_ratio": 1.4,
        "debt_to_equity": 0.1,
        "interest_coverage": 30.0,
        "asset_turnover": 1.25,
    },
    "pharma": {
        "roe": 16.0,
        "roce": 18.0,
        "roa": 11.0,
        "ebitda_margin": 25.0,
        "opm": 24.0,
        "npm": 15.0,
        "pe": 34.5,
        "pb": 5.2,
        "ev_ebitda": 21.0,
        "ps": 5.5,
        "current_ratio": 2.1,
        "debt_to_equity": 0.25,
        "interest_coverage": 15.0,
        "asset_turnover": 0.75,
    },
    "auto_manufacturing": {
        "roe": 16.0,
        "roce": 15.0,
        "roa": 6.5,
        "ebitda_margin": 13.0,
        "opm": 12.0,
        "npm": 6.0,
        "pe": 20.5,
        "pb": 3.2,
        "ev_ebitda": 9.5,
        "ps": 1.2,
        "current_ratio": 1.1,
        "debt_to_equity": 0.85,
        "interest_coverage": 5.0,
        "asset_turnover": 1.1,
    },
    "industrial_conglomerate": {
        "roe": 12.0,
        "roce": 13.0,
        "roa": 6.0,
        "ebitda_margin": 17.5,
        "opm": 16.5,
        "npm": 8.5,
        "pe": 22.0,
        "pb": 2.5,
        "ev_ebitda": 13.0,
        "ps": 2.0,
        "current_ratio": 1.15,
        "debt_to_equity": 0.55,
        "interest_coverage": 5.5,
        "asset_turnover": 0.65,
    },
    "telecom_leveraged": {
        "roe": 12.0,
        "roce": 11.0,
        "roa": 4.5,
        "ebitda_margin": 45.0,
        "opm": 42.0,
        "npm": 10.0,
        "pe": 32.0,
        "pb": 4.0,
        "ev_ebitda": 11.5,
        "ps": 3.5,
        "current_ratio": 0.85,
        "debt_to_equity": 1.5,
        "interest_coverage": 2.5,
        "asset_turnover": 0.4,
    },
}


def _safe_div(num: Optional[float], den: Optional[float], scale: float = 1.0) -> Optional[float]:
    if num is None or den is None or den == 0:
        return None
    return round((num / den) * scale, 2)


def _status_higher_better(val: Optional[float], bench: Optional[float], good_mult: float = 1.0, warn_mult: float = 0.7) -> str:
    if val is None or bench is None:
        return "neutral"
    if val >= bench * good_mult:
        return "favourable"
    if val < bench * warn_mult:
        return "concerning"
    return "neutral"


def _status_lower_better(val: Optional[float], bench: Optional[float], good_mult: float = 1.0, warn_mult: float = 1.35) -> str:
    if val is None or bench is None or val < 0:
        return "concerning" if (val is not None and val < 0) else "neutral"
    if val <= bench * good_mult:
        return "favourable"
    if val > bench * warn_mult:
        return "concerning"
    return "neutral"


def calculate_all_ratios(company: Dict[str, Any]) -> Dict[str, Any]:
    pnl_list: List[Dict[str, Any]] = company.get("annual_pnl", [])
    bs_list: List[Dict[str, Any]] = company.get("balance_sheet", [])
    sector_model = company.get("sector_model", "industrial_conglomerate")
    bench = SECTOR_BENCHMARKS.get(sector_model, SECTOR_BENCHMARKS["industrial_conglomerate"])
    is_bank = sector_model == "banking"
    is_it = sector_model == "it_services"

    price = company.get("current_price") or 0.0
    shares = company.get("shares_outstanding_cr") or (bs_list[-1].get("shares_outstanding_cr") if bs_list else 1.0)
    mcap = round(price * shares, 2)

    # Historical trends per year
    trends: Dict[str, List[Dict[str, Any]]] = {
        "roe": [],
        "roce": [],
        "roa": [],
        "ebitda_margin": [],
        "opm": [],
        "npm": [],
        "current_ratio": [],
        "quick_ratio": [],
        "cash_ratio": [],
        "debt_to_equity": [],
        "interest_coverage": [],
        "debt_to_ebitda": [],
        "asset_turnover": [],
        "inventory_turnover": [],
        "receivables_turnover": [],
        "working_capital_cycle": [],
    }

    for pnl, bs in zip(pnl_list, bs_list):
        period = pnl["period"]
        rev = pnl.get("revenue") or 0.0
        np_val = pnl.get("net_profit")
        ebit = pnl.get("ebit")
        ebitda = pnl.get("ebitda")
        interest = pnl.get("interest")
        opm = pnl.get("opm_pct")
        npm = pnl.get("npm_pct")

        eq = bs.get("shareholders_equity") or 0.0
        debt = bs.get("total_borrowings") or 0.0
        assets = bs.get("total_assets") or 0.0
        ca = bs.get("current_assets") or 0.0
        cl = bs.get("current_liabilities") or 0.0
        cash = bs.get("cash_and_equivalents") or 0.0
        inv = bs.get("inventory") or 0.0
        recv = bs.get("trade_receivables") or 0.0

        roe = _safe_div(np_val, eq, 100.0) if eq > 0 else None
        cap_emp = (eq + debt) if (eq + debt) > 0 else None
        roce = _safe_div(ebit, cap_emp, 100.0) if cap_emp else None
        roa = _safe_div(np_val, assets, 100.0) if assets > 0 else None
        ebitda_m = _safe_div(ebitda, rev, 100.0) if rev > 0 else None

        de = _safe_div(debt, eq) if eq > 0 else None
        ic = _safe_div(ebit, interest) if (interest and interest > 0) else None
        d_ebitda = _safe_div(debt, ebitda) if (ebitda and ebitda > 0) else None

        cr = None if is_bank else _safe_div(ca, cl)
        qr = None if is_bank else _safe_div(ca - inv, cl)
        cash_r = None if is_bank else _safe_div(cash, cl)

        at = _safe_div(rev, assets)
        inv_t = None if (is_bank or is_it or inv <= 0) else _safe_div(rev, inv)
        rec_t = None if (is_bank or recv <= 0) else _safe_div(rev, recv)
        recv_days = (365.0 / rec_t) if rec_t and rec_t > 0 else 0.0
        inv_days = (365.0 / inv_t) if inv_t and inv_t > 0 else 0.0
        wc_days = None if is_bank else round(recv_days + inv_days, 1)

        trends["roe"].append({"period": period, "value": roe})
        trends["roce"].append({"period": period, "value": roce})
        trends["roa"].append({"period": period, "value": roa})
        trends["ebitda_margin"].append({"period": period, "value": ebitda_m})
        trends["opm"].append({"period": period, "value": opm})
        trends["npm"].append({"period": period, "value": npm})
        trends["current_ratio"].append({"period": period, "value": cr})
        trends["quick_ratio"].append({"period": period, "value": qr})
        trends["cash_ratio"].append({"period": period, "value": cash_r})
        trends["debt_to_equity"].append({"period": period, "value": de})
        trends["interest_coverage"].append({"period": period, "value": ic})
        trends["debt_to_ebitda"].append({"period": period, "value": d_ebitda})
        trends["asset_turnover"].append({"period": period, "value": at})
        trends["inventory_turnover"].append({"period": period, "value": inv_t})
        trends["receivables_turnover"].append({"period": period, "value": rec_t})
        trends["working_capital_cycle"].append({"period": period, "value": wc_days})

    latest_pnl = pnl_list[-1] if pnl_list else {}
    latest_bs = bs_list[-1] if bs_list else {}

    latest_np = latest_pnl.get("net_profit") or 0.0
    latest_rev = latest_pnl.get("revenue") or 0.0
    latest_ebitda = latest_pnl.get("ebitda") or 0.0
    latest_eq = latest_bs.get("shareholders_equity") or 0.0
    latest_net_debt = latest_bs.get("net_debt") or 0.0
    ev = mcap + latest_net_debt

    pe = round(mcap / latest_np, 2) if latest_np > 0 else None
    pb = round(mcap / latest_eq, 2) if latest_eq > 0 else None
    ps = round(mcap / latest_rev, 2) if latest_rev > 0 else None
    ev_ebitda = None if is_bank else (round(ev / latest_ebitda, 2) if latest_ebitda > 0 else None)

    pat_cagr_3y = calc_cagr(pnl_list[-4]["net_profit"], latest_np, 3) if len(pnl_list) >= 4 else None
    peg = round(pe / pat_cagr_3y, 2) if (pe and pat_cagr_3y and pat_cagr_3y > 0) else None
    fwd_pe = company.get("forward_pe")
    div_yield = company.get("dividend_yield_pct")

    def latest_val(key: str) -> Optional[float]:
        arr = trends.get(key, [])
        return arr[-1]["value"] if arr else None

    source_lbl = f"{company['short_name']} Consolidated Financials (FY20–FY25) + Market Price"

    ratios: List[Dict[str, Any]] = [
        # Profitability
        {
            "key": "roe",
            "category": "Profitability",
            "name": {"en": "Return on Equity (ROE)", "hi": "Return on Equity (ROE)"},
            "current_value": latest_val("roe"),
            "unit": "%",
            "formula": "(Net Profit / Shareholders' Equity) × 100",
            "explanation": {
                "en": "Measures how much profit the company generates for every Rs 100 of shareholders' money.",
                "hi": "Yeh batata hai ki shareholders ke har Rs 100 par company kitna net profit kama rahi hai.",
            },
            "why_it_matters": {
                "en": "Consistently high ROE (>15%) indicates durable competitive advantage and efficient capital compounding.",
                "hi": "Lagatar high ROE (>15%) dikhata hai ki company apni equity ko efficiently compound kar rahi hai.",
            },
            "historical_trend": trends["roe"],
            "industry_benchmark": bench["roe"],
            "industry_benchmark_note": {
                "en": f"Sector benchmark for {company['industry']}: ~{bench['roe']}%",
                "hi": f"{company['industry']} sector ke liye benchmark: ~{bench['roe']}%",
            },
            "status": "concerning" if latest_eq <= 0 else _status_higher_better(latest_val("roe"), bench["roe"], 0.95, 0.65),
            "source": source_lbl,
        },
        {
            "key": "roce",
            "category": "Profitability",
            "name": {"en": "Return on Capital Employed (ROCE)", "hi": "Return on Capital Employed (ROCE)"},
            "current_value": latest_val("roce"),
            "unit": "%",
            "formula": "(EBIT / (Shareholders' Equity + Total Debt)) × 100",
            "explanation": {
                "en": "Measures pre-tax operating return earned on total capital (equity + debt) invested in the business.",
                "hi": "Company mein lage total capital (equity + debt) par pre-tax operating return kitna mil raha hai.",
            },
            "why_it_matters": {
                "en": "Unlike ROE, ROCE includes debt so companies cannot mask poor core returns with heavy borrowing.",
                "hi": "ROE ke muqable ROCE debt ko bhi count karta hai, isliye asli business efficiency dikhta hai.",
            },
            "historical_trend": trends["roce"],
            "industry_benchmark": bench["roce"],
            "industry_benchmark_note": {
                "en": f"Sector benchmark for {company['industry']}: ~{bench['roce']}%",
                "hi": f"{company['industry']} sector ke liye benchmark: ~{bench['roce']}%",
            },
            "status": _status_higher_better(latest_val("roce"), bench["roce"], 0.95, 0.65),
            "source": source_lbl,
        },
        {
            "key": "roa",
            "category": "Profitability",
            "name": {"en": "Return on Assets (ROA)", "hi": "Return on Assets (ROA)"},
            "current_value": latest_val("roa"),
            "unit": "%",
            "formula": "(Net Profit / Total Assets) × 100",
            "explanation": {
                "en": "Shows how efficiently total balance-sheet assets are converted into net profit.",
                "hi": "Company apne total assets ka istemal karke kitna net profit generate kar rahi hai.",
            },
            "why_it_matters": {
                "en": "Critical for banks/NBFCs (>1.5% is strong) and asset-heavy businesses.",
                "hi": "Banks/NBFCs (>1.5% strong) aur capital-heavy companies mein asset efficiency check karne ke liye zaroori hai.",
            },
            "historical_trend": trends["roa"],
            "industry_benchmark": bench["roa"],
            "industry_benchmark_note": {
                "en": f"Sector benchmark for {company['industry']}: ~{bench['roa']}%",
                "hi": f"{company['industry']} sector ke liye benchmark: ~{bench['roa']}%",
            },
            "status": _status_higher_better(latest_val("roa"), bench["roa"], 0.9, 0.6),
            "source": source_lbl,
        },
        {
            "key": "ebitda_margin",
            "category": "Profitability",
            "name": {"en": "EBITDA Margin", "hi": "EBITDA Margin"},
            "current_value": latest_val("ebitda_margin"),
            "unit": "%",
            "formula": "(EBITDA / Revenue) × 100",
            "explanation": {
                "en": "Cash operating profitability percentage before depreciation, interest, and taxes.",
                "hi": "Depreciation, interest aur tax se pehle company ke core operations ka cash margin percentage.",
            },
            "why_it_matters": {
                "en": "Reflects pricing power and operating cost efficiency across peers.",
                "hi": "Competitors ke muqable pricing power aur cost control ko compare karne mein madad karta hai.",
            },
            "historical_trend": trends["ebitda_margin"],
            "industry_benchmark": bench["ebitda_margin"],
            "industry_benchmark_note": {
                "en": f"Sector benchmark: ~{bench['ebitda_margin']}%",
                "hi": f"Sector benchmark: ~{bench['ebitda_margin']}%",
            },
            "status": _status_higher_better(latest_val("ebitda_margin"), bench["ebitda_margin"], 0.9, 0.7),
            "source": source_lbl,
        },
        {
            "key": "opm",
            "category": "Profitability",
            "name": {"en": "Operating Profit Margin (OPM)", "hi": "Operating Profit Margin (OPM)"},
            "current_value": latest_val("opm"),
            "unit": "%",
            "formula": "(Operating Profit / Revenue) × 100",
            "explanation": {
                "en": "Percentage of revenue retained after paying core operating costs.",
                "hi": "Core business expenses dene ke baad har Rs 100 ki sale mein kitna operating profit bachta hai.",
            },
            "why_it_matters": {
                "en": "Stable or rising OPM indicates strong competitive positioning and cost discipline.",
                "hi": "Stable ya badhta OPM strong business moat aur pricing power dikhata hai.",
            },
            "historical_trend": trends["opm"],
            "industry_benchmark": bench["opm"],
            "industry_benchmark_note": {
                "en": f"Sector benchmark: ~{bench['opm']}%",
                "hi": f"Sector benchmark: ~{bench['opm']}%",
            },
            "status": _status_higher_better(latest_val("opm"), bench["opm"], 0.9, 0.7),
            "source": source_lbl,
        },
        {
            "key": "npm",
            "category": "Profitability",
            "name": {"en": "Net Profit Margin", "hi": "Net Profit Margin"},
            "current_value": latest_val("npm"),
            "unit": "%",
            "formula": "(Net Profit / Revenue) × 100",
            "explanation": {
                "en": "Final percentage of sales left as net profit after interest, depreciation, and taxes.",
                "hi": "Saare kharche, byaj aur tax dene ke baad sale ka kitna hissa asli profit bacha.",
            },
            "why_it_matters": {
                "en": "Shows bottom-line resilience; thin margins leave little cushion during downturns.",
                "hi": "Kam margin wali companies downturn mein jaldi loss mein aa sakti hain.",
            },
            "historical_trend": trends["npm"],
            "industry_benchmark": bench["npm"],
            "industry_benchmark_note": {
                "en": f"Sector benchmark: ~{bench['npm']}%",
                "hi": f"Sector benchmark: ~{bench['npm']}%",
            },
            "status": "concerning" if (latest_val("npm") is not None and latest_val("npm") < 0) else _status_higher_better(latest_val("npm"), bench["npm"], 0.9, 0.65),
            "source": source_lbl,
        },
        # Valuation
        {
            "key": "pe",
            "category": "Valuation",
            "name": {"en": "Price-to-Earnings (P/E)", "hi": "Price-to-Earnings (P/E)"},
            "current_value": pe,
            "unit": "x",
            "formula": "Market Capitalization / Net Profit (or Price / EPS)",
            "explanation": {
                "en": "How many rupees investors are currently paying for Re 1 of annual net profit.",
                "hi": "Company ke har Rs 1 ke salana profit ke liye market mein aaj kitne rupaye dene pad rahe hain.",
            },
            "why_it_matters": {
                "en": "Always compare P/E with the company's own historical P/E, growth rate, and sector peers.",
                "hi": "P/E ko hamesha company ke historical P/E, growth rate aur peers se compare karna chahiye.",
            },
            "historical_trend": [{"period": "5Y Avg", "value": company.get("historical_pe_5y")}, {"period": "Current", "value": pe}],
            "industry_benchmark": bench["pe"],
            "industry_benchmark_note": {
                "en": f"Sector average P/E: {bench['pe']}x (5Y company avg: {company.get('historical_pe_5y') or 'N/A'}x)",
                "hi": f"Sector average P/E: {bench['pe']}x (Company ka 5Y avg: {company.get('historical_pe_5y') or 'N/A'}x)",
            },
            "status": "concerning" if pe is None else _status_lower_better(pe, bench["pe"], 1.05, 1.3),
            "source": source_lbl,
        },
        {
            "key": "forward_pe",
            "category": "Valuation",
            "name": {"en": "Forward P/E (Estimated)", "hi": "Forward P/E (Estimated)"},
            "current_value": fwd_pe,
            "unit": "x",
            "formula": "Current Price / Estimated Next-Year EPS",
            "explanation": {
                "en": "Valuation based on projected FY26E earnings; shown only where consensus estimates exist.",
                "hi": "Agle saal ki anumaan-it (estimated) kamai par aadharit P/E; sirf reliable estimates hone par hi dikhaya jata hai.",
            },
            "why_it_matters": {
                "en": "Helps check if high trailing P/E is justified by expected near-term profit growth.",
                "hi": "Yeh samajhne mein madad karta hai ki kya aage ki profit growth current valuation ko justify karti hai.",
            },
            "historical_trend": [{"period": "FY26E", "value": fwd_pe}],
            "industry_benchmark": bench["pe"],
            "industry_benchmark_note": {
                "en": company.get("forward_pe_source") or "Reliable consensus estimate not available for loss-making/uncertain period.",
                "hi": company.get("forward_pe_source") or "Reliable forward estimate available nahi hai.",
            },
            "status": "not_applicable" if fwd_pe is None else _status_lower_better(fwd_pe, bench["pe"], 1.0, 1.25),
            "source": company.get("forward_pe_source") or "Not Available",
        },
        {
            "key": "pb",
            "category": "Valuation",
            "name": {"en": "Price-to-Book (P/B)", "hi": "Price-to-Book (P/B)"},
            "current_value": pb,
            "unit": "x",
            "formula": "Market Capitalization / Shareholders' Equity",
            "explanation": {
                "en": "Compares market value of the stock against its accounting net asset value (book value).",
                "hi": "Share ke market price ko company ki net book value (assets minus liabilities) se compare karta hai.",
            },
            "why_it_matters": {
                "en": "Primary valuation anchor for Banks & NBFCs; negative P/B signals eroded net worth.",
                "hi": "Banks aur NBFCs ke liye sabse zaroori valuation metric hai; negative equity par P/B meaningless ho jata hai.",
            },
            "historical_trend": [{"period": "Current", "value": pb}],
            "industry_benchmark": bench["pb"],
            "industry_benchmark_note": {
                "en": f"Sector benchmark P/B: ~{bench['pb']}x",
                "hi": f"Sector benchmark P/B: ~{bench['pb']}x",
            },
            "status": "concerning" if pb is None else _status_lower_better(pb, bench["pb"], 1.1, 1.5),
            "source": source_lbl,
        },
        {
            "key": "peg",
            "category": "Valuation",
            "name": {"en": "PEG Ratio", "hi": "PEG Ratio"},
            "current_value": peg,
            "unit": "x",
            "formula": "P/E Ratio / 3-Year Net Profit CAGR (%)",
            "explanation": {
                "en": "Adjusts P/E ratio for the company's earnings growth rate. Below 1.0–1.5x is often considered reasonable.",
                "hi": "P/E ratio ko profit growth rate se divide karta hai. 1.0–1.5x ke neeche aksar reasonable mana jata hai.",
            },
            "why_it_matters": {
                "en": "Prevents blindly rejecting high-P/E companies that are growing earnings very rapidly.",
                "hi": "Tez badhne wali companies ke high P/E ko growth ke saath tolne mein madad karta hai.",
            },
            "historical_trend": [{"period": "3Y Growth Adj", "value": peg}],
            "industry_benchmark": 1.5,
            "industry_benchmark_note": {
                "en": "Growth-adjusted benchmark: ~1.5x (N/A if earnings or growth is negative)",
                "hi": "Growth-adjusted benchmark: ~1.5x (Agar profit negative ho toh N/A)",
            },
            "status": "not_applicable" if peg is None else _status_lower_better(peg, 1.5, 1.0, 1.6),
            "source": source_lbl,
        },
        {
            "key": "ev_ebitda",
            "category": "Valuation",
            "name": {"en": "EV / EBITDA", "hi": "EV / EBITDA"},
            "current_value": ev_ebitda,
            "unit": "x",
            "formula": "(Market Cap + Total Debt - Cash) / EBITDA",
            "explanation": {
                "en": "Enterprise value relative to operating cash earnings; accounts for debt and cash unlike P/E.",
                "hi": "Market cap ke saath debt aur cash ko jodhkar operating profit (EBITDA) se valuation measure karta hai.",
            },
            "why_it_matters": {
                "en": "Useful for capital-intensive & leveraged firms; not applicable to banks where debt is raw material.",
                "hi": "Debt wali companies compare karne ke liye best hai; banks par lagu nahi hota.",
            },
            "historical_trend": [{"period": "Current", "value": ev_ebitda}],
            "industry_benchmark": None if is_bank else bench["ev_ebitda"],
            "industry_benchmark_note": {
                "en": "Not applicable for Banks/NBFCs (deposits/borrowings are operating inputs)." if is_bank else f"Sector benchmark: ~{bench['ev_ebitda']}x",
                "hi": "Banks/NBFCs par lagu nahi hota kyunki debt unka core business hai." if is_bank else f"Sector benchmark: ~{bench['ev_ebitda']}x",
            },
            "status": "not_applicable" if is_bank else _status_lower_better(ev_ebitda, bench["ev_ebitda"], 1.05, 1.35),
            "source": source_lbl,
        },
        {
            "key": "price_to_sales",
            "category": "Valuation",
            "name": {"en": "Price / Sales", "hi": "Price / Sales"},
            "current_value": ps,
            "unit": "x",
            "formula": "Market Capitalization / Annual Revenue",
            "explanation": {
                "en": "Market value per rupee of annual revenue generated.",
                "hi": "Har Rs 1 ki salana bikri (revenue) ke liye market kitni keemat de raha hai.",
            },
            "why_it_matters": {
                "en": "Helpful when profits are temporarily depressed or cyclical.",
                "hi": "Jab profit temporary kam ho tab revenue scale dekhne ke liye upyogi hai.",
            },
            "historical_trend": [{"period": "Current", "value": ps}],
            "industry_benchmark": bench["ps"],
            "industry_benchmark_note": {
                "en": f"Sector benchmark: ~{bench['ps']}x",
                "hi": f"Sector benchmark: ~{bench['ps']}x",
            },
            "status": _status_lower_better(ps, bench["ps"], 1.1, 1.4),
            "source": source_lbl,
        },
        {
            "key": "dividend_yield",
            "category": "Valuation",
            "name": {"en": "Dividend Yield", "hi": "Dividend Yield"},
            "current_value": div_yield,
            "unit": "%",
            "formula": "(Annual Dividend Per Share / Current Share Price) × 100",
            "explanation": {
                "en": "Annual cash dividend income earned relative to current stock price.",
                "hi": "Current share price par har saal kitna percent cash dividend mil raha hai.",
            },
            "why_it_matters": {
                "en": "Signals cash-flow surplus and shareholder return discipline in mature businesses.",
                "hi": "Mature companies mein strong cash flow aur shareholder payout discipline dikhata hai.",
            },
            "historical_trend": [{"period": "FY25", "value": div_yield}],
            "industry_benchmark": 1.2,
            "industry_benchmark_note": {
                "en": "Indian large-cap average yield: ~1.2%",
                "hi": "Indian large-cap average dividend yield: ~1.2%",
            },
            "status": _status_higher_better(div_yield, 1.2, 1.2, 0.4),
            "source": source_lbl,
        },
        # Liquidity
        {
            "key": "current_ratio",
            "category": "Liquidity",
            "name": {"en": "Current Ratio", "hi": "Current Ratio"},
            "current_value": latest_val("current_ratio"),
            "unit": "x",
            "formula": "Current Assets / Current Liabilities",
            "explanation": {
                "en": "Checks whether short-term assets are sufficient to pay obligations due within 12 months.",
                "hi": "Kya company ke paas agle 12 mahine ke bills aur short-term dues chukane ke liye kaafi current assets hain.",
            },
            "why_it_matters": {
                "en": "Below 1.0x can signal tight short-term liquidity (except negative-working-capital FMCG leaders).",
                "hi": "1.0x se kam ratio tight liquidity dikhata hai (sirf negative-WC FMCG models ko chhodkar).",
            },
            "historical_trend": trends["current_ratio"],
            "industry_benchmark": None if is_bank else bench["current_ratio"],
            "industry_benchmark_note": {
                "en": "Not applicable to Banks/NBFCs (evaluated via LCR & CAR)." if is_bank else f"Sector norm: ~{bench['current_ratio']}x",
                "hi": "Banks/NBFCs par lagu nahi (wahan LCR aur CAR dekhte hain)." if is_bank else f"Sector norm: ~{bench['current_ratio']}x",
            },
            "status": "not_applicable" if is_bank else _status_higher_better(latest_val("current_ratio"), bench["current_ratio"], 0.9, 0.65),
            "source": source_lbl,
        },
        {
            "key": "quick_ratio",
            "category": "Liquidity",
            "name": {"en": "Quick Ratio", "hi": "Quick Ratio"},
            "current_value": latest_val("quick_ratio"),
            "unit": "x",
            "formula": "(Current Assets - Inventory) / Current Liabilities",
            "explanation": {
                "en": "Stricter liquidity test excluding inventory, which may take time to convert to cash.",
                "hi": "Inventory ko hatakar check karta hai ki turant cash/receivables se short-term liabilities pay ho sakti hain ya nahi.",
            },
            "why_it_matters": {
                "en": "Highlights true near-term cash cushion without relying on inventory liquidation.",
                "hi": "Inventory beche bina company ki asli short-term payment capacity batata hai.",
            },
            "historical_trend": trends["quick_ratio"],
            "industry_benchmark": None if is_bank else 1.0,
            "industry_benchmark_note": {
                "en": "Not applicable to Banks/NBFCs." if is_bank else "General comfort threshold: >= 1.0x (sector-adjusted)",
                "hi": "Banks/NBFCs par lagu nahi." if is_bank else "Comfort threshold: >= 1.0x",
            },
            "status": "not_applicable" if is_bank else _status_higher_better(latest_val("quick_ratio"), 1.0, 0.95, 0.6),
            "source": source_lbl,
        },
        {
            "key": "cash_ratio",
            "category": "Liquidity",
            "name": {"en": "Cash Ratio", "hi": "Cash Ratio"},
            "current_value": latest_val("cash_ratio"),
            "unit": "x",
            "formula": "Cash & Equivalents / Current Liabilities",
            "explanation": {
                "en": "Immediate cash coverage available against current liabilities.",
                "hi": "Company ke paas maujood turant cash vs current liabilities ka ratio.",
            },
            "why_it_matters": {
                "en": "Shows buffer during sudden macro credit freezes.",
                "hi": "Crisis ke waqt company ke immediate cash buffer ko dikhata hai.",
            },
            "historical_trend": trends["cash_ratio"],
            "industry_benchmark": None if is_bank else 0.25,
            "industry_benchmark_note": {
                "en": "Not applicable to Banks/NBFCs." if is_bank else "Healthy cash buffer typically >= 0.20x",
                "hi": "Banks/NBFCs par lagu nahi." if is_bank else "Healthy buffer aam taur par >= 0.20x",
            },
            "status": "not_applicable" if is_bank else _status_higher_better(latest_val("cash_ratio"), 0.25, 0.8, 0.35),
            "source": source_lbl,
        },
        # Leverage
        {
            "key": "debt_to_equity",
            "category": "Leverage",
            "name": {"en": "Debt-to-Equity (D/E)", "hi": "Debt-to-Equity (D/E)"},
            "current_value": latest_val("debt_to_equity"),
            "unit": "x",
            "formula": "Total Borrowings / Shareholders' Equity",
            "explanation": {
                "en": "Shows how much borrowed debt the company uses compared to owners' equity.",
                "hi": "Company ne apne khud ke paison (equity) ke muqable kitna karz (debt) le rakha hai.",
            },
            "why_it_matters": {
                "en": "Low D/E (<0.5x for non-financials) lowers bankruptcy risk; negative equity means net worth is wiped out.",
                "hi": "Non-financial companies mein kam D/E (<0.5x) suraksha deta hai; negative equity khatre ka sanket hai.",
            },
            "historical_trend": trends["debt_to_equity"],
            "industry_benchmark": bench["debt_to_equity"],
            "industry_benchmark_note": {
                "en": f"Sector norm for {company['industry']}: <= {bench['debt_to_equity']}x",
                "hi": f"{company['industry']} sector norm: <= {bench['debt_to_equity']}x",
            },
            "status": "concerning" if latest_eq <= 0 else _status_lower_better(latest_val("debt_to_equity"), bench["debt_to_equity"], 1.0, 1.5),
            "source": source_lbl,
        },
        {
            "key": "interest_coverage",
            "category": "Leverage",
            "name": {"en": "Interest Coverage Ratio", "hi": "Interest Coverage Ratio"},
            "current_value": latest_val("interest_coverage"),
            "unit": "x",
            "formula": "EBIT / Interest Expense",
            "explanation": {
                "en": "How many times operating profit (EBIT) covers annual interest obligations.",
                "hi": "Company apni operating kamai (EBIT) se apne karz ka byaj kitni baar aasani se chuka sakti hai.",
            },
            "why_it_matters": {
                "en": "Below 1.5x–2.0x in non-financial firms indicates acute debt servicing stress.",
                "hi": "1.5x se kam hona matlab company ko sirf byaj chukane mein dikkat aa rahi hai.",
            },
            "historical_trend": trends["interest_coverage"],
            "industry_benchmark": bench["interest_coverage"],
            "industry_benchmark_note": {
                "en": f"Sector benchmark: >= {bench['interest_coverage']}x",
                "hi": f"Sector benchmark: >= {bench['interest_coverage']}x",
            },
            "status": "concerning" if (latest_val("interest_coverage") is not None and latest_val("interest_coverage") < 1.5) else _status_higher_better(latest_val("interest_coverage"), bench["interest_coverage"], 0.8, 0.4),
            "source": source_lbl,
        },
        {
            "key": "debt_to_ebitda",
            "category": "Leverage",
            "name": {"en": "Debt / EBITDA", "hi": "Debt / EBITDA"},
            "current_value": latest_val("debt_to_ebitda"),
            "unit": "x",
            "formula": "Total Borrowings / EBITDA",
            "explanation": {
                "en": "Approximate number of years of operating cash earnings required to repay total debt.",
                "hi": "Total karz chukane mein company ke kitne saal ka EBITDA lagega.",
            },
            "why_it_matters": {
                "en": "Above 4x–5x signals heavy leverage for non-financial companies.",
                "hi": "Non-financial companies mein 4x–5x se upar heavy debt burden dikhata hai.",
            },
            "historical_trend": trends["debt_to_ebitda"],
            "industry_benchmark": None if is_bank else 2.0,
            "industry_benchmark_note": {
                "en": "Not applicable to Banks/NBFCs." if is_bank else "Comfortable threshold typically <= 2.5x",
                "hi": "Banks/NBFCs par lagu nahi." if is_bank else "Surakshit level aam taur par <= 2.5x",
            },
            "status": "not_applicable" if is_bank else _status_lower_better(latest_val("debt_to_ebitda"), 2.5, 1.0, 1.6),
            "source": source_lbl,
        },
        # Efficiency
        {
            "key": "asset_turnover",
            "category": "Efficiency",
            "name": {"en": "Asset Turnover", "hi": "Asset Turnover"},
            "current_value": latest_val("asset_turnover"),
            "unit": "x",
            "formula": "Revenue / Total Assets",
            "explanation": {
                "en": "Revenue generated per rupee of total assets employed.",
                "hi": "Har Rs 1 ke total asset par company kitni sales generate kar rahi hai.",
            },
            "why_it_matters": {
                "en": "Higher turnover enables strong ROA even at moderate profit margins.",
                "hi": "High asset turnover kam margin par bhi achha ROA dila sakta hai.",
            },
            "historical_trend": trends["asset_turnover"],
            "industry_benchmark": bench["asset_turnover"],
            "industry_benchmark_note": {
                "en": f"Sector benchmark: ~{bench['asset_turnover']}x",
                "hi": f"Sector benchmark: ~{bench['asset_turnover']}x",
            },
            "status": _status_higher_better(latest_val("asset_turnover"), bench["asset_turnover"], 0.9, 0.65),
            "source": source_lbl,
        },
        {
            "key": "inventory_turnover",
            "category": "Efficiency",
            "name": {"en": "Inventory Turnover", "hi": "Inventory Turnover"},
            "current_value": latest_val("inventory_turnover"),
            "unit": "x",
            "formula": "Revenue / Inventory",
            "explanation": {
                "en": "How frequently inventory is sold and replaced over a year.",
                "hi": "Saal bhar mein company apna stock/inventory kitni baar bech kar naya laati hai.",
            },
            "why_it_matters": {
                "en": "Falling turnover can indicate slow-moving stock or demand slowdown; N/A for service/banking firms.",
                "hi": "Girta turnover slow demand dikha sakta hai; IT/Banking mein lagu nahi hota.",
            },
            "historical_trend": trends["inventory_turnover"],
            "industry_benchmark": None if (is_bank or is_it or latest_val("inventory_turnover") is None) else 6.0,
            "industry_benchmark_note": {
                "en": "Not applicable to pure service/banking businesses." if (is_bank or is_it or latest_val("inventory_turnover") is None) else "Healthy manufacturing/FMCG norm: ~6x+",
                "hi": "IT/Banking/Service companies mein lagu nahi." if (is_bank or is_it or latest_val("inventory_turnover") is None) else "Manufacturing/FMCG norm: ~6x+",
            },
            "status": "not_applicable" if (is_bank or is_it or latest_val("inventory_turnover") is None) else _status_higher_better(latest_val("inventory_turnover"), 6.0, 0.9, 0.6),
            "source": source_lbl,
        },
        {
            "key": "receivables_turnover",
            "category": "Efficiency",
            "name": {"en": "Receivables Turnover", "hi": "Receivables Turnover"},
            "current_value": latest_val("receivables_turnover"),
            "unit": "x",
            "formula": "Revenue / Trade Receivables",
            "explanation": {
                "en": "Measures how fast the company collects cash from customers after credit sales.",
                "hi": "Udhar bikri ke baad customers se paisa kitni tezi se wapas vasool ho raha hai.",
            },
            "why_it_matters": {
                "en": "Slowing receivables turnover can signal aggressive revenue booking or customer distress.",
                "hi": "Kam hota ratio dikhata hai ki paisa customers ke paas phansa hua hai.",
            },
            "historical_trend": trends["receivables_turnover"],
            "industry_benchmark": None if is_bank else 6.0,
            "industry_benchmark_note": {
                "en": "Not applicable to Banks/NBFCs (loan book tracked separately)." if is_bank else "Higher turnover = faster cash collection.",
                "hi": "Banks/NBFCs par lagu nahi." if is_bank else "Zyada turnover = tezi se cash collection.",
            },
            "status": "not_applicable" if is_bank else _status_higher_better(latest_val("receivables_turnover"), 6.0, 0.85, 0.55),
            "source": source_lbl,
        },
        {
            "key": "working_capital_cycle",
            "category": "Efficiency",
            "name": {"en": "Working Capital Cycle (Days)", "hi": "Working Capital Cycle (Days)"},
            "current_value": latest_val("working_capital_cycle"),
            "unit": " days",
            "formula": "Receivable Days + Inventory Days",
            "explanation": {
                "en": "Approximate days cash remains tied up in receivables and inventory before conversion.",
                "hi": "Receivables aur inventory mein company ka paisa lagbhag kitne din phansa rehta hai.",
            },
            "why_it_matters": {
                "en": "Shorter cycles free up cash for growth and dividends.",
                "hi": "Chhota working capital cycle business mein zyada cash free rakhta hai.",
            },
            "historical_trend": trends["working_capital_cycle"],
            "industry_benchmark": None if is_bank else 75.0,
            "industry_benchmark_note": {
                "en": "Not applicable to Banks/NBFCs." if is_bank else "Lower days indicate tighter working-capital efficiency (~75 days norm)",
                "hi": "Banks/NBFCs par lagu nahi." if is_bank else "Kam din = behtar cash efficiency (~75 days norm)",
            },
            "status": "not_applicable" if is_bank else _status_lower_better(latest_val("working_capital_cycle"), 75.0, 1.0, 1.45),
            "source": source_lbl,
        },
    ]

    # Add bank-specific metrics if banking
    bank_specific = company.get("bank_metrics")

    return {
        "market_cap_cr": mcap,
        "enterprise_value_cr": None if is_bank else round(ev, 2),
        "pe_ratio": pe,
        "pb_ratio": pb,
        "ev_ebitda": ev_ebitda,
        "roe_pct": latest_val("roe"),
        "roce_pct": latest_val("roce"),
        "roa_pct": latest_val("roa"),
        "debt_to_equity": latest_val("debt_to_equity"),
        "interest_coverage": latest_val("interest_coverage"),
        "opm_pct": latest_val("opm"),
        "npm_pct": latest_val("npm"),
        "dividend_yield_pct": div_yield,
        "bank_metrics": bank_specific,
        "ratios": ratios,
    }
