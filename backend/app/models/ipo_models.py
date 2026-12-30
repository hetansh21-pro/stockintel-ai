from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from app.core.database import Base


def utcnow():
    return datetime.now(timezone.utc)


class IPOMaster(Base):
    __tablename__ = "ipos"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(128), unique=True, index=True, nullable=False)
    company_name = Column(String(255), nullable=False, index=True)
    symbol = Column(String(32), nullable=True, index=True)
    logo_url = Column(String(512), nullable=True)
    description = Column(Text, nullable=True)
    industry = Column(String(128), nullable=True, index=True)
    sector = Column(String(128), nullable=True, index=True)
    ipo_type = Column(String(32), default="Mainboard", nullable=False, index=True)  # Mainboard | SME
    exchange = Column(String(32), default="NSE, BSE", nullable=False)
    status = Column(String(32), default="upcoming", nullable=False, index=True)  # upcoming | open | closed | allotment | listed
    registrar_name = Column(String(255), nullable=True)
    registrar_url = Column(String(512), nullable=True)
    risks_json = Column(Text, nullable=True)  # Categorized risks with doc references/page numbers
    source_url = Column(String(512), nullable=True)
    verification_status = Column(String(32), default="unverified", nullable=False)  # verified | unverified
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    dates = relationship("IPODate", back_populates="ipo", uselist=False, cascade="all, delete-orphan")
    price_band = relationship("IPOPriceBand", back_populates="ipo", uselist=False, cascade="all, delete-orphan")
    issue_details = relationship("IPOIssueDetails", back_populates="ipo", uselist=False, cascade="all, delete-orphan")
    documents = relationship("IPODocument", back_populates="ipo", cascade="all, delete-orphan")
    financials = relationship("IPOFinancial", back_populates="ipo", cascade="all, delete-orphan")
    valuation = relationship("IPOValuation", back_populates="ipo", uselist=False, cascade="all, delete-orphan")
    subscriptions = relationship("IPOSubscription", back_populates="ipo", cascade="all, delete-orphan")
    scores = relationship("IPOResearchScore", back_populates="ipo", cascade="all, delete-orphan")
    listing_result = relationship("IPOListingResult", back_populates="ipo", uselist=False, cascade="all, delete-orphan")
    allotment = relationship("IPOAllotment", back_populates="ipo", uselist=False, cascade="all, delete-orphan")


class IPODate(Base):
    __tablename__ = "ipo_dates"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    open_date = Column(String(32), nullable=True, index=True)
    close_date = Column(String(32), nullable=True, index=True)
    allotment_date = Column(String(32), nullable=True, index=True)
    refund_date = Column(String(32), nullable=True)
    credit_date = Column(String(32), nullable=True)
    listing_date = Column(String(32), nullable=True, index=True)
    financial_year = Column(String(16), nullable=True, index=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    ipo = relationship("IPOMaster", back_populates="dates")


class IPOPriceBand(Base):
    __tablename__ = "ipo_price_bands"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    price_low = Column(Float, nullable=True)
    price_high = Column(Float, nullable=True)
    final_issue_price = Column(Float, nullable=True)
    face_value = Column(Float, nullable=True)
    lot_size = Column(Integer, nullable=True)
    min_investment = Column(Float, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    ipo = relationship("IPOMaster", back_populates="price_band")


class IPOIssueDetails(Base):
    __tablename__ = "ipo_issue_details"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    issue_size_cr = Column(Float, nullable=True, index=True)
    fresh_issue_cr = Column(Float, nullable=True)
    ofs_cr = Column(Float, nullable=True)
    total_shares = Column(Float, nullable=True)
    qib_quota_pct = Column(Float, nullable=True)
    nii_quota_pct = Column(Float, nullable=True)
    retail_quota_pct = Column(Float, nullable=True)
    employee_discount = Column(Float, nullable=True)
    market_maker_shares = Column(Float, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    ipo = relationship("IPOMaster", back_populates="issue_details")


class IPODocument(Base):
    __tablename__ = "ipo_documents"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), nullable=False, index=True)
    doc_type = Column(String(64), nullable=False)  # DRHP | RHP | Prospectus | Exchange Announcement | Registrar | Allotment
    title = Column(String(255), nullable=False)
    url = Column(String(1024), nullable=False)
    published_date = Column(String(32), nullable=True)
    source = Column(String(128), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    ipo = relationship("IPOMaster", back_populates="documents")


class IPOFinancial(Base):
    __tablename__ = "ipo_financials"
    __table_args__ = (UniqueConstraint("ipo_id", "period_label", name="uq_ipo_financial_period"),)

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), nullable=False, index=True)
    period_label = Column(String(32), nullable=False)  # e.g. FY23 | FY24 | FY25 | Q1 FY26
    revenue_cr = Column(Float, nullable=True)
    revenue_growth_pct = Column(Float, nullable=True)
    ebitda_cr = Column(Float, nullable=True)
    ebitda_margin_pct = Column(Float, nullable=True)
    pat_cr = Column(Float, nullable=True)
    pat_growth_pct = Column(Float, nullable=True)
    eps = Column(Float, nullable=True)
    total_assets_cr = Column(Float, nullable=True)
    total_liabilities_cr = Column(Float, nullable=True)
    borrowings_cr = Column(Float, nullable=True)
    net_worth_cr = Column(Float, nullable=True)
    cfo_cr = Column(Float, nullable=True)
    source_ref = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    ipo = relationship("IPOMaster", back_populates="financials")


