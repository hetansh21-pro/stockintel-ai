import io
from typing import Any, Dict

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def generate_research_pdf(analysis: Dict[str, Any], language: str = "en") -> bytes:
    lang = "hi" if language == "hi" else "en"
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=A4, rightMargin=36, leftMargin=36, topMargin=36, bottomMargin=36)
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        "TitleCustom", parent=styles["Heading1"], fontSize=18, textColor=colors.HexColor("#0f172a"), spaceAfter=6
    )
    sub_style = ParagraphStyle(
        "SubCustom", parent=styles["Normal"], fontSize=10, textColor=colors.HexColor("#475569"), spaceAfter=12
    )
    h2_style = ParagraphStyle(
        "H2Custom", parent=styles["Heading2"], fontSize=12, textColor=colors.HexColor("#0369a1"), spaceBefore=10, spaceAfter=4
    )
    body_style = ParagraphStyle("BodyCustom", parent=styles["Normal"], fontSize=9.5, leading=13, spaceAfter=6)

    comp = analysis["company"]
    score = analysis["score"]
    ratios = analysis["ratios"]
    val = analysis["valuation"]
    dcf = val["dcf"]
    report = analysis["ai_report"]
    prov = comp["provenance"]

    story = []
    story.append(Paragraph(f"AI STOCK INTELLIGENCE — Equity Research Report ({'Hinglish' if lang == 'hi' else 'English'})", title_style))
    story.append(Paragraph(
        f"{comp['company_name']} ({comp['symbol']} | {comp['exchange']} | {comp['industry']})<br/>"
        f"Price: INR {comp['current_price']:,.2f} | Data Mode: {prov['data_mode']} | Retrieved: {prov['retrieved_at']}",
        sub_style,
    ))

    # Summary Table
    summary_rows = [
        ["Fundamental Score", f"{score['overall_score']} / 100 (Quality ex-Val: {score['quality_only_score']}/100)"],
        ["Research Label", report["research_label"]],
        ["Investment Stance", report["investment_stance"]],
        ["P/E | P/B | ROE | ROCE", f"{ratios['pe_ratio']}x | {ratios['pb_ratio']}x | {ratios['roe_pct']}% | {ratios['roce_pct']}%"],
        ["DCF Range (Bear / Base / Bull)", f"INR {dcf['bear_value']:,.0f} / INR {dcf['base_value']:,.0f} / INR {dcf['bull_value']:,.0f} (MoS: {dcf['margin_of_safety_pct']}%)"],
        ["Data Coverage & Confidence", f"{score['data_coverage_pct']}% ({score['confidence_level']})"],
    ]
    tbl = Table(summary_rows, colWidths=[170, 340])
    tbl.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f1f5f9")),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("PADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(tbl)
    story.append(Spacer(1, 10))

    # Sections
    for sec_key in ("company_overview", "financial_health", "management_quality", "growth_potential", "valuation", "risk_analysis"):
        sec = report["sections"][sec_key]
        story.append(Paragraph(sec["title"][lang], h2_style))
        story.append(Paragraph(sec["body"][lang], body_style))

    # Why Buy / Why Not Buy
    story.append(Paragraph("Why Consider Buying" if lang == "en" else "Kharidne Par Kyun Vichar Karein", h2_style))
    for b in report["why_consider_buying"][lang]:
        story.append(Paragraph(f"• {b}", body_style))

    story.append(Paragraph("Why Not Buy / Key Risks" if lang == "en" else "Kharidne Se Kyun Bachein / Mukhya Risks", h2_style))
    for w in report["why_not_buy"][lang]:
        story.append(Paragraph(f"• {w}", body_style))

    story.append(Paragraph("What to Monitor Next" if lang == "en" else "Aage Kya Monitor Karein", h2_style))
    for m in report["what_to_monitor"]:
        story.append(Paragraph(f"• {m[lang]}", body_style))

    story.append(Spacer(1, 8))
    story.append(Paragraph("Sources & Disclaimer" if lang == "en" else "Sources aur Disclaimer", h2_style))
    story.append(Paragraph(f"Source: {prov['source']} ({prov['reporting_period']})", body_style))
    story.append(Paragraph(report["regulatory_disclaimer"][lang], body_style))

    doc.build(story)
    return buffer.getvalue()
