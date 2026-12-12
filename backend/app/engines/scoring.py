from typing import Any, Dict, List


def compute_fundamental_score(
    company: Dict[str, Any],
    fundamentals: Dict[str, Any],
    ratios_bundle: Dict[str, Any],
    management: Dict[str, Any],
    red_flags: List[Dict[str, Any]],
) -> Dict[str, Any]:
    sector_model = company.get("sector_model", "industrial_conglomerate")
    is_bank = sector_model == "banking"

    pnl = fundamentals.get("annual_pnl", [])
    bs = fundamentals.get("balance_sheet", [])
    cf = fundamentals.get("cash_flow", [])
    cagrs = fundamentals.get("cagrs", {})

    latest_pnl = pnl[-1] if pnl else {}
    latest_bs = bs[-1] if bs else {}
    eq = latest_bs.get("shareholders_equity") or 0.0
    de = ratios_bundle.get("debt_to_equity")
    ic = ratios_bundle.get("interest_coverage")
    roe = ratios_bundle.get("roe_pct")
    roce = ratios_bundle.get("roce_pct")
    roa = ratios_bundle.get("roa_pct")
    opm = ratios_bundle.get("opm_pct")
    pe = ratios_bundle.get("pe_ratio")
    pb = ratios_bundle.get("pb_ratio")
    hist_pe = company.get("historical_pe_5y")
    sector_pe = company.get("sector_avg_pe")

    # Data Coverage & Confidence
    required_fields = [
        len(pnl) >= 3,
        len(bs) >= 3,
        len(cf) >= 3,
        company.get("current_price") is not None,
        latest_pnl.get("revenue") is not None,
        latest_pnl.get("net_profit") is not None,
        latest_bs.get("total_assets") is not None,
        len(company.get("quarterly_pnl", [])) >= 3,
    ]
    coverage_pct = round((sum(1 for f in required_fields if f) / len(required_fields)) * 100.0, 1)
    confidence = "High" if coverage_pct >= 85 else ("Medium" if coverage_pct >= 60 else "Low")

    # 1. Financial Health (20 pts)
    fh = 0.0
    if is_bank:
        bm = company.get("bank_metrics") or {}
        car = bm.get("car_pct")
        gnpa = bm.get("gnpa_pct")
        if car is not None and gnpa is not None:
            fh += 10.0 if car >= 16 else (7.0 if car >= 13 else 4.0)
            fh += 10.0 if gnpa <= 1.5 else (7.0 if gnpa <= 2.5 else 3.0)
            fh_exp = {
                "en": f"Capital Adequacy (CAR: {car}%) and Asset Quality (GNPA: {gnpa}%) indicate balance-sheet resilience.",
                "hi": f"CAR ({car}%) aur GNPA ({gnpa}%) bank ki balance-sheet strength dikhate hain.",
            }
        else:
            fh += 10.0 if (roa or 0) >= 1.1 else (7.5 if (roa or 0) >= 0.7 else 4.5)
            fh += 6.0 if (roe or 0) >= 14 else 4.0
            fh_exp = {
                "en": f"Assessed via Return on Assets ({roa}%) and ROE ({roe}%); verify RBI CAR/GNPA disclosures in annual filings.",
                "hi": f"ROA ({roa}%) aur ROE ({roe}%) ke aadhar par evaluated; RBI CAR/GNPA annual filings mein check karein.",
            }
    else:
        if eq <= 0:
            fh = 2.0
        else:
            if de is not None:
                fh += 10.0 if de <= 0.25 else (7.5 if de <= 0.7 else (4.5 if de <= 1.2 else 1.5))
            if ic is not None:
                fh += 10.0 if ic >= 10 else (7.5 if ic >= 4 else (4.5 if ic >= 2 else 1.5))
            elif (latest_bs.get("total_borrowings") or 0) == 0:
                fh += 10.0
        fh_exp = {
            "en": f"Debt-to-Equity ({de}x) and Interest Coverage ({ic}x) reflect solvency strength.",
            "hi": f"Debt-to-Equity ({de}x) aur Interest Coverage ({ic}x) company ki financial suraksha batate hain.",
        }
    fh = round(min(20.0, max(0.0, fh)), 1)

    # 2. Profitability (15 pts)
    prof = 0.0
    if (latest_pnl.get("net_profit") or 0) <= 0 or eq <= 0:
        prof = 2.0
    elif is_bank:
        prof += 7.5 if (roe or 0) >= 15 else (5.5 if (roe or 0) >= 12 else 3.0)
        prof += 7.5 if (roa or 0) >= 1.8 else (5.5 if (roa or 0) >= 1.2 else 3.0)
    else:
        prof += 5.5 if (roe or 0) >= 20 else (4.0 if (roe or 0) >= 14 else 2.0)
        prof += 5.5 if (roce or 0) >= 22 else (4.0 if (roce or 0) >= 14 else 2.0)
        prof += 4.0 if (opm or 0) >= 20 else (3.0 if (opm or 0) >= 12 else 1.5)
    prof = round(min(15.0, max(0.0, prof)), 1)
    prof_exp = {
        "en": f"ROE ({roe}%), ROCE ({roce}%), and Operating Margin ({opm}%) measure capital profitability.",
        "hi": f"ROE ({roe}%), ROCE ({roce}%) aur OPM ({opm}%) profitability quality dikhate hain.",
    }

    # 3. Growth (15 pts)
    rev5 = cagrs.get("revenue_5y") if cagrs.get("revenue_5y") is not None else (cagrs.get("revenue_3y") or 0.0)
    pat5 = cagrs.get("profit_5y") if cagrs.get("profit_5y") is not None else (cagrs.get("profit_3y") or 0.0)
    growth_span = "5Y" if cagrs.get("revenue_5y") is not None else "3Y"
    if (latest_pnl.get("net_profit") or 0) <= 0:
        gr = 2.0
    else:
        gr_rev = 7.5 if rev5 >= 14 else (6.0 if rev5 >= 9 else (4.0 if rev5 >= 5 else 2.0))
        gr_pat = 7.5 if pat5 >= 16 else (6.0 if pat5 >= 10 else (4.0 if pat5 >= 5 else 2.0))
        gr = gr_rev + gr_pat
    gr = round(min(15.0, max(0.0, gr)), 1)
    gr_exp = {
        "en": f"{growth_span} Revenue CAGR ({round(rev5, 2)}%) and Profit CAGR ({round(pat5, 2)}%) track compounding pace.",
        "hi": f"{growth_span} Revenue CAGR ({round(rev5, 2)}%) aur Profit CAGR ({round(pat5, 2)}%) growth speed dikhate hain.",
    }

    # 4. Management & Governance (15 pts)
    mgmt_15 = round(min(15.0, max(1.0, management.get("management_quality_score_15", 10.0))), 1)
    mgmt_exp = {
        "en": f"Promoter pledge ({management['shareholding']['promoter_pledge_pct']}%) and audit opinion ({management['governance']['auditor_opinion']}).",
        "hi": f"Promoter pledge ({management['shareholding']['promoter_pledge_pct']}%) aur audit opinion ({management['governance']['auditor_opinion']}) par aadharit.",
    }

    # 5. Cash Flow Quality (15 pts)
    cf_m = fundamentals.get("cash_flow_metrics", {})
    if is_bank:
        bm = company.get("bank_metrics") or {}
        nim = bm.get("nim_pct")
        if nim is not None:
            cf_score = 13.0 if (roa or 0) >= 1.8 and nim >= 3.8 else (10.5 if (roa or 0) >= 1.3 else 7.0)
            cf_exp = {
                "en": f"Banking asset efficiency via NIM ({nim}%) and RoA ({roa}%) rather than non-bank FCF.",
                "hi": f"Banking sector ke liye NIM ({nim}%) aur RoA ({roa}%) se cash/earning quality maapi gayi hai.",
            }
        else:
            cf_score = 12.5 if (roa or 0) >= 1.2 else (10.0 if (roa or 0) >= 0.8 else 7.0)
            cf_exp = {
                "en": f"Banking earning efficiency tracked via Return on Assets ({roa}%).",
                "hi": f"Banking earning efficiency RoA ({roa}%) se track ki gayi hai.",
            }
    else:
        conv = cf_m.get("cash_conversion_5y_pct") or 0.0
        neg_yrs = cf_m.get("negative_ocf_years_count") or 0
        if (latest_pnl.get("net_profit") or 0) <= 0:
            cf_score = 4.0
        else:
            cf_score = 10.0 if conv >= 95 else (8.0 if conv >= 75 else (5.0 if conv >= 50 else 2.5))
            cf_score += 5.0 if (cf_m.get("cumulative_fcf_5y_cr") or 0) > 0 and neg_yrs == 0 else (2.0 if neg_yrs <= 1 else 0.0)
        cf_exp = {
            "en": f"5Y OCF-to-Net Profit conversion is {cf_m.get('cash_conversion_5y_pct')}% with FCF of Rs {cf_m.get('cumulative_fcf_5y_cr', 0):,.0f} Cr.",
            "hi": f"5 saal ka cash conversion {cf_m.get('cash_conversion_5y_pct')}% hai aur cumulative FCF Rs {cf_m.get('cumulative_fcf_5y_cr', 0):,.0f} Cr hai.",
        }
    cf_score = round(min(15.0, max(0.0, cf_score)), 1)

    # 6. Valuation (15 pts) — intentionally separate from business quality!
    if pe is None or pe <= 0:
        val_score = 2.0
    else:
        ref_pe = hist_pe or sector_pe or 25.0
        ratio = pe / ref_pe
        if ratio <= 0.85:
            val_score = 13.5
        elif ratio <= 1.05:
            val_score = 10.5
        elif ratio <= 1.25:
            val_score = 7.5
        else:
            val_score = 4.5
    val_score = round(min(15.0, max(0.0, val_score)), 1)
    val_exp = {
        "en": f"Current P/E ({pe}x) vs 5Y avg ({hist_pe}x) & sector avg ({sector_pe}x); P/B is {pb}x.",
        "hi": f"Current P/E ({pe}x) vs 5Y avg ({hist_pe}x) aur sector ({sector_pe}x); P/B {pb}x hai.",
    }

    # 7. Business & Industry Quality (5 pts)
    biz_score = 4.5 if len([f for f in red_flags if f["risk_level"] == "High"]) == 0 else 2.0
    biz_exp = {
        "en": f"Competitive moat, industry positioning, and structural demand in {company['industry']}.",
        "hi": f"{company['industry']} mein competitive moat, pricing power aur industry position.",
    }

    categories = [
        {"key": "financial_health", "name": {"en": "Financial Health", "hi": "Financial Health (Suraksha)"}, "score": fh, "max_score": 20.0, "explanation": fh_exp},
        {"key": "profitability", "name": {"en": "Profitability", "hi": "Profitability (Munafa)"}, "score": prof, "max_score": 15.0, "explanation": prof_exp},
        {"key": "growth", "name": {"en": "Growth", "hi": "Growth (Badhat)"}, "score": gr, "max_score": 15.0, "explanation": gr_exp},
        {"key": "management", "name": {"en": "Management & Governance", "hi": "Management & Governance"}, "score": mgmt_15, "max_score": 15.0, "explanation": mgmt_exp},
        {"key": "cash_flow", "name": {"en": "Cash Flow Quality", "hi": "Cash Flow Quality"}, "score": cf_score, "max_score": 15.0, "explanation": cf_exp},
        {"key": "valuation", "name": {"en": "Valuation Comfort", "hi": "Valuation Comfort"}, "score": val_score, "max_score": 15.0, "explanation": val_exp},
        {"key": "business_quality", "name": {"en": "Business & Industry Quality", "hi": "Business & Industry Quality"}, "score": biz_score, "max_score": 5.0, "explanation": biz_exp},
    ]
    overall = round(sum(c["score"] for c in categories), 1)
    # Business Quality Score excluding Valuation (out of 85, normalized to 100)
    quality_only_score = round((sum(c["score"] for c in categories if c["key"] != "valuation") / 85.0) * 100.0, 1)

    strengths = []
    weaknesses = []
    if fh >= 15:
        strengths.append({"en": "Strong balance sheet with conservative leverage.", "hi": "Mazboot balance sheet aur kam karz."})
    elif fh <= 8:
        weaknesses.append({"en": "Stressed balance sheet / elevated leverage.", "hi": "Balance sheet par karz ka dabav."})
    if prof >= 11:
        strengths.append({"en": "Superior capital efficiency (ROE/ROCE) and healthy margins.", "hi": "Behtareen ROE/ROCE aur strong operating margins."})
    elif prof <= 6:
        weaknesses.append({"en": "Weak profitability and return ratios.", "hi": "Kamzor profitability aur return ratios."})
    if cf_score >= 11:
        strengths.append({"en": "Consistent cash generation backing reported earnings.", "hi": "Reported profits ke peeche strong cash flow support."})
    elif cf_score <= 6:
        weaknesses.append({"en": "Weak cash flow generation relative to obligations.", "hi": "Cash flow generation kamzor hai."})
    if val_score <= 6:
        weaknesses.append({"en": "Valuation appears expensive vs historical/sector multiples.", "hi": "Current valuation historical/sector average se mehenga lag raha hai."})
    elif val_score >= 11:
        strengths.append({"en": "Reasonable valuation relative to historical and peer multiples.", "hi": "Historical aur peer average ke muqable valuation reasonable hai."})

    risk_factors = [
        {"en": f"[{f['risk_level']}] {f['detected_issue']['en']}", "hi": f"[{f['risk_level']}] {f['detected_issue']['hi']}"}
        for f in red_flags[:4]
    ]
    if not risk_factors:
        risk_factors.append({"en": "No major financial/governance red flags detected in FY20–FY25 statements.", "hi": "FY20–FY25 data mein koi bada financial ya governance red flag nahi mila."})

    return {
        "overall_score": overall,
        "quality_only_score": quality_only_score,
        "max_score": 100.0,
        "sector_model": sector_model,
        "data_coverage_pct": coverage_pct,
        "confidence_level": confidence,
        "categories": categories,
        "strengths": strengths,
        "weaknesses": weaknesses,
        "risk_factors": risk_factors,
        "valuation_separation_note": {
            "en": "A high fundamental quality score does NOT automatically mean BUY. Fundamental quality (85 pts) and valuation comfort (15 pts) are evaluated separately.",
            "hi": "High fundamental score ka matlab apne aap BUY nahi hota. Company ki quality aur uska share price valuation dono alag-alag check kiye jaate hain.",
        },
    }
