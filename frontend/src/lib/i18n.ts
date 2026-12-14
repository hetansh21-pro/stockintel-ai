export type Language = "en" | "hi" | "hindi" | "gu";

export const LANGUAGE_OPTIONS: Array<{ code: Language; label: string; shortLabel: string }> = [
  { code: "en", label: "English", shortLabel: "EN" },
  { code: "hi", label: "Hinglish", shortLabel: "Hinglish" },
  { code: "hindi", label: "हिन्दी", shortLabel: "हिन्दी" },
  { code: "gu", label: "ગુજરાતી", shortLabel: "ગુજરાતી" },
];

export interface BiText {
  en: string;
  hi: string;
  hindi?: string;
  gu?: string;
}

export function pickBi(lang: Language, text?: BiText | null): string {
  if (!text) return "";
  if (lang === "hindi") return text.hindi || text.hi || text.en;
  if (lang === "gu") return text.gu || text.hi || text.en;
  if (lang === "hi") return text.hi || text.en;
  return text.en;
}

export function pick4(
  lang: Language,
  en: string,
  hi: string,
  hindi?: string,
  gu?: string
): string {
  if (lang === "hindi") return hindi || hi || en;
  if (lang === "gu") return gu || hi || en;
  if (lang === "hi") return hi || en;
  return en;
}

export const UI_STRINGS: Record<string, BiText> = {
  brand: {
    en: "AI Stock Intelligence",
    hi: "AI Stock Intelligence",
    hindi: "AI स्टॉक इंटेलिजेंस",
    gu: "AI સ્ટોક ઇન્ટેલિજન્સ",
  },
  brandSub: {
    en: "NSE / BSE Equity Terminal",
    hi: "NSE / BSE Equity Terminal",
    hindi: "NSE / BSE इक्विटी टर्मिनल",
    gu: "NSE / BSE ઇક્વિટી ટર્મિનલ",
  },
  searchPlaceholder: {
    en: "Search company, NSE symbol, BSE code, ISIN, or sector...",
    hi: "Company naam, NSE symbol, BSE code, ISIN ya sector search karein...",
    hindi: "कंपनी का नाम, NSE सिंबल, BSE कोड या सेक्टर खोजें...",
    gu: "કંપનીનું નામ, NSE સિમ્બોલ, BSE કોડ અથવા સેક્ટર શોધો...",
  },
  navDashboard: { en: "Dashboard", hi: "Dashboard", hindi: "डैशबोर्ड", gu: "ડેશબોર્ડ" },
  navStockResearch: { en: "Stock Research", hi: "Stock Research", hindi: "स्टॉक रिसर्च", gu: "સ્ટોક રિસર્ચ" },
  navFundamentals: { en: "Fundamental Analysis", hi: "Fundamental Analysis", hindi: "फंडामेंटल विश्लेषण", gu: "ફંડામેન્ટલ વિશ્લેષણ" },
  navAiResearch: { en: "AI Research", hi: "AI Research", hindi: "AI रिसर्च", gu: "AI રિસર્ચ" },
  navScreener: { en: "Stock Screener", hi: "Stock Screener", hindi: "स्टॉक स्क्रीनर", gu: "સ્ટોક સ્ક્રીનર" },
  navCompare: { en: "Competitor Comparison", hi: "Competitor Comparison", hindi: "कंपनी तुलना", gu: "કંપની સરખામણી" },
  navValuation: { en: "Valuation", hi: "Valuation (DCF)", hindi: "मूल्यांकन (DCF)", gu: "મૂલ્યાંકન (DCF)" },
  navNews: { en: "Market News", hi: "Market News", hindi: "बाज़ार समाचार", gu: "બજાર સમાચાર" },
  navPortfolio: { en: "My Portfolio", hi: "Mera Portfolio", hindi: "मेरा पोर्टफोलियो", gu: "મારો પોર્ટફોલિયો" },
  navWatchlist: { en: "Watchlist", hi: "Watchlist", hindi: "वॉचलिस्ट", gu: "વૉચલિસ્ટ" },
  navReports: { en: "Reports & PDF AI", hi: "Reports & PDF AI", hindi: "रिपोर्ट्स व PDF AI", gu: "રિપોર્ટ્સ અને PDF AI" },
  navSettings: { en: "Settings", hi: "Settings", hindi: "सेटिंग्स", gu: "સેટિંગ્સ" },

  marketOverview: { en: "Indian Market Overview", hi: "Indian Market Overview", hindi: "भारतीय बाज़ार सारांश", gu: "ભારતીય બજારનો સારાંશ" },
  portfolioOverview: { en: "Portfolio Overview", hi: "Portfolio Overview", hindi: "पोर्टफोलियो सारांश", gu: "પોર્ટફોલિયો સારાંશ" },
  watchlistSection: { en: "Watchlist & Alerts", hi: "Watchlist & Alerts", hindi: "वॉचलिस्ट और अलर्ट", gu: "વૉચલિસ્ટ અને એલર્ટ્સ" },
  researchHighlights: { en: "Research Highlights", hi: "Research Highlights", hindi: "रिसर्च मुख्य बातें", gu: "રિસર્ચ હાઇલાઇટ્સ" },

  signIn: { en: "Sign In", hi: "Sign In", hindi: "लॉग इन", gu: "સાઇન ઇન" },
  signOut: { en: "Sign Out", hi: "Sign Out", hindi: "लॉग आउट", gu: "સાઇન આઉટ" },
  demoLogin: { en: "Demo Investor Login", hi: "Demo Investor Login", hindi: "डेमो निवेशक लॉगिन", gu: "ડેમો રોકાણકાર લૉગિન" },
  informationalBanner: {
    en: "Informational Equity Research Only — Not personalized investment advice or guaranteed returns. All prices & ratios display exact source & data freshness.",
    hi: "Sirf Jaankari Ke Liye — Yeh personalized investment advice nahi hai aur koi guaranteed return nahi hai. Har number ka source aur timestamp saaf dikhaya gaya hai.",
    hindi: "केवल जानकारी के लिए — यह व्यक्तिगत निवेश सलाह या गारंटीड रिटर्न नहीं है। हर आंकड़े का स्रोत और समय स्पष्ट दिखाया गया है।",
    gu: "માત્ર માહિતી માટે — આ વ્યક્તિગત રોકાણ સલાહ કે ગેરંટીડ રિટર્ન નથી. દરેક આંકડાનો સ્રોત અને સમય સ્પષ્ટ દર્શાવેલ છે.",
  },
  liveQuotesToggle: { en: "Delayed Live Quotes", hi: "Delayed Live Quotes", hindi: "लाइव भाव (विलंबित)", gu: "લાઇવ ભાવ" },
  snapshotModeLabel: { en: "Reference Snapshot", hi: "Reference Snapshot", hindi: "संदर्भ डेटा", gu: "સંદર્ભ ડેટા" },
  downloadEnPdf: { en: "Download English PDF", hi: "English PDF Download", hindi: "अंग्रेज़ी PDF डाउनलोड", gu: "અંગ્રેજી PDF ડાઉનલોડ" },
  downloadHiPdf: { en: "Download Hinglish PDF", hi: "Hinglish PDF Download", hindi: "हिंग्लिश PDF डाउनलोड", gu: "હિંગ્લિશ PDF ડાઉનલોડ" },
};

export function tr(lang: Language, key: string): string {
  const entry = UI_STRINGS[key];
  if (!entry) return key;
  return pickBi(lang, entry);
}
