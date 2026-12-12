from typing import Any, Dict, List, Optional

from app.models.schemas import DCFInputs


def default_dcf_inputs(company: Dict[str, Any], fundamentals: Dict[str, Any]) -> DCFInputs:
    pnl = fundamentals.get("annual_pnl", [])
    cf = fundamentals.get("cash_flow", [])
    cagrs = fundamentals.get("cagrs", {})

    latest_pnl = pnl[-1] if pnl else {}
    latest_cf = cf[-1] if cf else {}

    rev = latest_pnl.get("revenue") or 1.0
    ebit = latest_pnl.get("ebit") or 0.0
    ebit_margin = round(max(4.0, min(38.0, (ebit / rev) * 100.0)), 1) if rev else 15.0

    rev5 = cagrs.get("revenue_5y")
    rev3 = cagrs.get("revenue_3y")
    rev_growth = rev5 if rev5 is not None else (rev3 if rev3 is not None else 10.0)
    g1_5 = round(max(4.0, min(24.0, rev_growth)), 1)
    g6_10 = round(max(4.0, min(14.0, g1_5 * 0.68)), 1)

    capex = latest_cf.get("capex") or 0.0
    capex_pct = round(max(1.0, min(18.0, (capex / rev) * 100.0)), 1) if rev else 4.5

    sector_model = company.get("sector_model", "industrial_conglomerate")
    wacc = 11.2 if sector_model in ("it_services", "fmcg", "pharma") else 12.0

    return DCFInputs(
        revenue_growth_y1_5_pct=g1_5,
        revenue_growth_y6_10_pct=g6_10,
        target_ebit_margin_pct=ebit_margin,
        tax_rate_pct=25.2,
        capex_pct_of_revenue=capex_pct,
        nwc_pct_of_incremental_rev=6.0 if sector_model == "it_services" else 8.0,
        wacc_pct=wacc,
        terminal_growth_pct=4.5,
        projection_years=10,
    )


def _run_dcf_core(
    base_revenue: float,
    net_debt: float,
    shares_cr: float,
    inputs: DCFInputs,
) -> Dict[str, Any]:
    wacc = max(0.05, inputs.wacc_pct / 100.0)
    tg = min(wacc - 0.015, max(0.01, inputs.terminal_growth_pct / 100.0))
    ebit_m = inputs.target_ebit_margin_pct / 100.0
    tax = inputs.tax_rate_pct / 100.0
    capex_pct = inputs.capex_pct_of_revenue / 100.0
    nwc_pct = inputs.nwc_pct_of_incremental_rev / 100.0

    rows = []
    prev_rev = base_revenue
    pv_fcf_sum = 0.0
    last_fcf = 0.0

    for yr in range(1, inputs.projection_years + 1):
        g = (inputs.revenue_growth_y1_5_pct if yr <= 5 else inputs.revenue_growth_y6_10_pct) / 100.0
        rev = prev_rev * (1.0 + g)
        inc_rev = rev - prev_rev
        ebit = rev * ebit_m
        nopat = ebit * (1.0 - tax)
        # Reinvestment: CapEx + Incremental NWC (approximate depreciation offset ~65% of capex in steady state)
        capex = rev * capex_pct
        dep_est = capex * 0.65
        nwc_change = max(0.0, inc_rev * nwc_pct)
        fcf = nopat + dep_est - capex - nwc_change
        df = (1.0 + wacc) ** yr
        pv_fcf = fcf / df
        pv_fcf_sum += pv_fcf
        last_fcf = fcf
        rows.append({
            "year": f"FY+{yr}",
            "revenue_cr": round(rev, 1),
            "ebit_cr": round(ebit, 1),
            "nopat_cr": round(nopat, 1),
            "fcf_cr": round(fcf, 1),
            "pv_fcf_cr": round(pv_fcf, 1),
        })
        prev_rev = rev

    terminal_val = (last_fcf * (1.0 + tg)) / max(0.015, (wacc - tg))
    pv_tv = terminal_val / ((1.0 + wacc) ** inputs.projection_years)
    ev = pv_fcf_sum + pv_tv
    equity_val = ev - net_debt
    per_share = equity_val / shares_cr if shares_cr > 0 else 0.0

    return {
        "rows": rows,
        "pv_fcf_cr": round(pv_fcf_sum, 2),
        "terminal_value_cr": round(terminal_val, 2),
        "pv_terminal_value_cr": round(pv_tv, 2),
        "enterprise_value_cr": round(ev, 2),
        "equity_value_cr": round(equity_val, 2),
        "intrinsic_value_per_share": round(max(0.0, per_share), 2),
    }


