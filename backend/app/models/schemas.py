from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, EmailStr, Field

LanguageCode = Literal["en", "hi", "hindi", "gu"]
DataMode = Literal[
    "live_delayed",
    "end_of_day",
    "latest_reported",
    "reference_snapshot",
    "estimated",
]


class BilingualText(BaseModel):
    en: str
    hi: str


class DataProvenance(BaseModel):
    source: str
    provider: str
    data_mode: DataMode
    freshness_label: BilingualText
    retrieved_at: str
    reporting_period: str
    statement_type: Literal["Consolidated", "Standalone", "Mixed"] = "Consolidated"
    currency: str = "INR"
    unit: str = "Crores"
    is_live_quote: bool = False
    conflict_notes: List[str] = Field(default_factory=list)
    provider_match: Optional[Dict[str, Any]] = None


# --- Auth ---
class UserRegister(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=6, max_length=128)
    preferred_language: LanguageCode = "en"


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserUpdatePreferences(BaseModel):
    preferred_language: Optional[LanguageCode] = None
    preferred_theme: Optional[Literal["dark", "light"]] = None
    full_name: Optional[str] = None


class UserResponse(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    preferred_language: LanguageCode
    preferred_theme: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


# --- Stock Core ---
class StockSearchResult(BaseModel):
    symbol: str
    bse_code: str
    isin: str
    company_name: str
    short_name: str
    exchange: str
    market: str = "IN"
    sector: str
    industry: str
    logo_initials: str
    logo_color: str
    current_price: Optional[float] = None
    daily_change_pct: Optional[float] = None
    market_cap_cr: Optional[float] = None
    pe_ratio: Optional[float] = None
    fundamental_score: Optional[float] = None
    valuation_status: Optional[str] = None
    data_mode: DataMode = "reference_snapshot"
    last_updated: str


class AnnualPnLRow(BaseModel):
    period: str
    revenue: Optional[float] = None
    operating_expenses: Optional[float] = None
    operating_profit: Optional[float] = None
    ebitda: Optional[float] = None
    depreciation: Optional[float] = None
    ebit: Optional[float] = None
    interest: Optional[float] = None
    other_income: Optional[float] = None
    pbt: Optional[float] = None
    tax: Optional[float] = None
    net_profit: Optional[float] = None
    eps: Optional[float] = None
    opm_pct: Optional[float] = None
    npm_pct: Optional[float] = None
    sales_growth_yoy_pct: Optional[float] = None
    profit_growth_yoy_pct: Optional[float] = None
    is_corporate_action_adjusted: bool = True


class QuarterlyPnLRow(BaseModel):
    period: str
    revenue: Optional[float] = None
    operating_profit: Optional[float] = None
    opm_pct: Optional[float] = None
    interest: Optional[float] = None
    pbt: Optional[float] = None
    net_profit: Optional[float] = None
    eps: Optional[float] = None
    sales_growth_yoy_pct: Optional[float] = None
    profit_growth_yoy_pct: Optional[float] = None
    sales_growth_qoq_pct: Optional[float] = None
    profit_growth_qoq_pct: Optional[float] = None


class BalanceSheetRow(BaseModel):
    period: str
    share_capital: Optional[float] = None
    reserves: Optional[float] = None
    shareholders_equity: Optional[float] = None
    long_term_debt: Optional[float] = None
    short_term_debt: Optional[float] = None
    total_borrowings: Optional[float] = None
    total_liabilities: Optional[float] = None
    fixed_assets: Optional[float] = None
    current_assets: Optional[float] = None
    cash_and_equivalents: Optional[float] = None
    trade_receivables: Optional[float] = None
    inventory: Optional[float] = None
    current_liabilities: Optional[float] = None
    total_assets: Optional[float] = None
    working_capital: Optional[float] = None
    contingent_liabilities: Optional[float] = None
    shares_outstanding_cr: Optional[float] = None
    net_debt: Optional[float] = None
    book_value_per_share: Optional[float] = None


class CashFlowRow(BaseModel):
    period: str
    operating_cash_flow: Optional[float] = None
    investing_cash_flow: Optional[float] = None
    financing_cash_flow: Optional[float] = None
    capex: Optional[float] = None
    free_cash_flow: Optional[float] = None
    net_cash_flow: Optional[float] = None
    ocf_to_net_profit_pct: Optional[float] = None


class RatioMetric(BaseModel):
    key: str
    category: Literal["Profitability", "Valuation", "Liquidity", "Leverage", "Efficiency"]
    name: BilingualText
    current_value: Optional[float] = None
    unit: str = ""
    formula: str
    explanation: BilingualText
    why_it_matters: BilingualText
    historical_trend: List[Dict[str, Any]] = Field(default_factory=list)
    industry_benchmark: Optional[float] = None
    industry_benchmark_note: BilingualText
    status: Literal["favourable", "neutral", "concerning", "not_applicable"]
    source: str


class RedFlagItem(BaseModel):
    id: str
    risk_level: Literal["Low", "Medium", "High"]
    detected_issue: BilingualText
    supporting_data: str
    reporting_period: str
    why_it_matters: BilingualText
    source_document: str
    neutral_note: BilingualText


class ScoreCategory(BaseModel):
    key: str
    name: BilingualText
    score: float
    max_score: float
    explanation: BilingualText


class FundamentalScoreResult(BaseModel):
    overall_score: float
    max_score: float = 100.0
    sector_model: str
    data_coverage_pct: float
    confidence_level: Literal["High", "Medium", "Low"]
    categories: List[ScoreCategory]
    strengths: List[BilingualText]
    weaknesses: List[BilingualText]
    risk_factors: List[BilingualText]
    valuation_separation_note: BilingualText


class DCFInputs(BaseModel):
    revenue_growth_y1_5_pct: float = 12.0
    revenue_growth_y6_10_pct: float = 9.0
    target_ebit_margin_pct: float = 18.0
    tax_rate_pct: float = 25.2
    capex_pct_of_revenue: float = 4.5
    nwc_pct_of_incremental_rev: float = 8.0
    wacc_pct: float = 11.5
    terminal_growth_pct: float = 4.5
    projection_years: int = 10


class DCFResult(BaseModel):
    assumptions: DCFInputs
    projected_cash_flows: List[Dict[str, Any]]
    pv_of_fcf_cr: float
    terminal_value_cr: float
    pv_of_terminal_value_cr: float
    enterprise_value_cr: float
    less_net_debt_cr: float
    equity_value_cr: float
    shares_outstanding_cr: float
    intrinsic_value_per_share: float
    current_price: float
    margin_of_safety_pct: float
    bear_value: float
    base_value: float
    bull_value: float
    sensitivity_matrix: List[Dict[str, Any]]
    methodology_note: BilingualText
    applicable: bool = True
    applicability_warning: Optional[BilingualText] = None


# --- Portfolio & Watchlist ---
class PortfolioHoldingCreate(BaseModel):
    symbol: str
    exchange: str = "NSE"
    quantity: float = Field(gt=0)
    avg_buy_price: float = Field(gt=0)
    buy_date: Optional[str] = None
    notes: Optional[str] = None


class PortfolioHoldingUpdate(BaseModel):
    quantity: Optional[float] = Field(default=None, gt=0)
    avg_buy_price: Optional[float] = Field(default=None, gt=0)
    buy_date: Optional[str] = None
    notes: Optional[str] = None


class WatchlistItemCreate(BaseModel):
    symbol: str
    exchange: str = "NSE"
    target_price_below: Optional[float] = None
    target_pe_below: Optional[float] = None
    min_fundamental_score: Optional[float] = None
    max_debt_to_equity: Optional[float] = None
    alert_on_quarterly_results: bool = True
    notes: Optional[str] = None


class SavedScreenCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: Optional[str] = None
    filters: Dict[str, Any]


class AIChatRequest(BaseModel):
    symbol: str
    question: str = Field(min_length=2, max_length=1500)
    language: LanguageCode = "en"
    history: List[Dict[str, str]] = Field(default_factory=list)
