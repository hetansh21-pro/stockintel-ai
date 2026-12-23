import type { IPODetailPayload } from "@/lib/ipoTypes";

export interface AutoGmpFactor {
  label: string;
  detail: string;
  impactPct: number;
}

export interface AutoGmpEstimate {
  hasIssuePrice: boolean;
  hasSubscription: boolean;
  issuePrice: number;
  lotSize: number;
  minInvestment: number;
  estGmpRs: number;
  estGmpLowRs: number;
  estGmpHighRs: number;
  estGainPct: number;
  estListingPrice: number;
  profitPerLot: number;
  profitLowPerLot: number;
  profitHighPerLot: number;
  signal: string;
  signalTone: "emerald" | "blue" | "amber" | "rose" | "slate";
  confidence: "Moderate" | "Low" | "Very Low";
  factors: AutoGmpFactor[];
}

export function computeAutoGmpEstimate(ipo: IPODetailPayload): AutoGmpEstimate {
  const issuePrice = ipo.price_band.final_issue_price || ipo.price_band.high || ipo.price_band.low || 0;
  const lotSize = ipo.price_band.lot_size || 1;
  const minInvestment = issuePrice > 0 ? issuePrice * lotSize : ipo.price_band.min_investment || 0;

  if (issuePrice <= 0) {
    return {
      hasIssuePrice: false,
      hasSubscription: false,
      issuePrice: 0,
      lotSize,
      minInvestment: 0,
      estGmpRs: 0,
      estGmpLowRs: 0,
      estGmpHighRs: 0,
      estGainPct: 0,
      estListingPrice: 0,
      profitPerLot: 0,
      profitLowPerLot: 0,
      profitHighPerLot: 0,
      signal: "Price Band Pending",
      signalTone: "slate",
      confidence: "Very Low",
      factors: [],
    };
  }

  const sub = ipo.latest_subscription;
  const qib = sub?.qib_x;
  const nii = sub?.nii_x;
  const ret = sub?.retail_x;
  const tot = sub?.total_x;

  let weightedSub: number | null = null;
  let subLabel = "No live subscription yet";
  if (qib !== null && qib !== undefined && nii !== null && nii !== undefined && ret !== null && ret !== undefined) {
    weightedSub = 0.5 * qib + 0.3 * nii + 0.2 * ret;
    subLabel = `QIB ${qib.toFixed(2)}x · NII ${nii.toFixed(2)}x · Retail ${ret.toFixed(2)}x`;
  } else if (tot !== null && tot !== undefined && tot > 0) {
    weightedSub = tot;
    subLabel = `Total ${tot.toFixed(2)}x`;
  } else if (qib || nii || ret) {
    const parts = [qib, nii, ret].filter((v): v is number => v !== null && v !== undefined && v > 0);
    weightedSub = parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0;
    subLabel = "Partial category demand";
  }

  const hasSubscription = weightedSub !== null && weightedSub > 0;
  const factors: AutoGmpFactor[] = [];

  // 1. Subscription demand (primary driver)
  let demandPct = 0;
  if (weightedSub !== null && weightedSub > 0) {
    demandPct = Math.min(55, Math.log10(1 + weightedSub * 1.4) * 20);
    if (weightedSub < 0.35) {
      demandPct = Math.max(-2, demandPct - 4);
    }
  }
  factors.push({
    label: "Live Subscription Demand",
    detail: hasSubscription ? `${subLabel} (weighted ${weightedSub!.toFixed(2)}x)` : "Awaiting live exchange bids",
    impactPct: +demandPct.toFixed(2),
  });

  // 2. Fresh issue vs OFS quality
  const fresh = ipo.issue_details.fresh_issue_cr;
  const ofs = ipo.issue_details.ofs_cr;
  let freshPct = 0;
  let freshDetail = "Split not disclosed";
  if (fresh !== null && fresh !== undefined && (ofs !== null && ofs !== undefined)) {
    const sum = fresh + ofs;
    if (sum > 0) {
      const ratio = fresh / sum;
      freshPct = ratio * 5 - 2; // 100% fresh => +3%, 100% OFS => -2%
      freshDetail = `${Math.round(ratio * 100)}% Fresh / ${Math.round((1 - ratio) * 100)}% OFS`;
    }
  } else if (fresh && fresh > 0) {
    freshPct = 2.5;
    freshDetail = "Fresh issue disclosed";
  }
  factors.push({
    label: "Fresh vs OFS Mix",
    detail: freshDetail,
    impactPct: +freshPct.toFixed(2),
  });

  // 3. Issue size / float scarcity
  const sz = ipo.issue_details.issue_size_cr;
  let sizePct = 0;
  let sizeDetail = "Size not disclosed";
  if (sz !== null && sz !== undefined && sz > 0) {
    if (sz < 150) {
      sizePct = ipo.ipo_type === "SME" ? 2.0 : 3.0;
      sizeDetail = `₹${sz.toFixed(1)} Cr (compact float)`;
    } else if (sz < 500) {
      sizePct = 1.5;
      sizeDetail = `₹${sz.toFixed(1)} Cr (mid-size)`;
    } else {
      sizePct = 0;
      sizeDetail = `₹${sz.toFixed(1)} Cr (large float)`;
    }
  }
  factors.push({
    label: "Issue Size / Float",
    detail: sizeDetail,
    impactPct: +sizePct.toFixed(2),
  });

  // 4. Internal research score adjustment (if available)
  const score = ipo.latest_score?.overall_score;
  if (score !== null && score !== undefined) {
    const scorePct = ((score - 50) / 50) * 6;
    factors.push({
      label: "Research Score Factor",
      detail: `${score.toFixed(1)} / 100`,
      impactPct: +scorePct.toFixed(2),
    });
  }

  const rawPct = factors.reduce((acc, f) => acc + f.impactPct, 0);
  const estGainPct = Math.max(-15, Math.min(70, hasSubscription ? rawPct : Math.max(0, rawPct * 0.6)));
  const estGmpRs = Math.round(((issuePrice * estGainPct) / 100) * 100) / 100;
  const spread = Math.max(2, Math.abs(estGmpRs) * 0.25);
  const estGmpLowRs = Math.round((estGmpRs - spread) * 100) / 100;
  const estGmpHighRs = Math.round((estGmpRs + spread) * 100) / 100;

  const estListingPrice = Math.round((issuePrice + estGmpRs) * 100) / 100;
  const profitPerLot = Math.round(estGmpRs * lotSize);
  const profitLowPerLot = Math.round(estGmpLowRs * lotSize);
  const profitHighPerLot = Math.round(estGmpHighRs * lotSize);

  let signal = "Pending Live Subscription";
  let signalTone: AutoGmpEstimate["signalTone"] = "slate";
  if (hasSubscription) {
    if (estGainPct >= 25) {
      signal = "Strong Listing Potential";
      signalTone = "emerald";
    } else if (estGainPct >= 10) {
      signal = "Moderate Listing Potential";
      signalTone = "blue";
    } else if (estGainPct >= 0) {
      signal = "Neutral / Cautious";
      signalTone = "amber";
    } else {
      signal = "Weak Demand";
      signalTone = "rose";
    }
  }

  const confidence: AutoGmpEstimate["confidence"] = hasSubscription
    ? qib !== null && qib !== undefined
      ? "Moderate"
      : "Low"
    : "Very Low";

  return {
    hasIssuePrice: true,
    hasSubscription,
    issuePrice,
    lotSize,
    minInvestment,
    estGmpRs,
    estGmpLowRs,
    estGmpHighRs,
    estGainPct,
    estListingPrice,
    profitPerLot,
    profitLowPerLot,
    profitHighPerLot,
    signal,
    signalTone,
    confidence,
    factors,
  };
}
