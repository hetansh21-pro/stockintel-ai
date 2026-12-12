"use client";

import React, { Suspense } from "react";
import { useParams } from "next/navigation";
import { StockDetailTerminal } from "@/components/StockDetailTerminal";

function StockSymbolInner() {
  const params = useParams();
  const symbol = typeof params?.symbol === "string" ? params.symbol.toUpperCase() : "TCS";
  return <StockDetailTerminal symbol={symbol} initialTab="overview" />;
}

export default function StockSymbolPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm">Loading equity research terminal...</div>}>
      <StockSymbolInner />
    </Suspense>
  );
}
