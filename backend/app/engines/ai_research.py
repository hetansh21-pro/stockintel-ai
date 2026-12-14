import re
from typing import Any, Dict, List, Optional

import httpx

from app.core.config import get_settings


RESEARCH_LABELS = [
    "Fundamentally Strong",
    "Fundamentally Average",
    "Fundamentally Weak",
    "Potentially Undervalued",
    "Fairly Valued",
    "Potentially Overvalued",
    "High Risk",
    "Insufficient Data",
]

INVESTMENT_STANCES = [
    "BUY CANDIDATE",
    "WATCHLIST",
    "WAIT FOR BETTER VALUATION",
    "AVOID / HIGH RISK",
    "INSUFFICIENT DATA",
]


def _derive_label_and_stance(
    score_result: Dict[str, Any],
    valuation: Dict[str, Any],
    red_flags: List[Dict[str, Any]],
    fundamentals: Dict[str, Any],
) -> Dict[str, str]:
    coverage = score_result.get("data_coverage_pct", 0.0)
    quality_score = score_result.get("quality_only_score", 50.0)
    high_flags = [f for f in red_flags if f.get("risk_level") == "High"]
    latest_np = (fundamentals.get("annual_pnl") or [{}])[-1].get("net_profit") or 0.0
    mos = valuation.get("dcf", {}).get("margin_of_safety_pct", 0.0)
    val_status = valuation.get("valuation_status", "Fairly Valued")

    if coverage < 60.0:
        return {"research_label": "Insufficient Data", "investment_stance": "INSUFFICIENT DATA"}

    if len(high_flags) >= 2 or latest_np < 0 or quality_score < 42.0:
        return {"research_label": "High Risk", "investment_stance": "AVOID / HIGH RISK"}

    if quality_score >= 72.0:
        if mos >= 15.0 and val_status == "Potentially Undervalued":
            return {"research_label": "Potentially Undervalued", "investment_stance": "BUY CANDIDATE"}
        if val_status == "Potentially Overvalued" or mos <= -18.0:
            return {"research_label": "Potentially Overvalued", "investment_stance": "WAIT FOR BETTER VALUATION"}
        return {"research_label": "Fundamentally Strong", "investment_stance": "WATCHLIST" if mos < 5.0 else "BUY CANDIDATE"}

    if quality_score >= 52.0:
        if val_status == "Potentially Overvalued":
            return {"research_label": "Fairly Valued", "investment_stance": "WAIT FOR BETTER VALUATION"}
        return {"research_label": "Fundamentally Average", "investment_stance": "WATCHLIST"}

    return {"research_label": "Fundamentally Weak", "investment_stance": "AVOID / HIGH RISK"}


