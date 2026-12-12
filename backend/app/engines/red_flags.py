import re
from typing import Any, Dict, List

from app.engines.fundamentals import calc_yoy


def detect_red_flags(
    company: Dict[str, Any],
    fundamentals: Dict[str, Any],
    ratios_bundle: Dict[str, Any],
) -> List[Dict[str, Any]]:
    flags: List[Dict[str, Any]] = []
    pnl: List[Dict[str, Any]] = fundamentals.get("annual_pnl", [])
    bs: List[Dict[str, Any]] = fundamentals.get("balance_sheet", [])
    cf: List[Dict[str, Any]] = fundamentals.get("cash_flow", [])
    sh = company.get("shareholding", {})
    gov = company.get("governance", {})
    sector_model = company.get("sector_model", "industrial_conglomerate")
    is_bank = sector_model == "banking"

    latest_pnl = pnl[-1] if pnl else {}
    prev_pnl = pnl[-2] if len(pnl) >= 2 else {}
    latest_bs = bs[-1] if bs else {}
    prev_bs = bs[-2] if len(bs) >= 2 else {}
    latest_cf = cf[-1] if cf else {}
    prev_cf = cf[-2] if len(cf) >= 2 else {}
    latest_period = latest_pnl.get("period", "FY25")
    src_doc = f"{company['short_name']} Consolidated Annual Report ({latest_period}) / BSE-NSE Filings"

    neutral_template = {
        "en": "Automated financial/governance indicator triggered for investor review; does not constitute proof of misconduct.",
        "hi": "Yeh automated financial/governance sanket hai sirf jaanch ke liye; iska matlab kisi tarah ka fraud saabit hona nahi hai.",
    }

    # 1. Increasing promoter pledging
    sh_hist = sh.get("history", [])
    pledge_now = sh.get("promoter_pledge_pct", 0.0)
    pledge_prev = sh_hist[0].get("pledge", 0.0) if sh_hist else pledge_now
    if pledge_now > 5.0 or (pledge_now > pledge_prev + 1.0):
        flags.append({
            "id": "rf-pledge",
            "risk_level": "High" if pledge_now > 20 else "Medium",
            "detected_issue": {"en": "Elevated or Increasing Promoter Pledging", "hi": "Promoter Share Pledging Badhna ya High Hona"},
            "supporting_data": f"Current pledge: {pledge_now}% vs earlier {pledge_prev}%",
            "reporting_period": "Mar 25 Shareholding",
            "why_it_matters": {
                "en": "High pledged shares can trigger forced selling by lenders during market downturns.",
                "hi": "Girvi (pledged) shares zyada hone par market girne mein lenders forced selling kar sakte hain.",
            },
            "source_document": "NSE/BSE Shareholding Pattern",
            "neutral_note": neutral_template,
        })

    # 2. Sudden promoter holding reduction
    p_now = sh.get("promoter_pct", 0.0)
    p_prev = sh.get("promoter_prev_pct", p_now)
    if p_prev > 0 and (p_prev - p_now) >= 2.5:
        flags.append({
            "id": "rf-promoter-drop",
            "risk_level": "High" if (p_prev - p_now) >= 6.0 else "Medium",
            "detected_issue": {"en": "Notable Promoter Shareholding Reduction", "hi": "Promoter Shareholding mein Badi Kami"},
            "supporting_data": f"Promoter holding moved from {p_prev}% to {p_now}% ({round(p_now - p_prev, 2)}% pts)",
            "reporting_period": "FY24–FY25",
            "why_it_matters": {
                "en": "Significant promoter stake reduction or dilution reduces existing shareholder ownership percentage.",
                "hi": "Promoter hissa kam hone ya equity dilution se existing shareholders ka ownership share ghat-ta hai.",
            },
            "source_document": "NSE/BSE Shareholding Pattern",
            "neutral_note": neutral_template,
        })

    # 3. Repeated negative operating cash flow (non-banks)
    neg_ocf = sum(1 for c in cf if (c.get("operating_cash_flow") or 0) < 0)
    if not is_bank and neg_ocf >= 2:
        flags.append({
            "id": "rf-neg-ocf",
            "risk_level": "High",
            "detected_issue": {"en": "Repeated Negative Operating Cash Flow", "hi": "Lagatar Negative Operating Cash Flow"},
            "supporting_data": f"Negative OCF in {neg_ocf} of {len(cf)} tracked years",
            "reporting_period": f"FY20–{latest_period}",
            "why_it_matters": {
                "en": "Core business operations are not generating sufficient cash, forcing reliance on debt or equity raises.",
                "hi": "Core business se cash generate nahi ho raha, jisse karz ya naye shares bechne ki zaroorat padti hai.",
            },
            "source_document": src_doc,
            "neutral_note": neutral_template,
        })

    # 4. Profit increasing while OCF declines (non-banks)
    np_yoy = calc_yoy(prev_pnl.get("net_profit"), latest_pnl.get("net_profit"))
    ocf_yoy = calc_yoy(prev_cf.get("operating_cash_flow"), latest_cf.get("operating_cash_flow"))
    if not is_bank and np_yoy is not None and ocf_yoy is not None and np_yoy > 10.0 and ocf_yoy < -10.0:
        flags.append({
            "id": "rf-profit-ocf-div",
            "risk_level": "Medium",
            "detected_issue": {"en": "Net Profit Rising While Operating Cash Flow Declined", "hi": "Net Profit Badha Lekin Operating Cash Flow Gira"},
            "supporting_data": f"Net Profit YoY: {np_yoy:+.1f}% vs OCF YoY: {ocf_yoy:+.1f}%",
            "reporting_period": latest_period,
            "why_it_matters": {
                "en": "Divergence between accounting profit and cash flow can reflect working-capital buildup.",
                "hi": "Profit aur cash flow mein farq working capital mein paisa phansne ka sanket ho sakta hai.",
            },
            "source_document": src_doc,
            "neutral_note": neutral_template,
        })

    # 5. Unusual receivables growth
    if not is_bank:
        recv_now = latest_bs.get("trade_receivables") or 0
        recv_prev = prev_bs.get("trade_receivables") or 0
        rev_yoy = latest_pnl.get("sales_growth_yoy_pct")
        recv_yoy = calc_yoy(recv_prev, recv_now) if recv_prev > 0 else None
        if recv_yoy is not None and rev_yoy is not None and recv_yoy > rev_yoy + 12.0:
            flags.append({
                "id": "rf-receivables",
                "risk_level": "Medium",
                "detected_issue": {"en": "Trade Receivables Outpacing Revenue Growth", "hi": "Trade Receivables Sales se Zyada Tezi se Badhe"},
                "supporting_data": f"Receivables YoY: {recv_yoy:+.1f}% vs Revenue YoY: {rev_yoy:+.1f}%",
                "reporting_period": latest_period,
                "why_it_matters": {
                    "en": "Slower collections tie up cash and increase credit-loss risk.",
                    "hi": "Customers se vasooli dheemi hone par cash flow par dabav aata hai.",
                },
                "source_document": src_doc,
                "neutral_note": neutral_template,
            })

    # 6. Excessive debt / Negative Equity
    eq_now = latest_bs.get("shareholders_equity") or 0
    de_now = ratios_bundle.get("debt_to_equity")
    ic_now = ratios_bundle.get("interest_coverage")
    if eq_now <= 0:
        flags.append({
            "id": "rf-neg-equity",
            "risk_level": "High",
            "detected_issue": {"en": "Negative Shareholders' Equity & Acute Debt Burden", "hi": "Negative Shareholders' Equity aur Bhaari Karz"},
            "supporting_data": f"Shareholders' Equity: Rs {eq_now:,.0f} Cr; Total Borrowings: Rs {latest_bs.get('total_borrowings', 0):,.0f} Cr",
            "reporting_period": latest_period,
            "why_it_matters": {
                "en": "Accumulated losses exceed share capital + reserves, creating severe solvency and dilution risk.",
                "hi": "Pichle losses ne poori net worth khatam kar di hai; solvency aur dilution ka bada khatra hai.",
            },
            "source_document": src_doc,
            "neutral_note": neutral_template,
        })
    elif not is_bank and ((de_now is not None and de_now > 1.2) or (ic_now is not None and ic_now < 1.8)):
        flags.append({
            "id": "rf-high-debt",
            "risk_level": "High" if (ic_now is not None and ic_now < 1.2) else "Medium",
            "detected_issue": {"en": "Elevated Financial Leverage / Tight Interest Coverage", "hi": "Zyada Karz (Leverage) ya Kam Interest Coverage"},
            "supporting_data": f"D/E: {de_now}x; Interest Coverage: {ic_now}x",
            "reporting_period": latest_period,
            "why_it_matters": {
                "en": "High debt service costs leave thin margin for earnings downturns.",
                "hi": "Byaj ka kharch zyada hone se profit par bada asar padta hai.",
            },
            "source_document": src_doc,
            "neutral_note": neutral_template,
        })

    # 7. Declining ROCE or Operating Margins
    roce_trend = next((r["historical_trend"] for r in ratios_bundle.get("ratios", []) if r["key"] == "roce"), [])
    if len(roce_trend) >= 3:
        r0 = roce_trend[-3].get("value")
        r2 = roce_trend[-1].get("value")
        if r0 is not None and r2 is not None and (r0 - r2) >= 4.0:
            flags.append({
                "id": "rf-roce-decline",
                "risk_level": "Low" if r2 > 15.0 else "Medium",
                "detected_issue": {"en": "Declining ROCE Over Last 3 Years", "hi": "Pichle 3 Saal mein ROCE mein Girawat"},
                "supporting_data": f"ROCE moved from {r0}% ({roce_trend[-3]['period']}) to {r2}% ({roce_trend[-1]['period']})",
                "reporting_period": f"{roce_trend[-3]['period']}–{roce_trend[-1]['period']}",
                "why_it_matters": {
                    "en": "Falling capital efficiency may indicate rising competition or lower-return capex.",
                    "hi": "Girta ROCE dikhata hai ki naye capital par return pehle jaisa nahi mil raha.",
                },
                "source_document": src_doc,
                "neutral_note": neutral_template,
            })

    if len(pnl) >= 3:
        opm_0 = pnl[-3].get("opm_pct")
        opm_2 = pnl[-1].get("opm_pct")
        if opm_0 is not None and opm_2 is not None and (opm_0 - opm_2) >= 2.5:
            flags.append({
                "id": "rf-opm-decline",
                "risk_level": "Low" if opm_2 > 18.0 else "Medium",
                "detected_issue": {"en": "Operating Margin Compression", "hi": "Operating Margin mein Kami"},
                "supporting_data": f"OPM shifted from {opm_0}% to {opm_2}%",
                "reporting_period": f"{pnl[-3]['period']}–{latest_period}",
                "why_it_matters": {
                    "en": "Margin erosion can point to input cost inflation or weaker pricing power.",
                    "hi": "Margin kam hone ka matlab badhte kharch ya pricing power kamzor hona ho sakta hai.",
                },
                "source_document": src_doc,
                "neutral_note": neutral_template,
            })

    # 8. Frequent equity dilution
    if len(bs) >= 4:
        sh0 = bs[-4].get("shares_outstanding_cr") or 1
        sh_now = latest_bs.get("shares_outstanding_cr") or sh0
        dilution_pct = ((sh_now - sh0) / sh0) * 100.0
        if dilution_pct >= 12.0:
            flags.append({
                "id": "rf-dilution",
                "risk_level": "High" if dilution_pct > 30.0 else "Medium",
                "detected_issue": {"en": "Substantial Share Count / Equity Dilution", "hi": "Badi Equity Dilution (Share Count Badhna)"},
                "supporting_data": f"Shares increased by {dilution_pct:.1f}% over 3 years ({sh0:.1f} Cr -> {sh_now:.1f} Cr)",
                "reporting_period": f"{bs[-4]['period']}–{latest_period}",
                "why_it_matters": {
                    "en": "Issuing large amounts of new shares dilutes existing shareholders' claim on future earnings.",
                    "hi": "Naye shares issue hone se purane shareholders ka per-share hissa aur EPS kam ho jata hai.",
                },
                "source_document": src_doc,
                "neutral_note": neutral_template,
            })

    # 9. Auditor resignation / Going Concern / Qualified opinion
    opinion = gov.get("auditor_opinion", "")
    if gov.get("auditor_resignation_last_3y") or "going concern" in opinion.lower() or re.search(r"\bqualified\b", opinion.lower()):
        flags.append({
            "id": "rf-auditor",
            "risk_level": "High",
            "detected_issue": {"en": "Auditor Emphasis / Going Concern Observation", "hi": "Auditor Report mein Going Concern / Material Note"},
            "supporting_data": f"Auditor: {gov.get('auditor')} | Opinion: {opinion}",
            "reporting_period": latest_period,
            "why_it_matters": {
                "en": "Auditor going-concern warnings highlight material uncertainty regarding funding or debt obligations.",
                "hi": "Going concern note batata hai ki company ke future operations funding par depend karte hain.",
            },
            "source_document": f"Independent Auditor's Report ({latest_period})",
            "neutral_note": neutral_template,
        })

    # 10. Significant contingent liabilities
    contingent = latest_bs.get("contingent_liabilities") or 0.0
    if eq_now > 0 and (contingent / eq_now) > 0.45 and not is_bank:
        flags.append({
            "id": "rf-contingent",
            "risk_level": "Medium",
            "detected_issue": {"en": "Elevated Contingent Liabilities vs Equity", "hi": "Equity ke Muqable High Contingent Liabilities"},
            "supporting_data": f"Contingent Liabilities: Rs {contingent:,.0f} Cr ({round((contingent / eq_now) * 100, 1)}% of equity)",
            "reporting_period": latest_period,
            "why_it_matters": {
                "en": "Off-balance-sheet tax/legal claims could impact cash if decided unfavourably.",
                "hi": "Agar legal ya tax claims against mein aaye toh cash flow par asar pad sakta hai.",
            },
            "source_document": f"Notes to Accounts ({latest_period})",
            "neutral_note": neutral_template,
        })

    # 11. Continuous net losses
    loss_years = sum(1 for p in pnl[-3:] if (p.get("net_profit") or 0) < 0)
    if loss_years >= 2:
        flags.append({
            "id": "rf-losses",
            "risk_level": "High",
            "detected_issue": {"en": "Persistent Net Losses", "hi": "Lagatar Net Loss"},
            "supporting_data": f"Net losses recorded in {loss_years} of the last 3 fiscal years; latest Net Profit: Rs {latest_pnl.get('net_profit', 0):,.0f} Cr",
            "reporting_period": f"FY23–{latest_period}",
            "why_it_matters": {
                "en": "Sustained losses erode book value and require external capital infusion to survive.",
                "hi": "Lagatar nuksan book value ko ghatata hai aur business chalane ke liye bahar se paisa chahiye hota hai.",
            },
            "source_document": src_doc,
            "neutral_note": neutral_template,
        })

    return flags
