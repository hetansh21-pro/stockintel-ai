import os
import sys

from fastapi.testclient import TestClient

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app


def test_charts_persistence_and_auth_isolation():
    with TestClient(app) as client:
        # Unauthenticated requests to private chart endpoints must return 401
        unauth = client.get("/api/charts/drawings?symbol=TCS&timeframe=1d")
        assert unauth.status_code == 401

        login = client.post("/api/auth/login", json={"email": "demo@aistockintelligence.in", "password": "DemoPass@123"})
        assert login.status_code == 200
        headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

        # Save drawings with XSS-like annotation -> should sanitize HTML tags safely
        save_res = client.put(
            "/api/charts/drawings",
            headers=headers,
            json={
                "symbol": "TCS",
                "timeframe": "15m",
                "drawings": [
                    {
                        "id": "d-1",
                        "tool": "trendline",
                        "p1": {"logical": 10.0, "price": 3800.5},
                        "p2": {"logical": 25.0, "price": 3920.0},
                        "color": "#2962ff",
                        "lineWidth": 2,
                        "lineStyle": "solid",
                        "locked": False,
                        "visible": True,
                    },
                    {
                        "id": "d-2",
                        "tool": "text",
                        "p1": {"logical": 20.0, "price": 3900.0},
                        "color": "#f59e0b",
                        "text": "<script>alert(1)</script>Support Zone",
                    },
                ],
            },
        )
        assert save_res.status_code == 200
        assert save_res.json()["count"] == 2

        load_res = client.get("/api/charts/drawings?symbol=TCS&timeframe=15m", headers=headers)
        assert load_res.status_code == 200
        items = load_res.json()["drawings"]
        assert len(items) == 2
        assert items[0]["tool"] == "trendline"
        assert items[1]["text"] == "alert(1)Support Zone"
        assert "<script>" not in items[1]["text"]

        # Alert Rule CRUD
        alert_res = client.post(
            "/api/charts/alerts",
            headers=headers,
            json={"symbol": "TCS", "timeframe": "15m", "condition": "cross_above", "trigger_value": 4000.0, "notes": "Breakout"},
        )
        assert alert_res.status_code == 200
        aid = alert_res.json()["id"]
        assert client.delete(f"/api/charts/alerts/{aid}", headers=headers).status_code == 200

        # Journal CRUD + PnL math
        j_res = client.post(
            "/api/charts/journal",
            headers=headers,
            json={"symbol": "VEDL", "timeframe": "1d", "side": "LONG", "qty": 10, "entry_price": 450.0, "exit_price": 475.0, "strategy": "Breakout"},
        )
        assert j_res.status_code == 200
        assert j_res.json()["pnl"] == 250.0
        jid = j_res.json()["id"]
        assert client.delete(f"/api/charts/journal/{jid}", headers=headers).status_code == 200

        # Template CRUD
        t_res = client.post(
            "/api/charts/templates",
            headers=headers,
            json={"name": "Scalping Setup", "config": {"ema9": True, "vwap": True, "rsi": True}},
        )
        assert t_res.status_code == 200
        tid = t_res.json()["id"]
        assert client.delete(f"/api/charts/templates/{tid}", headers=headers).status_code == 200
