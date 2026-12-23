"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { TradingViewTerminal } from "@/components/TradingViewTerminal";

function ChartsContent() {
  const searchParams = useSearchParams();
  const sym = (searchParams.get("symbol") || "VEDL").trim().toUpperCase();

  return (
    <div className="h-full w-full overflow-hidden">
      <TradingViewTerminal initialSymbol={sym} />
    </div>
  );
}

export default function ChartsPage() {
  return (
    <Suspense fallback={<div className="flex h-full items-center justify-center text-sm">Loading Technical Charts...</div>}>
      <ChartsContent />
    </Suspense>
  );
}
