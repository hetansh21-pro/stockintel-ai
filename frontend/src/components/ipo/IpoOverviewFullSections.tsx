"use client";

import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Building2,
  PieChart as PieChartIcon,
  Target,
  TrendingUp,
  Users,
  Scale,
  BarChart3,
  FileText,
} from "lucide-react";
import { fmtCr, fmtSub, type IPODetailPayload } from "@/lib/ipoTypes";
import { useApp } from "@/context/AppContext";
import { pick4 } from "@/lib/i18n";
import { useAutoTranslateList } from "@/lib/autoTranslate";

export interface IpoJiProfile {
  details?: { label: string; value: string }[];
  lot_sizes?: { application: string; lots: string; shares: string; amount: string }[];
  reservation?: {
    chart?: Record<string, number>;
    rows?: { category: string; shares: string; max_allottees?: string }[];
  };
  valuations?: { group: string; label: string; value: string }[];
  about?: string[];
  promoters?: { text?: string; pre_holding?: string | null; post_holding?: string | null };
  objectives?: string[];
  anchor_investors?: string[];
  peers?: { name: string; pb: string; pe: string; ronw: string; revenue: string }[];
}

const PIE_COLORS: Record<string, string> = {
  anchor: "#8b5cf6",
  qib: "#10b981",
  nii: "#38bdf8",
  retail: "#f43f5e",
  emp: "#f59e0b",
  sha: "#a3e635",
  marketMaker: "#94a3b8",
};

const PIE_LABELS: Record<string, string> = {
  anchor: "Anchor",
  qib: "QIB",
  nii: "NII (HNI)",
  retail: "Retail",
  emp: "Employee",
  sha: "Shareholder",
  marketMaker: "Market Maker",
};

const TOOLTIP_STYLE: React.CSSProperties = {
  background: "var(--bg-elevated)",
  border: "1px solid var(--border-subtle)",
  borderRadius: "2px",
  color: "var(--text-primary)",
  fontSize: "12px",
};

function CardHeader({ icon: Icon, title }: { icon: React.ComponentType<{ className?: string }>; title: string }) {
  return (
    <div
      className="flex items-center gap-2 px-4 py-2.5 border-b text-xs font-bold"
      style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
    >
      <Icon className="w-3.5 h-3.5 text-blue-500" />
      <span>{title}</span>
    </div>
  );
}

