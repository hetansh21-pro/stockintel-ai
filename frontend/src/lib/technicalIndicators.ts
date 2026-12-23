import type { Time } from "lightweight-charts";

export interface OhlcvCandle {
  time: Time;
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export function toHeikinAshi(candles: OhlcvCandle[]): OhlcvCandle[] {
  if (candles.length === 0) return [];
  const out: OhlcvCandle[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const haClose = +( (c.open + c.high + c.low + c.close) / 4 ).toFixed(2);
    const haOpen = i === 0
      ? +( (c.open + c.close) / 2 ).toFixed(2)
      : +( (out[i - 1].open + out[i - 1].close) / 2 ).toFixed(2);
    const haHigh = Math.max(c.high, haOpen, haClose);
    const haLow = Math.min(c.low, haOpen, haClose);
    out.push({
      ...c,
      open: haOpen,
      high: haHigh,
      low: haLow,
      close: haClose,
    });
  }
  return out;
}

export function calcSMA(candles: OhlcvCandle[], period: number): (number | null)[] {
  const res: (number | null)[] = new Array(candles.length).fill(null);
  let sum = 0;
  for (let i = 0; i < candles.length; i++) {
    sum += candles[i].close;
    if (i >= period) sum -= candles[i - period].close;
    if (i >= period - 1) res[i] = +(sum / period).toFixed(2);
  }
  return res;
}

export function calcEMAValues(values: number[], period: number): (number | null)[] {
  const res: (number | null)[] = new Array(values.length).fill(null);
  if (values.length < period) return res;
  const k = 2 / (period + 1);
  let sum = 0;
  for (let i = 0; i < period; i++) sum += values[i];
  let prev = sum / period;
  res[period - 1] = +prev.toFixed(2);
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    res[i] = +prev.toFixed(2);
  }
  return res;
}

export function calcEMA(candles: OhlcvCandle[], period: number): (number | null)[] {
  return calcEMAValues(
    candles.map((c) => c.close),
    period
  );
}

export function calcBollingerBands(
  candles: OhlcvCandle[],
  period = 20,
  mult = 2
): {
  upper: (number | null)[];
  middle: (number | null)[];
  lower: (number | null)[];
} {
  const upper: (number | null)[] = new Array(candles.length).fill(null);
  const middle: (number | null)[] = new Array(candles.length).fill(null);
  const lower: (number | null)[] = new Array(candles.length).fill(null);

  for (let i = period - 1; i < candles.length; i++) {
    let sum = 0;
    for (let j = i - period + 1; j <= i; j++) sum += candles[j].close;
    const mean = sum / period;
    let sq = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const d = candles[j].close - mean;
      sq += d * d;
    }
    const sd = Math.sqrt(sq / period);
    middle[i] = +mean.toFixed(2);
    upper[i] = +(mean + mult * sd).toFixed(2);
    lower[i] = +(mean - mult * sd).toFixed(2);
  }
  return { upper, middle, lower };
}

export function calcVWAP(candles: OhlcvCandle[]): (number | null)[] {
  const res: (number | null)[] = new Array(candles.length).fill(null);
  let cumPV = 0;
  let cumV = 0;
  let prevSession = "";
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const dayKey = c.date.slice(0, 10);
    // Reset session VWAP each trading day when intraday timestamps exist
    if (c.date.includes(" ") && dayKey !== prevSession) {
      cumPV = 0;
      cumV = 0;
      prevSession = dayKey;
    }
    const tp = (c.high + c.low + c.close) / 3;
    const vol = c.volume > 0 ? c.volume : 1;
    cumPV += tp * vol;
    cumV += vol;
    res[i] = cumV > 0 ? +(cumPV / cumV).toFixed(2) : null;
  }
  return res;
}

export function calcATR(candles: OhlcvCandle[], period = 14): (number | null)[] {
  const res: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length < period + 1) return res;
  const trs: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    if (i === 0) {
      trs.push(c.high - c.low);
    } else {
      const pc = candles[i - 1].close;
      trs.push(Math.max(c.high - c.low, Math.abs(c.high - pc), Math.abs(c.low - pc)));
    }
  }
  let atr = 0;
  for (let i = 1; i <= period; i++) atr += trs[i];
  atr /= period;
  res[period] = +atr.toFixed(2);
  for (let i = period + 1; i < candles.length; i++) {
    atr = (atr * (period - 1) + trs[i]) / period;
    res[i] = +atr.toFixed(2);
  }
  return res;
}

export function calcSupertrend(
  candles: OhlcvCandle[],
  period = 10,
  multiplier = 3
): {
  values: (number | null)[];
  directions: (1 | -1)[];
} {
  const values: (number | null)[] = new Array(candles.length).fill(null);
  const directions: (1 | -1)[] = new Array(candles.length).fill(1);
  const atrs = calcATR(candles, period);

  let finalUpper = 0;
  let finalLower = 0;
  let dir: 1 | -1 = 1;

  for (let i = 0; i < candles.length; i++) {
    const atr = atrs[i];
    if (atr === null) continue;
    const hl2 = (candles[i].high + candles[i].low) / 2;
    const basicUpper = hl2 + multiplier * atr;
    const basicLower = hl2 - multiplier * atr;

    if (values[i - 1] === null || i === 0) {
      finalUpper = basicUpper;
      finalLower = basicLower;
      dir = candles[i].close >= hl2 ? 1 : -1;
    } else {
      const prevClose = candles[i - 1].close;
      finalUpper = basicUpper < finalUpper || prevClose > finalUpper ? basicUpper : finalUpper;
      finalLower = basicLower > finalLower || prevClose < finalLower ? basicLower : finalLower;

      if (dir === 1 && candles[i].close < finalLower) {
        dir = -1;
      } else if (dir === -1 && candles[i].close > finalUpper) {
        dir = 1;
      }
    }
    directions[i] = dir;
    values[i] = +(dir === 1 ? finalLower : finalUpper).toFixed(2);
  }

  return { values, directions };
}

