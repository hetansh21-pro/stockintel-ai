/**
 * Central NSE / BSE Equity Market Session & Holiday Utility (IST / Asia/Kolkata).
 * Session hours: Monday–Friday, 09:15 IST to 15:30 IST, excluding exchange holidays.
 */

// Fixed annual NSE/BSE holidays (MM-DD) — applies every year
const FIXED_ANNUAL_HOLIDAYS: Record<string, string> = {
  "01-26": "Republic Day",
  "05-01": "Maharashtra Day",
  "08-15": "Independence Day",
  "10-02": "Mahatma Gandhi Jayanti",
  "12-25": "Christmas",
};

// Official / standard movable NSE/BSE trading holidays (YYYY-MM-DD)
const MOVABLE_HOLIDAYS: Record<string, string> = {
  // 2025
  "2025-02-26": "Mahashivratri",
  "2025-03-14": "Holi",
  "2025-03-31": "Id-Ul-Fitr (Ramzan Eid)",
  "2025-04-10": "Shri Mahavir Jayanti",
  "2025-04-14": "Dr. Baba Saheb Ambedkar Jayanti",
  "2025-04-18": "Good Friday",
  "2025-08-27": "Ganesh Chaturthi",
  "2025-10-21": "Diwali Laxmi Pujan",
  "2025-10-22": "Diwali Balipratipada",
  "2025-11-05": "Prakash Gurpurb Sri Guru Nanak Dev",
  // 2026
  "2026-02-15": "Mahashivratri",
  "2026-03-03": "Holi",
  "2026-03-20": "Id-Ul-Fitr (Ramzan Eid)",
  "2026-03-26": "Shri Ram Navami",
  "2026-03-31": "Shri Mahavir Jayanti",
  "2026-04-03": "Good Friday",
  "2026-04-14": "Dr. Baba Saheb Ambedkar Jayanti",
  "2026-05-27": "Bakri Eid",
  "2026-06-26": "Muharram",
  "2026-09-14": "Ganesh Chaturthi",
  "2026-10-20": "Dussehra",
  "2026-11-08": "Diwali Laxmi Pujan",
  "2026-11-10": "Diwali Balipratipada",
  "2026-11-24": "Prakash Gurpurb Sri Guru Nanak Dev",
  // 2027
  "2027-03-06": "Mahashivratri",
  "2027-03-10": "Id-Ul-Fitr (Ramzan Eid)",
  "2027-03-22": "Holi",
  "2027-03-26": "Good Friday",
  "2027-04-14": "Dr. Baba Saheb Ambedkar Jayanti",
  "2027-04-15": "Shri Ram Navami",
  "2027-04-19": "Shri Mahavir Jayanti",
  "2027-09-04": "Ganesh Chaturthi",
  "2027-10-09": "Dussehra",
  "2027-10-29": "Diwali Laxmi Pujan",
  "2027-11-14": "Prakash Gurpurb Sri Guru Nanak Dev",
};

export interface NseMarketStatus {
  isOpen: boolean;
  reason: "OPEN" | "WEEKEND" | "HOLIDAY" | "PRE_OPEN" | "AFTER_CLOSE";
  label: string;
  holidayName?: string;
  istDateStr: string;
  minsInDay: number;
}

export function getNseHolidayName(istDateStr: string): string | null {
  if (MOVABLE_HOLIDAYS[istDateStr]) return MOVABLE_HOLIDAYS[istDateStr];
  const mmdd = istDateStr.slice(5, 10);
  if (FIXED_ANNUAL_HOLIDAYS[mmdd]) return FIXED_ANNUAL_HOLIDAYS[mmdd];
  return null;
}

