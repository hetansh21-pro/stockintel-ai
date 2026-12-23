from datetime import datetime, timezone
from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import relationship

from app.core.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(255), nullable=False)
    password_hash = Column(String(512), nullable=False)
    role = Column(String(32), default="user", nullable=False)  # user | analyst | admin
    preferred_language = Column(String(8), default="en", nullable=False)  # en | hi
    preferred_theme = Column(String(16), default="dark", nullable=False)  # dark | light
    created_at = Column(DateTime(timezone=True), default=utcnow)

    portfolio_holdings = relationship("PortfolioHolding", back_populates="user", cascade="all, delete-orphan")
    watchlist_items = relationship("WatchlistItem", back_populates="user", cascade="all, delete-orphan")
    saved_screens = relationship("SavedScreen", back_populates="user", cascade="all, delete-orphan")
    research_history = relationship("ResearchHistory", back_populates="user", cascade="all, delete-orphan")
    uploaded_documents = relationship("UploadedDocument", back_populates="user", cascade="all, delete-orphan")
    alerts = relationship("AlertEvent", back_populates="user", cascade="all, delete-orphan")
    chart_workspaces = relationship("ChartWorkspace", back_populates="user", cascade="all, delete-orphan")
    chart_drawings = relationship("ChartDrawingRecord", back_populates="user", cascade="all, delete-orphan")
    indicator_templates = relationship("IndicatorTemplate", back_populates="user", cascade="all, delete-orphan")
    price_alert_rules = relationship("PriceAlertRule", back_populates="user", cascade="all, delete-orphan")
    journal_entries = relationship("TradingJournalEntry", back_populates="user", cascade="all, delete-orphan")


class PortfolioHolding(Base):
    __tablename__ = "portfolio_holdings"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    exchange = Column(String(16), default="NSE", nullable=False)
    company_name = Column(String(255), nullable=False)
    quantity = Column(Float, nullable=False)
    avg_buy_price = Column(Float, nullable=False)
    buy_date = Column(String(32), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="portfolio_holdings")


class WatchlistItem(Base):
    __tablename__ = "watchlist_items"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    exchange = Column(String(16), default="NSE", nullable=False)
    target_price_below = Column(Float, nullable=True)
    target_pe_below = Column(Float, nullable=True)
    min_fundamental_score = Column(Float, nullable=True)
    max_debt_to_equity = Column(Float, nullable=True)
    alert_on_quarterly_results = Column(Boolean, default=True, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="watchlist_items")


class SavedScreen(Base):
    __tablename__ = "saved_screens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(128), nullable=False)
    description = Column(String(255), nullable=True)
    filters_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="saved_screens")


class ResearchHistory(Base):
    __tablename__ = "research_history"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    language = Column(String(8), default="en", nullable=False)
    overall_score = Column(Float, nullable=False)
    research_label = Column(String(64), nullable=False)
    investment_stance = Column(String(64), nullable=False)
    intrinsic_value_base = Column(Float, nullable=True)
    current_price = Column(Float, nullable=True)
    data_timestamp = Column(String(64), nullable=False)
    report_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="research_history")


class UploadedDocument(Base):
    __tablename__ = "uploaded_documents"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True)
    symbol = Column(String(32), nullable=True, index=True)
    doc_type = Column(String(64), default="Annual Report", nullable=False)
    filename = Column(String(255), nullable=False)
    page_count = Column(Integer, default=0, nullable=False)
    extracted_summary_json = Column(Text, nullable=False)
    raw_pages_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="uploaded_documents")


class AlertEvent(Base):
    __tablename__ = "alert_events"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    alert_type = Column(String(64), nullable=False)
    severity = Column(String(16), default="Medium", nullable=False)
    title_en = Column(String(255), nullable=False)
    title_hi = Column(String(255), nullable=False)
    detail_en = Column(Text, nullable=False)
    detail_hi = Column(Text, nullable=False)
    is_read = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="alerts")


class ChartWorkspace(Base):
    __tablename__ = "chart_workspaces"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(128), nullable=False)
    layout = Column(String(32), default="single", nullable=False)
    config_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="chart_workspaces")


class ChartDrawingRecord(Base):
    __tablename__ = "chart_drawings"

    id = Column(Integer, primary_key=True, index=True)
    client_id = Column(String(64), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    workspace_id = Column(Integer, ForeignKey("chart_workspaces.id", ondelete="SET NULL"), nullable=True)
    symbol = Column(String(32), nullable=False, index=True)
    timeframe = Column(String(16), nullable=False, index=True)
    drawing_type = Column(String(32), nullable=False)
    anchor_points_json = Column(Text, nullable=False)
    style_json = Column(Text, nullable=False)
    is_locked = Column(Boolean, default=False, nullable=False)
    is_visible = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    user = relationship("User", back_populates="chart_drawings")


class IndicatorTemplate(Base):
    __tablename__ = "indicator_templates"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(128), nullable=False)
    config_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="indicator_templates")


class PriceAlertRule(Base):
    __tablename__ = "price_alert_rules"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    timeframe = Column(String(16), default="1d", nullable=False)
    condition = Column(String(32), nullable=False)  # cross_above | cross_below | rsi_above | rsi_below | pct_move
    trigger_value = Column(Float, nullable=False)
    notes = Column(String(255), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    triggered_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="price_alert_rules")


class TradingJournalEntry(Base):
    __tablename__ = "trading_journal_entries"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    timeframe = Column(String(16), default="1d", nullable=False)
    side = Column(String(8), nullable=False)  # LONG | SHORT
    qty = Column(Float, nullable=False)
    entry_price = Column(Float, nullable=False)
    exit_price = Column(Float, nullable=True)
    stop_loss = Column(Float, nullable=True)
    target_price = Column(Float, nullable=True)
    pnl = Column(Float, nullable=True)
    strategy = Column(String(64), nullable=True)
    reason = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    status = Column(String(16), default="OPEN", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    user = relationship("User", back_populates="journal_entries")
