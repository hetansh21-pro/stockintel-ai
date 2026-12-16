"use client";

import React from "react";
import { Bot } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { formatCr, formatINR } from "@/lib/api";
import { LANGUAGE_OPTIONS, Language, pickBi } from "@/lib/i18n";

const LABELS: Record<string, Record<Language, string>> = {
  sub: {
    en: "Simple summary: what the company does, sales/profit, future outlook, risks & what to watch.",
    hi: "Aasaan bhasha mein poora saar: company ka kaam, bikri/munafa, future, risk aur kya dhyan rakhein.",
    hindi: "सरल भाषा में पूरा सार: कंपनी का काम, बिक्री/मुनाफ़ा, भविष्य, जोखिम और क्या ध्यान रखें।",
    gu: "સરળ ભાષામાં પૂરો સારાંશ: કંપનીનું કામ, વેચાણ/નફો, ભવિષ્ય, જોખમ અને શું ધ્યાન રાખવું.",
  },
  whatDoes: {
    en: "What Company Does",
    hi: "Company Kya Karti Hai",
    hindi: "कंपनी क्या करती है",
    gu: "કંપની શું કરે છે",
  },
  salesProfit: {
    en: "Sales & Profit (Why & How)",
    hi: "Sales aur Profit (Kyun & Kaise)",
    hindi: "बिक्री और मुनाफ़ा (क्यों और कैसे)",
    gu: "વેચાણ અને નફો (કેમ અને કેવી રીતે)",
  },
  future: {
    en: "Future Possibility",
    hi: "Future Growth Chance",
    hindi: "भविष्य की संभावना",
    gu: "ભવિષ્યની શક્યતા",
  },
  whyBuy: {
    en: "Positives (Why Invest)",
    hi: "Positives (Kyun Invest Karein)",
    hindi: "मजबूत बातें (क्यों निवेश करें)",
    gu: "સકારાત્મક પાસાં (કેમ રોકાણ કરવું)",
  },
  whyNot: {
    en: "Risks (Why Caution)",
    hi: "Risks (Kyun Savdhaan Rahein)",
    hindi: "जोखिम (क्यों सावधान रहें)",
    gu: "જોખમો (કેમ સાવધાન રહેવું)",
  },
  shortTermHdr: {
    en: "Short Term (6–12M)",
    hi: "Short Term (6–12 Mahine)",
    hindi: "कम समय (6–12 महीने)",
    gu: "ટૂંકો ગાળો (6–12 મહિના)",
  },
  longTermHdr: {
    en: "Long Term (3–5+ Yr)",
    hi: "Long Term (3–5+ Saal)",
    hindi: "लंबा समय (3–5+ वर्ष)",
    gu: "લાંબો ગાળો (3–5+ વર્ષ)",
  },
  curPrice: { en: "Price", hi: "Price", hindi: "भाव", gu: "ભાવ" },
  fairPrice: { en: "Fair Value", hi: "Fair Value", hindi: "उचित मूल्य", gu: "વાજબી ભાવ" },
  mos: { en: "MoS", hi: "Sasta/Mehenga", hindi: "अंतर", gu: "અંતર" },
  compareHdr: {
    en: "Screener Top Metrics — Comparison & Real Effect",
    hi: "Screener Numbers Tulna + Real Effect",
    hindi: "Screener आंकड़े तुलना + असर",
    gu: "Screener આંકડા સરખામણી + અસર",
  },
  profitEffectHdr: {
    en: "Profit & Margin Effect",
    hi: "ROE / ROCE / Margin Effect",
    hindi: "ROE / ROCE / मार्जिन असर",
    gu: "ROE / ROCE / માર્જિન અસર",
  },
  valEffectHdr: {
    en: "Price vs Fair Value Effect",
    hi: "Price vs Fair Value Effect",
    hindi: "कीमत बनाम उचित मूल्य असर",
    gu: "ભાવ અને વાજબી મૂલ્યની અસર",
  },
  happenHdr: {
    en: "What Could Happen Next",
    hi: "Aage Kya Ho Sakta Hai",
    hindi: "आगे क्या हो सकता है",
    gu: "આગળ શું થઈ શકે",
  },
  watchHdr: {
    en: "What To Watch",
    hi: "Kya Dhyan Rakhein",
    hindi: "क्या ध्यान रखें",
    gu: "શું ધ્યાન રાખવું",
  },
};

function toneBadge(tone: string): string {
  if (tone === "positive") return "border-emerald-500/35 bg-emerald-500/10 text-emerald-600";
  if (tone === "negative") return "border-rose-500/35 bg-rose-500/10 text-rose-500";
  return "border-amber-500/35 bg-amber-500/10 text-amber-600";
}

