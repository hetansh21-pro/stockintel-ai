from __future__ import annotations

from typing import Any, Dict, List, Optional, Tuple

DEFAULT_SCORING_WEIGHTS: Dict[str, float] = {
    "revenue_growth": 15.0,
    "profit_growth": 15.0,
    "financial_health": 10.0,
    "relative_valuation": 20.0,
    "official_subscription": 20.0,
    "sector_conditions": 10.0,
    "ipo_risks": 10.0,
}


def _clamp(val: float, lo: float = 0.0, hi: float = 100.0) -> float:
    return max(lo, min(hi, val))


def _score_growth(pct: Optional[float]) -> Optional[float]:
    if pct is None:
        return None
    # -20% -> 0, 0% -> 40, 20% -> 72, 40%+ -> 100
    return round(_clamp(40.0 + pct * 1.5), 1)


def _score_financial_health(latest_fin: Optional[Dict[str, Any]]) -> Tuple[Optional[float], List[str], List[str]]:
    if not latest_fin:
        return None, [], []
    positives: List[str] = []
    negatives: List[str] = []
    parts: List[float] = []

    borrowings = latest_fin.get("borrowings_cr")
    net_worth = latest_fin.get("net_worth_cr")
    if borrowings is not None and net_worth is not None and net_worth > 0:
        de = borrowings / net_worth
        parts.append(_clamp(100.0 - de * 40.0))
        if de <= 0.5:
            positives.append(f"Low leverage (Debt/Equity {de:.2f}x)")
        elif de > 1.5:
            negatives.append(f"Elevated leverage (Debt/Equity {de:.2f}x)")

    cfo = latest_fin.get("cfo_cr")
    pat = latest_fin.get("pat_cr")
    if cfo is not None:
        if cfo > 0:
            parts.append(80.0 if (pat is None or cfo >= pat * 0.7) else 62.0)
            positives.append("Positive operating cash flow")
        else:
            parts.append(25.0)
            negatives.append("Negative cash flow from operations")

    margin = latest_fin.get("ebitda_margin_pct")
    if margin is not None:
        parts.append(_clamp(20.0 + margin * 3.0))
        if margin >= 18:
            positives.append(f"Strong EBITDA margin ({margin:.1f}%)")
        elif margin < 8:
            negatives.append(f"Thin EBITDA margin ({margin:.1f}%)")

    if not parts:
        return None, positives, negatives
    return round(sum(parts) / len(parts), 1), positives, negatives


def _score_relative_valuation(val: Optional[Dict[str, Any]]) -> Tuple[Optional[float], List[str], List[str]]:
    if not val:
        return None, [], []
    pe = val.get("pe_ratio")
    sector_pe = val.get("sector_avg_pe")
    if pe is None or pe <= 0:
        return None, [], []
    positives: List[str] = []
    negatives: List[str] = []

    if sector_pe is not None and sector_pe > 0:
        ratio = pe / sector_pe
        # 0.7x sector -> 90, 1.0x -> 65, 1.5x -> 25
        score = _clamp(145.0 - ratio * 80.0)
        if ratio <= 0.9:
            positives.append(f"Discounted P/E vs sector ({pe:.1f}x vs {sector_pe:.1f}x)")
        elif ratio >= 1.25:
            negatives.append(f"Premium P/E vs sector ({pe:.1f}x vs {sector_pe:.1f}x)")
        return round(score, 1), positives, negatives

    # Without peer benchmark, avoid overstating certainty
    score = _clamp(95.0 - pe * 1.2)
    return round(score, 1), positives, negatives


def _score_subscription(sub: Optional[Dict[str, Any]]) -> Tuple[Optional[float], List[str], List[str]]:
    if not sub:
        return None, [], []
    total_x = sub.get("total_x")
    qib_x = sub.get("qib_x")
    if total_x is None and qib_x is None:
        return None, [], []

    positives: List[str] = []
    negatives: List[str] = []
    base = 0.0
    count = 0
    if total_x is not None:
        base += _clamp(20.0 + min(total_x, 40.0) * 2.0)
        count += 1
        if total_x >= 10:
            positives.append(f"Strong overall subscription ({total_x:.2f}x)")
        elif total_x < 1.5:
            negatives.append(f"Muted overall subscription ({total_x:.2f}x)")
    if qib_x is not None:
        base += _clamp(20.0 + min(qib_x, 50.0) * 1.6)
        count += 1
        if qib_x >= 10:
            positives.append(f"Healthy QIB demand ({qib_x:.2f}x)")
    return round(base / count, 1), positives, negatives