export function getNseMarketStatus(now: Date = new Date()): NseMarketStatus {
  try {
    const sv = now.toLocaleString("sv-SE", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD HH:MM:SS
    const istDateStr = sv.slice(0, 10);
    const hours = Number(sv.slice(11, 13));
    const minutes = Number(sv.slice(14, 16));
    const minsInDay = hours * 60 + minutes;

    // Day of week in IST
    const enDay = now.toLocaleString("en-US", { timeZone: "Asia/Kolkata", weekday: "short" });
    if (enDay === "Sat" || enDay === "Sun") {
      return {
        isOpen: false,
        reason: "WEEKEND",
        label: "Market Closed · Weekend",
        istDateStr,
        minsInDay,
      };
    }

    const holiday = getNseHolidayName(istDateStr);
    if (holiday) {
      return {
        isOpen: false,
        reason: "HOLIDAY",
        label: `Market Closed · Holiday (${holiday})`,
        holidayName: holiday,
        istDateStr,
        minsInDay,
      };
    }

    if (minsInDay < 555) {
      return {
        isOpen: false,
        reason: "PRE_OPEN",
        label: "Market Closed · Opens 09:15 IST",
        istDateStr,
        minsInDay,
      };
    }

    if (minsInDay >= 930) {
      return {
        isOpen: false,
        reason: "AFTER_CLOSE",
        label: "Market Closed · 15:30 IST",
        istDateStr,
        minsInDay,
      };
    }

    return {
      isOpen: true,
      reason: "OPEN",
      label: "Market Open",
      istDateStr,
      minsInDay,
    };
  } catch {
    return {
      isOpen: false,
      reason: "AFTER_CLOSE",
      label: "Market Closed",
      istDateStr: "",
      minsInDay: 0,
    };
  }
}

export function isCryptoSymbol(symbol?: string | null): boolean {
  const s = (symbol || "").trim().toUpperCase();
  return (
    s.endsWith("-USD") ||
    s.endsWith("-INR") ||
    s.endsWith("-USDT") ||
    ["BTC", "BITCOIN", "ETH", "ETHEREUM", "SOL", "SOLANA", "BNB", "XRP", "RIPPLE", "DOGE", "DOGECOIN", "ADA", "AVAX", "DOT", "LINK", "LTC", "SHIB", "TRX", "POL", "MATIC"].includes(s)
  );
}

export function isGlobalNonIndianSymbol(symbol?: string | null): boolean {
  const s = (symbol || "").trim().toUpperCase();
  if (isCryptoSymbol(s)) return true;
  if (s.endsWith("=X") || s.endsWith("=F")) return true;
  return ["AAPL", "MSFT", "NVDA", "TSLA", "GOOGL", "AMZN", "META", "AMD", "NFLX", "GOLD", "SILVER", "OIL"].includes(s);
}

export function getSymbolMarketStatus(symbol?: string | null, now: Date = new Date()): NseMarketStatus {
  const s = (symbol || "").trim().toUpperCase();
  if (isCryptoSymbol(s)) {
    return {
      isOpen: true,
      reason: "OPEN",
      label: "24/7 Live · Crypto",
      istDateStr: "",
      minsInDay: 0,
    };
  }
  if (s.endsWith("=X") || s.endsWith("=F") || ["GOLD", "SILVER", "OIL"].includes(s)) {
    const enDay = now.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short" });
    const open = enDay !== "Sat" && enDay !== "Sun";
    return {
      isOpen: open,
      reason: open ? "OPEN" : "WEEKEND",
      label: open ? "Global Market Open" : "Market Closed · Weekend",
      istDateStr: "",
      minsInDay: 0,
    };
  }
  if (["AAPL", "MSFT", "NVDA", "TSLA", "GOOGL", "AMZN", "META", "AMD", "NFLX"].includes(s)) {
    try {
      const sv = now.toLocaleString("sv-SE", { timeZone: "America/New_York" });
      const mins = Number(sv.slice(11, 13)) * 60 + Number(sv.slice(14, 16));
      const enDay = now.toLocaleString("en-US", { timeZone: "America/New_York", weekday: "short" });
      if (enDay === "Sat" || enDay === "Sun") {
        return { isOpen: false, reason: "WEEKEND", label: "US Market Closed · Weekend", istDateStr: sv.slice(0, 10), minsInDay: mins };
      }
      if (mins >= 570 && mins < 960) {
        return { isOpen: true, reason: "OPEN", label: "US Market Open (ET)", istDateStr: sv.slice(0, 10), minsInDay: mins };
      }
      return { isOpen: false, reason: mins < 570 ? "PRE_OPEN" : "AFTER_CLOSE", label: "US Market Closed (09:30–16:00 ET)", istDateStr: sv.slice(0, 10), minsInDay: mins };
    } catch {}
  }
  return getNseMarketStatus(now);
}

export function isNseMarketOpenNow(now: Date = new Date()): boolean {
  return getNseMarketStatus(now).isOpen;
}