def generate_ai_research_report(
    company: Dict[str, Any],
    fundamentals: Dict[str, Any],
    ratios_bundle: Dict[str, Any],
    growth: Dict[str, Any],
    management: Dict[str, Any],
    red_flags: List[Dict[str, Any]],
    score_result: Dict[str, Any],
    valuation: Dict[str, Any],
    competitors: Dict[str, Any],
) -> Dict[str, Any]:
    classification = _derive_label_and_stance(score_result, valuation, red_flags, fundamentals)
    label = classification["research_label"]
    stance = classification["investment_stance"]

    cagrs = fundamentals.get("cagrs", {})
    cf_m = fundamentals.get("cash_flow_metrics", {})
    dcf = valuation.get("dcf", {})
    rel = valuation.get("relative", {})
    sh = management.get("shareholding", {})
    gov = management.get("governance", {})

    rev_5y = cagrs.get("revenue_5y")
    pat_5y = cagrs.get("profit_5y")
    rev_3y = cagrs.get("revenue_3y")
    pat_3y = cagrs.get("profit_3y")
    rev_cagr_disp = f"{rev_5y}% (5Y)" if rev_5y is not None else (f"{rev_3y}% (3Y)" if rev_3y is not None else "N/A")
    pat_cagr_disp = f"{pat_5y}% (5Y)" if pat_5y is not None else (f"{pat_3y}% (3Y)" if pat_3y is not None else "N/A")
    rev_num = rev_5y if rev_5y is not None else rev_3y
    pe = ratios_bundle.get("pe_ratio")
    roe = ratios_bundle.get("roe_pct")
    roce = ratios_bundle.get("roce_pct")
    de = ratios_bundle.get("debt_to_equity")
    cur_price = company.get("current_price")
    intrinsic = dcf.get("intrinsic_value_per_share")
    bear_v = dcf.get("bear_value")
    bull_v = dcf.get("bull_value")
    mos = dcf.get("margin_of_safety_pct")

    why_buy_en: List[str] = []
    why_buy_hi: List[str] = []
    why_not_en: List[str] = []
    why_not_hi: List[str] = []

    if (roe or 0) >= 16:
        why_buy_en.append(f"Healthy capital efficiency with ROE at {roe}% and ROCE at {roce}%.")
        why_buy_hi.append(f"Strong capital efficiency: ROE {roe}% aur ROCE {roce}% par hai.")
    if rev_num and rev_num >= 9:
        why_buy_en.append(f"Consistent revenue compounding at {rev_cagr_disp} CAGR.")
        why_buy_hi.append(f"Revenue {rev_cagr_disp} CAGR se lagatar badha hai.")
    if company.get("sector_model") != "banking" and (cf_m.get("cash_conversion_5y_pct") or 0) >= 85:
        why_buy_en.append(f"Strong cash backing: 5Y OCF-to-Net-Profit conversion is {cf_m.get('cash_conversion_5y_pct')}%.")
        why_buy_hi.append(f"Asli cash generation: 5-year OCF-to-Profit conversion {cf_m.get('cash_conversion_5y_pct')}% hai.")
    if mos and mos >= 10:
        why_buy_en.append(f"DCF valuation indicates ~{mos}% Margin of Safety below Base intrinsic value (Rs {intrinsic:,.0f}).")
        why_buy_hi.append(f"DCF valuation ke hisaab se Base value (Rs {intrinsic:,.0f}) par ~{mos}% Margin of Safety mil raha hai.")
    if sh.get("promoter_pledge_pct", 0) == 0 and score_result["overall_score"] >= 65:
        why_buy_en.append("Zero promoter pledging and clean statutory audit track record.")
        why_buy_hi.append("Zero promoter pledging aur clean audit report governance confidence deti hai.")

    if not why_buy_en:
        why_buy_en.append("Large existing market footprint / subscriber base provides turnaround optionality only if balance sheet stabilizes.")
        why_buy_hi.append("Bada customer base turnaround ka mauka tabhi de sakta hai jab balance sheet aur cash flow sudhre.")

    if mos is not None and mos < 0:
        why_not_en.append(f"Current price (Rs {cur_price:,.2f}) trades above Base DCF estimate (Rs {intrinsic:,.2f}), offering negative margin of safety ({mos}%).")
        why_not_hi.append(f"Current price (Rs {cur_price:,.2f}) hamare Base DCF value (Rs {intrinsic:,.2f}) se upar hai (Margin of Safety: {mos}%).")
    if pe and rel.get("historical_pe_5y") and pe > rel["historical_pe_5y"] * 1.15:
        why_not_en.append(f"P/E of {pe}x sits above its 5-year historical average of {rel['historical_pe_5y']}x.")
        why_not_hi.append(f"Current P/E ({pe}x) apne 5-year average ({rel['historical_pe_5y']}x) se mehenga hai.")
    for rf in red_flags:
        why_not_en.append(f"[{rf['risk_level']} Risk] {rf['detected_issue']['en']} ({rf['supporting_data']}).")
        why_not_hi.append(f"[{rf['risk_level']} Risk] {rf['detected_issue']['hi']} ({rf['supporting_data']}).")
    if not why_not_en:
        why_not_en.append("Global macro/sector cyclicality and margin compression risks remain key monitorables.")
        why_not_hi.append("Global macro slowdown aur sector margin pressure par nazar rakhni hogi.")

    what_should_improve = [
        {
            "en": "Sustained quarterly operating margin stability and double-digit free cash flow conversion.",
            "hi": "Har quarter mein operating margins ka stable rehna aur strong free cash flow generation.",
        },
        {
            "en": "For leveraged or stressed peers: material debt reduction, positive net worth restoration, and stoppage of equity dilution.",
            "hi": "Karz mein kami, net worth positive hona aur equity dilution rukna zaroori hai.",
        },
        {
            "en": "Entry valuation improving toward Bear–Base DCF range (Rs {:,.0f}–Rs {:,.0f}) for higher Margin of Safety.".format(bear_v or 0, intrinsic or 0),
            "hi": "Behtar Margin of Safety ke liye price ka Bear–Base range (Rs {:,.0f}–Rs {:,.0f}) ke aaspaas aana.".format(bear_v or 0, intrinsic or 0),
        },
    ]

    what_to_monitor = [
        {
            "en": f"Next quarterly earnings (QoQ revenue growth, OPM %, and management order-book/NIM commentary).",
            "hi": "Agle quarterly results mein sales growth, OPM % aur management commentary.",
        },
        {
            "en": "Promoter shareholding & pledging changes in quarterly NSE/BSE shareholding disclosures.",
            "hi": "Har quarter NSE/BSE shareholding data mein promoter stake aur pledging updates.",
        },
        {
            "en": "Working capital (receivables days), CapEx execution, and debt-service trajectory.",
            "hi": "Receivables days, naye CapEx ka return aur debt kam hone ki speed.",
        },
    ]

    q_score = score_result["quality_only_score"]
    fh_score = score_result["categories"][0]["score"]
    ic = ratios_bundle.get("interest_coverage")
    pat_num = pat_5y if pat_5y is not None else pat_3y
    proj_rev = growth["scenarios"][1]["projected_revenue_cagr_pct"]
    m_score = management["management_quality_score_100"]
    pledge = sh.get("promoter_pledge_pct")
    pledge_val = pledge if pledge is not None else 0.0
    prom_hold = sh.get("promoter_pct")
    audit = gov.get("auditor_opinion") or "Unqualified / Clean"
    val_status = valuation.get("valuation_status", "Fairly Valued")
    hist_pe = rel.get("historical_pe_5y")
    high_rf_count = len([f for f in red_flags if f.get("risk_level") == "High"])
    cname = company.get("short_name") or company.get("company_name") or company.get("symbol")

    q1_ok = q_score >= 70
    q1_mid = 52 <= q_score < 70
    q2_ok = fh_score >= 14 and (company.get("sector_model") == "banking" or (de or 0) <= 1.0)
    q2_mid = fh_score >= 10
    q3_ok = (rev_num or 0) >= 8 and (pat_num or 0) >= 8
    q3_mid = (rev_num or 0) > 0
    q4_ok = m_score >= 72 and pledge_val <= 5.0
    q4_mid = m_score >= 52
    q5_under = val_status == "Potentially Undervalued" or (mos is not None and mos >= 15)
    q5_fair = val_status == "Fairly Valued" or (mos is not None and -12 <= mos < 15)
    q9_in_zone = cur_price is not None and intrinsic is not None and cur_price <= intrinsic
    cur_s = f"Rs {cur_price:,.0f}" if cur_price is not None else "N/A"
    int_s = f"Rs {intrinsic:,.0f}" if intrinsic is not None else "N/A"
    bear_s = f"Rs {bear_v:,.0f}" if bear_v is not None else "N/A"
    bull_s = f"Rs {bull_v:,.0f}" if bull_v is not None else "N/A"

    ten_questions = [
        {
            "q": {"en": "1. Is this a fundamentally good company?", "hi": "1. Kya yeh fundamentally achhi company hai?"},
            "verdict": "YES" if q1_ok else ("PARTIAL" if q1_mid else "NO"),
            "verdict_tone": "positive" if q1_ok else ("neutral" if q1_mid else "negative"),
            "verdict_label": {
                "en": "YES" if q1_ok else ("AVERAGE" if q1_mid else "NO"),
                "hi": "HAAN" if q1_ok else ("THEEK THAAK" if q1_mid else "NAHI"),
            },
            "a": {
                "en": f"{'Yes' if q1_ok else ('Partially — average fundamentals' if q1_mid else 'No')} — {cname} is rated '{label}' with Quality Score {q_score}/100.",
                "hi": f"{'Haan' if q1_ok else ('Thodi average hai' if q1_mid else 'Nahi')} — {cname} ka Quality Score {q_score}/100 hai ({label}).",
            },
            "reason": {
                "en": f"ROE stands at {roe if roe is not None else 'N/A'}%, ROCE at {roce if roce is not None else 'N/A'}%, and Profit CAGR is {pat_cagr_disp}.",
                "hi": f"Company ka ROE {roe if roe is not None else 'N/A'}%, ROCE {roce if roce is not None else 'N/A'}% aur Profit CAGR {pat_cagr_disp} hai.",
            },
        },
        {
            "q": {"en": "2. Is the company financially healthy?", "hi": "2. Kya company financially healthy hai?"},
            "verdict": "YES" if q2_ok else ("PARTIAL" if q2_mid else "NO"),
            "verdict_tone": "positive" if q2_ok else ("neutral" if q2_mid else "negative"),
            "verdict_label": {
                "en": "YES" if q2_ok else ("MODERATE" if q2_mid else "NO"),
                "hi": "HAAN" if q2_ok else ("MADHYAM" if q2_mid else "NAHI"),
            },
            "a": {
                "en": f"{'Yes' if q2_ok else ('Moderately healthy' if q2_mid else 'No — financial stress signs')} — Financial Health scored {fh_score}/20.",
                "hi": f"{'Haan, balance sheet healthy hai' if q2_ok else ('Balance sheet theek hai par dhyan rakhein' if q2_mid else 'Nahi, financial dabav dikh raha hai')} — Score {fh_score}/20.",
            },
            "reason": {
                "en": f"Debt-to-Equity is {de if de is not None else 'N/A'}x, Interest Coverage is {ic if ic is not None else 'N/A'}x, and 5Y cash conversion is {cf_m.get('cash_conversion_5y_pct') if cf_m.get('cash_conversion_5y_pct') is not None else 'N/A'}%.",
                "hi": f"Debt-to-Equity {de if de is not None else 'N/A'}x hai, Interest Coverage {ic if ic is not None else 'N/A'}x aur 5Y cash conversion {cf_m.get('cash_conversion_5y_pct') if cf_m.get('cash_conversion_5y_pct') is not None else 'N/A'}% hai.",
            },
        },
        {
            "q": {"en": "3. Is the business growing?", "hi": "3. Kya business grow kar raha hai?"},
            "verdict": "YES" if q3_ok else ("SLOW" if q3_mid else "NO"),
            "verdict_tone": "positive" if q3_ok else ("neutral" if q3_mid else "negative"),
            "verdict_label": {
                "en": "YES" if q3_ok else ("MODERATE" if q3_mid else "NO"),
                "hi": "HAAN" if q3_ok else ("DHEEMI GROWTH" if q3_mid else "NAHI"),
            },
            "a": {
                "en": f"{'Yes — steady top & bottom line expansion' if q3_ok else ('Slow / moderate expansion' if q3_mid else 'No — revenue or profit growth has stalled')}.",
                "hi": f"{'Haan — revenue aur profit dono grow kar rahe hain' if q3_ok else ('Growth dheemi hai' if q3_mid else 'Nahi — business growth ruk si gayi hai')}.",
            },
            "reason": {
                "en": f"Historical Revenue CAGR is {rev_cagr_disp} and Profit CAGR is {pat_cagr_disp}; Base case projects {proj_rev}% annual sales growth.",
                "hi": f"Historical Revenue CAGR {rev_cagr_disp} aur Profit CAGR {pat_cagr_disp} raha hai; Base case mein {proj_rev}% annual growth ka anuman hai.",
            },
        },
        {
            "q": {"en": "4. Is management trustworthy based on available evidence?", "hi": "4. Available evidence ke hisaab se management kaisa hai?"},
            "verdict": "YES" if q4_ok else ("CAUTION" if q4_mid else "NO"),
            "verdict_tone": "positive" if q4_ok else ("neutral" if q4_mid else "negative"),
            "verdict_label": {
                "en": "YES" if q4_ok else ("CAUTION" if q4_mid else "CONCERN"),
                "hi": "HAAN" if q4_ok else ("SAVDHAAN" if q4_mid else "CHINTA"),
            },
            "a": {
                "en": f"{'Yes — clean governance profile' if q4_ok else ('Mixed signals — monitor governance' if q4_mid else 'No — governance or pledge concerns')} (Score: {m_score}/100).",
                "hi": f"{'Haan — management record saaf hai' if q4_ok else ('Kuch points monitor karne chahiye' if q4_mid else 'Nahi — governance ya pledging risk hai')} (Score: {m_score}/100).",
            },
            "reason": {
                "en": f"Promoter holding is {prom_hold if prom_hold is not None else 'N/A'}% with {pledge if pledge is not None else '0'}% pledging; statutory audit opinion is '{audit}'.",
                "hi": f"Promoter stake {prom_hold if prom_hold is not None else 'N/A'}% aur pledging {pledge if pledge is not None else '0'}% hai; audit report '{audit}' hai.",
            },
        },
        {
            "q": {"en": "5. Is the stock fairly valued?", "hi": "5. Kya stock ka valuation sahi hai?"},
            "verdict": "YES" if (q5_under or q5_fair) else "NO",
            "verdict_tone": "positive" if q5_under else ("neutral" if q5_fair else "negative"),
            "verdict_label": {
                "en": "UNDERVALUED" if q5_under else ("FAIRLY VALUED" if q5_fair else "NO (OVERVALUED)"),
                "hi": "SASTA (VALUE)" if q5_under else ("SAHI PRICE" if q5_fair else "NAHI (MEHENGA)"),
            },
            "a": {
                "en": f"{'Yes — trading at an attractive discount' if q5_under else ('Yes — broadly fairly valued' if q5_fair else 'No — currently overvalued vs intrinsic estimate')} ({val_status}).",
                "hi": f"{'Haan — stock saste valuation par mil raha hai' if q5_under else ('Haan — valuation lagbhag sahi (fair) hai' if q5_fair else 'Nahi — abhi stock mehenga lag raha hai')} ({val_status}).",
            },
            "reason": {
                "en": f"Current P/E is {pe if pe is not None else 'N/A'}x (5Y avg {hist_pe if hist_pe is not None else 'N/A'}x); price {cur_s} vs Base DCF value {int_s} (Margin of Safety: {mos if mos is not None else 'N/A'}%).",
                "hi": f"Current P/E {pe if pe is not None else 'N/A'}x (5Y avg {hist_pe if hist_pe is not None else 'N/A'}x) hai; price {cur_s} aur Base DCF value {int_s} hai (Margin of Safety: {mos if mos is not None else 'N/A'}%).",
            },
        },
        {
            "q": {"en": "6. What are the major risks?", "hi": "6. Sabse bade risks kya hain?"},
            "verdict": "HIGH RISK" if high_rf_count >= 2 else ("MODERATE" if red_flags else "LOW RISK"),
            "verdict_tone": "negative" if high_rf_count >= 2 else ("neutral" if red_flags else "positive"),
            "verdict_label": {
                "en": f"{high_rf_count} HIGH RISK" if high_rf_count >= 2 else ("MODERATE RISK" if red_flags else "LOW RISK"),
                "hi": f"{high_rf_count} BADA RISK" if high_rf_count >= 2 else ("THODA RISK" if red_flags else "KAM RISK"),
            },
            "a": {
                "en": f"{len(red_flags)} automated financial/governance flag(s) detected." if red_flags else "Low internal red-flag count; primary risks are external sector cycles.",
                "hi": f"{len(red_flags)} financial/governance warning flag(s) mile hain." if red_flags else "Andaruni red flags kam hain; mukhya risk sector cycle aur macro ka hai.",
            },
            "reason": {
                "en": "; ".join([f"{f['detected_issue']['en']}" for f in red_flags]) if red_flags else "Sector cyclicality, valuation multiple contraction, and raw-material/macro pressures.",
                "hi": "; ".join([f"{f['detected_issue']['hi']}" for f in red_flags]) if red_flags else "Sector slowdown, valuation ghatne ka risk aur input cost pressure.",
            },
        },
        {
            "q": {"en": "7. Why should an investor consider buying?", "hi": "7. Investor kharidne par kyun vichar kare?"},
            "verdict": "YES" if stance == "BUY CANDIDATE" else ("WATCHLIST" if stance in ("WATCHLIST", "WAIT FOR BETTER VALUATION") else "NO"),
            "verdict_tone": "positive" if stance == "BUY CANDIDATE" else ("neutral" if stance in ("WATCHLIST", "WAIT FOR BETTER VALUATION") else "negative"),
            "verdict_label": {
                "en": "YES (BUY ZONE)" if stance == "BUY CANDIDATE" else ("CONDITIONAL" if stance in ("WATCHLIST", "WAIT FOR BETTER VALUATION") else "NO"),
                "hi": "HAAN (BUY ZONE)" if stance == "BUY CANDIDATE" else ("SHARTON KE SAATH" if stance in ("WATCHLIST", "WAIT FOR BETTER VALUATION") else "NAHI"),
            },
            "a": {
                "en": f"{'Yes — strong fundamental + valuation setup' if stance == 'BUY CANDIDATE' else ('Only on pullbacks or watchlist confirmation' if stance in ('WATCHLIST', 'WAIT FOR BETTER VALUATION') else 'No clear fundamental buy case right now')}.",
                "hi": f"{'Haan — fundamentals aur price dono achhe hain' if stance == 'BUY CANDIDATE' else ('Sirf sahi price ya confirmation par dekhein' if stance in ('WATCHLIST', 'WAIT FOR BETTER VALUATION') else 'Abhi kharidne ka mazboot karan nahi hai')}.",
            },
            "reason": {
                "en": " ".join(why_buy_en[:2]),
                "hi": " ".join(why_buy_hi[:2]),
            },
        },
        {
            "q": {"en": "8. Why should an investor avoid buying?", "hi": "8. Investor ko kharidne se kyun bachna chahiye?"},
            "verdict": "AVOID" if stance == "AVOID / HIGH RISK" else ("CAUTION" if (red_flags or (mos is not None and mos < -10)) else "LOW CONCERN"),
            "verdict_tone": "negative" if stance == "AVOID / HIGH RISK" else ("neutral" if (red_flags or (mos is not None and mos < -10)) else "positive"),
            "verdict_label": {
                "en": "YES (AVOID)" if stance == "AVOID / HIGH RISK" else ("CAUTION" if (red_flags or (mos is not None and mos < -10)) else "NO MAJOR BLOCK"),
                "hi": "HAAN (BACHEIN)" if stance == "AVOID / HIGH RISK" else ("SAVDHAAN RAHEIN" if (red_flags or (mos is not None and mos < -10)) else "KOI BADI RUKAWAT NAHI"),
            },
            "a": {
                "en": f"{'Yes — avoid due to elevated financial/governance risk' if stance == 'AVOID / HIGH RISK' else ('Watch out for valuation or financial flags below' if (red_flags or (mos is not None and mos < -10)) else 'No immediate avoid trigger, though normal risks apply')}.",
                "hi": f"{'Haan — high risk ki wajah se abhi door rehna behtar hai' if stance == 'AVOID / HIGH RISK' else ('Valuation ya kuch risk points par dhyan dein' if (red_flags or (mos is not None and mos < -10)) else 'Koi bada negative trigger nahi hai, par normal risk rahenge')}.",
            },
            "reason": {
                "en": " ".join(why_not_en[:2]),
                "hi": " ".join(why_not_hi[:2]),
            },
        },
        {
            "q": {"en": "9. At what valuation might the stock become interesting?", "hi": "9. Kis price/valuation par yeh stock attractive ho sakta hai?"},
            "verdict": "IN VALUE ZONE" if q9_in_zone else "WAIT FOR DIP",
            "verdict_tone": "positive" if q9_in_zone else "neutral",
            "verdict_label": {
                "en": "YES (IN RANGE)" if q9_in_zone else "WAIT FOR ZONE",
                "hi": "HAAN (SAHI RANGE)" if q9_in_zone else "GIRAWAAT KA INTEZAAR",
            },
            "a": {
                "en": f"Target value zone is {bear_s}–{int_s} ({'current price is already inside/below Base DCF' if q9_in_zone else 'currently trading above Base DCF'}).",
                "hi": f"Attractive price zone {bear_s}–{int_s} hai ({'abhi price is zone mein hai' if q9_in_zone else 'abhi price Base value se upar chal raha hai'}).",
            },
            "reason": {
                "en": f"Entering near Bear–Base DCF ({bear_s}–{int_s}) provides a >=15% Margin of Safety below our Base estimate (Bull: {bull_s}), if fundamentals hold.",
                "hi": f"Bear–Base DCF range ({bear_s}–{int_s}) par kharidne se >=15% Margin of Safety milta hai, basharte company ke fundamentals mazboot rahein.",
            },
        },
        {
            "q": {"en": "10. What should investors monitor next?", "hi": "10. Aage kin baaton par nazar rakhni chahiye?"},
            "verdict": "TRACK",
            "verdict_tone": "neutral",
            "verdict_label": {
                "en": "KEY TRIGGERS",
                "hi": "ZARURI TRIGGERS",
            },
            "a": {
                "en": "Track upcoming quarterly earnings, OPM %, cash conversion, and promoter pledge updates.",
                "hi": "Agle quarterly results, OPM %, cash flow aur promoter holding par nazar rakhein.",
            },
            "reason": {
                "en": what_to_monitor[0]["en"] + " " + what_to_monitor[1]["en"],
                "hi": what_to_monitor[0]["hi"] + " " + what_to_monitor[1]["hi"],
            },
        },
    ]

    sections = {
        "company_overview": {
            "title": {"en": "Company Overview", "hi": "Company Overview (Business Samajh)"},
            "body": {
                "en": f"{company['about']['en']} {company['business_model']['en']} Competitive moat: {company['moat']['en']}",
                "hi": f"{company['about']['hi']} {company['business_model']['hi']} Moat: {company['moat']['hi']}",
            },
        },
        "financial_health": {
            "title": {"en": "Financial Health", "hi": "Financial Health"},
            "body": {
                "en": f"{fundamentals['pnl_narrative']['en']} {fundamentals['balance_sheet_narrative']['en']} {fundamentals['cash_flow_narrative']['en']}",
                "hi": f"{fundamentals['pnl_narrative']['hi']} {fundamentals['balance_sheet_narrative']['hi']} {fundamentals['cash_flow_narrative']['hi']}",
            },
        },
        "management_quality": {
            "title": {"en": "Management Quality", "hi": "Management & Governance Quality"},
            "body": {
                "en": f"Management score is {management['management_quality_score_100']}/100. Promoter holding is {sh.get('promoter_pct')}% with {sh.get('promoter_pledge_pct')}% pledged. Audit opinion: {gov.get('auditor_opinion')}. {gov.get('management_changes_note')}",
                "hi": f"Management score {management['management_quality_score_100']}/100 hai. Promoter stake {sh.get('promoter_pct')}% aur pledging {sh.get('promoter_pledge_pct')}% hai. Audit report: {gov.get('auditor_opinion')}.",
            },
        },
        "growth_potential": {
            "title": {"en": "Growth Potential", "hi": "Growth Potential"},
            "body": {
                "en": f"Base growth scenario assumes {growth['scenarios'][1]['projected_revenue_cagr_pct']}% revenue growth vs historical CAGR of {rev_cagr_disp}. {competitors['industry_analysis']['industry_growth']['en']}",
                "hi": f"Base case mein {growth['scenarios'][1]['projected_revenue_cagr_pct']}% sales growth maani gayi hai (historical CAGR: {rev_cagr_disp}). {competitors['industry_analysis']['industry_growth']['hi']}",
            },
        },
        "valuation": {
            "title": {"en": "Valuation Analysis", "hi": "Valuation Analysis"},
            "body": {
                "en": f"Trades at P/E {pe}x (5Y avg {rel.get('historical_pe_5y')}x, sector {rel.get('sector_pe')}x) and P/B {rel.get('pb_ratio')}x. DCF intrinsic value range is Rs {bear_v:,.0f} (Bear) to Rs {bull_v:,.0f} (Bull) with Base at Rs {intrinsic:,.0f} (Margin of Safety: {mos}%).",
                "hi": f"Stock abhi {pe}x P/E (5Y avg {rel.get('historical_pe_5y')}x, sector {rel.get('sector_pe')}x) aur {rel.get('pb_ratio')}x P/B par hai. DCF value range Rs {bear_v:,.0f} (Bear) se Rs {bull_v:,.0f} (Bull) aur Base Rs {intrinsic:,.0f} hai (MoS: {mos}%).",
            },
        },
        "risk_analysis": {
            "title": {"en": "Risk Analysis", "hi": "Risk Analysis (Khatre)"},
            "body": {
                "en": (
                    f"Detected {len(red_flags)} automated warning(s): " + "; ".join(f"[{r['risk_level']}] {r['detected_issue']['en']}" for r in red_flags)
                    if red_flags
                    else f"No severe financial red flags detected. Key sector risks: {competitors['industry_analysis']['risks']['en']}"
                ),
                "hi": (
                    f"{len(red_flags)} automated warning(s) mili hain: " + "; ".join(f"[{r['risk_level']}] {r['detected_issue']['hi']}" for r in red_flags)
                    if red_flags
                    else f"Koi bada financial red flag nahi mila. Sector risks: {competitors['industry_analysis']['risks']['hi']}"
                ),
            },
        },
    }

    return {
        "symbol": company["symbol"],
        "company_name": company["company_name"],
        "research_label": label,
        "investment_stance": stance,
        "overall_score": score_result["overall_score"],
        "quality_only_score": score_result["quality_only_score"],
        "data_coverage_pct": score_result["data_coverage_pct"],
        "confidence_level": score_result["confidence_level"],
        "sections": sections,
        "why_consider_buying": {"en": why_buy_en, "hi": why_buy_hi},
        "why_not_buy": {"en": why_not_en, "hi": why_not_hi},
        "what_should_improve": what_should_improve,
        "what_to_monitor": what_to_monitor,
        "ten_core_questions": ten_questions,
        "regulatory_disclaimer": {
            "en": "Informational Research Only: This AI-generated equity research classification is NOT personalized investment advice or a SEBI-registered buy/sell recommendation. Returns are never guaranteed.",
            "hi": "Sirf Jaankari Ke Liye: Yeh AI research report koi personalized investment advice ya guaranteed return recommendation nahi hai. Nivesh se pehle apni research aur SEBI-registered advisor se salah zaroor lein.",
        },
        "sources_cited": [
            company.get("provenance", {}).get("source", "Company Consolidated Filings (FY20–FY25)"),
            company.get("nse_url", ""),
            company.get("bse_url", ""),
            company.get("website", ""),
        ],
    }


