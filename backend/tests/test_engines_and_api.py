import io
import os
import sys

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.engines.fundamentals import calc_cagr
from app.main import app
from app.models.schemas import DCFInputs
from app.services.stock_service import get_full_stock_analysis


def test_cagr_math():
    # 100 -> 161.051 over 5 years is 10.0%
    assert calc_cagr(100.0, 161.051, 5) == 10.0
    assert calc_cagr(-10.0, 50.0, 3) is None
    assert calc_cagr(100.0, 121.0, 2) == 10.0


def test_tcs_vs_idea_differentiation():
    tcs = get_full_stock_analysis("TCS", try_live=False)
    idea = get_full_stock_analysis("IDEA", try_live=False)
    assert tcs is not None and idea is not None

    # Fundamental quality separation
    assert tcs["score"]["quality_only_score"] > 75.0
    assert idea["score"]["quality_only_score"] < 45.0
    assert idea["ai_report"]["investment_stance"] == "AVOID / HIGH RISK"
    assert len(idea["red_flags"]) >= 4
    assert tcs["company"]["provenance"]["data_mode"] == "reference_snapshot"


def test_banking_sector_specific_ratios():
    hdfc = get_full_stock_analysis("HDFCBANK", try_live=False)
    assert hdfc is not None
    ratios_by_key = {r["key"]: r for r in hdfc["ratios"]["ratios"]}
    assert ratios_by_key["current_ratio"]["status"] == "not_applicable"
    assert ratios_by_key["ev_ebitda"]["status"] == "not_applicable"
    assert ratios_by_key["inventory_turnover"]["status"] == "not_applicable"
    assert hdfc["ratios"]["bank_metrics"]["nim_pct"] > 3.0


def test_custom_dcf_recalculation():
    base = get_full_stock_analysis("INFY", try_live=False)
    assert base is not None
    low_wacc = get_full_stock_analysis(
        "INFY",
        try_live=False,
        custom_dcf=DCFInputs(
            revenue_growth_y1_5_pct=14.0,
            revenue_growth_y6_10_pct=10.0,
            target_ebit_margin_pct=22.0,
            tax_rate_pct=25.0,
            capex_pct_of_revenue=2.0,
            nwc_pct_of_incremental_rev=5.0,
            wacc_pct=10.0,
            terminal_growth_pct=5.0,
        ),
    )
    high_wacc = get_full_stock_analysis(
        "INFY",
        try_live=False,
        custom_dcf=DCFInputs(
            revenue_growth_y1_5_pct=6.0,
            revenue_growth_y6_10_pct=5.0,
            target_ebit_margin_pct=18.0,
            tax_rate_pct=25.0,
            capex_pct_of_revenue=3.0,
            nwc_pct_of_incremental_rev=8.0,
            wacc_pct=14.0,
            terminal_growth_pct=3.5,
        ),
    )
    assert low_wacc["valuation"]["dcf"]["intrinsic_value_per_share"] > high_wacc["valuation"]["dcf"]["intrinsic_value_per_share"]


def test_api_endpoints_end_to_end():
    with TestClient(app) as client:
        # Health
        r = client.get("/api/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

        # Dashboard
        dash = client.get("/api/dashboard/overview?try_live=false")
        assert dash.status_code == 200
        assert len(dash.json()["indices"]) == 6

        # Search by ISIN, BSE code, and Name
        s_isin = client.get("/api/stocks/search?q=INE467B01029")
        assert s_isin.status_code == 200
        assert s_isin.json()["results"][0]["symbol"] == "TCS"

        s_bse = client.get("/api/stocks/search?q=500875")
        assert s_bse.status_code == 200
        assert s_bse.json()["results"][0]["symbol"] == "ITC"

        # Compare
        cmp_res = client.get("/api/compare?symbols=TCS,INFY,HCLTECH")
        assert cmp_res.status_code == 200
        assert len(cmp_res.json()["rows"]) == 3

        # Screener
        scr = client.post("/api/screener/filter?try_live=false", json={"min_roce": 20, "max_de": 0.3})
        assert scr.status_code == 200
        syms = {x["symbol"] for x in scr.json()["results"]}
        assert "TCS" in syms and "IDEA" not in syms

        # AI Chat (English & Hinglish)
        chat_hi = client.post("/api/ai/chat", json={"symbol": "TCS", "question": "Explain this company like I am a beginner", "language": "hi"})
        assert chat_hi.status_code == 200
        assert "TCS" in chat_hi.json()["answer"]

        # PDF Export (English & Hinglish)
        pdf_en = client.get("/api/reports/ITC/pdf?lang=en")
        assert pdf_en.status_code == 200
        assert pdf_en.content.startswith(b"%PDF")

        pdf_hi = client.get("/api/reports/ITC/pdf?lang=hi")
        assert pdf_hi.status_code == 200
        assert pdf_hi.content.startswith(b"%PDF")

        # Upload that generated PDF to PDF Intelligence endpoint
        up = client.post(
            "/api/documents/upload",
            data={"symbol": "ITC", "doc_type": "Research Report"},
            files={"file": ("ITC_Report.pdf", io.BytesIO(pdf_en.content), "application/pdf")},
        )
        assert up.status_code == 200
        assert up.json()["page_count"] >= 1

        # Auth & Private Portfolio
        login = client.post("/api/auth/login", json={"email": "demo@aistockintelligence.in", "password": "DemoPass@123"})
        assert login.status_code == 200
        token = login.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}

        pf = client.get("/api/portfolio", headers=headers)
        assert pf.status_code == 200
        assert pf.json()["summary"]["holdings_count"] >= 4

        wl = client.get("/api/watchlist", headers=headers)
        assert wl.status_code == 200
        assert len(wl.json()["items"]) >= 4
