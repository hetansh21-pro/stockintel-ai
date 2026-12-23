"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { CandlestickChart } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { pick4 } from "@/lib/i18n";
import { TradingViewTerminal } from "@/components/TradingViewTerminal";

function ChartsContent() {
  const searchParams = useSearchParams();
  const { lang } = useApp();
  const sym = (searchParams.get("symbol") || "TCS").trim().toUpperCase();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
            <CandlestickChart className="w-5 h-5 text-indigo-500" />
            <span>
              {pick4(
                lang,
                "Technical Charts & Bar Replay Lab",
                "TradingView Charts aur Bar Replay Practice",
                "टेक्निकल कैंडलस्टिक चार्ट व रिप्ले अभ्यास",
                "ટેકનિકલ કેન્ડલસ્ટિક ચાર્ટ અને રિપ્લે પ્રેક્ટિસ"
              )}
            </span>
          </h1>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: "var(--text-muted)" }}>
            {pick4(
              lang,
              "Candlesticks, EMA/SMA, Bollinger, Supertrend, VWAP, RSI, MACD, Drawing Tools, and Real Bar-by-Bar Replay Paper Trading.",
              "Real candlestick charts par trendline, Fibonacci, RSI/MACD aur Bar Replay + Paper Trading ki practice karein.",
              "असली कैंडलस्टिक चार्ट पर इंडिकेटर, ड्रॉइंग टूल्स और बार-रिप्ले पेपर ट्रेडिंग का अभ्यास करें।",
              "અસલી કેન્ડલસ્ટિક ચાર્ટ પર ઇન્ડિકેટર્સ, ડ્રોઇંગ ટૂલ્સ અને બાર-રિપ્લે પેપર ટ્રેડિંગની પ્રેક્ટિસ કરો."
            )}
          </p>
        </div>
      </div>

      <TradingViewTerminal initialSymbol={sym} />
    </div>
  );
}

export default function ChartsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-center">Loading Technical Charts...</div>}>
      <ChartsContent />
    </Suspense>
  );
}
