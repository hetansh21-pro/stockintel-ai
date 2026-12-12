from typing import List, Optional, Tuple


# Ordered from specific industry matches to broader sector matches.
# Each entry contains top liquid NSE/BSE sector benchmarks / leaders.
INDUSTRY_PEER_BUCKETS: List[Tuple[str, Tuple[str, ...], List[str]]] = [
    (
        "rental_business_services",
        ("rental", "leasing", "staffing", "employment", "security", "outsourcing", "facility"),
        ["QUESS", "SIS", "TEAMLEASE", "LT", "SIEMENS"],
    ),
    (
        "aerospace_defense",
        ("aerospace", "defense", "defence", "shipbuilding"),
        ["HAL", "BEL", "MAZDOCK", "COCHINSHIP", "BDL"],
    ),
    (
        "banking",
        ("bank", "banking"),
        ["HDFCBANK", "ICICIBANK", "SBIN", "KOTAKBANK", "AXISBANK"],
    ),
    (
        "financial_services",
        ("credit", "financial", "nbfc", "insurance", "asset management", "capital markets", "broking", "exchange"),
        ["BAJFINANCE", "BAJAJFINSV", "JIOFIN", "CHOLAFIN", "SHRIRAMFIN"],
    ),
    (
        "it_services",
        ("software", "it services", "information technology", "consulting", "technology", "semiconductor"),
        ["TCS", "INFY", "HCLTECH", "WIPRO", "TECHM"],
    ),
    (
        "pharma_healthcare",
        ("pharma", "drug", "biotech", "healthcare", "hospital", "medical", "diagnostics"),
        ["SUNPHARMA", "CIPLA", "DRREDDY", "DIVISLAB", "APOLLOHOSP"],
    ),
    (
        "fmcg",
        ("fmcg", "consumer staples", "consumer defensive", "packaged foods", "beverages", "household", "personal", "tobacco"),
        ["HINDUNILVR", "ITC", "NESTLEIND", "TATACONSUM", "BRITANNIA"],
    ),
    (
        "auto",
        ("auto", "vehicle", "motor", "two wheeler", "tyre", "automotive"),
        ["MARUTI", "TATAMOTORS", "M&M", "BAJAJ-AUTO", "EICHERMOT"],
    ),
    (
        "metals_mining",
        ("metal", "mining", "steel", "aluminium", "aluminum", "copper", "zinc", "coal", "mineral", "basic materials"),
        ["TATASTEEL", "JSWSTEEL", "HINDALCO", "VEDL", "COALINDIA"],
    ),
    (
        "oil_gas_energy",
        ("oil", "gas", "refining", "petroleum", "energy", "conglomerate"),
        ["RELIANCE", "ONGC", "BPCL", "IOC", "GAIL"],
    ),
    (
        "power_utilities",
        ("power", "utilities", "electric", "renewable", "solar"),
        ["NTPC", "POWERGRID", "TATAPOWER", "NHPC"],
    ),
    (
        "telecom",
        ("telecom", "wireless", "communication services"),
        ["BHARTIARTL", "INDUSTOWER", "TATACOMM", "IDEA"],
    ),
    (
        "retail_ecommerce",
        ("retail", "apparel", "department", "internet retail", "e-commerce", "luxury", "jewellery", "footwear", "restaurant", "consumer discretionary", "consumer cyclical"),
        ["TRENT", "DMART", "TITAN", "ETERNAL", "NYKAA"],
    ),
    (
        "consumer_durables",
        ("furnishings", "appliance", "consumer electronics", "home improvement", "durables"),
        ["HAVELLS", "VOLTAS", "DIXON", "CROMPTON", "BLUESTARCO"],
    ),
    (
        "cement_building",
        ("cement", "building materials", "construction materials"),
        ["ULTRACEMCO", "AMBUJACEM", "SHREECEM", "GRASIM"],
    ),
    (
        "chemicals_paints",
        ("chemical", "paint", "specialty", "fertilizer", "agrochemical"),
        ["ASIANPAINT", "PIDILITIND", "SRF", "DEEPAKNTR"],
    ),
    (
        "real_estate_hospitality",
        ("real estate", "reit", "hotel", "lodging", "resort", "hospitality"),
        ["DLF", "INDHOTEL", "GODREJPROP", "OBEROIRLTY"],
    ),
    (
        "logistics_aviation",
        ("airline", "aviation", "marine", "port", "freight", "logistics", "railroad"),
        ["INDIGO", "ADANIPORTS", "CONCOR", "DELHIVERY"],
    ),
    (
        "industrials_engineering",
        ("engineering", "construction", "machinery", "electrical equipment", "capital goods", "industrials", "industrial"),
        ["LT", "SIEMENS", "ABB", "CGPOWER", "HAVELLS"],
    ),
]


def broad_sector_group(sector: str, industry: str) -> str:
    ind_l = (industry or "").lower()
    sec_l = (sector or "").lower()

    # Check industry first for precision
    for group_id, keywords, _ in INDUSTRY_PEER_BUCKETS:
        if any(kw in ind_l for kw in keywords):
            return group_id
    # Then check sector
    for group_id, keywords, _ in INDUSTRY_PEER_BUCKETS:
        if any(kw in sec_l for kw in keywords):
            return group_id
    return "general"


def resolve_sector_peers(
    symbol: str,
    sector: str,
    industry: str,
    curated_symbols: Optional[List[str]] = None,
    try_live: bool = True,
    limit: int = 4,
) -> List[str]:
    """
    Resolve top peers belonging strictly to the same sector/industry as `symbol`.
    Never falls back to unrelated cross-sector giants.
    """
    sym = symbol.strip().upper()
    group_id = broad_sector_group(sector, industry)

    peers: List[str] = []
    for gid, _, bucket_peers in INDUSTRY_PEER_BUCKETS:
        if gid == group_id:
            peers = [p for p in bucket_peers if p != sym]
            break

    # If group falls under a specific sub-industrial (like rental_business_services),
    # pad with broader Industrials engineering leaders only if needed, staying within Industrials.
    if not peers and group_id != "general":
        for gid, _, bucket_peers in INDUSTRY_PEER_BUCKETS:
            if gid == "industrials_engineering" and "industrial" in (sector or "").lower():
                peers = [p for p in bucket_peers if p != sym]
                break

    if not try_live and curated_symbols is not None:
        curated_set = {s.upper() for s in curated_symbols}
        peers = [p for p in peers if p in curated_set]

    return peers[:limit]
