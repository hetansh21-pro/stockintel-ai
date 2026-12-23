export interface IPOSummary {
  id: number;
  slug: string;
  company_name: string;
  symbol: string | null;
  logo_url: string | null;
  industry: string | null;
  sector: string | null;
  ipo_type: string;
  exchange: string;
  status: string;
  registrar_name: string | null;
  registrar_url: string | null;
  verification_status: string;
  source_url: string | null;
  updated_at: string | null;
  note?: string;
  dates: {
    open_date: string | null;
    close_date: string | null;
    allotment_date: string | null;
    refund_date: string | null;
    listing_date: string | null;
    financial_year: string | null;
  };
  price_band: {
    low: number | null;
    high: number | null;
    final_issue_price: number | null;
    lot_size: number | null;
    min_investment: number | null;
  };
  issue_details: {
    issue_size_cr: number | null;
    fresh_issue_cr: number | null;
    ofs_cr: number | null;
  };
  latest_subscription: {
    retail_x: number | null;
    nii_x: number | null;
    qib_x: number | null;
    employee_x: number | null;
    shareholder_x: number | null;
    total_x: number | null;
    recorded_at: string | null;
    source: string | null;
  } | null;
  latest_score: {
    overall_score: number | null;
    data_completeness_pct: number;
    model_confidence: string;
    calculated_at: string | null;
  } | null;
  allotment: {
    allotment_date: string | null;
    registrar_name: string | null;
    registrar_url: string | null;
    announcement_status: string;
    exchange_info: string | null;
  };
  listing_result: {
    issue_price: number | null;
    listing_price: number | null;
    listing_gain_pct: number | null;
    listing_date: string | null;
    current_price: number | null;
    change_since_listing_pct: number | null;
    exchange_source: string | null;
  } | null;
}

export interface IPOOverviewPayload {
  summary: {
    total_upcoming: number;
    currently_open: number;
    recently_closed: number;
    upcoming_listings: number;
    mainboard_count: number;
    sme_count: number;
    total_records: number;
  };
  opening_this_week: IPOSummary[];
  closing_this_week: IPOSummary[];
  awaiting_allotment: IPOSummary[];
  listing_soon: IPOSummary[];
  recently_listed: IPOSummary[];
  monthly_activity: { month: string; total: number; mainboard: number; sme: number; issue_size_cr: number }[];
  latest_updates: {
    id: number;
    source_name: string;
    operation: string;
    status: string;
    records_processed: number;
    message: string | null;
    retrieved_at: string | null;
  }[];
  gmp_module_approved: boolean;
  data_notice: string;
}

export interface IPODetailPayload extends IPOSummary {
  description: string | null;
  documents: {
    id: number;
    doc_type: string;
    title: string;
    url: string;
    published_date: string | null;
    source: string | null;
  }[];
  financials: {
    period_label: string;
    revenue_cr: number | null;
    revenue_growth_pct: number | null;
    ebitda_cr: number | null;
    ebitda_margin_pct: number | null;
    pat_cr: number | null;
    pat_growth_pct: number | null;
    eps: number | null;
    total_assets_cr: number | null;
    total_liabilities_cr: number | null;
    borrowings_cr: number | null;
    net_worth_cr: number | null;
    cfo_cr: number | null;
    source_ref: string | null;
  }[];
  valuation: {
    pe_ratio: number | null;
    pb_ratio: number | null;
    ev_ebitda: number | null;
    market_cap_cr: number | null;
    sector_avg_pe: number | null;
    methodology: string | null;
    peers: { name: string; symbol?: string; pe?: number | null; pb?: number | null; market_cap_cr?: number | null }[];
    missing_fields: string[];
  } | null;
  subscriptions: {
    day_label: string | null;
    retail_x: number | null;
    nii_x: number | null;
    qib_x: number | null;
    employee_x: number | null;
    shareholder_x: number | null;
    total_x: number | null;
    source: string | null;
    source_url: string | null;
    recorded_at: string | null;
  }[];
  risks: {
    category: string;
    title: string;
    detail: string;
    severity?: string;
    doc_ref?: string;
  }[];
  score: {
    overall_score: number | null;
    category_scores: Record<string, number | null>;
    positive_factors: string[];
    negative_factors: string[];
    data_completeness_pct: number;
    model_confidence: string;
    calculated_at: string | null;
    disclaimer: string;
  };
  gmp_module_approved: boolean;
}

export function fmtPriceBand(pb: IPOSummary["price_band"]): string {
  if (pb.low !== null && pb.high !== null) return `₹${pb.low} – ₹${pb.high}`;
  if (pb.high !== null) return `₹${pb.high}`;
  if (pb.final_issue_price !== null) return `₹${pb.final_issue_price}`;
  return "Data unavailable";
}

export function fmtCr(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return `₹${val.toLocaleString("en-IN", { maximumFractionDigits: 2 })} Cr`;
}

export function fmtSub(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(val)) return "—";
  return `${val.toFixed(2)}x`;
}

export function fmtDate(val: string | null | undefined): string {
  return val || "—";
}