export function calcRSI(candles: OhlcvCandle[], period = 14): (number | null)[] {
  const res: (number | null)[] = new Array(candles.length).fill(null);
  if (candles.length <= period) return res;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    if (diff >= 0) gainSum += diff;
    else lossSum += Math.abs(diff);
  }
  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  res[period] = avgLoss === 0 ? 100 : +(100 - 100 / (1 + avgGain / avgLoss)).toFixed(2);

  for (let i = period + 1; i < candles.length; i++) {
    const diff = candles[i].close - candles[i - 1].close;
    const g = diff > 0 ? diff : 0;
    const l = diff < 0 ? Math.abs(diff) : 0;
    avgGain = (avgGain * (period - 1) + g) / period;
    avgLoss = (avgLoss * (period - 1) + l) / period;
    res[i] = avgLoss === 0 ? 100 : +(100 - 100 / (1 + avgGain / avgLoss)).toFixed(2);
  }
  return res;
}

export function calcMACD(
  candles: OhlcvCandle[],
  fast = 12,
  slow = 26,
  signalPeriod = 9
): {
  macd: (number | null)[];
  signal: (number | null)[];
  histogram: (number | null)[];
} {
  const closes = candles.map((c) => c.close);
  const emaFast = calcEMAValues(closes, fast);
  const emaSlow = calcEMAValues(closes, slow);

  const macd: (number | null)[] = new Array(candles.length).fill(null);
  const validMacd: number[] = [];
  const validIndices: number[] = [];
  for (let i = 0; i < candles.length; i++) {
    if (emaFast[i] !== null && emaSlow[i] !== null) {
      const m = +(emaFast[i]! - emaSlow[i]!).toFixed(2);
      macd[i] = m;
      validMacd.push(m);
      validIndices.push(i);
    }
  }

  const sigVals = calcEMAValues(validMacd, signalPeriod);
  const signal: (number | null)[] = new Array(candles.length).fill(null);
  const histogram: (number | null)[] = new Array(candles.length).fill(null);

  for (let k = 0; k < validIndices.length; k++) {
    const origIdx = validIndices[k];
    if (sigVals[k] !== null) {
      signal[origIdx] = sigVals[k];
      histogram[origIdx] = +(macd[origIdx]! - sigVals[k]!).toFixed(2);
    }
  }

  return { macd, signal, histogram };
}

export function calcPivotLevels(candles: OhlcvCandle[]): {
  pp: number;
  r1: number;
  r2: number;
  s1: number;
  s2: number;
} | null {
  if (candles.length < 2) return null;
  const lookback = candles.slice(Math.max(0, candles.length - 21), candles.length - 1);
  if (lookback.length === 0) return null;
  const hi = Math.max(...lookback.map((c) => c.high));
  const lo = Math.min(...lookback.map((c) => c.low));
  const cl = lookback[lookback.length - 1].close;
  const pp = (hi + lo + cl) / 3;
  return {
    pp: +pp.toFixed(2),
    r1: +(2 * pp - lo).toFixed(2),
    r2: +(pp + (hi - lo)).toFixed(2),
    s1: +(2 * pp - hi).toFixed(2),
    s2: +(pp - (hi - lo)).toFixed(2),
  };
}

export function detectCandlePattern(candles: OhlcvCandle[]): {
  name: string;
  bias: "bullish" | "bearish" | "neutral";
} {
  if (candles.length < 2) return { name: "Consolidation", bias: "neutral" };
  const c = candles[candles.length - 1];
  const p = candles[candles.length - 2];
  const body = Math.abs(c.close - c.open);
  const range = Math.max(0.01, c.high - c.low);
  const upperWick = c.high - Math.max(c.open, c.close);
  const lowerWick = Math.min(c.open, c.close) - c.low;
  const prevBody = Math.abs(p.close - p.open);

  if (body / range <= 0.12) {
    return { name: "Doji (Indecision)", bias: "neutral" };
  }
  if (p.close < p.open && c.close > c.open && c.open <= p.close && c.close >= p.open && body > prevBody * 0.9) {
    return { name: "Bullish Engulfing", bias: "bullish" };
  }
  if (p.close > p.open && c.close < c.open && c.open >= p.close && c.close <= p.open && body > prevBody * 0.9) {
    return { name: "Bearish Engulfing", bias: "bearish" };
  }
  if (lowerWick >= body * 2.0 && upperWick <= body * 0.45) {
    return { name: "Hammer (Rejection)", bias: "bullish" };
  }
  if (upperWick >= body * 2.0 && lowerWick <= body * 0.45) {
    return { name: "Shooting Star", bias: "bearish" };
  }
  if (c.close > c.open && body / range >= 0.72) {
    return { name: "Bullish Marubozu", bias: "bullish" };
  }
  if (c.close < c.open && body / range >= 0.72) {
    return { name: "Bearish Marubozu", bias: "bearish" };
  }
  return c.close >= c.open
    ? { name: "Bullish Candle", bias: "bullish" }
    : { name: "Bearish Candle", bias: "bearish" };
}
