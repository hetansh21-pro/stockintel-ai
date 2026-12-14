"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Download, FileText, GitCompare, Search, Upload } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, getApiBase } from "@/lib/api";
import { pick4, pickBi } from "@/lib/i18n";
import { CompanyLogo } from "@/components/CompanyLogo";
import { StockSearchInput, StockSearchResult } from "@/components/StockSearchInput";

export default function ReportsPage() {
  const { lang, token, openStockTab } = useApp();
  const [reportStock, setReportStock] = useState<StockSearchResult | null>(null);
  const [uploadStock, setUploadStock] = useState<StockSearchResult | null>(null);
  const [docs, setDocs] = useState<any[]>([]);
  const [docType, setDocType] = useState("Annual Report");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [activeDoc, setActiveDoc] = useState<any>(null);
  const [compareA, setCompareA] = useState<string>("");
  const [compareB, setCompareB] = useState<string>("");
  const [compareRes, setCompareRes] = useState<any>(null);
  const [error, setError] = useState("");

  const loadDocs = () => {
    apiFetch<any[]>("/api/documents", {}, token)
      .then((d) => {
        setDocs(d);
        if (d.length > 0 && !activeDoc) setActiveDoc(d[0]);
        if (d.length >= 2) {
          setCompareA(String(d[1].id));
          setCompareB(String(d[0].id));
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadDocs();
  }, [token]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !uploadStock) return;
    setError("");
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("symbol", uploadStock.symbol);
      form.append("doc_type", docType);
      const res = await apiFetch<any>("/api/documents/upload", { method: "POST", body: form }, token);
      setActiveDoc(res);
      setFile(null);
      loadDocs();
    } catch (err: any) {
      setError(err?.message || "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const runCompare = async () => {
    if (!compareA || !compareB) return;
    const res = await apiFetch<any>(`/api/documents/compare?doc_a_id=${compareA}&doc_b_id=${compareB}`);
    setCompareRes(res);
  };

  return (
    <div className="space-y-5">
      <div className="rounded-xl border p-5 space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
        <div>
          <h1 className="text-xl font-bold flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600" />
            <span>{pick4(lang, "Investment Research PDF Reports", "Investment Research PDF Reports", "निवेश रिसर्च PDF रिपोर्ट", "રોકાણ રિસર્ચ PDF રિપોર્ટ")}</span>
          </h1>
          <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
            {pick4(
              lang,
              "Search any NSE/BSE listed company below to generate and download its equity research PDF in English or Hinglish.",
              "Kisi bhi NSE/BSE company ko search karke English ya Hinglish mein poora equity research PDF download karein.",
              "किसी भी NSE/BSE कंपनी को खोजकर पूरी इक्विटी रिसर्च PDF रिपोर्ट डाउनलोड करें।",
              "કોઈપણ NSE/BSE કંપની શોધીને તેની સંપૂર્ણ ઇક્વિટી રિસર્ચ PDF રિપોર્ટ ડાઉનલોડ કરો."
            )}
          </p>
        </div>

        <div className="max-w-xl">
          <StockSearchInput
            onSelect={(stock) => setReportStock(stock)}
            placeholder={pick4(
              lang,
              "Search company for PDF report (e.g. TCS, VEDL, SBIN, RELIANCE)...",
              "PDF report ke liye company search karein (e.g. TCS, VEDL, SBIN)...",
              "PDF रिपोर्ट के लिए कंपनी खोजें (जैसे TCS, VEDL, SBIN)...",
              "PDF રિપોર્ટ માટે કંપની શોધો (જેમ કે TCS, VEDL, SBIN)..."
            )}
          />
        </div>

        {reportStock ? (
          <div
            className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-4"
            style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <CompanyLogo
                symbol={reportStock.symbol}
                name={reportStock.company_name}
                website={reportStock.website}
                initials={reportStock.logo_initials}
                size="lg"
              />
              <div className="min-w-0">
                <div className="text-base font-bold truncate">
                  {reportStock.company_name}{" "}
                  <span className="font-mono text-sm font-normal" style={{ color: "var(--text-muted)" }}>
                    ({reportStock.symbol} · {reportStock.exchange})
                  </span>
                </div>
                <div className="text-sm truncate" style={{ color: "var(--text-secondary)" }}>
                  {reportStock.sector || "Equity"} {reportStock.industry ? `· ${reportStock.industry}` : ""}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/stocks/${reportStock.symbol}`}
                onClick={() => openStockTab(reportStock.symbol, reportStock.short_name)}
                className="px-3.5 py-2 rounded-lg border text-sm font-semibold hover:opacity-85"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-card)" }}
              >
                {pick4(lang, "Open Full Analysis", "Open Analysis", "पूरा विश्लेषण खोलें", "સંપૂર્ણ વિશ્લેષણ ખોલો")}
              </Link>
              <a
                href={`${getApiBase()}/api/reports/${reportStock.symbol}/pdf?lang=en`}
                className="px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-1.5 text-white hover:opacity-90"
                style={{ background: "var(--accent)" }}
              >
                <Download className="w-4 h-4" />
                <span>Download English PDF</span>
              </a>
              <a
                href={`${getApiBase()}/api/reports/${reportStock.symbol}/pdf?lang=hi`}
                className="px-4 py-2 rounded-lg border text-sm font-semibold flex items-center gap-1.5 hover:opacity-85"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-card)" }}
              >
                <Download className="w-4 h-4" />
                <span>Download Hinglish PDF</span>
              </a>
            </div>
          </div>
        ) : (
          <div
            className="rounded-xl border border-dashed p-6 text-center space-y-1.5"
            style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
          >
            <Search className="w-6 h-6 mx-auto opacity-50" />
            <div className="text-sm font-semibold">
              {pick4(lang, "No company selected yet", "Koi company select nahi hai", "अभी कोई कंपनी चुनी नहीं गई है", "હજુ સુધી કોઈ કંપની પસંદ કરી નથી")}
            </div>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {pick4(
                lang,
                "Type any NSE/BSE company name or ticker above to generate an English or Hinglish PDF report.",
                "Upar search box mein company ka naam ya symbol likhein.",
                "PDF रिपोर्ट बनाने के लिए ऊपर सर्च बॉक्स में कंपनी का नाम लिखें।",
                "PDF રિપોર્ટ બનાવવા માટે ઉપર સર્ચ બોક્સમાં કંપનીનું નામ લખો."
              )}
            </p>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <form onSubmit={handleUpload} className="rounded-xl border p-5 space-y-3.5" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          <h2 className="text-base font-bold flex items-center gap-2">
            <Upload className="w-4 h-4 text-indigo-600" />
            <span>Annual Report &amp; PDF Intelligence</span>
          </h2>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            {pick4(
              lang,
              "Upload Annual Reports, Quarterly Filings, or Transcripts (PDF) to extract tables, risks, and page citations.",
              "Annual report ya transcript PDF upload karein — AI tables, risks aur page citations nikalega.",
              "वार्षिक रिपोर्ट या ट्रांसक्रिप्ट PDF अपलोड करें — AI मुख्य जोखिम और सारांश निकालेगा।",
              "વાર્ષિક રિપોર્ટ કે ટ્રાન્સક્રિપ્ટ PDF અપલોડ કરો — AI મુખ્ય જોખમો અને સારાંશ કાઢશે."
            )}
          </p>

          {error && <div className="text-sm text-rose-500">{error}</div>}

          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>
              Company Symbol (Search & Select)
            </label>
            <StockSearchInput
              compact
              onSelect={(s) => setUploadStock(s)}
              valueLabel={uploadStock ? `${uploadStock.symbol} — ${uploadStock.short_name || uploadStock.company_name}` : undefined}
              onClear={() => setUploadStock(null)}
              placeholder="Search company (e.g. TCS, VEDL)..."
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>Document Type</label>
            <select
              value={docType}
              onChange={(e) => setDocType(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-sm bg-transparent"
              style={{ borderColor: "var(--border-strong)" }}
            >
              <option style={{ background: "var(--bg-card)", color: "var(--text-primary)" }}>Annual Report</option>
              <option style={{ background: "var(--bg-card)", color: "var(--text-primary)" }}>Quarterly Report</option>
              <option style={{ background: "var(--bg-card)", color: "var(--text-primary)" }}>Investor Presentation</option>
              <option style={{ background: "var(--bg-card)", color: "var(--text-primary)" }}>Earnings Call Transcript</option>
              <option style={{ background: "var(--bg-card)", color: "var(--text-primary)" }}>Financial Statements</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1.5" style={{ color: "var(--text-muted)" }}>PDF File (Max 15 MB)</label>
            <input type="file" accept=".pdf" required onChange={(e) => setFile(e.target.files?.[0] || null)} className="w-full text-sm" />
          </div>
          <button
            type="submit"
            disabled={uploading || !file || !uploadStock}
            className="w-full py-2.5 rounded-lg text-sm font-semibold disabled:opacity-50"
            style={{ background: "var(--accent)", color: "var(--accent-fg)" }}
          >
            {uploading ? "Extracting..." : "Extract & Analyze PDF"}
          </button>

          {docs.length > 0 && (
            <div className="pt-3 border-t space-y-2" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="text-xs font-semibold">Uploaded ({docs.length})</div>
              {docs.map((d) => (
                <button
                  type="button"
                  key={d.id}
                  onClick={() => setActiveDoc(d)}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm border transition"
                  style={
                    activeDoc?.id === d.id
                      ? { borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }
                      : { borderColor: "var(--border-subtle)" }
                  }
                >
                  <div className="font-semibold truncate">{d.filename}</div>
                  <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                    {d.symbol || "General"} · {d.doc_type} · {d.page_count}p
                  </div>
                </button>
              ))}
            </div>
          )}
        </form>

        <div className="lg:col-span-2 rounded-xl border p-5 space-y-4" style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}>
          {activeDoc ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3" style={{ borderColor: "var(--border-subtle)" }}>
                <div>
                  <h3 className="text-base font-bold">{activeDoc.filename}</h3>
                  <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                    {activeDoc.symbol || "General"} · {activeDoc.doc_type} · {activeDoc.page_count} pages · {activeDoc.extracted_tables_count} table rows
                  </div>
                </div>
              </div>

              <div className="text-sm p-3.5 rounded-lg leading-relaxed" style={{ background: "var(--bg-elevated)" }}>
                {pickBi(lang, activeDoc.summary)}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-rose-500">
                    Risk Factors (Page Citations)
                  </h4>
                  {(activeDoc.risk_factors || []).map((rf: any, i: number) => (
                    <div key={i} className="text-sm border rounded-lg p-3" style={{ borderColor: "var(--border-subtle)" }}>
                      <span className="font-mono font-bold">[p.{rf.page}]</span> {rf.snippet}
                    </div>
                  ))}
                  {!activeDoc.risk_factors?.length && (
                    <div className="text-sm" style={{ color: "var(--text-muted)" }}>No risk keywords detected in extracted text.</div>
                  )}
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-600">
                    Management Commentary
                  </h4>
                  {(activeDoc.management_commentary || []).map((mc: any, i: number) => (
                    <div key={i} className="text-sm border rounded-lg p-3" style={{ borderColor: "var(--border-subtle)" }}>
                      <span className="font-mono font-bold">[p.{mc.page}]</span> {mc.snippet}
                    </div>
                  ))}
                </div>
              </div>

              {docs.length >= 2 && (
                <div className="pt-3 border-t space-y-2.5" style={{ borderColor: "var(--border-subtle)" }}>
                  <div className="text-sm font-bold flex items-center gap-2">
                    <GitCompare className="w-4 h-4" />
                    <span>Compare Uploaded Reports</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <select value={compareA} onChange={(e) => setCompareA(e.target.value)} className="rounded-lg border px-2.5 py-1.5 text-sm bg-transparent" style={{ borderColor: "var(--border-strong)" }}>
                      {docs.map((d) => <option key={d.id} value={d.id} style={{ background: "var(--bg-card)", color: "var(--text-primary)" }}>{d.filename}</option>)}
                    </select>
                    <select value={compareB} onChange={(e) => setCompareB(e.target.value)} className="rounded-lg border px-2.5 py-1.5 text-sm bg-transparent" style={{ borderColor: "var(--border-strong)" }}>
                      {docs.map((d) => <option key={d.id} value={d.id} style={{ background: "var(--bg-card)", color: "var(--text-primary)" }}>{d.filename}</option>)}
                    </select>
                    <button onClick={runCompare} className="px-3.5 py-1.5 rounded-lg text-sm font-semibold" style={{ background: "var(--accent)", color: "var(--accent-fg)" }}>Compare</button>
                  </div>
                  {compareRes && (
                    <div className="text-sm p-3 rounded-lg" style={{ background: "var(--bg-elevated)" }}>
                      {pickBi(lang, compareRes.summary)}
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="text-sm py-12 text-center" style={{ color: "var(--text-muted)" }}>
              Upload a PDF Annual Report, Filing, or Transcript on the left to inspect extracted tables, risks, and management commentary.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
