from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional


class MarketDataProvider(ABC):
    """Modular financial data provider contract supporting primary + fallback chains."""

    name: str = "base"

    @abstractmethod
    def supports_market(self, market: str) -> bool:
        pass

    @abstractmethod
    def get_quote(self, symbol: str, exchange: str = "NSE") -> Optional[Dict[str, Any]]:
        pass

    @abstractmethod
    def get_index_quotes(self) -> List[Dict[str, Any]]:
        pass


def build_provenance(
    *,
    source: str,
    provider: str,
    data_mode: str,
    retrieved_at: str,
    reporting_period: str,
    statement_type: str = "Consolidated",
    currency: str = "INR",
    unit: str = "Crores",
    is_live_quote: bool = False,
    conflict_notes: Optional[List[str]] = None,
    provider_match: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    freshness_map = {
        "live_delayed": {
            "en": "Delayed Market Quote (~15 min via Yahoo Finance)",
            "hi": "Delayed Market Quote (~15 min Yahoo Finance se)",
        },
        "end_of_day": {
            "en": "End-of-Day Market Data",
            "hi": "End-of-Day (Din ke ant ka) Market Data",
        },
        "latest_reported": {
            "en": "Latest Reported Financial Filings",
            "hi": "Latest Reported Financial Filings",
        },
        "reference_snapshot": {
            "en": "Reference Snapshot (Demo / Offline Baseline — Not Live Price)",
            "hi": "Reference Snapshot (Demo / Offline Baseline — Live Price Nahi Hai)",
        },
        "estimated": {
            "en": "Analyst / Model Estimate",
            "hi": "Analyst / Model Estimate (Anumaanit)",
        },
    }
    return {
        "source": source,
        "provider": provider,
        "data_mode": data_mode,
        "freshness_label": freshness_map.get(data_mode, freshness_map["reference_snapshot"]),
        "retrieved_at": retrieved_at,
        "reporting_period": reporting_period,
        "statement_type": statement_type,
        "currency": currency,
        "unit": unit,
        "is_live_quote": is_live_quote,
        "conflict_notes": conflict_notes or [],
        "provider_match": provider_match,
    }


def now_iso() -> str:
    return datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds")