export function IpoOverviewFullSections({
  ipo,
  profile,
}: {
  ipo: IPODetailPayload;
  profile?: IpoJiProfile | null;
}) {
  const { lang } = useApp();
  const details = profile?.details || [];
  const lotSizes = profile?.lot_sizes || [];
  const resChartEntries = Object.entries(profile?.reservation?.chart || {}).filter(([, v]) => v > 0);
  const resRows = profile?.reservation?.rows || [];
  const pieData = resChartEntries.map(([k, v]) => ({
    key: k,
    name: PIE_LABELS[k] || k.toUpperCase(),
    value: v,
  }));

  const valGroups: Record<string, { label: string; value: string }[]> = {};
  for (const m of profile?.valuations || []) {
    const g = (m.group || "metrics").toUpperCase();
    valGroups[g] = valGroups[g] || [];
    valGroups[g].push({ label: m.label, value: m.value });
  }

  const latestSub = ipo.latest_subscription;
  const rawAbout = profile?.about || [];
  const promoters = profile?.promoters;
  const rawObjectives = profile?.objectives || [];
  const rawAnchors = profile?.anchor_investors || [];
  const peers = profile?.peers || [];
  const financials = ipo.financials || [];

  // Auto-translate company prose paragraphs when Hindi / Gujarati is selected (cached permanently)
  const aboutParas = useAutoTranslateList(rawAbout, lang);
  const objectives = useAutoTranslateList(rawObjectives, lang);
  const anchorParas = useAutoTranslateList(rawAnchors, lang);
  const [promoterTextTr] = useAutoTranslateList(promoters?.text ? [promoters.text] : [], lang);

  const hasLotFallback = !lotSizes.length && ipo.price_band.lot_size && (ipo.price_band.high || ipo.price_band.low);
  const effectiveLots = hasLotFallback
    ? (() => {
        const lot = ipo.price_band.lot_size!;
        const price = ipo.price_band.high || ipo.price_band.low!;
        const oneLotAmt = lot * price;
        const rMaxLots = Math.max(1, Math.floor(200000 / oneLotAmt));
        const sMinLots = rMaxLots + 1;
        const bMinLots = Math.max(sMinLots + 1, Math.floor(1000000 / oneLotAmt) + 1);
        const mk = (app: string, n: number) => ({
          application: app,
          lots: String(n),
          shares: (n * lot).toLocaleString("en-IN"),
          amount: `₹${Math.round(n * oneLotAmt).toLocaleString("en-IN")}`,
        });
        return [
          mk("Retail (min)", 1),
          mk("Retail (max)", rMaxLots),
          mk("sHNI (min)", sMinLots),
          mk("bHNI (min)", bMinLots),
        ];
      })()
    : lotSizes;

  return (
    <div className="space-y-4">
      {/* 1. Key IPO Details + Market Lot Size (2-col) */}
      {(details.length > 0 || effectiveLots.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {details.length > 0 && (
            <div
              className="rounded-sm border overflow-hidden"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <CardHeader
                icon={FileText}
                title={`${ipo.company_name} ${pick4(lang, "IPO Details", "IPO Details", "IPO विवरण", "IPO વિગતો")}`}
              />
              <div className="divide-y text-xs" style={{ borderColor: "var(--border-subtle)" }}>
                {details.map((row) => (
                  <div
                    key={row.label}
                    className="px-4 py-2.5 flex items-start justify-between gap-4"
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <span className="shrink-0" style={{ color: "var(--text-muted)" }}>
                      {row.label}
                    </span>
                    <span className="font-semibold text-right font-mono-num">{row.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {effectiveLots.length > 0 && (
            <div
              className="rounded-sm border overflow-hidden"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <CardHeader
                icon={Building2}
                title={pick4(lang, "Market Lot Size", "Market Lot Size", "मार्केट लॉट साइज", "માર્કેટ લોટ સાઈઝ")}
              />
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr
                      className="border-b text-[10.5px] uppercase tracking-wider"
                      style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}
                    >
                      <th className="py-2 px-4">{pick4(lang, "Application", "Application", "श्रेणी", "અરજી")}</th>
                      <th className="py-2 px-3 text-right">{pick4(lang, "Lots", "Lots", "लॉट", "લોટ")}</th>
                      <th className="py-2 px-3 text-right">{pick4(lang, "Shares", "Shares", "शेयर", "શેર")}</th>
                      <th className="py-2 px-4 text-right">{pick4(lang, "Amount", "Amount", "राशि", "રકમ")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {effectiveLots.map((r) => (
                      <tr key={r.application} style={{ borderColor: "var(--border-subtle)" }}>
                        <td className="py-2.5 px-4 font-semibold">{r.application}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{r.lots}</td>
                        <td className="py-2.5 px-3 text-right font-mono-num">{r.shares}</td>
                        <td className="py-2.5 px-4 text-right font-mono-num font-bold">{r.amount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Reservation Table + Pie Chart */}
      {(resRows.length > 0 || pieData.length > 0) && (
        <div
          className="rounded-sm border overflow-hidden"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <CardHeader
            icon={PieChartIcon}
            title={`${ipo.company_name} ${pick4(lang, "IPO Reservation", "IPO Reservation", "IPO आरक्षण", "IPO અનામત")}`}
          />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 p-4 items-center">
            {resRows.length > 0 && (
              <div className="lg:col-span-2 overflow-x-auto border rounded-sm" style={{ borderColor: "var(--border-subtle)" }}>
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr
                      className="border-b text-[10.5px] uppercase tracking-wider"
                      style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}
                    >
                      <th className="py-2 px-3">{pick4(lang, "Investor Category", "Category", "निवेशक श्रेणी", "રોકાણકાર શ્રેણી")}</th>
                      <th className="py-2 px-3 text-right">{pick4(lang, "Shares Offered", "Shares Offered", "प्रस्तावित शेयर", "ઓફર કરેલ શેર")}</th>
                      <th className="py-2 px-3 text-right">{pick4(lang, "Max Allottees", "Max Allottees", "अधिकतम आवंटी", "મહત્તમ એલોટી")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                    {resRows.map((r) => (
                      <tr key={r.category} style={{ borderColor: "var(--border-subtle)" }}>
                        <td className="py-2 px-3 font-medium">{r.category}</td>
                        <td className="py-2 px-3 text-right font-mono-num">{r.shares}</td>
                        <td className="py-2 px-3 text-right font-mono-num" style={{ color: "var(--text-muted)" }}>
                          {r.max_allottees || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {pieData.length > 0 && (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={38}
                      outerRadius={72}
                      paddingAngle={2}
                    >
                      {pieData.map((d) => (
                        <Cell key={d.key} fill={PIE_COLORS[d.key] || "#64748b"} />
                      ))}
                    </Pie>
                    <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: any) => `${v}%`} />
                    <Legend wrapperStyle={{ fontSize: "11px" }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 3. Live Subscription Status Snapshot */}
      {latestSub && (
        <div
          className="rounded-sm border overflow-hidden"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <CardHeader
            icon={TrendingUp}
            title={`${ipo.company_name} ${pick4(lang, "Subscription Status", "Subscription Status", "सब्सक्रिप्शन स्थिति", "સબ્સ્ક્રિપ્શન સ્થિતિ")}`}
          />
          <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x text-xs" style={{ borderColor: "var(--border-subtle)" }}>
            {[
              { label: "QIB", val: latestSub.qib_x, cls: "text-emerald-500" },
              { label: "NII (HNI)", val: latestSub.nii_x, cls: "text-amber-500" },
              { label: "Retail (RII)", val: latestSub.retail_x, cls: "text-blue-500" },
              { label: "Employee", val: latestSub.employee_x, cls: "" },
              { label: "Total", val: latestSub.total_x, cls: "text-purple-500" },
            ].map((item) => (
              <div key={item.label} className="p-3.5 text-center" style={{ borderColor: "var(--border-subtle)" }}>
                <div className="text-[10.5px] uppercase tracking-wider font-medium" style={{ color: "var(--text-muted)" }}>
                  {item.label}
                </div>
                <div className={`text-lg font-bold font-mono-num mt-1 ${item.val != null ? item.cls : ""}`}>
                  {fmtSub(item.val)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 4. Valuations (Earnings / Returns / Fundamentals) */}
      {Object.keys(valGroups).length > 0 && (
        <div
          className="rounded-sm border overflow-hidden"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <CardHeader
            icon={Scale}
            title={`${ipo.company_name} ${pick4(lang, "Valuations", "Valuations", "वैल्यूएशन", "વેલ્યુએશન")}`}
          />
          <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x" style={{ borderColor: "var(--border-subtle)" }}>
            {Object.entries(valGroups).map(([group, rows]) => (
              <div key={group} className="p-4 space-y-2.5" style={{ borderColor: "var(--border-subtle)" }}>
                <div className="text-[10.5px] font-bold uppercase tracking-wider text-blue-500">{group}</div>
                <div className="space-y-2 text-xs">
                  {rows.map((r) => (
                    <div key={r.label} className="flex items-center justify-between gap-2">
                      <span style={{ color: "var(--text-muted)" }}>{r.label}</span>
                      <span className="font-mono-num font-bold">{r.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 5. Financials Chart + Table */}
      {financials.length > 0 && (
        <div
          className="rounded-sm border overflow-hidden"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <CardHeader
            icon={BarChart3}
            title={`${ipo.company_name} ${pick4(lang, "Financials (₹ Cr)", "Financials (₹ Cr)", "वित्तीय आंकड़े (₹ Cr)", "નાણાકીય વિગતો (₹ Cr)")}`}
          />
          <div className="p-4 space-y-4">
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={financials}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" />
                  <XAxis dataKey="period_label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: "11px" }} />
                  <Bar dataKey="total_assets_cr" name="Assets" fill="#8b5cf6" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="revenue_cr" name="Revenue" fill="#10b981" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="pat_cr" name="PAT" fill="#38bdf8" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="net_worth_cr" name="Net Worth" fill="#f59e0b" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="overflow-x-auto border rounded-sm" style={{ borderColor: "var(--border-subtle)" }}>
              <table className="w-full text-xs text-left">
                <thead>
                  <tr
                    className="border-b text-[10.5px] uppercase tracking-wider"
                    style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}
                  >
                    <th className="py-2 px-3">Period</th>
                    <th className="py-2 px-3 text-right">Assets</th>
                    <th className="py-2 px-3 text-right">Revenue</th>
                    <th className="py-2 px-3 text-right">PAT</th>
                    <th className="py-2 px-3 text-right">Net Worth</th>
                    <th className="py-2 px-3 text-right">Borrowings</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                  {financials.map((f) => (
                    <tr key={f.period_label} style={{ borderColor: "var(--border-subtle)" }}>
                      <td className="py-2 px-3 font-bold">{f.period_label}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{fmtCr(f.total_assets_cr)}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{fmtCr(f.revenue_cr)}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{fmtCr(f.pat_cr)}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{fmtCr(f.net_worth_cr)}</td>
                      <td className="py-2 px-3 text-right font-mono-num">{fmtCr(f.borrowings_cr)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 6. About Company */}
      {aboutParas.length > 0 && (
        <div
          className="rounded-sm border overflow-hidden"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <CardHeader
            icon={Building2}
            title={`${pick4(lang, "About", "About", "कंपनी परिचय:", "કંપની વિશે:")} ${ipo.company_name}`}
          />
          <div className="p-4 space-y-2.5 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {aboutParas.map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
        </div>
      )}

      {/* 7. Promoters + Issue Objectives */}
      {(promoters?.text || promoters?.pre_holding || objectives.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(promoters?.text || promoters?.pre_holding || promoters?.post_holding) && (
            <div
              className="rounded-sm border overflow-hidden"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <CardHeader
                icon={Users}
                title={`${ipo.company_name} ${pick4(lang, "Promoter(s)", "Promoters", "प्रमोटर", "પ્રમોટર્સ")}`}
              />
              <div className="p-4 space-y-3 text-xs">
                {promoters?.text && (
                  <p className="leading-relaxed" style={{ color: "var(--text-secondary)" }}>
                    {promoterTextTr || promoters.text}
                  </p>
                )}
                {(promoters?.pre_holding || promoters?.post_holding) && (
                  <div className="grid grid-cols-2 gap-3">
                    <div
                      className="rounded-sm border p-3"
                      style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
                    >
                      <div className="text-[10.5px]" style={{ color: "var(--text-muted)" }}>
                        Pre-Issue Holding
                      </div>
                      <div className="text-base font-bold font-mono-num mt-0.5">
                        {promoters?.pre_holding || "—"}
                      </div>
                    </div>
                    <div
                      className="rounded-sm border p-3"
                      style={{ background: "var(--bg-elevated)", borderColor: "var(--border-subtle)" }}
                    >
                      <div className="text-[10.5px]" style={{ color: "var(--text-muted)" }}>
                        Post-Issue Holding
                      </div>
                      <div className="text-base font-bold font-mono-num mt-0.5">
                        {promoters?.post_holding || "—"}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {objectives.length > 0 && (
            <div
              className="rounded-sm border overflow-hidden"
              style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
            >
              <CardHeader
                icon={Target}
                title={pick4(lang, "Issue Objectives", "Issue Objectives", "इश्यू के उद्देश्य", "ઇશ્યૂના હેતુઓ")}
              />
              <ul className="p-4 space-y-2 text-xs list-disc list-inside" style={{ color: "var(--text-secondary)" }}>
                {objectives.map((o, idx) => (
                  <li key={idx} className="leading-relaxed">
                    {o}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      {/* 7.5 Anchor Investors */}
      {anchorParas.length > 0 && (
        <div
          className="rounded-sm border overflow-hidden"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <CardHeader
            icon={Users}
            title={`${ipo.company_name} — ${pick4(lang, "Anchor Investors", "Anchor Investors", "एंकर निवेशक", "એન્કર રોકાણકારો")}`}
          />
          <div className="p-4 space-y-2.5 text-xs leading-relaxed" style={{ color: "var(--text-secondary)" }}>
            {anchorParas.map((p, idx) => (
              <p key={idx}>{p}</p>
            ))}
          </div>
        </div>
      )}

      {/* 8. Peers Comparison */}
      {peers.length > 0 && (
        <div
          className="rounded-sm border overflow-hidden"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <CardHeader
            icon={Scale}
            title={pick4(lang, "Peers Comparison", "Peers Comparison", "समान कंपनियों से तुलना", "સમાન કંપનીઓની સરખામણી")}
          />
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr
                  className="border-b text-[10.5px] uppercase tracking-wider"
                  style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)", background: "var(--bg-elevated)" }}
                >
                  <th className="py-2 px-4">Company</th>
                  <th className="py-2 px-3 text-right">P/B Ratio</th>
                  <th className="py-2 px-3 text-right">P/E Ratio</th>
                  <th className="py-2 px-3 text-right">RoNW</th>
                  <th className="py-2 px-4 text-right">Revenue (Cr)</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: "var(--border-subtle)" }}>
                {peers.map((p) => (
                  <tr key={p.name} style={{ borderColor: "var(--border-subtle)" }}>
                    <td className="py-2.5 px-4 font-semibold">{p.name}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{p.pb}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{p.pe}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{p.ronw}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{p.revenue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