def _fmt_cagr(cagrs: Dict[str, Any], key5: str, key3: str, label: str) -> str:
    v5 = cagrs.get(key5)
    v3 = cagrs.get(key3)
    if v5 is not None:
        return f"5Y {label} CAGR {v5}%"
    if v3 is not None:
        return f"3Y {label} CAGR {v3}%"
    return f"{label} CAGR N/A"


def _extract_entry_price(question: str, current_price: float) -> Optional[float]:
    q = question.lower()
    # Ignore percentage or timeframe numbers like "5y", "10%", "3 saal", "q4"
    cleaned = re.sub(r"\b(q[1-4]|fy\d+|\d+\s*(%|y|yr|yrs|saal|year|years|month|months|day|days))\b", " ", q)
    nums = []
    for m in re.findall(r"(?:rs\.?|inr|₹|@|at|pe|par|ke)?\s*(\d+(?:\.\d+)?)", cleaned):
        try:
            val = float(m)
            if 1.0 <= val <= max(200000.0, current_price * 20):
                nums.append(val)
        except Exception:
            continue
    return nums[0] if nums else None


def _lang_prompt_instruction(language: str) -> str:
    if language == "hindi":
        return "Respond in simple, pure Hindi (Devanagari script)"
    if language == "gu":
        return "Respond in simple, clear Gujarati (ગુજરાતી script)"
    if language == "hi":
        return "Respond in natural Hinglish (Hindi + English mix in Roman script)"
    return "Respond in clear, beginner-friendly English"


