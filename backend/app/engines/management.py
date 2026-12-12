import re
from typing import Any, Dict, List


def analyze_management(company: Dict[str, Any]) -> Dict[str, Any]:
    sh = company.get("shareholding", {})
    gov = company.get("governance", {})
    bs_latest = company.get("balance_sheet", [{}])[-1]

    promoter_pct = sh.get("promoter_pct", 0.0)
    promoter_prev = sh.get("promoter_prev_pct", promoter_pct)
    promoter_change = round(promoter_pct - promoter_prev, 2)
    pledge_pct = sh.get("promoter_pledge_pct", 0.0)
    fii_pct = sh.get("fii_pct", 0.0)
    dii_pct = sh.get("dii_pct", 0.0)
    public_pct = sh.get("public_pct", 0.0)

    rpt_pct = gov.get("related_party_txn_pct_of_rev", 0.0)
    auditor_resigned = gov.get("auditor_resignation_last_3y", False)
    auditor_opinion = gov.get("auditor_opinion", "Unqualified")
    contingent = bs_latest.get("contingent_liabilities") or 0.0
    equity = bs_latest.get("shareholders_equity") or 0.0
    contingent_pct_eq = round((contingent / equity) * 100.0, 1) if equity > 0 else None

    score_100 = 85.0
    positives: List[Dict[str, str]] = []
    negatives: List[Dict[str, str]] = []

    if pledge_pct == 0.0:
        score_100 += 5.0
        positives.append({
            "en": "Zero promoter share pledging (0.0%), reducing forced liquidation risk.",
            "hi": "Promoter share pledging 0.0% hai, jisse pledge selling ka khatra nahi hai.",
        })
    elif pledge_pct > 15.0:
        score_100 -= 18.0
        negatives.append({
            "en": f"High promoter pledging at {pledge_pct}% of promoter holding.",
            "hi": f"Promoter holding ka {pledge_pct}% hissa pledged (girvi) hai, jo governance risk badhata hai.",
        })

    if promoter_change < -3.0:
        score_100 -= 10.0
        negatives.append({
            "en": f"Promoter stake decreased by {abs(promoter_change)}% points over the tracked period (including equity dilution/conversions).",
            "hi": f"Promoter holding {abs(promoter_change)}% kam hui hai (dilution ya conversion ki wajah se).",
        })
    elif promoter_pct >= 50.0:
        positives.append({
            "en": f"Strong promoter alignment with {promoter_pct}% ownership.",
            "hi": f"Promoters ke paas {promoter_pct}% ownership hai jo strong skin-in-the-game dikhata hai.",
        })
    elif promoter_pct == 0.0 and (fii_pct + dii_pct) >= 70.0:
        positives.append({
            "en": f"Institutionally owned governance structure (FII + DII hold {round(fii_pct + dii_pct, 1)}%).",
            "hi": f"Professionally managed company jahan FII + DII ke paas {round(fii_pct + dii_pct, 1)}% holding hai.",
        })

    if "going concern" in auditor_opinion.lower() or re.search(r"\bqualified\b", auditor_opinion.lower()):
        score_100 -= 22.0
        negatives.append({
            "en": f"Auditor report notes: '{auditor_opinion}'.",
            "hi": f"Auditor report mein mahatvapurna note hai: '{auditor_opinion}'.",
        })
    else:
        positives.append({
            "en": f"Clean/unqualified audit opinion by {gov.get('auditor', 'statutory auditor')}.",
            "hi": f"Statutory auditor ({gov.get('auditor', 'auditor')}) ne clean/unqualified report di hai.",
        })

    if auditor_resigned:
        score_100 -= 20.0
        negatives.append({
            "en": "Recent statutory auditor resignation requires close scrutiny.",
            "hi": "Pichle 3 saal mein auditor resignation hua hai — iski wajah jaanchna zaroori hai.",
        })

    if rpt_pct > 5.0:
        score_100 -= 10.0
        negatives.append({
            "en": f"Elevated related-party transactions (~{rpt_pct}% of revenue).",
            "hi": f"Related-party transactions revenue ke {rpt_pct}% par thode high hain.",
        })
    else:
        positives.append({
            "en": f"Disclosed related-party transactions remain contained (~{rpt_pct}% of revenue).",
            "hi": f"Related-party transactions limited (~{rpt_pct}% of revenue) hain.",
        })

    if equity <= 0:
        score_100 -= 18.0
        negatives.append({
            "en": "Negative net worth alongside repeated equity dilution weighs on governance/capital stewardship.",
            "hi": "Negative net worth aur baar-baar equity dilution shareholders ke liye chinta ka vishay hai.",
        })
    elif contingent_pct_eq is not None and contingent_pct_eq > 40.0:
        score_100 -= 8.0
        negatives.append({
            "en": f"Contingent liabilities stand at {contingent_pct_eq}% of shareholders' equity (Rs {contingent:,.0f} Cr).",
            "hi": f"Contingent liabilities equity ke {contingent_pct_eq}% (Rs {contingent:,.0f} Cr) par hain.",
        })

    score_100 = round(max(15.0, min(98.0, score_100)), 1)
    score_15 = round((score_100 / 100.0) * 15.0, 1)

    return {
        "management_quality_score_100": score_100,
        "management_quality_score_15": score_15,
        "shareholding": {
            "promoter_pct": promoter_pct,
            "promoter_change_pct": promoter_change,
            "promoter_pledge_pct": pledge_pct,
            "fii_pct": fii_pct,
            "dii_pct": dii_pct,
            "public_pct": public_pct,
            "history": sh.get("history", []),
        },
        "governance": {
            "auditor": gov.get("auditor"),
            "auditor_opinion": auditor_opinion,
            "auditor_resignation_last_3y": auditor_resigned,
            "related_party_txn_pct_of_rev": rpt_pct,
            "contingent_liabilities_cr": contingent,
            "contingent_pct_of_equity": contingent_pct_eq,
            "management_changes_note": gov.get("management_changes_note"),
            "regulatory_actions_note": gov.get("regulatory_actions_note"),
            "litigation_note": gov.get("litigation_note"),
            "insider_transactions_note": gov.get("insider_transactions_note"),
        },
        "positive_observations": positives,
        "negative_observations": negatives,
        "evidence_disclaimer": {
            "en": "Governance assessment is derived solely from disclosed shareholding patterns, statutory audit opinions, and contingent liability notes; anomalies do not imply misconduct.",
            "hi": "Management score sirf disclosed shareholding, audit report aur contingent liability notes par aadharit hai; koi bhi observation fraud ka aarop nahi hai.",
        },
    }
