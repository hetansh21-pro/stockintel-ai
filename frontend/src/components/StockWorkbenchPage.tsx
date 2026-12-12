"use client";

import React, { useState } from "react";
import { Search } from "lucide-react";
import { StockDetailTerminal, StockTabKey } from "./StockDetailTerminal";
import { StockSearchInput, StockSearchResult } from "./StockSearchInput";
import { useApp } from "@/context/AppContext";

export function StockWorkbenchPage({
  defaultTab,
  titleEn,
  titleHi,
}: {
  defaultTab: StockTabKey;
  titleEn: string;
  titleHi: string;
}) {
  const { lang } = useApp();
  const [selected, setSelected] = useState<StockSearchResult | null>(null);

  return (
    <div className="space-y-4">
      <div
        className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3"
        style={{ background: "var(--bg-card)", borderColor: "var(--border-subtle)" }}
      >
        <h2 className="text-sm font-bold uppercase tracking-wider" style={{ color: "var(--text-secondary)" }}>
          {lang === "hi" ? titleHi : titleEn}
        </h2>
        <div className="w-full sm:w-96">
          <StockSearchInput
            compact
            onSelect={(s) => setSelected(s)}
            valueLabel={selected ? `${selected.symbol} — ${selected.short_name || selected.company_name}` : undefined}
            onClear={() => setSelected(null)}
            placeholder={
              lang === "hi"
                ? "Company search karein (TCS, SBIN, VEDL, INFY...)"
                : "Search any NSE/BSE company (e.g. TCS, SBIN, VEDL)..."
            }
          />
        </div>
      </div>

      {selected ? (
        <StockDetailTerminal symbol={selected.symbol} initialTab={defaultTab} />
      ) : (
        <div
          className="rounded-xl border border-dashed p-12 text-center space-y-2.5"
          style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
        >
          <Search className="w-8 h-8 mx-auto opacity-50" />
          <div className="text-base font-bold">
            {lang === "hi" ? "Koi bhi company search karein" : "Search and select a company above"}
          </div>
          <p className="text-sm max-w-md mx-auto" style={{ color: "var(--text-muted)" }}>
            {lang === "hi"
              ? "Is module ka poora analysis dekhne ke liye upar search bar mein NSE ya BSE company chunein."
              : "Type any listed company name or symbol in the search box above to open its complete research workbench."}
          </p>
        </div>
      )}
    </div>
  );
}
