"use client";

import React, { useEffect, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Download,
  History,
  Send,
  ShieldAlert,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatINR, getApiBase } from "@/lib/api";
import { pick4, pickBi, tr } from "@/lib/i18n";

function renderFormattedChat(text: string) {
  return text.split("\n").map((line, idx) => {
    if (!line.trim()) return <div key={idx} className="h-2" />;
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <div key={idx} className="leading-relaxed">
        {parts.map((part, pIdx) =>
          part.startsWith("**") && part.endsWith("**") ? (
            <strong key={pIdx} style={{ color: "var(--text-primary)" }}>
              {part.slice(2, -2)}
            </strong>
          ) : (
            <span key={pIdx}>{part}</span>
          )
        )}
      </div>
    );
  });
}


export function AiResearchPanel({
  symbol,
  report,
}: {
  symbol: string;
  report: any;
}) {
  const { lang, token } = useApp();
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [historyItems, setHistoryItems] = useState<any[]>([]);
  const [savingHist, setSavingHist] = useState(false);

  const loadHistory = () => {
    apiFetch<{ items: any[] }>(`/api/research/history/${symbol}`, {}, token)
      .then((d) => setHistoryItems(d.items || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadHistory();
  }, [symbol, token]);

  const askAI = async (qText?: string) => {
    const q = (qText ?? question).trim();
    if (!q) return;
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    if (!qText) setQuestion("");
    setChatLoading(true);
    try {
      const res = await apiFetch<{ answer: string }>("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ symbol, question: q, language: lang }),
      });
      setMessages((prev) => [...prev, { role: "assistant", text: res.answer }]);
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: "assistant", text: err?.message || "Error answering question." }]);
    } finally {
      setChatLoading(false);
    }
  };

  const saveSnapshot = async () => {
    setSavingHist(true);
    try {
      await apiFetch(`/api/research/history/${symbol}?language=${lang}`, { method: "POST" }, token);
      loadHistory();
    } finally {
      setSavingHist(false);
    }
  };

  const stanceColors: Record<string, string> = {
    "BUY CANDIDATE": "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
    WATCHLIST: "border-zinc-500/40 bg-zinc-500/10 text-zinc-200",
    "WAIT FOR BETTER VALUATION": "border-amber-500/40 bg-amber-500/10 text-amber-400",
    "AVOID / HIGH RISK": "border-rose-500/40 bg-rose-500/10 text-rose-400",
    "INSUFFICIENT DATA": "border-zinc-600 bg-zinc-800 text-zinc-300",
  };

  const quickQuestions =
    lang === "hindi"
      ? [
          "इस कंपनी को आसान भाषा में समझाइए",
          "इसका P/E भाव सस्ता है या महंगा?",
          "क्या इस कंपनी का कर्ज बढ़ रहा है?",
          "ताजा तिमाही नतीजे कैसे रहे?",
          "इसमें सबसे बड़े जोखिम क्या हैं?",
        ]
      : lang === "gu"
      ? [
          "આ કંપનીને સરળ ભાષામાં સમજાવો",
          "તેનો P/E ભાવ સસ્તો છે કે મોંઘો?",
          "શું કંપનીનું દેવું વધી રહ્યું છે?",
          "તાજા ત્રિમાસિક પરિણામો કેવા રહ્યા?",
          "સૌથી મોટા જોખમો કયા છે?",
        ]
      : lang === "hi"
      ? [
          "Is company ko beginner ki tarah simple bhasha mein samjhao",
          "Iska P/E kyun high ya low hai?",
          "Kya iska debt badh raha hai?",
          "Latest quarterly results kaise rahe?",
          "Sabse bade risks kya hain?",
        ]
      : [
          "Explain this company like I am a beginner",
          "Why is its P/E at this level?",
          "Is its debt increasing?",
          "Explain its latest quarterly results",
          "Compare this company with its competitors",
          "What are the biggest risks?",
        ];

  return (
    <div className="space-y-5">
      <div className="rounded-xl border p-5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-1.5 text-xs uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
              <Bot className="w-4 h-4" />
              <span>AI Equity Research Conclusion</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
              <span className="text-lg font-semibold">{report.research_label}</span>
              <span className={`px-2.5 py-0.5 rounded-md border text-xs font-semibold ${stanceColors[report.investment_stance] || ""}`}>
                {report.investment_stance}
              </span>
            </div>
            <p className="text-xs mt-1" style={{ color: "var(--text-muted)" }}>
              Overall Score: <strong>{report.overall_score}/100</strong> · Quality (ex-Val):{" "}
              <strong>{report.quality_only_score}/100</strong> · Coverage: <strong>{report.data_coverage_pct}% ({report.confidence_level})</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`${getApiBase()}/api/reports/${symbol}/pdf?lang=en`}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition hover:opacity-85"
              style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
            >
              <Download className="w-3.5 h-3.5" />
              {tr(lang, "downloadEnPdf")}
            </a>
            <a
              href={`${getApiBase()}/api/reports/${symbol}/pdf?lang=hi`}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition hover:opacity-85"
              style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
            >
              <Download className="w-3.5 h-3.5" />
              {tr(lang, "downloadHiPdf")}
            </a>
            <button
              onClick={saveSnapshot}
              disabled={savingHist}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition"
              style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
            >
              <History className="w-3.5 h-3.5" />
              {pick4(lang, "Save Snapshot", "Save Snapshot", "स्नैपशॉट सेव करें", "સ્નેપશોટ સેવ કરો")}
            </button>
          </div>
        </div>

        <div className="mt-4 rounded-lg border px-3 py-2 text-xs" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}>
          {pickBi(lang, report.regulatory_disclaimer)}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-5">
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400 mb-3">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {pick4(lang, "Why Consider Buying", "Kharidne Par Kyun Vichar Karein", "क्यों खरीदें (मजबूत पक्ष)", "કેમ ખરીદવું (મજબૂત પાસાં)")}
          </h4>
          <ul className="space-y-3 text-sm leading-relaxed">
            {((report.why_consider_buying as any)?.[lang] || report.why_consider_buying?.[lang === "en" ? "en" : "hi"] || []).map((item: string, idx: number) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-emerald-400">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl border border-rose-500/25 bg-rose-500/5 p-5">
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-rose-400 mb-3">
            <XCircle className="w-4 h-4 shrink-0" />
            {pick4(lang, "Why Not Buy / Key Cautions", "Kharidne Se Kyun Bachein", "क्यों बचें (सावधानी व जोखिम)", "કેમ બચવું (સાવચેતી અને જોખમો)")}
          </h4>
          <ul className="space-y-3 text-sm leading-relaxed">
            {((report.why_not_buy as any)?.[lang] || report.why_not_buy?.[lang === "en" ? "en" : "hi"] || []).map((item: string, idx: number) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-rose-400">•</span>
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {["company_overview", "financial_health", "management_quality", "growth_potential", "valuation", "risk_analysis"].map((k) => {
          const sec = report.sections[k];
          return (
            <div key={k} className="rounded-xl border p-5 space-y-2.5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
              <h4 className="text-xs font-bold uppercase tracking-wider">{pickBi(lang, sec.title)}</h4>
              <p className="text-sm leading-7" style={{ color: "var(--text-secondary)" }}>
                {pickBi(lang, sec.body)}
              </p>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border p-5 space-y-3" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400">
            <TrendingUp className="w-4 h-4 shrink-0" />
            {pick4(lang, "What Should Improve", "Kya Sudharna Chahiye", "कंपनी में क्या सुधरना चाहिए", "કંપનીમાં શું સુધરવું જોઈએ")}
          </h4>
          <ul className="space-y-2.5 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {report.what_should_improve.map((item: any, idx: number) => (
              <li key={idx}>• {pickBi(lang, item)}</li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl border p-5 space-y-3" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <h4 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            {pick4(lang, "What To Monitor", "Aage Kya Monitor Karein", "आगे किन बातों पर नजर रखें", "આગળ કઈ બાબતો પર નજર રાખવી")}
          </h4>
          <ul className="space-y-2.5 text-sm leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {report.what_to_monitor.map((item: any, idx: number) => (
              <li key={idx}>• {pickBi(lang, item)}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Interactive AI Financial Chat */}
      <div className="rounded-xl border p-5 space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div>
          <h4 className="text-sm font-semibold flex items-center gap-2">
            <Bot className="w-4 h-4" />
            <span>AI Financial Chat ({symbol})</span>
          </h4>
          <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
            {pick4(
              lang,
              "Ask anything about financial health, valuation, debt, or competitors — grounded strictly in retrieved data.",
              "Verified numbers par aadharit koi bhi sawaal poochein.",
              "असली वित्तीय आंकड़ों पर आधारित कोई भी सवाल पूछें — जवाब आपकी चुनी भाषा में मिलेगा।",
              "અસલી નાણાકીય ડેટા પર આધારિત કોઈપણ પ્રશ્ન પૂછો — જવાબ તમારી પસંદ કરેલી ભાષામાં મળશે."
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {quickQuestions.map((qq) => (
            <button
              key={qq}
              onClick={() => askAI(qq)}
              className="text-xs px-3 py-1 rounded-lg border transition hover:opacity-85"
              style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
            >
              {qq}
            </button>
          ))}
        </div>

        {messages.length > 0 && (
          <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`rounded-xl p-4 text-sm leading-relaxed border ${
                  m.role === "user" ? "ml-8" : "mr-8"
                }`}
                style={{
                  background: m.role === "user" ? "var(--bg-hover)" : "var(--bg-elevated)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="text-xs font-semibold uppercase mb-1.5" style={{ color: "var(--text-muted)" }}>
                  {m.role === "user" ? "You" : "AI Equity Analyst"}
                </div>
                <div className="space-y-0.5">{renderFormattedChat(m.text)}</div>
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            askAI();
          }}
          className="flex gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={pick4(lang, "Ask a question about this stock...", "Apna sawaal likhein...", "इस शेयर के बारे में सवाल लिखें...", "આ શેર વિશે તમારો પ્રશ્ન લખો...")}
            className="flex-1 rounded-lg border px-3.5 py-2 text-xs bg-transparent focus:outline-none"
            style={{ borderColor: "var(--border-strong)" }}
          />
          <button
            type="submit"
            disabled={chatLoading}
            className="px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-1.5"
            style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
          >
            <Send className="w-3.5 h-3.5" />
            <span>{chatLoading ? "..." : pick4(lang, "Ask", "Poochein", "पूछें", "પૂછો")}</span>
          </button>
        </form>
      </div>

      {/* Research History */}
      <div className="rounded-xl border p-5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <h4 className="text-sm font-semibold mb-3 flex items-center gap-2">
          <History className="w-4 h-4" />
          <span>{pick4(lang, "Research History", "Research History", "रिसर्च इतिहास (Saved)", "રિસર્ચ ઇતિહાસ (Saved)")}</span>
        </h4>
        {historyItems.length === 0 ? (
          <p className="text-xs" style={{ color: "var(--text-muted)" }}>
            {pick4(
              lang,
              "No saved snapshots yet. Click 'Save Snapshot' above to archive this analysis.",
              "Abhi koi snapshot save nahi hai. Upar 'Save Snapshot' click karein.",
              "अभी कोई स्नैपशॉट सेव नहीं है। विश्लेषण सुरक्षित करने के लिए ऊपर 'स्नैपशॉट सेव करें' दबाएं।",
              "હજુ સુધી કોઈ સ્નેપશોટ સેવ નથી. વિશ્લેષણ સાચવવા ઉપર 'સ્નેપશોટ સેવ કરો' દબાવો."
            )}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs tabular-nums">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                  <th className="py-2 pr-3 font-medium">Saved At</th>
                  <th className="py-2 pr-3 font-medium">Score</th>
                  <th className="py-2 pr-3 font-medium">Label</th>
                  <th className="py-2 pr-3 font-medium">Stance</th>
                  <th className="py-2 pr-3 font-medium">Price</th>
                  <th className="py-2 pr-3 font-medium">DCF Base</th>
                </tr>
              </thead>
              <tbody>
                {historyItems.map((h) => (
                  <tr key={h.id} className="border-b last:border-b-0" style={{ borderColor: "var(--border-subtle)" }}>
                    <td className="py-2 pr-3">{new Date(h.created_at).toLocaleString()}</td>
                    <td className="py-2 pr-3 font-semibold">{h.overall_score}/100</td>
                    <td className="py-2 pr-3">{h.research_label}</td>
                    <td className="py-2 pr-3">{h.investment_stance}</td>
                    <td className="py-2 pr-3">{formatINR(h.current_price)}</td>
                    <td className="py-2 pr-3">{formatINR(h.intrinsic_value_base)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
