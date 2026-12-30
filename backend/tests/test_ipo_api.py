from fastapi.testclient import TestClient

from app.engines.ipo_scoring import calculate_ipo_research_score
from app.main import app


def test_ipo_scoring_engine_handles_missing_and_complete_data():
    empty_score = calculate_ipo_research_score(
        financials=[],
        valuation=None,
        latest_subscription=None,
        risks=[],
    )
    assert empty_score["overall_score"] is None
    assert empty_score["data_completeness_pct"] == 0.0
    assert empty_score["model_confidence"] == "Low"

    full_score = calculate_ipo_research_score(
        financials=[
            {
                "revenue_growth_pct": 24.0,
                "pat_growth_pct": 30.0,
                "ebitda_margin_pct": 21.0,
                "borrowings_cr": 50.0,
                "net_worth_cr": 200.0,
                "cfo_cr": 60.0,
                "pat_cr": 55.0,
            }
        ],
        valuation={"pe_ratio": 18.0, "sector_avg_pe": 25.0},
        latest_subscription={"total_x": 15.0, "qib_x": 20.0},
        risks=[{"severity": "medium", "title": "Customer concentration"}],
        sector_condition_score=72.0,
    )
    assert full_score["overall_score"] is not None
    assert 60.0 <= full_score["overall_score"] <= 100.0
    assert full_score["data_completeness_pct"] == 100.0
    assert full_score["model_confidence"] == "High"


def test_ipo_public_endpoints_and_security_gates():
    with TestClient(app) as client:
        ov = client.get("/api/ipo/overview")
        assert ov.status_code == 200
        assert "summary" in ov.json()
        assert "gmp_module_approved" in ov.json()

        lst = client.get("/api/ipo/list?status=upcoming")
        assert lst.status_code == 200
        assert "items" in lst.json()

        allot = client.get("/api/ipo/allotments")
        assert allot.status_code == 200
        assert "PAN" in allot.json()["privacy_notice"]

        listed = client.get("/api/ipo/listed")
        assert listed.status_code == 200
        assert "comparison" in listed.json()

        hist = client.get("/api/ipo/analytics/historical")
        assert hist.status_code == 200
        assert "backtest_summary" in hist.json()

        # GMP validation must stay strictly blocked (403) without active compliance approval
        gmp = client.get("/api/ipo/any-slug/gmp-validation")
        assert gmp.status_code == 403

        # Watchlist requires authentication
        wl = client.get("/api/ipo/watchlist")
        assert wl.status_code == 401


def test_gmp_cache_prefix_invalidation():
    from app.api.ipo import _invalidate_gmp_cache
    from app.core.cache import cache

    cache.set("ipo_gmp_dashboard_v1", {"ok": True}, ttl_seconds=60)
    cache.set("ipo_gmp_hist_v1:test-ipo:all", {"ok": True}, ttl_seconds=60)

    _invalidate_gmp_cache("test-ipo")

    assert cache.get("ipo_gmp_dashboard_v1") is None
    assert cache.get("ipo_gmp_hist_v1:test-ipo:all") is None
