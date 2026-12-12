from typing import Any, Dict, List


def analyze_growth(company: Dict[str, Any], fundamentals: Dict[str, Any]) -> Dict[str, Any]:
    pnl: List[Dict[str, Any]] = fundamentals.get("annual_pnl", [])
    cf: List[Dict[str, Any]] = fundamentals.get("cash_flow", [])
    cagrs = fundamentals.get("cagrs", {})

    rev_3y = cagrs.get("revenue_3y")
    rev_5y = cagrs.get("revenue_5y")
    pat_3y = cagrs.get("profit_3y")
    pat_5y = cagrs.get("profit_5y")
    eps_5y = cagrs.get("eps_5y")
    op_5y = cagrs.get("operating_profit_5y")

    opm_start = pnl[0].get("opm_pct") if pnl else None
    opm_end = pnl[-1].get("opm_pct") if pnl else None
    margin_expansion_bps = (
        round((opm_end - opm_start) * 100, 0)
        if (opm_start is not None and opm_end is not None)
        else None
    )

    capex_list = [{"period": c["period"], "capex_cr": c.get("capex", 0)} for c in cf]
    latest_capex = cf[-1].get("capex", 0) if cf else 0
    latest_rev = pnl[-1].get("revenue", 1) if pnl else 1
    capex_intensity_pct = round((latest_capex / latest_rev) * 100.0, 2) if latest_rev else 0.0

    # Derive realistic base growth anchored to historical revenue CAGR (clamped safely)
    anchor_rev = rev_5y if rev_5y is not None else (rev_3y if rev_3y is not None else 6.0)
    base_rev = round(max(4.0, min(20.0, anchor_rev)), 1)
    cons_rev = round(max(2.0, base_rev - 3.5), 1)
    opt_rev = round(min(26.0, base_rev + 3.5), 1)

    base_pat = round(max(3.0, min(24.0, (pat_5y if pat_5y is not None else base_rev + 1.0))), 1)
    cons_pat = round(max(0.0, base_pat - 4.5), 1)
    opt_pat = round(min(28.0, base_pat + 4.5), 1)

    if (pnl[-1].get("net_profit") or 0) <= 0:
        # Loss-making / distressed baseline
        base_rev, cons_rev, opt_rev = 5.0, 1.5, 9.0
        base_pat, cons_pat, opt_pat = 0.0, -5.0, 8.0

    horizon_lbl = "5Y" if rev_5y is not None else ("3Y" if rev_3y is not None else "historical")
    scenarios = [
        {
            "name": "Conservative Scenario",
            "name_hi": "Conservative (Surakshit) Scenario",
            "projected_revenue_cagr_pct": cons_rev,
            "projected_profit_cagr_pct": cons_pat,
            "assumptions": {
                "en": f"Assumes macro/sector slowdown, pricing pressure, and {cons_rev}% annual sales growth with slight margin compression.",
                "hi": f"Isme sector slowdown aur competition ke kaaran {cons_rev}% sales growth aur thoda margin pressure mana gaya hai.",
            },
        },
        {
            "name": "Base Scenario",
            "name_hi": "Base (Santulit) Scenario",
            "projected_revenue_cagr_pct": base_rev,
            "projected_profit_cagr_pct": base_pat,
            "assumptions": {
                "en": f"Anchored to historical {horizon_lbl} performance ({anchor_rev}% sales CAGR) assuming steady demand and stable operating margins.",
                "hi": f"Pichle {horizon_lbl} ki performance ({anchor_rev}% sales CAGR) ke aadhar par steady demand aur stable margins maane gaye hain.",
            },
        },
        {
            "name": "Optimistic Scenario",
            "name_hi": "Optimistic (Tezi) Scenario",
            "projected_revenue_cagr_pct": opt_rev,
            "projected_profit_cagr_pct": opt_pat,
            "assumptions": {
                "en": f"Assumes market share gains, operating leverage, and {opt_rev}% revenue expansion driven by new capex/digital initiatives.",
                "hi": f"Market share badhne, naye capex aur operating leverage se {opt_rev}% revenue growth aur margin expansion ki ummeed.",
            },
        },
    ]

    return {
        "historical": {
            "revenue_cagr_3y": rev_3y,
            "revenue_cagr_5y": rev_5y,
            "profit_cagr_3y": pat_3y,
            "profit_cagr_5y": pat_5y,
            "eps_cagr_5y": eps_5y,
            "operating_profit_cagr_5y": op_5y,
            "margin_expansion_5y_bps": margin_expansion_bps,
            "capex_intensity_pct": capex_intensity_pct,
            "capex_trend": capex_list,
        },
        "scenarios": scenarios,
        "historical_vs_projected_disclaimer": {
            "en": "Historical CAGRs are computed from reported FY20–FY25 statements. Scenarios are illustrative analytical projections, not guaranteed outcomes.",
            "hi": "Historical CAGRs reported FY20–FY25 data se nikale gaye hain. Future scenarios sirf analytical anumaan hain, koi guarantee nahi.",
        },
    }