class IPOValuation(Base):
    __tablename__ = "ipo_valuations"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    pe_ratio = Column(Float, nullable=True)
    pb_ratio = Column(Float, nullable=True)
    ev_ebitda = Column(Float, nullable=True)
    market_cap_cr = Column(Float, nullable=True)
    sector_avg_pe = Column(Float, nullable=True)
    methodology = Column(Text, nullable=True)
    peers_json = Column(Text, nullable=True)  # Verified listed peer comparisons only
    missing_fields_json = Column(Text, nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    ipo = relationship("IPOMaster", back_populates="valuation")


class IPOSubscription(Base):
    __tablename__ = "ipo_subscriptions"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), nullable=False, index=True)
    recorded_at = Column(DateTime(timezone=True), default=utcnow, index=True)
    day_label = Column(String(32), nullable=True)  # Day 1 | Day 2 | Day 3
    retail_x = Column(Float, nullable=True)
    nii_x = Column(Float, nullable=True)
    qib_x = Column(Float, nullable=True)
    employee_x = Column(Float, nullable=True)
    shareholder_x = Column(Float, nullable=True)
    total_x = Column(Float, nullable=True)
    source = Column(String(128), nullable=True)
    source_url = Column(String(512), nullable=True)

    ipo = relationship("IPOMaster", back_populates="subscriptions")


class IPOModelVersion(Base):
    __tablename__ = "ipo_model_versions"

    id = Column(Integer, primary_key=True, index=True)
    version = Column(String(32), unique=True, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    weights_json = Column(Text, nullable=False)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class IPOResearchScore(Base):
    __tablename__ = "ipo_research_scores"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), nullable=False, index=True)
    model_version_id = Column(Integer, ForeignKey("ipo_model_versions.id", ondelete="SET NULL"), nullable=True)
    overall_score = Column(Float, nullable=True)  # 0-100 or None when insufficient data
    category_scores_json = Column(Text, nullable=False)
    positive_factors_json = Column(Text, nullable=False)
    negative_factors_json = Column(Text, nullable=False)
    data_completeness_pct = Column(Float, default=0.0, nullable=False)
    model_confidence = Column(String(32), default="Low", nullable=False)  # Low | Medium | High
    calculated_at = Column(DateTime(timezone=True), default=utcnow, index=True)

    ipo = relationship("IPOMaster", back_populates="scores")


class IPOModelPrediction(Base):
    __tablename__ = "ipo_model_predictions"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), nullable=False, index=True)
    model_version_id = Column(Integer, ForeignKey("ipo_model_versions.id", ondelete="SET NULL"), nullable=True)
    predicted_score = Column(Float, nullable=True)
    predicted_band = Column(String(32), nullable=True)  # Strong | Neutral | Cautious
    actual_listing_gain_pct = Column(Float, nullable=True)
    prediction_timestamp = Column(DateTime(timezone=True), default=utcnow)
    evaluated_at = Column(DateTime(timezone=True), nullable=True)


class IPOListingResult(Base):
    __tablename__ = "ipo_listing_results"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    issue_price = Column(Float, nullable=True)
    listing_price = Column(Float, nullable=True)
    listing_gain_pct = Column(Float, nullable=True)
    listing_date = Column(String(32), nullable=True, index=True)
    current_price = Column(Float, nullable=True)
    change_since_listing_pct = Column(Float, nullable=True)
    exchange_source = Column(String(128), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    ipo = relationship("IPOMaster", back_populates="listing_result")


class IPOAllotment(Base):
    __tablename__ = "ipo_allotments"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), unique=True, nullable=False, index=True)
    allotment_date = Column(String(32), nullable=True)
    registrar_name = Column(String(255), nullable=True)
    registrar_url = Column(String(512), nullable=True)
    announcement_status = Column(String(64), default="Awaited", nullable=False)  # Awaited | Announced | Completed
    exchange_info = Column(String(128), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    ipo = relationship("IPOMaster", back_populates="allotment")


class IPOWatchlist(Base):
    __tablename__ = "ipo_watchlists"
    __table_args__ = (UniqueConstraint("user_id", "ipo_id", name="uq_ipo_watchlist_user_ipo"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), nullable=False, index=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class IPOWatchlistNote(Base):
    __tablename__ = "ipo_watchlist_notes"
    __table_args__ = (UniqueConstraint("user_id", "ipo_id", name="uq_ipo_note_user_ipo"),)

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), nullable=False, index=True)
    note = Column(Text, default="", nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class DataSource(Base):
    __tablename__ = "ipo_data_sources"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(128), unique=True, nullable=False)
    source_type = Column(String(64), nullable=False)  # exchange | sebi | registrar | licensed_api | admin_csv
    base_url = Column(String(512), nullable=True)
    is_permitted = Column(Boolean, default=True, nullable=False)
    last_checked_at = Column(DateTime(timezone=True), nullable=True)