def _score_risks(risks: List[Dict[str, Any]]) -> Tuple[Optional[float], List[str], List[str]]:
    if not risks:
        return None, [], []
    high_count = sum(1 for r in risks if str(r.get("severity", "")).lower() == "high")
    med_count = sum(1 for r in risks if str(r.get("severity", "")).lower() == "medium")
    score = _clamp(90.0 - high_count * 16.0 - med_count * 7.0)
    positives: List[str] = []
    negatives: List[str] = []
    if high_count == 0:
        positives.append("No high-severity offer-document risks flagged")
    else:
        negatives.append(f"{high_count} high-severity risk factor(s) disclosed")
    return round(score, 1), positives, negatives


def calculate_ipo_research_score(
    *,
    financials: List[Dict[str, Any]],
    valuation: Optional[Dict[str, Any]],
    latest_subscription: Optional[Dict[str, Any]],
    risks: List[Dict[str, Any]],
    sector_condition_score: Optional[float] = None,
    weights: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    """
    Calculates an internal 0-100 research score from verified data only.
    Handles missing categories transparently via data_completeness_pct and model_confidence.
    Not an investment recommendation or guaranteed listing-return prediction.
    """
    w = {**DEFAULT_SCORING_WEIGHTS, **(weights or {})}
    latest_fin = financials[-1] if financials else None

    positives: List[str] = []
    negatives: List[str] = []

    rev_g = latest_fin.get("revenue_growth_pct") if latest_fin else None
    rev_score = _score_growth(rev_g)
    if rev_g is not None:
        if rev_g >= 20:
            positives.append(f"Strong revenue growth ({rev_g:.1f}%)")
        elif rev_g < 5:
            negatives.append(f"Slow revenue growth ({rev_g:.1f}%)")

    pat_g = latest_fin.get("pat_growth_pct") if latest_fin else None
    pat_score = _score_growth(pat_g)
    if pat_g is not None:
        if pat_g >= 20:
            positives.append(f"Strong profit growth ({pat_g:.1f}%)")
        elif pat_g < 0:
            negatives.append(f"Declining profit ({pat_g:.1f}%)")

    fh_score, fh_pos, fh_neg = _score_financial_health(latest_fin)
    positives.extend(fh_pos)
    negatives.extend(fh_neg)

    val_score, val_pos, val_neg = _score_relative_valuation(valuation)
    positives.extend(val_pos)
    negatives.extend(val_neg)

    sub_score, sub_pos, sub_neg = _score_subscription(latest_subscription)
    positives.extend(sub_pos)
    negatives.extend(sub_neg)

    risk_score, r_pos, r_neg = _score_risks(risks)
    positives.extend(r_pos)
    negatives.extend(r_neg)

    sector_score = round(_clamp(sector_condition_score), 1) if sector_condition_score is not None else None

    categories: Dict[str, Optional[float]] = {
        "revenue_growth": rev_score,
        "profit_growth": pat_score,
        "financial_health": fh_score,
        "relative_valuation": val_score,
        "official_subscription": sub_score,
        "sector_conditions": sector_score,
        "ipo_risks": risk_score,
    }

    total_possible_w = sum(max(0.0, float(v)) for v in w.values()) or 100.0
    available_w = 0.0
    weighted_sum = 0.0
    for key, score in categories.items():
        if score is not None:
            kw = max(0.0, float(w.get(key, 0.0)))
            available_w += kw
            weighted_sum += score * kw

    completeness = round((available_w / total_possible_w) * 100.0, 1)
    overall = round(weighted_sum / available_w, 1) if available_w > 0 else None

    if completeness >= 75:
        confidence = "High"
    elif completeness >= 45:
        confidence = "Medium"
    else:
        confidence = "Low"

    return {
        "overall_score": overall,
        "category_scores": categories,
        "weights": w,
        "positive_factors": positives,
        "negative_factors": negatives,
        "data_completeness_pct": completeness,
        "model_confidence": confidence,
        "disclaimer": "Internal research score based on available verified disclosures only. Not an investment recommendation or guaranteed listing-return prediction.",
    }
