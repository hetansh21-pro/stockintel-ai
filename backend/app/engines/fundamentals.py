from typing import Any, Dict, List, Optional


def calc_cagr(start_val: Optional[float], end_val: Optional[float], years: int) -> Optional[float]:
    if start_val is None or end_val is None or years <= 0:
        return None
    if start_val <= 0 or end_val <= 0:
        return None
    try:
        return round(((end_val / start_val) ** (1.0 / years) - 1.0) * 100.0, 2)
    except Exception:
        return None


def calc_yoy(prev_val: Optional[float], curr_val: Optional[float]) -> Optional[float]:
    if prev_val is None or curr_val is None or prev_val == 0:
        return None
    if prev_val < 0 and curr_val < 0:
        return None
    return round(((curr_val - prev_val) / abs(prev_val)) * 100.0, 2)


def analyze_fundamentals(company: Dict[str, Any]) -> Dict[str, Any]:
    annual_pnl: List[Dict[str, Any]] = [dict(r) for r in company.get("annual_pnl", [])]
    quarterly_pnl: List[Dict[str, Any]] = [dict(r) for r in company.get("quarterly_pnl", [])]
    balance_sheet: List[Dict[str, Any]] = [dict(r) for r in company.get("balance_sheet", [])]
    cash_flow: List[Dict[str, Any]] = [dict(r) for r in company.get("cash_flow", [])]

    # Enrich annual P&L with YoY growth
    for i, row in enumerate(annual_pnl):
        if i == 0:
            row["sales_growth_yoy_pct"] = None
            row["profit_growth_yoy_pct"] = None
        else:
            row["sales_growth_yoy_pct"] = calc_yoy(annual_pnl[i - 1].get("revenue"), row.get("revenue"))
            row["profit_growth_yoy_pct"] = calc_yoy(annual_pnl[i - 1].get("net_profit"), row.get("net_profit"))

    # Enrich quarterly P&L with QoQ growth (and YoY if >= 5 quarters)
    for i, q in enumerate(quarterly_pnl):
        q["sales_growth_qoq_pct"] = calc_yoy(quarterly_pnl[i - 1].get("revenue"), q.get("revenue")) if i > 0 else None
        q["profit_growth_qoq_pct"] = calc_yoy(quarterly_pnl[i - 1].get("net_profit"), q.get("net_profit")) if i > 0 else None
        q["sales_growth_yoy_pct"] = calc_yoy(quarterly_pnl[i - 4].get("revenue"), q.get("revenue")) if i >= 4 else None
        q["profit_growth_yoy_pct"] = calc_yoy(quarterly_pnl[i - 4].get("net_profit"), q.get("net_profit")) if i >= 4 else None

    # CAGRs across available horizons
    n = len(annual_pnl)
    rev_cagr_3y = calc_cagr(annual_pnl[-4]["revenue"], annual_pnl[-1]["revenue"], 3) if n >= 4 else None
    rev_cagr_4y = calc_cagr(annual_pnl[-5]["revenue"], annual_pnl[-1]["revenue"], 4) if n >= 5 else None
    rev_cagr_5y = calc_cagr(annual_pnl[-6]["revenue"], annual_pnl[-1]["revenue"], 5) if n >= 6 else None
    rev_cagr_10y = calc_cagr(annual_pnl[-11]["revenue"], annual_pnl[-1]["revenue"], 10) if n >= 11 else None

    pat_cagr_3y = calc_cagr(annual_pnl[-4]["net_profit"], annual_pnl[-1]["net_profit"], 3) if n >= 4 else None
    pat_cagr_4y = calc_cagr(annual_pnl[-5]["net_profit"], annual_pnl[-1]["net_profit"], 4) if n >= 5 else None
    pat_cagr_5y = calc_cagr(annual_pnl[-6]["net_profit"], annual_pnl[-1]["net_profit"], 5) if n >= 6 else None
    pat_cagr_10y = calc_cagr(annual_pnl[-11]["net_profit"], annual_pnl[-1]["net_profit"], 10) if n >= 11 else None

    eps_cagr_3y = calc_cagr(annual_pnl[-4]["eps"], annual_pnl[-1]["eps"], 3) if n >= 4 else None
    eps_cagr_4y = calc_cagr(annual_pnl[-5]["eps"], annual_pnl[-1]["eps"], 4) if n >= 5 else None
    eps_cagr_5y = calc_cagr(annual_pnl[-6]["eps"], annual_pnl[-1]["eps"], 5) if n >= 6 else None

    op_cagr_3y = calc_cagr(annual_pnl[-4]["operating_profit"], annual_pnl[-1]["operating_profit"], 3) if n >= 4 else None
    op_cagr_4y = calc_cagr(annual_pnl[-5]["operating_profit"], annual_pnl[-1]["operating_profit"], 4) if n >= 5 else None
    op_cagr_5y = calc_cagr(annual_pnl[-6]["operating_profit"], annual_pnl[-1]["operating_profit"], 5) if n >= 6 else None

    latest_pnl = annual_pnl[-1] if annual_pnl else {}
    prev_pnl = annual_pnl[-2] if n >= 2 else {}
    latest_bs = balance_sheet[-1] if balance_sheet else {}
    prev_bs = balance_sheet[-2] if len(balance_sheet) >= 2 else {}
    latest_cf = cash_flow[-1] if cash_flow else {}

    op_yoy = calc_yoy(prev_pnl.get("operating_profit"), latest_pnl.get("operating_profit")) if n >= 2 else None
    eps_yoy = calc_yoy(prev_pnl.get("eps"), latest_pnl.get("eps")) if n >= 2 else None

    # Profitability & Balance Sheet Insights
    opm_latest = latest_pnl.get("opm_pct")
    opm_3y_ago = annual_pnl[-4].get("opm_pct") if n >= 4 else None
    margin_improving = (opm_latest is not None and opm_3y_ago is not None and opm_latest >= opm_3y_ago)

    rev_yoy = latest_pnl.get("sales_growth_yoy_pct")
    pat_yoy = latest_pnl.get("profit_growth_yoy_pct")

    if rev_cagr_5y is not None:
        rev_label, rev_val = "5 years", f"{rev_cagr_5y}% CAGR"
    elif rev_cagr_4y is not None:
        rev_label, rev_val = "4 years", f"{rev_cagr_4y}% CAGR"
    elif rev_cagr_3y is not None:
        rev_label, rev_val = "3 years", f"{rev_cagr_3y}% CAGR"
    elif rev_yoy is not None:
        rev_label, rev_val = "the latest year", f"{rev_yoy}% YoY"
    else:
        rev_label, rev_val = "available periods", "N/A"

    if pat_cagr_5y is not None:
        pat_val = f"{pat_cagr_5y}% CAGR"
    elif pat_cagr_4y is not None:
        pat_val = f"{pat_cagr_4y}% CAGR"
    elif pat_cagr_3y is not None:
        pat_val = f"{pat_cagr_3y}% CAGR"
    elif pat_yoy is not None:
        pat_val = f"{pat_yoy}% YoY"
    else:
        pat_val = "N/A"

    pnl_narrative = {
        "en": (
            f"Over the last {rev_label}, revenue grew at {rev_val} "
            f"and net profit at {pat_val}. "
            f"In {latest_pnl.get('period')}, operating margin stands at {opm_latest}% "
            f"({'improving or stable' if margin_improving else 'moderating'} vs {opm_3y_ago}% three years ago)."
        ),
        "hi": (
            f"Pichle {rev_label} mein revenue {rev_val} se aur "
            f"net profit {pat_val} se badha hai. "
            f"{latest_pnl.get('period')} mein operating margin {opm_latest}% hai "
            f"(3 saal pehle ke {opm_3y_ago}% ke muqable {'behtar ya stable' if margin_improving else 'thoda kam'})."
        ),
    }

    # Balance sheet diagnostics
    eq_latest = latest_bs.get("shareholders_equity") or 0
    debt_latest = latest_bs.get("total_borrowings") or 0
    debt_prev = prev_bs.get("total_borrowings") or 0
    de_ratio = round(debt_latest / eq_latest, 2) if eq_latest > 0 else None
    recv_latest = latest_bs.get("trade_receivables") or 0
    recv_prev = prev_bs.get("trade_receivables") or 0
    recv_growth = calc_yoy(recv_prev, recv_latest) if recv_prev > 0 else None

    bs_risks = []
    if eq_latest <= 0:
        bs_risks.append({
            "en": "Negative shareholders' equity indicates accumulated losses have eroded net worth.",
            "hi": "Negative shareholders' equity dikhata hai ki pichle losses ne company ki net worth khatam kar di hai.",
        })
    elif company.get("sector_model") != "banking" and de_ratio is not None and de_ratio > 1.0:
        bs_risks.append({
            "en": f"Elevated leverage with Debt-to-Equity at {de_ratio}x.",
            "hi": f"Debt-to-Equity {de_ratio}x par kaafi high hai, jo interest burden badhata hai.",
        })
    if recv_growth is not None and rev_yoy is not None and recv_growth > rev_yoy + 12:
        bs_risks.append({
            "en": f"Trade receivables grew {recv_growth}% YoY vs revenue growth of {rev_yoy}%.",
            "hi": f"Trade receivables {recv_growth}% badhe hain jabki revenue sirf {rev_yoy}% badha — collection speed check karna zaroori hai.",
        })
    if debt_latest > debt_prev * 1.15 and company.get("sector_model") != "banking":
        bs_risks.append({
            "en": f"Total borrowings increased by {round(((debt_latest - debt_prev) / max(1, debt_prev)) * 100, 1)}% YoY.",
            "hi": f"Total karz (borrowings) pichle saal ke muqable {round(((debt_latest - debt_prev) / max(1, debt_prev)) * 100, 1)}% badha hai.",
        })

    bs_narrative = {
        "en": (
            f"Total equity stands at Rs {eq_latest:,.0f} Cr with total borrowings of Rs {debt_latest:,.0f} Cr "
            f"and cash & equivalents of Rs {latest_bs.get('cash_and_equivalents', 0):,.0f} Cr "
            f"(Net Debt: Rs {latest_bs.get('net_debt', 0):,.0f} Cr)."
        ),
        "hi": (
            f"Company ki total equity Rs {eq_latest:,.0f} Cr hai, total debt Rs {debt_latest:,.0f} Cr hai "
            f"aur cash balance Rs {latest_bs.get('cash_and_equivalents', 0):,.0f} Cr hai "
            f"(Net Debt: Rs {latest_bs.get('net_debt', 0):,.0f} Cr)."
        ),
    }

    # Cash Flow Diagnostics
    neg_ocf_years = sum(1 for c in cash_flow if (c.get("operating_cash_flow") or 0) < 0)
    total_ocf_5y = sum((c.get("operating_cash_flow") or 0) for c in cash_flow[-5:])
    total_pat_5y = sum((p.get("net_profit") or 0) for p in annual_pnl[-5:])
    total_fcf_5y = sum((c.get("free_cash_flow") or 0) for c in cash_flow[-5:])
    cash_conversion_5y = round((total_ocf_5y / total_pat_5y) * 100.0, 1) if total_pat_5y > 0 else None

    if company.get("sector_model") == "banking":
        cf_narrative = {
            "en": "For banks and NBFCs, operating cash flow reflects loan disbursements and deposit flows; asset quality (GNPA), capital adequacy (CAR), and RoA are more informative than traditional FCF.",
            "hi": "Banks aur NBFCs mein loan disbursement ki wajah se Operating Cash Flow fluctuate hota hai; yahan RoA, GNPA aur CAR zyada sahi health indicators hain.",
        }
    else:
        cf_narrative = {
            "en": (
                f"5-year cumulative Operating Cash Flow is Rs {total_ocf_5y:,.0f} Cr vs cumulative Net Profit of Rs {total_pat_5y:,.0f} Cr "
                f"(Cash conversion: {cash_conversion_5y if cash_conversion_5y is not None else 'N/A'}%). "
                f"5-year cumulative Free Cash Flow stands at Rs {total_fcf_5y:,.0f} Cr."
            ),
            "hi": (
                f"Pichle 5 saal ka total Operating Cash Flow Rs {total_ocf_5y:,.0f} Cr raha hai jabki total Net Profit Rs {total_pat_5y:,.0f} Cr tha "
                f"(Cash conversion: {cash_conversion_5y if cash_conversion_5y is not None else 'N/A'}%). "
                f"5 saal ka Free Cash Flow Rs {total_fcf_5y:,.0f} Cr hai."
            ),
        }

    # Quarterly Result Analyzer
    latest_q = quarterly_pnl[-1] if quarterly_pnl else {}
    prev_q = quarterly_pnl[-2] if len(quarterly_pnl) >= 2 else {}
    q_rev_qoq = latest_q.get("sales_growth_qoq_pct")
    q_pat_qoq = latest_q.get("profit_growth_qoq_pct")
    q_opm_diff = (
        round((latest_q.get("opm_pct") or 0) - (prev_q.get("opm_pct") or 0), 2)
        if latest_q and prev_q
        else None
    )

    quarterly_analyzer = {
        "latest_quarter": latest_q.get("period"),
        "previous_quarter": prev_q.get("period"),
        "revenue_qoq_pct": q_rev_qoq,
        "profit_qoq_pct": q_pat_qoq,
        "opm_change_bps": round(q_opm_diff * 100, 0) if q_opm_diff is not None else None,
        "summary": {
            "en": (
                f"In {latest_q.get('period')}, revenue changed {q_rev_qoq}% QoQ to Rs {latest_q.get('revenue', 0):,.0f} Cr, "
                f"net profit changed {q_pat_qoq}% QoQ to Rs {latest_q.get('net_profit', 0):,.0f} Cr, "
                f"and operating margin moved by {q_opm_diff:+.2f}% points vs {prev_q.get('period')}."
                if q_opm_diff is not None
                else "Latest quarterly figures displayed above."
            ),
            "hi": (
                f"{latest_q.get('period')} mein revenue pichli quarter ({prev_q.get('period')}) se {q_rev_qoq}% badal kar Rs {latest_q.get('revenue', 0):,.0f} Cr raha, "
                f"net profit {q_pat_qoq}% badal kar Rs {latest_q.get('net_profit', 0):,.0f} Cr hua aur OPM {q_opm_diff:+.2f}% change hua."
                if q_opm_diff is not None
                else "Latest quarterly numbers upar dikhaye gaye hain."
            ),
        },
        "analyst_estimates_note": {
            "en": "Quarterly analyst consensus expectations are omitted unless licensed consensus feeds are connected.",
            "hi": "Quarterly analyst expectations tabhi dikhaye jaate hain jab licensed consensus feed connected ho.",
        },
    }

    return {
        "annual_pnl": annual_pnl,
        "quarterly_pnl": quarterly_pnl,
        "balance_sheet": balance_sheet,
        "cash_flow": cash_flow,
        "cagrs": {
            "revenue_yoy": rev_yoy,
            "revenue_3y": rev_cagr_3y,
            "revenue_4y": rev_cagr_4y,
            "revenue_5y": rev_cagr_5y,
            "revenue_10y": rev_cagr_10y,
            "profit_yoy": pat_yoy,
            "profit_3y": pat_cagr_3y,
            "profit_4y": pat_cagr_4y,
            "profit_5y": pat_cagr_5y,
            "profit_10y": pat_cagr_10y,
            "eps_yoy": eps_yoy,
            "eps_3y": eps_cagr_3y,
            "eps_4y": eps_cagr_4y,
            "eps_5y": eps_cagr_5y,
            "operating_profit_yoy": op_yoy,
            "operating_profit_3y": op_cagr_3y,
            "operating_profit_4y": op_cagr_4y,
            "operating_profit_5y": op_cagr_5y,
            "ten_year_note": {
                "en": f"10-year CAGR requires 11 annual periods; currently {n} annual periods are loaded.",
                "hi": f"10-year CAGR ke liye 11 saal ka data chahiye; abhi {n} saal ka verified data available hai.",
            },
        },
        "pnl_narrative": pnl_narrative,
        "balance_sheet_narrative": bs_narrative,
        "balance_sheet_risks": bs_risks,
        "cash_flow_narrative": cf_narrative,
        "cash_flow_metrics": {
            "negative_ocf_years_count": neg_ocf_years,
            "cumulative_ocf_5y_cr": round(total_ocf_5y, 2),
            "cumulative_net_profit_5y_cr": round(total_pat_5y, 2),
            "cumulative_fcf_5y_cr": round(total_fcf_5y, 2),
            "cash_conversion_5y_pct": cash_conversion_5y,
            "latest_ocf_cr": latest_cf.get("operating_cash_flow"),
            "latest_fcf_cr": latest_cf.get("free_cash_flow"),
        },
        "quarterly_analyzer": quarterly_analyzer,
    }