class DataIngestionLog(Base):
    __tablename__ = "ipo_data_ingestion_logs"

    id = Column(Integer, primary_key=True, index=True)
    source_name = Column(String(128), nullable=False)
    operation = Column(String(64), nullable=False)  # upsert | csv_import | score_calc
    status = Column(String(32), nullable=False)  # success | partial | error
    records_processed = Column(Integer, default=0, nullable=False)
    message = Column(Text, nullable=True)
    retrieved_at = Column(DateTime(timezone=True), default=utcnow, index=True)


class DataAuditLog(Base):
    __tablename__ = "ipo_data_audit_logs"

    id = Column(Integer, primary_key=True, index=True)
    actor_user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    entity_type = Column(String(64), nullable=False)
    entity_id = Column(String(64), nullable=True)
    action = Column(String(64), nullable=False)
    details_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow, index=True)


class ComplianceApproval(Base):
    __tablename__ = "ipo_compliance_approvals"

    id = Column(Integer, primary_key=True, index=True)
    module_name = Column(String(64), nullable=False, index=True)  # e.g. gmp_validation
    approval_ref = Column(String(128), unique=True, nullable=False)
    is_active = Column(Boolean, default=False, nullable=False)
    approved_by = Column(String(255), nullable=True)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)


class GMPResearchObservation(Base):
    __tablename__ = "ipo_gmp_research_observations"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), nullable=False, index=True)
    compliance_approval_ref = Column(String(128), nullable=False)
    model_estimate_rs = Column(Float, nullable=True)
    benchmark_observation_rs = Column(Float, nullable=True)
    observation_source = Column(String(255), nullable=True)
    source_ref = Column(String(512), nullable=True)
    observation_timestamp = Column(DateTime(timezone=True), nullable=True)
    retrieval_timestamp = Column(DateTime(timezone=True), default=utcnow)
    data_quality = Column(String(32), default="unverified", nullable=False)
    verification_status = Column(String(32), default="unverified", nullable=False)
    is_unofficial_disclaimer = Column(Boolean, default=True, nullable=False)


class IPOGmpEntry(Base):
    """Immutable date-wise historical GMP quotations (manual or sourced). Never overwrites prior records."""
    __tablename__ = "ipo_gmp_entries"

    id = Column(Integer, primary_key=True, index=True)
    ipo_id = Column(Integer, ForeignKey("ipos.id", ondelete="CASCADE"), nullable=False, index=True)
    gmp_date = Column(String(16), nullable=False, index=True)  # YYYY-MM-DD
    issue_price = Column(Float, nullable=False)
    reported_gmp = Column(Float, nullable=False)  # Can be positive, zero, or negative
    source_name = Column(String(128), nullable=False, default="Manual Entry")
    source_ref = Column(String(512), nullable=True)
    source_published_at = Column(DateTime(timezone=True), nullable=True)
    collected_at = Column(DateTime(timezone=True), default=utcnow, nullable=False, index=True)
    entry_type = Column(String(32), nullable=False, default="manual")  # "manual" | "sourced"
    notes = Column(Text, nullable=True)
    created_by = Column(String(255), nullable=True)


class IPOProfileSnapshot(Base):
    """Persistent DB store for full structured IPOJi profile JSON (cached in Redis in front)."""
    __tablename__ = "ipo_profile_snapshots"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(128), unique=True, nullable=False, index=True)
    profile_json = Column(Text, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


Index("ix_ipo_status_type", IPOMaster.status, IPOMaster.ipo_type)
Index("ix_ipo_sub_ipo_time", IPOSubscription.ipo_id, IPOSubscription.recorded_at)
Index("ix_ipo_gmp_ipo_date", IPOGmpEntry.ipo_id, IPOGmpEntry.gmp_date, IPOGmpEntry.collected_at)
