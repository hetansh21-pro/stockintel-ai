export type Language = "en" | "hi";

export interface BiText {
  en: string;
  hi: string;
}

export function pickBi(lang: Language, text?: BiText | null): string {
  if (!text) return "";
  return lang === "hi" ? text.hi || text.en : text.en;
}

export const UI_STRINGS: Record<string, BiText> = {
  brand: { en: "AI Stock Intelligence", hi: "AI Stock Intelligence" },
  brandSub: { en: "NSE / BSE Equity Terminal", hi: "NSE / BSE Equity Terminal" },
  searchPlaceholder: {
    en: "Search company, NSE symbol, BSE code, ISIN, or sector...",
    hi: "Company naam, NSE symbol, BSE code, ISIN ya sector search karein...",
  },
  navDashboard: { en: "Dashboard", hi: "Dashboard" },
  navStockResearch: { en: "Stock Research", hi: "Stock Research" },
  navFundamentals: { en: "Fundamental Analysis", hi: "Fundamental Analysis" },
  navAiResearch: { en: "AI Research", hi: "AI Research" },
  navScreener: { en: "Stock Screener", hi: "Stock Screener" },
  navCompare: { en: "Competitor Comparison", hi: "Competitor Comparison" },
  navValuation: { en: "Valuation", hi: "Valuation (DCF)" },
  navNews: { en: "Market News", hi: "Market News" },
  navPortfolio: { en: "My Portfolio", hi: "Mera Portfolio" },
  navWatchlist: { en: "Watchlist", hi: "Watchlist" },
  navReports: { en: "Reports & PDF AI", hi: "Reports & PDF AI" },
  navSettings: { en: "Settings", hi: "Settings" },

  marketOverview: { en: "Indian Market Overview", hi: "Indian Market Overview" },
  portfolioOverview: { en: "Portfolio Overview", hi: "Portfolio Overview" },
  watchlistSection: { en: "Watchlist & Alerts", hi: "Watchlist & Alerts" },
  researchHighlights: { en: "Research Highlights", hi: "Research Highlights" },

  signIn: { en: "Sign In", hi: "Sign In" },
  signOut: { en: "Sign Out", hi: "Sign Out" },
  demoLogin: { en: "Demo Investor Login", hi: "Demo Investor Login" },
  informationalBanner: {
    en: "Informational Equity Research Only — Not personalized investment advice or guaranteed returns. All prices & ratios display exact source & data freshness.",
    hi: "Sirf Jaankari Ke Liye — Yeh personalized investment advice nahi hai aur koi guaranteed return nahi hai. Har number ka source aur timestamp saaf dikhaya gaya hai.",
  },
  liveQuotesToggle: { en: "Delayed Live Quotes", hi: "Delayed Live Quotes" },
  snapshotModeLabel: { en: "Reference Snapshot", hi: "Reference Snapshot" },
  downloadEnPdf: { en: "Download English PDF", hi: "English PDF Download" },
  downloadHiPdf: { en: "Download Hinglish PDF", hi: "Hinglish PDF Download" },
};

export function tr(lang: Language, key: string): string {
  const entry = UI_STRINGS[key];
  if (!entry) return key;
  return lang === "hi" ? entry.hi : entry.en;
}
