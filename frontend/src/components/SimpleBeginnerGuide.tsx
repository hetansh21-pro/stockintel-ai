"use client";

import React from "react";
import {
  AlertTriangle,
  Bot,
  Briefcase,
  CheckCircle2,
  Clock,
  Compass,
  IndianRupee,
  TrendingUp,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { formatCr, formatINR } from "@/lib/api";
import { LANGUAGE_OPTIONS, Language, pickBi } from "@/lib/i18n";

const LABELS: Record<string, Record<Language, string>> = {
  sub: {
    en: "Plain-language summary of what the company does, sales/profit & WHY, future outlook, risks, and short-term vs long-term decision.",
    hi: "Ek hi jagah aasaan bhasha mein: company kya karti hai, sales/profit kitna aur KYUN hua, future chance, risk aur short/long term faisla.",
    hindi: "एक ही जगह सरल भाषा में: कंपनी क्या करती है, बिक्री/मुनाफ़ा कितना और क्यों हुआ, भविष्य की संभावना, जोखिम तथा कम व लंबे समय का निर्णय।",
    gu: "એક જ જગ્યાએ સરળ ભાષામાં: કંપની શું કરે છે, વેચાણ/નફો કેટલો અને કેમ થયો, ભવિષ્યની શક્યતા, જોખમ અને ટૂંકા/લાંબા ગાળાનો નિર્ણય.",
  },
  whatDoes: {
    en: "1. What Does This Company Do?",
    hi: "1. Company Kya Karti Hai & Kaise Kamati Hai?",
    hindi: "1. कंपनी क्या काम करती है और कैसे कमाती है?",
    gu: "1. કંપની શું કામ કરે છે અને કેવી રીતે કમાય છે?",
  },
  salesProfit: {
    en: "2. Sales & Profit: How Much, Why & How?",
    hi: "2. Sales aur Profit: Kitna Hua, Kyun Aur Kaise?",
    hindi: "2. बिक्री और मुनाफ़ा: कितना हुआ, क्यों और कैसे?",
    gu: "2. વેચાણ અને નફો: કેટલો થયો, કેમ અને કેવી રીતે?",
  },
  future: {
    en: "3. Future Growth Possibility",
    hi: "3. Aage Ki Growth Possibility (Future)",
    hindi: "3. भविष्य में ग्रोथ की संभावना",
    gu: "3. ભવિષ્યમાં ગ્રોથની શક્યતા",
  },
  whyBuy: {
    en: "4A. Why Consider Investing (Positives)",
    hi: "4A. Invest Kyun Karein? (Positives)",
    hindi: "4A. निवेश क्यों करें? (सकारात्मक बातें)",
    gu: "4A. રોકાણ કેમ કરવું? (સકારાત્મક પાસાઓ)",
  },
  whyNot: {
    en: "4B. Why Not Invest & Key Risks",
    hi: "4B. Invest Kyun Na Karein aur Risks",
    hindi: "4B. निवेश क्यों न करें और मुख्य जोखिम",
    gu: "4B. રોકાણ કેમ ન કરવું અને મુખ્ય જોખમ",
  },
  shortTermHdr: {
    en: "5A. Short Term (6–12 Months)",
    hi: "5A. Short Term (6–12 Mahine)",
    hindi: "5A. कम समय (6–12 महीने)",
    gu: "5A. ટૂંકો ગાળો (6–12 મહિના)",
  },
  longTermHdr: {
    en: "5B. Long Term (3–5+ Years)",
    hi: "5B. Long Term (3–5+ Saal)",
    hindi: "5B. लंबा समय (3–5+ वर्ष)",
    gu: "5B. લાંબો ગાળો (3–5+ વર્ષ)",
  },
  yearlyStrip: {
    en: "Year-by-Year Sales & Net Profit",
    hi: "Har Saal Ki Sales aur Net Profit",
    hindi: "हर वर्ष की बिक्री और शुद्ध मुनाफ़ा",
    gu: "દર વર્ષનું વેચાણ અને ચોખ્ખો નફો",
  },
  curPrice: { en: "Current Price", hi: "Abhi Price", hindi: "वर्तमान भाव", gu: "હાલનો ભાવ" },
  fairPrice: { en: "Est. Fair Price", hi: "Asli Fair Price", hindi: "उचित मूल्य", gu: "વાજબી કિંમત" },
  mos: { en: "Margin of Safety", hi: "Sasta / Mehenga", hindi: "मार्जिन ऑफ़ सेफ़्टी", gu: "માર્જિન ઓફ સેફ્ટી" },
  compareHdr: {
    en: "6. Screener Top Metrics Comparison — Real Effect & What To Watch",
    hi: "6. Numbers Ki Tulna (Screener vs Sector) + Iska Effect Aur Kya Dhyan Rakhein",
    hindi: "6. प्रमुख आंकड़ों की तुलना (Screener बनाम सेक्टर) + प्रभाव और सावधानियां",
    gu: "6. મુખ્ય આંકડાઓની સરખામણી (Screener વિ સેક્ટર) + અસર અને શું ધ્યાન રાખવું",
  },
  profitEffectHdr: {
    en: "Profit & Margin Effect (ROE / ROCE / OPM)",
    hi: "ROE / ROCE / Margin Ka Asli Effect",
    hindi: "ROE / ROCE / मार्जिन का असर",
    gu: "ROE / ROCE / માર્જિનની અસર",
  },
  valEffectHdr: {
    en: "Price vs Fair Value Effect (P/E & DCF)",
    hi: "Price aur Valuation (P/E vs DCF) Ka Effect",
    hindi: "कीमत और मूल्यांकन (P/E व DCF) का असर",
    gu: "ભાવ અને મૂલ્યાંકન (P/E અને DCF) ની અસર",
  },
  happenHdr: {
    en: "What Could Happen Next? (Good vs Risk Case)",
    hi: "Aage Kya Ho Sakta Hai? (Achha vs Risk Case)",
    hindi: "आगे क्या हो सकता है? (सकारात्मक बनाम जोखिम)",
    gu: "આગળ શું થઈ શકે? (સારી અને જોખમી શક્યતા)",
  },
  watchHdr: {
    en: "What To Watch Carefully (Checklist)",
    hi: "Kya Dhyan Rakhein? (Zaroori Checklist)",
    hindi: "किन बातों का ध्यान रखें? (चेकलिस्ट)",
    gu: "કઈ બાબતોનું ધ્યાન રાખવું? (ચેકલિસ્ટ)",
  },
};

function toneClass(tone: string): string {
  if (tone === "positive") return "border-emerald-500/35 bg-emerald-500/10 text-emerald-600";
  if (tone === "negative") return "border-rose-500/35 bg-rose-500/10 text-rose-500";
  return "border-amber-500/35 bg-amber-500/10 text-amber-600";
}

export function SimpleBeginnerGuide({ guide }: { guide: any }) {
  const { lang, setLang } = useApp();
  if (!guide) return null;

  const snap = guide.key_snapshot || {};
  const mos = snap.margin_of_safety_pct;

  return (
    <section
      id="sec-simple_guide"
      className="scroll-mt-32 rounded-2xl border-2 p-5 md:p-6 shadow-sm space-y-5"
      style={{
        background: "var(--bg-card)",
        borderColor: "rgba(79, 70, 229, 0.35)",
      }}
    >
      {/* Top Header + Inline 4-Language Switcher + Overall Verdict */}
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/15 text-indigo-600">
              <Bot className="w-3.5 h-3.5" />
              <span>START HERE</span>
            </span>
            <span className={`px-3 py-0.5 rounded-full text-xs font-bold border ${toneClass(guide.verdict_tone)}`}>
              {pickBi(lang, guide.verdict_badge)}
            </span>
          </div>
          <h2 className="text-lg md:text-xl font-bold tracking-tight">
            {pickBi(lang, guide.title)}
          </h2>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
            {LABELS.sub[lang]}
          </p>
        </div>

        {/* 4-Language Selector right inside this segment */}
        <div className="flex flex-col items-start sm:items-end gap-2">
          <div
            className="flex flex-wrap items-center gap-1 rounded-xl border p-1 text-xs font-semibold"
            style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLang(opt.code)}
                className="px-2.5 py-1 rounded-lg transition cursor-pointer"
                style={
                  lang === opt.code
                    ? { background: "var(--accent)", color: "#ffffff" }
                    : { color: "var(--text-secondary)" }
                }
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums">
            <span className="px-2.5 py-1 rounded-lg border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              {LABELS.curPrice[lang]}: <strong>{formatINR(snap.current_price)}</strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              {LABELS.fairPrice[lang]}: <strong>{snap.fair_value != null ? formatINR(snap.fair_value, 0) : "N/A"}</strong>
            </span>
            {mos != null && (
              <span
                className={`px-2.5 py-1 rounded-lg font-bold ${
                  mos >= 0 ? "bg-emerald-500/15 text-emerald-600" : "bg-rose-500/15 text-rose-500"
                }`}
              >
                {LABELS.mos[lang]}: {mos > 0 ? `+${mos}%` : `${mos}%`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 1. What Company Does & 3. Future Possibility */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border p-4 space-y-1.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
            <Briefcase className="w-4 h-4" />
            <span>{LABELS.whatDoes[lang]}</span>
          </h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-primary)" }}>
            {pickBi(lang, guide.what_company_does)}
          </p>
        </div>

        <div className="rounded-xl border p-4 space-y-1.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
          <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-600 flex items-center gap-1.5">
            <Compass className="w-4 h-4" />
            <span>{LABELS.future[lang]}</span>
          </h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-primary)" }}>
            {pickBi(lang, guide.future_possibility)}
          </p>
        </div>
      </div>

      {/* 2. Sales & Profit: How much, Why & How + Yearly Cards */}
      <div className="rounded-xl border p-4 space-y-3" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
        <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
          <IndianRupee className="w-4 h-4" />
          <span>{LABELS.salesProfit[lang]}</span>
        </h3>
        <p className="text-sm leading-relaxed" style={{ color: "var(--text-primary)" }}>
          {pickBi(lang, guide.sales_and_profit)}
        </p>

        {(guide.yearly_rows || []).length > 0 && (
          <div className="pt-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider mb-2" style={{ color: "var(--text-muted)" }}>
              {LABELS.yearlyStrip[lang]}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 tabular-nums">
              {guide.yearly_rows.map((r: any) => {
                const prof = r.net_profit;
                const pos = (prof ?? 0) >= 0;
                return (
                  <div
                    key={r.period}
                    className="rounded-lg border p-2.5 space-y-1"
                    style={{ borderColor: "var(--border-subtle)", background: "var(--bg-card)" }}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold">{r.period}</span>
                      {r.yoy_profit_pct != null && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                            r.yoy_profit_pct >= 0 ? "bg-emerald-500/15 text-emerald-600" : "bg-rose-500/15 text-rose-500"
                          }`}
                        >
                          {r.yoy_profit_pct > 0 ? `+${r.yoy_profit_pct}%` : `${r.yoy_profit_pct}%`}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      Sales: <strong style={{ color: "var(--text-primary)" }}>{formatCr(r.revenue)}</strong>
                    </div>
                    <div className="text-xs">
                      Profit:{" "}
                      <strong className={pos ? "text-emerald-600" : "text-rose-500"}>
                        {formatCr(prof)}
                      </strong>
                    </div>
                    {r.npm_pct != null && (
                      <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                        Margin: {r.npm_pct}%
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* 4. Invest or Not? Why Invest vs Why Not & Risks */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-1.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-600 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>{LABELS.whyBuy[lang]}</span>
          </h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-primary)" }}>
            {pickBi(lang, guide.why_invest)}
          </p>
        </div>

        <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 space-y-1.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-rose-500 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            <span>{LABELS.whyNot[lang]}</span>
          </h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-primary)" }}>
            {pickBi(lang, guide.why_not_and_risks)}
          </p>
        </div>
      </div>

      {/* 5. Short Term vs Long Term Side-by-Side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border p-4 space-y-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--text-secondary)" }}>
              <Clock className="w-4 h-4 text-amber-500" />
              <span>{LABELS.shortTermHdr[lang]}</span>
            </h3>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${toneClass(guide.short_term?.tone)}`}>
              {pickBi(lang, guide.short_term?.label)}
            </span>
          </div>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-primary)" }}>
            {pickBi(lang, guide.short_term?.detail)}
          </p>
        </div>

        <div className="rounded-xl border p-4 space-y-2" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5" style={{ color: "var(--text-secondary)" }}>
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              <span>{LABELS.longTermHdr[lang]}</span>
            </h3>
            <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${toneClass(guide.long_term?.tone)}`}>
              {pickBi(lang, guide.long_term?.label)}
            </span>
          </div>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-primary)" }}>
            {pickBi(lang, guide.long_term?.detail)}
          </p>
        </div>
      </div>

      {/* 6. Screener Top Metrics Comparison + Real Effect + What Can Happen + What To Watch */}
      {guide.deep_impact_analysis && (
        <div className="rounded-xl border p-4 md:p-5 space-y-4" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-600">
              {LABELS.compareHdr[lang]}
            </h3>
            {guide.deep_impact_analysis.screener_url && (
              <a
                href={guide.deep_impact_analysis.screener_url}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-emerald-600 hover:underline"
              >
                Screener.in Top Table ↗
              </a>
            )}
          </div>

          <div className="overflow-x-auto rounded-lg border" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-card)" }}>
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                  <th className="py-2 px-3 font-semibold">Metric</th>
                  <th className="py-2 px-3 text-right font-semibold">Company Value</th>
                  <th className="py-2 px-3 text-right font-semibold">Screener Top Table</th>
                  <th className="py-2 px-3 text-right font-semibold">Benchmark / Fair</th>
                  <th className="py-2 px-3 font-semibold">Simple Meaning</th>
                </tr>
              </thead>
              <tbody>
                {(guide.deep_impact_analysis.comparison_table || []).map((row: any, idx: number) => (
                  <tr key={idx} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                    <td className="py-2 px-3 font-semibold">{pickBi(lang, row.metric)}</td>
                    <td className="py-2 px-3 text-right font-bold">{row.company_val}</td>
                    <td className="py-2 px-3 text-right">{row.screener_val}</td>
                    <td className="py-2 px-3 text-right">{row.benchmark_val}</td>
                    <td className="py-2 px-3" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, row.meaning)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="rounded-lg border p-3.5 space-y-1" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-card)" }}>
              <div className="text-xs font-bold text-emerald-600 uppercase">{LABELS.profitEffectHdr[lang]}</div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-primary)" }}>
                {pickBi(lang, guide.deep_impact_analysis.profit_effect)}
              </p>
            </div>
            <div className="rounded-lg border p-3.5 space-y-1" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-card)" }}>
              <div className="text-xs font-bold text-amber-600 uppercase">{LABELS.valEffectHdr[lang]}</div>
              <p className="text-xs leading-relaxed" style={{ color: "var(--text-primary)" }}>
                {pickBi(lang, guide.deep_impact_analysis.valuation_effect)}
              </p>
            </div>
          </div>

          <div className="rounded-lg border p-3.5 space-y-1" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-card)" }}>
            <div className="text-xs font-bold text-indigo-600 uppercase">{LABELS.happenHdr[lang]}</div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-primary)" }}>
              {pickBi(lang, guide.deep_impact_analysis.what_could_happen)}
            </p>
          </div>

          <div className="rounded-lg border p-3.5 space-y-1.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-card)" }}>
            <div className="text-xs font-bold uppercase" style={{ color: "var(--text-primary)" }}>{LABELS.watchHdr[lang]}</div>
            <ul className="space-y-1 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
              {(guide.deep_impact_analysis.what_to_watch || []).map((w: any, i: number) => (
                <li key={i}>{pickBi(lang, w)}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}
