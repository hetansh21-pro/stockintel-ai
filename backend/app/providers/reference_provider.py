import copy
from typing import Any, Dict, List, Optional

from app.data.reference_india_stocks import (
    REFERENCE_INDICES,
    REFERENCE_SNAPSHOT_TIMESTAMP,
    REFERENCE_STOCKS,
)
from app.providers.base import MarketDataProvider


class ReferenceSnapshotProvider(MarketDataProvider):
    """
    Transparent, offline-safe fallback provider serving curated Indian equity
    reference snapshots. Always marks data_mode='reference_snapshot'.
    """

    name = "reference_snapshot"

    def supports_market(self, market: str) -> bool:
        return market == "IN"

    def get_quote(self, symbol: str, exchange: str = "NSE") -> Optional[Dict[str, Any]]:
        stock = REFERENCE_STOCKS.get(symbol.upper())
        if not stock:
            return None
        return {
            "price": stock["current_price"],
            "prev_close": stock["prev_close"],
            "change": round(stock["current_price"] - stock["prev_close"], 2),
            "change_pct": stock["daily_change_pct"],
            "week_52_high": stock["week_52_high"],
            "week_52_low": stock["week_52_low"],
            "data_mode": "reference_snapshot",
            "source": "Curated NSE/BSE Reference Snapshot (Annual Reports FY25)",
            "retrieved_at": REFERENCE_SNAPSHOT_TIMESTAMP,
        }

    def get_index_quotes(self) -> List[Dict[str, Any]]:
        return copy.deepcopy(REFERENCE_INDICES)

    def get_full_company_record(self, symbol: str) -> Optional[Dict[str, Any]]:
        rec = REFERENCE_STOCKS.get(symbol.upper())
        return copy.deepcopy(rec) if rec else None

    def list_all_symbols(self) -> List[str]:
        return list(REFERENCE_STOCKS.keys())

    def search(self, query: str = "", sector: str = "", industry: str = "") -> List[Dict[str, Any]]:
        q = query.strip().lower()
        sec = sector.strip().lower()
        ind = industry.strip().lower()
        matches: List[Dict[str, Any]] = []
        for sym, s in REFERENCE_STOCKS.items():
            if sec and sec not in s["sector"].lower():
                continue
            if ind and ind not in s["industry"].lower():
                continue
            if q:
                haystack = " ".join(
                    [
                        s["symbol"],
                        s["bse_code"],
                        s["isin"],
                        s["company_name"],
                        s["short_name"],
                        s["sector"],
                        s["industry"],
                    ]
                ).lower()
                if q not in haystack:
                    continue
            matches.append(copy.deepcopy(s))
        return matches