export function SimpleBeginnerGuide({ guide }: { guide: any }) {
  const { lang, setLang } = useApp();
  if (!guide) return null;

  const snap = guide.key_snapshot || {};
  const mos = snap.margin_of_safety_pct;
  const yearlyRows: any[] = guide.yearly_rows || [];

  return (
    <section
      id="sec-simple_guide"
      className="scroll-mt-24 rounded-lg border p-4 sm:p-6 space-y-6"
      style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
    >
      {/* Responsive Header Row: Stacks cleanly on mobile so Gujarati/Hindi text never squeezes */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 pb-4 border-b" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="space-y-2 min-w-0 w-full md:flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-indigo-500/12 text-indigo-500">
              <Bot className="w-3.5 h-3.5 shrink-0" />
              <span>SIMPLE SUMMARY</span>
            </span>
            <span className={`px-2.5 py-0.5 rounded-md text-xs font-semibold border whitespace-normal leading-snug ${toneBadge(guide.verdict_tone)}`}>
              {pickBi(lang, guide.verdict_badge)}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold tracking-tight leading-snug">
            {pickBi(lang, guide.title)}
          </h2>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
            {LABELS.sub[lang]}
          </p>
        </div>

        <div className="flex flex-col items-start md:items-end gap-2.5 w-full md:w-auto md:shrink-0">
          <div
            className="grid grid-cols-4 gap-0.5 rounded-md border p-0.5 text-xs font-semibold"
            style={{ borderColor: "var(--border-subtle)", background: "var(--bg-app)" }}
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <button
                key={opt.code}
                type="button"
                onClick={() => setLang(opt.code)}
                className="px-2.5 py-1.5 rounded transition cursor-pointer whitespace-nowrap"
                style={
                  lang === opt.code
                    ? { background: "var(--accent)", color: "#ffffff" }
                    : { color: "var(--text-muted)" }
                }
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] font-mono-num">
            <span>{LABELS.curPrice[lang]}: <strong>{formatINR(snap.current_price)}</strong></span>
            <span style={{ color: "var(--text-muted)" }}>·</span>
            <span>{LABELS.fairPrice[lang]}: <strong>{snap.fair_value != null ? formatINR(snap.fair_value, 0) : "N/A"}</strong></span>
            {mos != null && (
              <>
                <span style={{ color: "var(--text-muted)" }}>·</span>
                <span className={`font-semibold ${mos >= 0 ? "text-emerald-500" : "text-rose-500"}`}>
                  {LABELS.mos[lang]}: {mos > 0 ? `+${mos}%` : `${mos}%`}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Flat Simple Summary Paragraphs with generous spacing */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 text-[15px] leading-7">
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
            {LABELS.whatDoes[lang]}
          </div>
          <p className="leading-7" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, guide.what_company_does)}</p>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
            {LABELS.future[lang]}
          </div>
          <p className="leading-7" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, guide.future_possibility)}</p>
        </div>

        <div className="md:col-span-2 pt-4 border-t space-y-2" style={{ borderColor: "var(--border-subtle)" }}>
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-500">
            {LABELS.salesProfit[lang]}
          </div>
          <p className="leading-7" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, guide.sales_and_profit)}</p>
        </div>
      </div>

      {/* Year-by-Year Compact Swipeable Table (Sticky First Column) */}
      {yearlyRows.length > 0 && (
        <div className="overflow-x-auto border rounded-md" style={{ borderColor: "var(--border-subtle)" }}>
          <table className="w-full text-[13px] font-mono-num border-collapse">
            <thead>
              <tr className="border-b" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                <th
                  className="sticky left-0 z-10 py-2.5 px-3 text-left font-semibold whitespace-nowrap border-r"
                  style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
                >
                  Metric
                </th>
                {yearlyRows.map((r: any) => (
                  <th key={r.period} className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                    {r.period}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b" style={{ borderColor: "var(--border-subtle)" }}>
                <td
                  className="sticky left-0 z-10 py-2.5 px-3 font-medium whitespace-nowrap border-r"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
                >
                  Sales (Cr)
                </td>
                {yearlyRows.map((r: any) => (
                  <td key={r.period} className="py-2.5 px-3 text-right whitespace-nowrap">
                    {r.revenue != null ? r.revenue.toLocaleString("en-IN") : "—"}
                  </td>
                ))}
              </tr>
              <tr className="border-b" style={{ borderColor: "var(--border-subtle)" }}>
                <td
                  className="sticky left-0 z-10 py-2.5 px-3 font-semibold whitespace-nowrap border-r"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-primary)" }}
                >
                  Net Profit (Cr)
                </td>
                {yearlyRows.map((r: any) => (
                  <td
                    key={r.period}
                    className={`py-2.5 px-3 text-right font-semibold whitespace-nowrap ${
                      (r.net_profit ?? 0) >= 0 ? "text-emerald-500" : "text-rose-500"
                    }`}
                  >
                    {r.net_profit != null ? r.net_profit.toLocaleString("en-IN") : "—"}
                  </td>
                ))}
              </tr>
              <tr>
                <td
                  className="sticky left-0 z-10 py-2.5 px-3 font-medium whitespace-nowrap border-r"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
                >
                  Profit YoY / NPM
                </td>
                {yearlyRows.map((r: any) => (
                  <td key={r.period} className="py-2.5 px-3 text-right whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                    {r.yoy_profit_pct != null ? `${r.yoy_profit_pct > 0 ? "+" : ""}${r.yoy_profit_pct}%` : "—"}
                    {r.npm_pct != null ? ` (${r.npm_pct}%)` : ""}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      )}

      {/* Flat Positives / Risks & Short/Long Term Rows */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 pt-4 border-t text-[15px] leading-7" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-emerald-500">
            {LABELS.whyBuy[lang]}
          </div>
          <p className="leading-7" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, guide.why_invest)}</p>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-bold uppercase tracking-wider text-rose-500">
            {LABELS.whyNot[lang]}
          </div>
          <p className="leading-7" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, guide.why_not_and_risks)}</p>
        </div>

        <div className="space-y-2 pt-2 border-t md:border-t-0 md:pt-0" style={{ borderColor: "var(--border-subtle)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              {LABELS.shortTermHdr[lang]}
            </span>
            <span className={`px-2.5 py-0.5 rounded text-xs font-semibold border whitespace-normal leading-snug ${toneBadge(guide.short_term?.tone)}`}>
              {pickBi(lang, guide.short_term?.label)}
            </span>
          </div>
          <p className="leading-7" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, guide.short_term?.detail)}</p>
        </div>

        <div className="space-y-2 pt-2 border-t md:border-t-0 md:pt-0" style={{ borderColor: "var(--border-subtle)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              {LABELS.longTermHdr[lang]}
            </span>
            <span className={`px-2.5 py-0.5 rounded text-xs font-semibold border whitespace-normal leading-snug ${toneBadge(guide.long_term?.tone)}`}>
              {pickBi(lang, guide.long_term?.label)}
            </span>
          </div>
          <p className="leading-7" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, guide.long_term?.detail)}</p>
        </div>
      </div>

      {/* Screener Top Metrics Comparison Table (Sticky First Column + Swipeable) */}
      {guide.deep_impact_analysis && (
        <div className="pt-5 border-t space-y-5" style={{ borderColor: "var(--border-subtle)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>
              {LABELS.compareHdr[lang]}
            </h3>
            {guide.deep_impact_analysis.screener_url && (
              <a
                href={guide.deep_impact_analysis.screener_url}
                target="_blank"
                rel="noreferrer"
                className="text-[13px] font-semibold text-emerald-500 hover:underline whitespace-nowrap"
              >
                Screener.in Top Table ↗
              </a>
            )}
          </div>

          <div className="overflow-x-auto border rounded-md" style={{ borderColor: "var(--border-subtle)" }}>
            <table className="w-full text-[13px] font-mono-num border-collapse">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
                  <th
                    className="sticky left-0 z-10 py-2.5 px-3 font-semibold whitespace-nowrap border-r min-w-[140px]"
                    style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
                  >
                    Metric
                  </th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Company</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Screener</th>
                  <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">Benchmark</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap font-sans">Simple Meaning</th>
                </tr>
              </thead>
              <tbody>
                {(guide.deep_impact_analysis.comparison_table || []).map((row: any, idx: number) => (
                  <tr key={idx} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                    <td
                      className="sticky left-0 z-10 py-2.5 px-3 font-semibold whitespace-nowrap border-r font-sans"
                      style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
                    >
                      {pickBi(lang, row.metric)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">{row.company_val}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.screener_val}</td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">{row.benchmark_val}</td>
                    <td className="py-2.5 px-3 font-sans min-w-[260px] leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                      {pickBi(lang, row.meaning)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5 text-[15px] leading-7">
            <div className="space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-500">{LABELS.profitEffectHdr[lang]}</div>
              <p className="leading-7" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, guide.deep_impact_analysis.profit_effect)}</p>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-500">{LABELS.valEffectHdr[lang]}</div>
              <p className="leading-7" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, guide.deep_impact_analysis.valuation_effect)}</p>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--accent)" }}>{LABELS.happenHdr[lang]}</div>
              <p className="leading-7" style={{ color: "var(--text-secondary)" }}>{pickBi(lang, guide.deep_impact_analysis.what_could_happen)}</p>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-primary)" }}>{LABELS.watchHdr[lang]}</div>
              <p className="leading-7" style={{ color: "var(--text-secondary)" }}>
                {(guide.deep_impact_analysis.what_to_watch || []).map((w: any) => pickBi(lang, w)).join(" · ")}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
