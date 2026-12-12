import io
import re
from typing import Any, Dict, List, Optional

import pdfplumber


RISK_KEYWORDS = [
    "risk", "litigation", "contingent", "uncertainty", "default", "penalty",
    "attrition", "inflation", "regulatory", "pledge", "impairment", "going concern",
    "cybersecurity", "tariff", "volatility",
]

COMMENTARY_KEYWORDS = [
    "outlook", "guidance", "strategy", "margin", "demand", "capex", "expansion",
    "ai", "digital", "order book", "dividend", "growth",
]


def extract_pdf_intelligence(
    pdf_bytes: bytes,
    filename: str,
    doc_type: str = "Annual Report",
    symbol: Optional[str] = None,
) -> Dict[str, Any]:
    pages: List[Dict[str, Any]] = []
    tables_preview: List[Dict[str, Any]] = []
    risk_findings: List[Dict[str, Any]] = []
    commentary_findings: List[Dict[str, Any]] = []
    financial_mentions: List[Dict[str, Any]] = []

    money_pattern = re.compile(r"(?:Rs\.?|INR|₹|\$)\s?[\d,]+(?:\.\d+)?\s?(?:Cr|Crore|Crores|Billion|Million|Lakh|%)?", re.IGNORECASE)
    pct_pattern = re.compile(r"\b\d{1,3}(?:\.\d{1,2})?%", re.IGNORECASE)

    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        total_pages = len(pdf.pages)
        for idx, page in enumerate(pdf.pages[:60], start=1):  # cap at 60 pages for fast API responsiveness
            text = (page.extract_text() or "").strip()
            pages.append({"page": idx, "text": text[:4000]})

            if not text:
                continue

            # Extract sample financial tables
            if len(tables_preview) < 8:
                try:
                    extracted_tables = page.extract_tables() or []
                    for tbl in extracted_tables[:2]:
                        clean_rows = [[(cell or "").strip() for cell in row] for row in tbl[:10] if any(row)]
                        if len(clean_rows) >= 2:
                            tables_preview.append({"page": idx, "rows": clean_rows})
                except Exception:
                    pass

            sentences = re.split(r"(?<=[.!?])\s+|\n", text)
            for sent in sentences:
                s = " ".join(sent.split()).strip()
                if len(s) < 30 or len(s) > 380:
                    continue
                s_lower = s.lower()

                if len(risk_findings) < 10 and any(k in s_lower for k in RISK_KEYWORDS):
                    risk_findings.append({"page": idx, "section": f"Page {idx} Risk/Disclosure", "excerpt": s})

                if len(commentary_findings) < 10 and any(k in s_lower for k in COMMENTARY_KEYWORDS):
                    commentary_findings.append({"page": idx, "section": f"Page {idx} Management/Strategy", "excerpt": s})

                if len(financial_mentions) < 12 and (money_pattern.search(s) or pct_pattern.search(s)):
                    if any(w in s_lower for w in ("revenue", "profit", "ebitda", "margin", "debt", "cash", "dividend", "capex", "growth")):
                        financial_mentions.append({"page": idx, "excerpt": s})

    summary_en = (
        f"Processed '{filename}' ({doc_type}, {total_pages} page(s)). "
        f"Extracted {len(tables_preview)} financial table(s), {len(financial_mentions)} quantitative highlight(s), "
        f"{len(risk_findings)} risk mention(s), and {len(commentary_findings)} management commentary excerpt(s)."
    )
    summary_hi = (
        f"'{filename}' ({doc_type}, {total_pages} pages) analyze ho chuka hai. "
        f"Ismein {len(tables_preview)} financial tables, {len(financial_mentions)} key numbers, "
        f"{len(risk_findings)} risk points aur {len(commentary_findings)} management outlook statements mile hain."
    )

    return {
        "filename": filename,
        "symbol": symbol,
        "doc_type": doc_type,
        "page_count": total_pages,
        "summary": {"en": summary_en, "hi": summary_hi},
        "risk_factors": risk_findings,
        "management_commentary": commentary_findings,
        "financial_highlights": financial_mentions,
        "tables": tables_preview,
        "pages": pages,
    }


def compare_extracted_documents(doc_a: Dict[str, Any], doc_b: Dict[str, Any]) -> Dict[str, Any]:
    """Compare risk counts, commentary themes, and page volume between two uploaded reports."""
    risks_a = {r["excerpt"][:80].lower() for r in doc_a.get("risk_factors", [])}
    risks_b = {r["excerpt"][:80].lower() for r in doc_b.get("risk_factors", [])}
    new_risks_in_b = [r for r in doc_b.get("risk_factors", []) if r["excerpt"][:80].lower() not in risks_a]

    return {
        "previous_doc": doc_a.get("filename"),
        "current_doc": doc_b.get("filename"),
        "page_count_delta": (doc_b.get("page_count", 0) - doc_a.get("page_count", 0)),
        "risk_mentions_prev": len(doc_a.get("risk_factors", [])),
        "risk_mentions_curr": len(doc_b.get("risk_factors", [])),
        "new_risk_highlights": new_risks_in_b[:6],
        "comparison_summary": {
            "en": (
                f"Compared '{doc_a.get('filename')}' vs '{doc_b.get('filename')}'. "
                f"Risk disclosures moved from {len(doc_a.get('risk_factors', []))} to {len(doc_b.get('risk_factors', []))} extracted items; "
                f"{len(new_risks_in_b)} newly surfaced risk excerpts identified."
            ),
            "hi": (
                f"'{doc_a.get('filename')}' aur '{doc_b.get('filename')}' ki tulna ki gayi. "
                f"Risk mentions {len(doc_a.get('risk_factors', []))} se {len(doc_b.get('risk_factors', []))} ho gaye aur {len(new_risks_in_b)} naye risk points mile."
            ),
        },
    }
