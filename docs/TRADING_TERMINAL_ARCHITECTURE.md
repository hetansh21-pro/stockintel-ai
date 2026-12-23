# Professional Trading Analysis Platform — Architecture & Phased Plan

## 1. Existing Stack & Integration Strategy
Rather than rewriting working backend data providers or frontend pages, this architecture builds directly atop the existing StockIntel AI codebase:

- **Frontend**: Next.js `16.5.1`, React `19.3.1`, TypeScript, Tailwind CSS `4.3.3`, TradingView `lightweight-charts` `^5.4.0`, `lucide-react`.
- **Backend**: Python FastAPI (`backend/app/main.py`), SQLAlchemy `2.0` (`PostgreSQL` in production via `DATABASE_URL` / Supabase-compatible, `SQLite` local/test), multi-provider NSE/BSE/Global OHLCV + fundamental providers (`price_chart_provider.py`, `yahoo_provider.py`, `screener_provider.py`, `chain.py`).
- **Security**: Secret keys stay server-side; JWT authentication (`app/api/auth.py`); per-user scoped database queries for drawings, alerts, watchlists, templates, and journal entries; local storage guest mode works seamlessly with server sync when signed in.

---

## 2. Dataflow Architecture
```
Market Data Providers (Yahoo Finance / Screener / Future Kite, TwelveData, Binance)
        │
        ▼
Backend Provider Layer (app/providers/price_chart_provider.py)
  ├─ Symbol Normalization & Market Session Alignment (NSE 09:15 IST)
  ├─ Custom Timeframe Resampling (1m..240m, 1h..24h, 1d..30d, 1wk, 1mo)
  └─ Low-Latency Live Tick & Cached Historical Bars
        │
        ├──► REST API (/api/stocks/{symbol}/ohlcv, /live-tick)
        ├──► Terminal Persistence API (/api/charts/drawings, /templates, /alerts, /journal)
        └──► Quantitative & AI Engines (indicators, S/R, patterns, explainable research)
                │
                ▼
Frontend Terminal Workspace (TradingViewTerminal + ChartDrawingLayer)
  ├─ Lightweight Charts v5 Canvas (Candles, Hollow, Heikin Ashi, Bar, Line, Area, Baseline)
  ├─ Synchronized Coordinate-Space SVG Overlay (Logical+Price <-> Pixel X/Y, Editable/Draggable)
  ├─ Indicator Engine (src/lib/technicalIndicators.ts)
  └─ Historical Bar Replay & Paper/Position Risk Calculator
```

---

## 3. Phased Execution Plan
1. **Phase 1 — Foundation, Workspace DB Schema & Expanded Chart Engine (Active)**
   - Add relational DB models (`ChartDrawingRecord`, `IndicatorTemplateRecord`, `ChartAlertRule`, `TradingJournalEntry`, `UserChartPreference`) + `/api/charts/*` endpoints.
   - Expand chart styles (`Candles`, `Hollow Candles`, `Heikin Ashi`, `OHLC Bars`, `Line`, `Area`, `Baseline`) and screenshot PNG export.
2. **Phase 2 — Complete TradingView-Style Left Drawing Rail & On-Chart Editor (Active)**
   - Flyout category menus: Lines (`Trendline`, `H-Line`, `V-Line`, `Ray`, `H-Ray`, `Extended`, `Arrow`, `Info Line`), Channels (`Parallel Channel`), Fibonacci (`Retracement 0..1.618`), Shapes (`Rectangle`, `Circle`, `Triangle`, `Brush`, `Highlighter`), Annotations (`Text`, `Callout`), Measurement & Position (`Long Position`, `Short Position`, `Price/Date Ruler`).
   - Direct click selection on chart, body drag-to-move, anchor handle drag-to-resize/reposition, Magnet OHLC snap, Lock/Hide/Duplicate/Delete, Floating Style Toolbar, Object Tree panel, Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), and cloud+localStorage persistence.
3. **Phase 3 — Technical Indicators Expansion & Config Dialog**
   - Trend (`SMA`, `EMA`, `WMA`, `VWMA`, `Ichimoku`, `Parabolic SAR`, `DEMA`, `HMA`, `ADX`), Momentum (`Stochastic`, `StochRSI`, `CCI`, `ROC`, `Williams %R`, `Awesome Oscillator`), Volatility (`Keltner`, `Donchian`), Volume (`OBV`, `MFI`, `CMF`), plus per-indicator Inputs/Style settings modal.
4. **Phase 4 — Deterministic Auto-Technical Analysis Engine**
   - Swing high/low S/R clustering, trend structure classification, divergence detection (RSI/MACD), multi-candle & chart pattern detection with explicit heuristic quality scores & invalidation levels.
5. **Phase 5 — Multi-Watchlist, Real-Time Alerts, Chart Templates & Multi-Chart Grid**
   - Editable multi-watchlist sidebar, active alert evaluator, Single/2-Chart/4-Chart synchronized grid layouts, saved workspace templates.
6. **Phase 6 — Historical Strategy Backtester & Trading Journal Analytics**
   - Strategy rule builder, look-ahead-free candle execution with brokerage/slippage simulation, equity curve, drawdown, and persistent journal performance metrics.
7. **Phase 7 — Grounded AI Technical Analysis Assistant**
   - Right-sidebar AI assistant consuming verified backend indicators, S/R, and detected patterns with explicit data timestamps and disclaimers.
8. **Phase 8 — Security Audit, Responsive Verification & Production Hardening**
   - Full automated test coverage, mobile/tablet polish, SQL/auth audit, and deployment verification.
