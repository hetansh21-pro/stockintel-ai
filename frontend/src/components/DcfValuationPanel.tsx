"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, Calculator, RefreshCw } from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatCr, formatINR } from "@/lib/api";
import { pick4, pickBi } from "@/lib/i18n";

export function DcfValuationPanel({
  symbol,
  initialValuation,
}: {
  symbol: string;
  initialValuation: any;
}) {
  const { lang } = useApp();
  const [valuation, setValuation] = useState<any>(initialValuation);
  const [assumptions, setAssumptions] = useState<any>(initialValuation.dcf.assumptions);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setValuation(initialValuation);
    setAssumptions(initialValuation.dcf.assumptions);
  }, [initialValuation]);

  const recalc = async () => {
    setLoading(true);
    try {
      const updated = await apiFetch<any>(`/api/stocks/${symbol}/dcf`, {
        method: "POST",
        body: JSON.stringify(assumptions),
      });
      setValuation(updated);
    } finally {
      setLoading(false);
    }
  };

  const resetDefaults = () => {
    setAssumptions(initialValuation.dcf.assumptions);
    setValuation(initialValuation);
  };

  const dcf = valuation.dcf;
  const rel = valuation.relative;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border p-5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-sm font-semibold">
              {lang === "hi" ? "Relative Valuation (Sasta Ya Mehenga Multiples)" : "Relative Valuation Multiples"}
            </h3>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {lang === "hi"
                ? "P/E (1 rupaye munafe ke liye kitna daam), P/B (book value se tulna) aur PEG (<1 matlab growth ke hisaab se sasta) — 5-saal aur sector average se tulna."
                : "Benchmarked against 5-year historical average and sector multiples to check if the share is cheap or expensive."}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-md text-xs font-medium border ${
              valuation.valuation_status.includes("Undervalued")
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                : valuation.valuation_status.includes("Overvalued") || valuation.valuation_status.includes("High Risk")
                ? "border-rose-500/30 bg-rose-500/10 text-rose-400"
                : "border-amber-500/30 bg-amber-500/10 text-amber-400"
            }`}
          >
            {valuation.valuation_status}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 tabular-nums">
          {[
            { label: "Current P/E", val: rel.current_pe ? `${rel.current_pe}x` : "N/A", hintHi: "Abhi ka daam / kamai", hintEn: "Price / Earnings" },
            { label: "5Y Hist P/E", val: rel.historical_pe_5y ? `${rel.historical_pe_5y}x` : "N/A", hintHi: "5 saal ka average P/E", hintEn: "5Y normal multiple" },
            { label: "Sector P/E", val: rel.sector_pe ? `${rel.sector_pe}x` : "N/A", hintHi: "Is sector ka average", hintEn: "Industry average" },
            { label: "P/B Ratio", val: rel.pb_ratio ? `${rel.pb_ratio}x` : "N/A", hintHi: "Price vs Net Asset", hintEn: "Price / Book Value" },
            { label: "EV / EBITDA", val: rel.ev_ebitda ? `${rel.ev_ebitda}x` : "N/A", hintHi: "Debt jod kar keemat", hintEn: "Enterprise multiple" },
            { label: "PEG Ratio", val: rel.peg_ratio ? `${rel.peg_ratio}x` : "N/A", hintHi: "<1x = sasti growth", hintEn: "P/E vs growth (<1 cheap)" },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border p-3" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>{item.label}</div>
              <div className="text-base font-semibold mt-0.5">{item.val}</div>
              <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
                {lang === "hi" ? item.hintHi : item.hintEn}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-xl border p-5 space-y-5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Calculator className="w-4 h-4 mt-0.5" style={{ color: "var(--text-secondary)" }} />
            <div>
              <h3 className="text-sm font-semibold">
                {pick4(
                  lang,
                  "Interactive DCF Valuation Model",
                  "DCF Asli Keemat Model (Bear / Base / Bull)",
                  "DCF असली कीमत मॉडल (सस्ता या महंगा?)",
                  "DCF અસલી કિંમત મોડલ (સસ્તું કે મોંઘું?)"
                )}
              </h3>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                {pick4(
                  lang,
                  "DCF estimates fair value per share based on the company's next 10 years of Free Cash Flow. ",
                  "DCF ka matlab: Aane wale 10 saal ke Free Cash Flow ke hisaab se ek share ki asli keemat kya honi chahiye. ",
                  "DCF का मतलब: अगले 10 साल में कंपनी कितना असली कैश कमाएगी, उस हिसाब से आज शेयर का सही दाम क्या होना चाहिए। ",
                  "DCF નો અર્થ: આગામી 10 વર્ષમાં કંપની કેટલી અસલી રોકડ કમાશે તે મુજબ આજે શેરની સાચી કિંમત શું હોવી જોઈએ. "
                )}
                {pickBi(lang, dcf.methodology_note)}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={resetDefaults}
              className="px-3 py-1.5 rounded-lg border text-xs transition"
              style={{ borderColor: "var(--border-subtle)", color: "var(--text-secondary)" }}
            >
              Reset
            </button>
            <button
              onClick={recalc}
              disabled={loading}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition"
              style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>Recalculate</span>
            </button>
          </div>
        </div>

        {dcf.applicability_warning && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{pickBi(lang, dcf.applicability_warning)}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 tabular-nums">
          <div className="rounded-lg border p-3.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Current Price", "Abhi Ka Price", "मौजूदा भाव", "હાલનો ભાવ")}</div>
            <div className="text-lg font-bold mt-0.5">{formatINR(dcf.current_price)}</div>
            <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Live/latest market quote", "Market mein abhi rate", "बाजार में अभी का भाव", "બજારમાં હાલનો ભાવ")}</div>
          </div>
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-3.5">
            <div className="text-xs font-semibold text-rose-600">{pick4(lang, "Bear Case", "Bear Case (Slow)", "कमजोर अनुमान (Bear)", "નબળો અંદાજ (Bear)")}</div>
            <div className="text-lg font-bold mt-0.5">{formatINR(dcf.bear_value)}</div>
            <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Conservative downside", "Agar growth dheemi rahi", "यदि कमाई धीमी रही", "જો વૃદ્ધિ ધીમી રહી")}</div>
          </div>
          <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3.5">
            <div className="text-xs font-semibold text-indigo-600">{pick4(lang, "Base Intrinsic Value", "Base Value (Asli Price)", "उचित मूल्य (Base)", "યોગ્ય મૂલ્ય (Base)")}</div>
            <div className="text-lg font-bold mt-0.5">{formatINR(dcf.base_value)}</div>
            <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Expected fair value", "Normal condition mein sahi daam", "सामान्य स्थिति में सही दाम", "સામાન્ય સ્થિતિમાં સાચી કિંમત")}</div>
          </div>
          <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3.5">
            <div className="text-xs font-semibold text-emerald-600">{pick4(lang, "Bull Case", "Bull Case (Fast)", "तेज विकास (Bull)", "ઝડપી વૃદ્ધિ (Bull)")}</div>
            <div className="text-lg font-bold mt-0.5">{formatINR(dcf.bull_value)}</div>
            <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Optimistic upside", "Agar growth tez rahi", "यदि ग्रोथ तेज रही", "જો વૃદ્ધિ ઝડપી રહી")}</div>
          </div>
          <div className="rounded-lg border p-3.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>{pick4(lang, "Margin of Safety", "Margin of Safety (Discount)", "सुरक्षा अंतर (MoS)", "સલામતી અંતર (MoS)")}</div>
            <div className={`text-lg font-bold mt-0.5 ${dcf.margin_of_safety_pct >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
              {dcf.margin_of_safety_pct > 0 ? "+" : ""}{dcf.margin_of_safety_pct}%
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: "var(--text-muted)" }}>
              {dcf.margin_of_safety_pct >= 15
                ? pick4(lang, "Attractive buffer", "Sasta discount par hai", "अच्छे डिस्काउंट पर उपलब्ध", "સારા ડિસ્કાઉન્ટ પર ઉપલબ્ધ")
                : dcf.margin_of_safety_pct >= 0
                ? pick4(lang, "Near fair value", "Sahi price ke aaspaas", "सही कीमत के आसपास", "યોગ્ય ભાવની આસપાસ")
                : pick4(lang, "Above Base fair value", "Base value se mehenga", "अनुमानित मूल्य से महंगा", "અંદાજિત મૂલ્ય કરતાં મોંઘું")}
            </div>
          </div>
        </div>

        <div className="rounded-xl border p-3 text-xs leading-relaxed" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}>
          <strong style={{ color: "var(--text-primary)" }}>
            {pick4(lang, "Effect & What To Do: ", "Asar aur Kya Karein: ", "इसका असर और क्या करें: ", "તેની અસર અને શું કરવું: ")}
          </strong>
          {dcf.margin_of_safety_pct >= 15
            ? pick4(
                lang,
                "Price sits safely below Base DCF value, giving cushion if earnings slow slightly. Verify fundamentals & cash flows before buying.",
                "Price Base value se sasta hai, isliye downside cushion achha milta hai. Buy karne se pehle cash flow aur debt check karein.",
                "शेयर उचित मूल्य से नीचे है, जिससे नुकसान का जोखिम घटता है। निवेश से पहले तिमाही नतीजे और कर्ज जांचें।",
                "શેર યોગ્ય મૂલ્યથી નીચે હોવાથી ઘટાડાનું જોખમ ઓછું રહે છે. ખરીદતા પહેલાં પરિણામો અને દેવું તપાસો."
              )
            : dcf.margin_of_safety_pct >= 0
            ? pick4(
                lang,
                "Price is near fair value (~0–15% buffer). Future returns will depend closely on actual profit growth; stagger buying slowly.",
                "Price lagbhag sahi daam ke paas hai. Aage ka return profit growth par nirbhar karega; ek saath nahi, dheere-dheere SIP/tranches mein dekhein.",
                "भाव लगभग सही कीमत के पास है। आगे का रिटर्न मुनाफा बढ़ने पर निर्भर करेगा; एक साथ के बजाय किस्तों में निवेश विचारें।",
                "ભાવ લગભગ યોગ્ય કિંમત પાસે છે. આગળનું વળતર નફાની વૃદ્ધિ પર આધાર રાખશે; એકસાથે બદલે હપ્તેથી રોકાણ વિચારો."
              )
            : pick4(
                lang,
                "Trading above Base fair value (negative Margin of Safety). High expectations are priced in — any growth miss can pull the price down; wait for dips or higher profit delivery.",
                "Abhi price Base DCF se mehenga hai. Iska asar yeh hota hai ki agar ek quarter result kamzor aaya toh share gir sakta hai — dips ka intezaar karein.",
                "अभी कीमत उचित मूल्य से महंगी है। इसका असर यह होता है कि किसी भी तिमाही में मुनाफा घटने पर शेयर तेजी से गिर सकता है — गिरावट का इंतजार बेहतर है।",
                "હાલનો ભાવ યોગ્ય મૂલ્ય કરતાં મોંઘો છે. તેની અસર એ થાય છે કે પરિણામ નબળું આવે તો શેર ઝડપથી ઘટી શકે છે — ભાવ ઘટાડાની રાહ જોવી વધુ સલામત છે."
              )}
        </div>

        {/* Visual DCF Diagrams */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          <div className="lg:col-span-5 rounded-xl border p-4" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
            <div className="text-xs font-semibold mb-2">Price vs Intrinsic Valuation Range (INR)</div>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[
                    { label: "Current", value: dcf.current_price, fill: "#64748b" },
                    { label: "Bear", value: dcf.bear_value, fill: "#ef4444" },
                    { label: "Base", value: dcf.base_value, fill: "#4f46e5" },
                    { label: "Bull", value: dcf.bull_value, fill: "#10b981" },
                  ]}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="label" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: "var(--tooltip-bg)", borderColor: "var(--tooltip-border)", color: "var(--tooltip-fg)", borderRadius: 8, fontSize: 12 }} />
                  <Bar dataKey="value" name="Per Share (INR)" radius={[4, 4, 0, 0]}>
                    {["#64748b", "#ef4444", "#4f46e5", "#10b981"].map((c, idx) => (
                      <Cell key={idx} fill={c} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="lg:col-span-7 rounded-xl border p-4" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
            <div className="text-xs font-semibold mb-2">10-Year Projected Free Cash Flow vs Present Value (Cr)</div>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dcf.projected_cash_flows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="year" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: "var(--tooltip-bg)", borderColor: "var(--tooltip-border)", color: "var(--tooltip-fg)", borderRadius: 8, fontSize: 12 }} />
                  <Legend />
                  <Bar dataKey="fcf_cr" name="Projected FCF" fill="#4f46e5" radius={[3, 3, 0, 0]} />
                  <Bar dataKey="pv_fcf_cr" name="Discounted PV" fill="#10b981" radius={[3, 3, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { key: "revenue_growth_y1_5_pct", label: "Rev Growth Y1–5 (%)" },
            { key: "revenue_growth_y6_10_pct", label: "Rev Growth Y6–10 (%)" },
            { key: "target_ebit_margin_pct", label: "Target EBIT Margin (%)" },
            { key: "tax_rate_pct", label: "Tax Rate (%)" },
            { key: "capex_pct_of_revenue", label: "CapEx % of Rev" },
            { key: "nwc_pct_of_incremental_rev", label: "NWC % of Inc. Rev" },
            { key: "wacc_pct", label: "WACC / Cost of Equity (%)" },
            { key: "terminal_growth_pct", label: "Terminal Growth (%)" },
          ].map((field) => (
            <div key={field.key}>
              <label className="block text-xs font-medium mb-1" style={{ color: "var(--text-muted)" }}>{field.label}</label>
              <input
                type="number"
                step="0.5"
                value={assumptions[field.key]}
                onChange={(e) => setAssumptions({ ...assumptions, [field.key]: parseFloat(e.target.value) || 0 })}
                className="w-full rounded-lg border px-2.5 py-1.5 text-xs bg-transparent tabular-nums"
                style={{ borderColor: "var(--border-strong)" }}
              />
            </div>
          ))}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs tabular-nums pt-3 border-t" style={{ borderColor: "var(--border-subtle)" }}>
          <div><span style={{ color: "var(--text-muted)" }}>PV of 10Y FCF: </span><strong>{formatCr(dcf.pv_of_fcf_cr)}</strong></div>
          <div><span style={{ color: "var(--text-muted)" }}>PV Terminal Val: </span><strong>{formatCr(dcf.pv_of_terminal_value_cr)}</strong></div>
          <div><span style={{ color: "var(--text-muted)" }}>Enterprise Val: </span><strong>{formatCr(dcf.enterprise_value_cr)}</strong></div>
          <div><span style={{ color: "var(--text-muted)" }}>Equity Val: </span><strong>{formatCr(dcf.equity_value_cr)}</strong></div>
        </div>

        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: "var(--text-muted)" }}>
            Sensitivity Matrix (WACC vs Terminal Growth)
          </h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums border-collapse">
              <thead>
                <tr className="border-b" style={{ borderColor: "var(--border-subtle)" }}>
                  <th className="py-2 px-3 text-left font-medium" style={{ color: "var(--text-muted)" }}>WACC \ Term. Growth</th>
                  {dcf.sensitivity_matrix[0]?.cells.map((c: any) => (
                    <th key={c.terminal_growth_pct} className="py-2 px-3 text-right font-medium">{c.terminal_growth_pct}%</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dcf.sensitivity_matrix.map((row: any) => (
                  <tr key={row.wacc_pct} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                    <td className="py-2 px-3 font-medium">{row.wacc_pct}%</td>
                    {row.cells.map((cell: any) => {
                      const attractive = cell.intrinsic_value >= dcf.current_price;
                      return (
                        <td
                          key={cell.terminal_growth_pct}
                          className={`py-2 px-3 text-right font-medium ${attractive ? "text-emerald-400" : "text-rose-400"}`}
                        >
                          {formatINR(cell.intrinsic_value, 0)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