def compute_valuation(
    company: Dict[str, Any],
    fundamentals: Dict[str, Any],
    ratios_bundle: Dict[str, Any],
    custom_inputs: Optional[DCFInputs] = None,
) -> Dict[str, Any]:
    pnl = fundamentals.get("annual_pnl", [])
    bs = fundamentals.get("balance_sheet", [])
    latest_pnl = pnl[-1] if pnl else {}
    latest_bs = bs[-1] if bs else {}

    current_price = company.get("current_price") or 0.0
    shares_cr = company.get("shares_outstanding_cr") or latest_bs.get("shares_outstanding_cr") or 1.0
    base_rev = latest_pnl.get("revenue") or 1.0
    net_debt = latest_bs.get("net_debt") or 0.0
    is_bank = company.get("sector_model") == "banking"

    inputs = custom_inputs or default_dcf_inputs(company, fundamentals)

    # For banks, FCFF DCF is non-standard; provide P/B-ROE justified equity valuation alongside reference DCF
    if is_bank:
        bvps = latest_bs.get("book_value_per_share") or 1.0
        roe = (ratios_bundle.get("roe_pct") or 15.0) / 100.0
        ke = inputs.wacc_pct / 100.0
        g_term = min(ke - 0.02, inputs.terminal_growth_pct / 100.0)
        # Justified P/B = (ROE - g) / (Ke - g)
        justified_pb = max(0.8, (roe - g_term) / max(0.02, (ke - g_term)))
        base_val = round(bvps * justified_pb, 2)
        bear_val = round(bvps * max(0.8, justified_pb * 0.82), 2)
        bull_val = round(bvps * (justified_pb * 1.18), 2)
        core = _run_dcf_core(base_rev, 0.0, shares_cr, inputs)
        intrinsic = base_val
        mos = round(((intrinsic - current_price) / intrinsic) * 100.0, 1) if intrinsic > 0 else -100.0
        dcf_result = {
            "assumptions": inputs.model_dump(),
            "projected_cash_flows": core["rows"],
            "pv_of_fcf_cr": core["pv_fcf_cr"],
            "terminal_value_cr": core["terminal_value_cr"],
            "pv_of_terminal_value_cr": core["pv_terminal_value_cr"],
            "enterprise_value_cr": round(intrinsic * shares_cr, 2),
            "less_net_debt_cr": 0.0,
            "equity_value_cr": round(intrinsic * shares_cr, 2),
            "shares_outstanding_cr": shares_cr,
            "intrinsic_value_per_share": intrinsic,
            "current_price": current_price,
            "margin_of_safety_pct": mos,
            "bear_value": bear_val,
            "base_value": base_val,
            "bull_value": bull_val,
            "sensitivity_matrix": _build_pb_sensitivity(bvps, roe, inputs),
            "methodology_note": {
                "en": f"For Banks/NBFCs, Excess-Return / Justified P/B model ((ROE - g)/(Ke - g) = {justified_pb:.2f}x on BVPS Rs {bvps:.1f}) is used instead of standard non-bank FCFF DCF.",
                "hi": f"Banks/NBFCs ke liye standard FCFF DCF ki jagah Justified P/B model ({justified_pb:.2f}x on BVPS Rs {bvps:.1f}) use kiya gaya hai.",
            },
            "applicable": True,
            "applicability_warning": {
                "en": "Bank/NBFC deposits & borrowings act as raw material; therefore Justified P/B (ROE vs Cost of Equity) is more accurate than traditional EV/FCF DCF.",
                "hi": "Banks aur NBFCs mein debt raw material hota hai, isliye Justified P/B model zyada sahi valuation deta hai.",
            },
        }
    else:
        core = _run_dcf_core(base_rev, net_debt, shares_cr, inputs)
        bear_in = inputs.model_copy(
            update={
                "revenue_growth_y1_5_pct": max(1.0, inputs.revenue_growth_y1_5_pct - 3.0),
                "target_ebit_margin_pct": max(2.0, inputs.target_ebit_margin_pct - 2.0),
                "wacc_pct": inputs.wacc_pct + 1.0,
                "terminal_growth_pct": max(2.0, inputs.terminal_growth_pct - 0.5),
            }
        )
        bull_in = inputs.model_copy(
            update={
                "revenue_growth_y1_5_pct": inputs.revenue_growth_y1_5_pct + 2.5,
                "target_ebit_margin_pct": inputs.target_ebit_margin_pct + 1.5,
                "wacc_pct": max(8.5, inputs.wacc_pct - 0.8),
                "terminal_growth_pct": min(6.0, inputs.terminal_growth_pct + 0.5),
            }
        )
        bear_val = _run_dcf_core(base_rev, net_debt, shares_cr, bear_in)["intrinsic_value_per_share"]
        bull_val = _run_dcf_core(base_rev, net_debt, shares_cr, bull_in)["intrinsic_value_per_share"]
        base_val = core["intrinsic_value_per_share"]
        mos = round(((base_val - current_price) / base_val) * 100.0, 1) if base_val > 0 else -100.0

        sens_matrix = []
        for w_delta in (-1.0, -0.5, 0.0, 0.5, 1.0):
            w_val = round(inputs.wacc_pct + w_delta, 1)
            row_cells = []
            for tg_delta in (-1.0, -0.5, 0.0, 0.5, 1.0):
                tg_val = round(max(1.5, inputs.terminal_growth_pct + tg_delta), 1)
                s_in = inputs.model_copy(update={"wacc_pct": w_val, "terminal_growth_pct": tg_val})
                s_res = _run_dcf_core(base_rev, net_debt, shares_cr, s_in)["intrinsic_value_per_share"]
                row_cells.append({"terminal_growth_pct": tg_val, "intrinsic_value": s_res})
            sens_matrix.append({"wacc_pct": w_val, "cells": row_cells})

        dcf_result = {
            "assumptions": inputs.model_dump(),
            "projected_cash_flows": core["rows"],
            "pv_of_fcf_cr": core["pv_fcf_cr"],
            "terminal_value_cr": core["terminal_value_cr"],
            "pv_of_terminal_value_cr": core["pv_terminal_value_cr"],
            "enterprise_value_cr": core["enterprise_value_cr"],
            "less_net_debt_cr": round(net_debt, 2),
            "equity_value_cr": core["equity_value_cr"],
            "shares_outstanding_cr": shares_cr,
            "intrinsic_value_per_share": base_val,
            "current_price": current_price,
            "margin_of_safety_pct": mos,
            "bear_value": bear_val,
            "base_value": base_val,
            "bull_value": bull_val,
            "sensitivity_matrix": sens_matrix,
            "methodology_note": {
                "en": "10-year Unlevered Free Cash Flow (FCFF) DCF discounted at WACC, adjusted for Net Debt. Intrinsic value is shown as a Bear–Base–Bull range because small input shifts change DCF materially.",
                "hi": "10-saal ka FCFF DCF model WACC par discount karke aur Net Debt adjust karke nikala gaya hai. Valuation ek single number nahi balki Bear–Base–Bull range ke roop mein dikhaya jata hai.",
            },
            "applicable": True,
            "applicability_warning": None if (latest_pnl.get("net_profit") or 0) > 0 else {
                "en": "Company currently reports net losses and high debt; DCF output is highly sensitive to turnaround margin and debt restructuring assumptions.",
                "hi": "Company abhi loss mein hai aur high debt hai; isliye DCF assumptions turnaround par heavily depend karti hain.",
            },
        }

    # Relative Valuation Summary
    pe = ratios_bundle.get("pe_ratio")
    hist_pe = company.get("historical_pe_5y")
    sec_pe = company.get("sector_avg_pe")
    pb = ratios_bundle.get("pb_ratio")
    ev_ebitda = ratios_bundle.get("ev_ebitda")
    peg = next((r["current_value"] for r in ratios_bundle.get("ratios", []) if r["key"] == "peg"), None)

    mos = dcf_result["margin_of_safety_pct"]
    if (latest_pnl.get("net_profit") or 0) <= 0:
        valuation_status = "High Risk / Unprofitable"
    elif mos >= 15.0 and (pe is None or not hist_pe or pe <= hist_pe * 1.05):
        valuation_status = "Potentially Undervalued"
    elif mos <= -20.0 or (pe and hist_pe and pe > hist_pe * 1.25):
        valuation_status = "Potentially Overvalued"
    else:
        valuation_status = "Fairly Valued"

    return {
        "valuation_status": valuation_status,
        "relative": {
            "current_pe": pe,
            "historical_pe_5y": hist_pe,
            "sector_pe": sec_pe,
            "pb_ratio": pb,
            "ev_ebitda": ev_ebitda,
            "peg_ratio": peg,
            "forward_pe": company.get("forward_pe"),
        },
        "dcf": dcf_result,
    }


def _build_pb_sensitivity(bvps: float, roe: float, inputs: DCFInputs) -> List[Dict[str, Any]]:
    matrix = []
    for ke_delta in (-1.0, -0.5, 0.0, 0.5, 1.0):
        ke_val = round(inputs.wacc_pct + ke_delta, 1)
        cells = []
        for tg_delta in (-1.0, -0.5, 0.0, 0.5, 1.0):
            tg_val = round(max(1.5, inputs.terminal_growth_pct + tg_delta), 1)
            jpb = max(0.8, (roe - (tg_val / 100.0)) / max(0.02, ((ke_val / 100.0) - (tg_val / 100.0))))
            cells.append({"terminal_growth_pct": tg_val, "intrinsic_value": round(bvps * jpb, 2)})
        matrix.append({"wacc_pct": ke_val, "cells": cells})
    return matrix