async def answer_ai_financial_chat(
    question: str,
    language: str,
    company: Dict[str, Any],
    full_analysis: Dict[str, Any],
) -> Dict[str, Any]:
    """
    Answers user questions strictly grounded in retrieved/calculated company data.
    Uses configured LLM API if provided; otherwise uses intelligent intent-aware grounded synthesis.
    """
    settings = get_settings()
    fundamentals = full_analysis["fundamentals"]
    ratios = full_analysis["ratios"]
    growth = full_analysis.get("growth", {})
    management = full_analysis.get("management", {})
    score = full_analysis["score"]
    valuation = full_analysis["valuation"]
    red_flags = full_analysis["red_flags"]
    report = full_analysis["ai_report"]
    provenance = company.get("provenance", {})

    cagrs = fundamentals.get("cagrs", {})
    rev_cagr_str = _fmt_cagr(cagrs, "revenue_5y", "revenue_3y", "Rev")
    pat_cagr_str = _fmt_cagr(cagrs, "profit_5y", "profit_3y", "Profit")
    cf_m = fundamentals.get("cash_flow_metrics", {})

    q_lower = question.lower()
    src_ref = f"Sources: {provenance.get('source', 'Company Filings')} | Data Timestamp: {provenance.get('retrieved_at', '')}"
    curr_price = float(company.get("current_price") or 0.0)

    digest = (
        f"Company: {company['company_name']} ({company['symbol']}), Sector: {company.get('sector')} ({company.get('industry')}), "
        f"Price: Rs {curr_price}, Overall Score: {score['overall_score']}/100 (Quality ex-val: {score['quality_only_score']}/100), "
        f"Label: {report['research_label']}, Stance: {report['investment_stance']}, Valuation Status: {valuation['valuation_status']}, "
        f"P/E: {ratios['pe_ratio']}x (Sector avg {company.get('sector_avg_pe')}x), P/B: {ratios['pb_ratio']}x, "
        f"ROE: {ratios['roe_pct']}%, ROCE: {ratios['roce_pct']}%, OPM: {ratios['opm_pct']}%, D/E: {ratios['debt_to_equity']}x, "
        f"{rev_cagr_str}, {pat_cagr_str}, OCF: Rs {cf_m.get('latest_ocf_cr')} Cr, FCF: Rs {cf_m.get('latest_fcf_cr')} Cr, "
        f"DCF Range: Rs {valuation['dcf']['bear_value']}–{valuation['dcf']['bull_value']} (Base Rs {valuation['dcf']['intrinsic_value_per_share']}, MoS {valuation['dcf']['margin_of_safety_pct']}%), "
        f"Red Flags ({len(red_flags)}): {', '.join(f['detected_issue']['en'] for f in red_flags) or 'None'}."
    )

    if settings.LLM_PROVIDER == "openai" and settings.OPENAI_API_KEY:
        try:
            lang_inst = _lang_prompt_instruction(language)
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    "https://api.openai.com/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"},
                    json={
                        "model": settings.OPENAI_MODEL,
                        "temperature": 0.25,
                        "messages": [
                            {
                                "role": "system",
                                "content": f"You are an objective equity research analyst. {lang_inst}. Directly answer the user's specific question using ONLY the provided verified data. Never invent numbers, never guarantee returns, and cite the source at the end.",
                            },
                            {"role": "user", "content": f"Verified Financial Context:\n{digest}\n\nUser Question: {question}"},
                        ],
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    text = data["choices"][0]["message"]["content"]
                    return {"answer": text, "mode": "llm_openai", "sources": [src_ref]}
        except Exception:
            pass

    if settings.LLM_PROVIDER == "gemini" and settings.GEMINI_API_KEY:
        try:
            lang_inst = _lang_prompt_instruction(language)
            async with httpx.AsyncClient(timeout=12.0) as client:
                resp = await client.post(
                    f"https://generativelanguage.googleapis.com/v1beta/models/{settings.GEMINI_MODEL}:generateContent?key={settings.GEMINI_API_KEY}",
                    json={
                        "contents": [{
                            "parts": [{
                                "text": f"You are an objective equity research analyst. {lang_inst}. Directly answer the user's specific question using ONLY the provided verified financial data. Never invent numbers or guarantee returns.\n\nContext:\n{digest}\n\nUser Question: {question}"
                            }]
                        }]
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    text = data["candidates"][0]["content"]["parts"][0]["text"]
                    return {"answer": text, "mode": "llm_gemini", "sources": [src_ref]}
        except Exception:
            pass

    # Intelligent, intent-aware grounded financial analyst (zero hallucination)
    is_hi = language in ("hi", "hindi", "gu")
    sym = company["symbol"]
    short_name = company["short_name"]
    pe = ratios.get("pe_ratio")
    roe = ratios.get("roe_pct")
    roce = ratios.get("roce_pct")
    de = ratios.get("debt_to_equity")
    opm = ratios.get("opm_pct")
    dcf = valuation["dcf"]
    val_status = valuation["valuation_status"]
    pos_list = report["why_consider_buying"]["hi" if is_hi else "en"]
    neg_list = report["why_not_buy"]["hi" if is_hi else "en"]
    monitor_list = report.get("what_to_monitor", [])
    monitor_first = (monitor_list[0]["hi" if is_hi else "en"] if monitor_list else "")

    holding_kws = ("mere pas", "mere pass", "bought", "buy kiya", "buy kare", "kharida", "holding", "hold", "sell", "bech", "exit", "profit book", "avg", "average", "kya karu", "kya kare", "what should i do", "stuck", "loss", "entry")
    fresh_buy_kws = ("should i buy", "buy now", "kharid", "lena chahiye", "invest", "nivesh", "worth buying", "good stock", "target", "fair value")

    entry_price = _extract_entry_price(question, curr_price)
    is_holding_q = any(k in q_lower for k in holding_kws) or (entry_price is not None)
    is_fresh_buy_q = any(k in q_lower for k in fresh_buy_kws)

    if any(k in q_lower for k in ("beginner", "simple", "explain", "samjhao", "kya karti", "business model")):
        ans = (
            f"**{short_name} ({sym}) — Simple Summary:**\n"
            f"{company['about']['hi' if is_hi else 'en']}\n\n"
            f"- **Business Model:** {company['business_model']['hi' if is_hi else 'en']}\n"
            f"- **Financial Strength:** Quality Score {score['quality_only_score']}/100 | ROE {roe}% | ROCE {roce}% | D/E {de}x | {rev_cagr_str}.\n"
            f"- **Valuation:** Current Price Rs {curr_price:,.2f} vs DCF Base Rs {dcf['base_value']:,.0f} ({val_status}).\n"
            f"- **Research Verdict:** {report['research_label']} ({report['investment_stance']})."
        )
    elif is_holding_q and entry_price is not None and curr_price > 0:
        pnl_rs = curr_price - entry_price
        pnl_pct = ((curr_price - entry_price) / entry_price) * 100.0
        in_profit = pnl_rs >= 0
        if is_hi:
            pnl_line = (
                f"Aapki buy price **Rs {entry_price:,.2f}** ke hisaab se current price **Rs {curr_price:,.2f}** par aapko **+Rs {pnl_rs:,.2f} (+{pnl_pct:.1f}%)** ka profit ho raha hai."
                if in_profit
                else f"Aapki buy price **Rs {entry_price:,.2f}** ke hisaab se current price **Rs {curr_price:,.2f}** par abhi **Rs {pnl_rs:,.2f} ({pnl_pct:.1f}%)** ka unrealized loss hai."
            )
            action_note = (
                f"- **Position Perspective:** Kyunki aap **{pnl_pct:.1f}% profit** mein hain aur stock abhi **{val_status}** zone mein hai (P/E **{pe}x** vs DCF Base **Rs {dcf['base_value']:,.0f}**), investors aise case mein do options dekhte hain:\n"
                f"  1) **Hold with Trailing Stop-Loss:** Agar business ki {rev_cagr_str} aur OPM ({opm}%) strong bani rehti hai, toh trailing stop ke saath ride kar sakte hain.\n"
                f"  2) **Partial Profit Booking:** High valuation ({pe}x P/E) par downside risk kam karne ke liye 25–40% profit lock karke baaki shares long-term ke liye hold karna ek disciplined approach maani jati hai."
                if in_profit
                else f"- **Position Perspective:** Loss mein average down karne se pehle business quality aur valuation check karein. Quality Score **{score['quality_only_score']}/100** hai (P/E **{pe}x**, D/E **{de}x**, Status: **{val_status}**). Agar red flags kam hain aur quarterly growth recover ho rahi hai toh results dekh kar decide karein; high valuation ya negative cash flow mein jaldbazi se average na karein."
            )
            ans = (
                f"**{short_name} ({sym}) — Aapki Holding Analysis (Entry Rs {entry_price:,.2f}):**\n"
                f"- **Aapka Live P&L:** {pnl_line}\n"
                f"- **Fundamentals Snapshot:** Overall Score **{score['overall_score']}/100** | {rev_cagr_str}, {pat_cagr_str} | ROE **{roe}%** | OPM **{opm}%** | D/E **{de}x**.\n"
                f"- **Valuation Check:** Current P/E **{pe}x** | Stance: **{report['investment_stance']}** ({val_status}).\n"
                f"{action_note}\n"
                f"- **Plus Point:** {pos_list[0]}\n"
                f"- **Dhyan Dene Wali Baat:** {neg_list[0]}"
                + (f"\n- **Kya Track Karein:** {monitor_first}" if monitor_first else "")
            )
        else:
            pnl_line = (
                f"From your entry at **Rs {entry_price:,.2f}**, at the current price of **Rs {curr_price:,.2f}** you are sitting on a **+Rs {pnl_rs:,.2f} (+{pnl_pct:.1f}%)** gain."
                if in_profit
                else f"From your entry at **Rs {entry_price:,.2f}**, at the current price of **Rs {curr_price:,.2f}** your position is at **Rs {pnl_rs:,.2f} ({pnl_pct:.1f}%)**."
            )
            action_note = (
                f"- **Holding Framework:** Since you have a **+{pnl_pct:.1f}% cushion** while the stock trades as **{val_status}** (P/E **{pe}x** vs DCF Base **Rs {dcf['base_value']:,.0f}**), common disciplined approaches are:\n"
                f"  1) **Trail & Hold:** Hold if {rev_cagr_str} and OPM ({opm}%) remain intact in upcoming quarters.\n"
                f"  2) **Trim / Book Partial Profits:** Trimming 25–40% to lock gains reduces valuation-compression risk when multiples are elevated."
                if in_profit
                else f"- **Holding Framework:** Avoid blindly averaging down before checking fundamentals and valuation. Quality Score is **{score['quality_only_score']}/100** (P/E **{pe}x**, D/E **{de}x**, Status: **{val_status}**). Monitor upcoming quarterly earnings and cash conversion before committing fresh capital."
            )
            ans = (
                f"**{short_name} ({sym}) — Position Review (Buy Price Rs {entry_price:,.2f}):**\n"
                f"- **Current P&L:** {pnl_line}\n"
                f"- **Fundamentals:** Score **{score['overall_score']}/100** | {rev_cagr_str}, {pat_cagr_str} | ROE **{roe}%** | OPM **{opm}%** | D/E **{de}x**.\n"
                f"- **Valuation & Stance:** P/E **{pe}x** | **{report['investment_stance']}** ({val_status}).\n"
                f"{action_note}\n"
                f"- **Key Strength:** {pos_list[0]}\n"
                f"- **Key Risk:** {neg_list[0]}"
            )
    elif any(k in q_lower for k in ("p/e", "pe ", "valuation", "expensive", "overvalued", "undervalued", "mehenga", "sasta")):
        ans = (
            f"**Valuation Breakdown ({sym}):**\n"
            f"- Current P/E: **{pe}x** vs Historical/5Y Avg **{company.get('historical_pe_5y') or 'N/A'}x** & Sector Avg **{company.get('sector_avg_pe')}x**.\n"
            f"- P/B: **{ratios['pb_ratio']}x** | EV/EBITDA: **{ratios['ev_ebitda']}x**.\n"
            f"- DCF Intrinsic Range: **Rs {dcf['bear_value']:,.0f} (Bear) – Rs {dcf['base_value']:,.0f} (Base) – Rs {dcf['bull_value']:,.0f} (Bull)**.\n"
            f"- Margin of Safety: **{dcf['margin_of_safety_pct']}%** -> **{val_status}**."
        )
    elif any(k in q_lower for k in ("debt", "karz", "leverage", "borrow", "loan")):
        ans = (
            f"**Debt & Solvency Check ({sym}):**\n"
            f"- {fundamentals['balance_sheet_narrative']['hi' if is_hi else 'en']}\n"
            f"- Debt-to-Equity: **{de}x** | Interest Coverage: **{ratios['interest_coverage']}x**."
        )
    elif any(k in q_lower for k in ("cash", "fcf", "ocf", "cash flow")):
        ocf_v = cf_m.get("latest_ocf_cr")
        capex_v = cf_m.get("latest_capex_cr")
        fcf_v = cf_m.get("latest_fcf_cr")
        ans = (
            f"**Cash Flow Quality ({sym}):**\n"
            f"- {fundamentals['cash_flow_narrative']['hi' if is_hi else 'en']}\n"
            f"- Latest Operating Cash Flow: **{'Rs {:,.1f} Cr'.format(ocf_v) if ocf_v is not None else 'N/A'}** | "
            f"CapEx: **{'Rs {:,.1f} Cr'.format(capex_v) if capex_v is not None else 'N/A'}** | "
            f"Free Cash Flow: **{'Rs {:,.1f} Cr'.format(fcf_v) if fcf_v is not None else 'N/A'}**."
        )
    elif any(k in q_lower for k in ("growth", "future", "outlook", "aage", "badhega", "cagr")):
        scenarios = growth.get("scenarios", [])
        base_sc = scenarios[1] if len(scenarios) > 1 else (scenarios[0] if scenarios else None)
        sc_line = (
            f"Base Projection: Rev {base_sc['projected_revenue_cagr_pct']}% / PAT {base_sc['projected_profit_cagr_pct']}% ({base_sc['assumptions']['hi' if is_hi else 'en']})"
            if base_sc
            else ""
        )
        sh = management.get("shareholding", {})
        extra_mgmt = (
            f"\n- Promoter Holding: **{sh.get('promoter_pct')}%** (Pledge: **{sh.get('promoter_pledge_pct')}%**)"
            if any(k in q_lower for k in ("promoter", "holding", "pledge"))
            else ""
        )
        ans = (
            f"**Growth Analysis ({sym}):**\n"
            f"- Historical Speed: **{rev_cagr_str}** | **{pat_cagr_str}** | OPM: **{opm}%**.\n"
            f"- {fundamentals['pnl_narrative']['hi' if is_hi else 'en']}"
            + (f"\n- {sc_line}" if sc_line else "")
            + extra_mgmt
        )
    elif any(k in q_lower for k in ("promoter", "management", "pledge", "holding", "governance", "fii", "dii")):
        sh = management.get("shareholding", {})
        ans = (
            f"**Management & Shareholding ({sym}):**\n"
            f"- Management Quality Score: **{management.get('management_quality_score_100')}/100**.\n"
            f"- Promoter Holding: **{sh.get('promoter_pct')}%** (Pledge: **{sh.get('promoter_pledge_pct')}%**) | FII: **{sh.get('fii_pct')}%** | DII: **{sh.get('dii_pct')}%** | Public: **{sh.get('public_pct')}%**."
        )
    elif any(k in q_lower for k in ("quarter", "q4", "q3", "result")):
        qa = fundamentals["quarterly_analyzer"]
        ans = f"**Quarterly Result Analyzer ({qa['latest_quarter']}):**\n{qa['summary']['hi' if is_hi else 'en']}"
    elif any(k in q_lower for k in ("risk", "red flag", "khatra", "problem")):
        if red_flags:
            bullets = "\n".join(f"- **[{f['risk_level']}]** {f['detected_issue']['hi' if is_hi else 'en']} — {f['supporting_data']}" for f in red_flags)
        else:
            bullets = "- No major automated red flags triggered in reported statements."
        ans = f"**Key Risks ({sym}):**\n{bullets}"
    elif any(k in q_lower for k in ("competitor", "peer", "compare", "tulna")):
        ans = f"**Sector Peer Comparison ({sym}):**\n{full_analysis['competitors']['balanced_ai_comparison']['hi' if is_hi else 'en']}"
    elif is_holding_q or is_fresh_buy_q:
        if is_hi:
            ans = (
                f"**{short_name} ({sym}) — Buy / Hold / Valuation Assessment:**\n"
                f"- **Current Price & Verdict:** Rs **{curr_price:,.2f}** | **{report['research_label']}** | Stance: **{report['investment_stance']}** (Score **{score['overall_score']}/100**).\n"
                f"- **Business Quality:** Quality Score **{score['quality_only_score']}/100**, ROE **{roe}%**, ROCE **{roce}%**, OPM **{opm}%**, {rev_cagr_str}, {pat_cagr_str}, D/E **{de}x**.\n"
                f"- **Valuation Comfort:** P/E **{pe}x** (Sector Avg {company.get('sector_avg_pe')}x) | DCF Range **Rs {dcf['bear_value']:,.0f}–Rs {dcf['bull_value']:,.0f}** (Base **Rs {dcf['base_value']:,.0f}**, MoS **{dcf['margin_of_safety_pct']}%** -> **{val_status}**).\n"
                f"- **Kyun Consider Karein:** {pos_list[0]}\n"
                f"- **Kyun Savdhaan Rahein:** {neg_list[0]}\n"
                f"- **Agla Step:** Agar aap naya buy dekh rahe hain aur valuation **{val_status}** hai, toh dips ya quarterly earnings confirmation ka wait karna zyada safe rehta hai."
            )
        else:
            ans = (
                f"**{short_name} ({sym}) — Buy / Hold Research View:**\n"
                f"- **Price & Verdict:** Rs **{curr_price:,.2f}** | **{report['research_label']}** | Stance: **{report['investment_stance']}** (Score **{score['overall_score']}/100**).\n"
                f"- **Business Quality:** Quality Score **{score['quality_only_score']}/100**, ROE **{roe}%**, ROCE **{roce}%**, OPM **{opm}%**, {rev_cagr_str}, {pat_cagr_str}, D/E **{de}x**.\n"
                f"- **Valuation:** P/E **{pe}x** (Sector Avg {company.get('sector_avg_pe')}x) | DCF Range **Rs {dcf['bear_value']:,.0f}–Rs {dcf['bull_value']:,.0f}** (Base **Rs {dcf['base_value']:,.0f}**, MoS **{dcf['margin_of_safety_pct']}%** -> **{val_status}**).\n"
                f"- **Positives:** {pos_list[0]}\n"
                f"- **Risks / Caution:** {neg_list[0]}"
            )
    else:
        ans = (
            f"**{company['company_name']} ({sym}) — Grounded Analysis:**\n"
            f"- **Verdict & Score:** {report['research_label']} | Stance: **{report['investment_stance']}** (Score: **{score['overall_score']}/100**, Quality ex-Val: **{score['quality_only_score']}/100**)\n"
            f"- **Growth & Margins:** {rev_cagr_str}, {pat_cagr_str}, ROE **{roe}%**, OPM **{opm}%**, D/E **{de}x**\n"
            f"- **Valuation:** Price Rs **{curr_price:,.2f}** | P/E **{pe}x** | DCF Base **Rs {dcf['base_value']:,.0f}** (MoS **{dcf['margin_of_safety_pct']}%**, {val_status})\n"
            f"- **Top Positive:** {pos_list[0]}\n"
            f"- **Key Caution:** {neg_list[0]}"
            + (f"\n- **Monitor:** {monitor_first}" if monitor_first else "")
        )

    disclaimer = report["regulatory_disclaimer"]["hi" if is_hi else "en"]
    return {
        "answer": f"{ans}\n\n{src_ref}\n{disclaimer}",
        "mode": "grounded_deterministic",
        "sources": [src_ref],
    }
