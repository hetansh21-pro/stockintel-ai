# AI Stock Intelligence
**AI-Powered Stock Research, Fundamental Analysis & Investment Intelligence Platform (NSE / BSE)**

AI Stock Intelligence is a full-stack equity research terminal designed for both beginner and experienced investors. It combines deterministic fundamental analysis, sector-specific financial ratios, corporate governance & red-flag detection, interactive DCF valuation, competitor comparisons, bilingual (English & Hinglish) AI research reports, Annual Report PDF intelligence, stock screening, and private portfolio/watchlist management.

---

## Core Architecture

- **Frontend (`frontend/`)**: Next.js 16 (App Router) + TypeScript + Tailwind CSS + Recharts + Lucide Icons.
  - Default dark Bloomberg/TradingView-inspired terminal UI with optional light theme toggle.
  - Global **English / Hinglish** language switcher translating navigation, explanations, AI reports, warnings, and PDF downloads.
- **Backend (`backend/`)**: Python FastAPI + SQLAlchemy (SQLite by default, PostgreSQL ready) + Redis-compatible caching + PyJWT authentication + Sliding-window rate limiting + ReportLab PDF export + pdfplumber PDF intelligence.
- **Modular Data Provider Chain (`backend/app/providers/`)**:
  - Primary delayed market quote provider via `yfinance` (`.NS` / `.BO`, clearly labeled `live_delayed` with timestamp).
  - Transparent fallback provider (`reference_snapshot`) for offline/demo reliability — **never labels snapshot or delayed quotes as real-time**.

---

## Implemented Modules

1. **Dashboard**: Market Overview (`NIFTY 50`, `SENSEX`, `NIFTY BANK`, `NIFTY IT`, `NIFTY MIDCAP`, `NIFTY SMALLCAP`), Portfolio Overview, Watchlist Preview, and 5 Research Highlights buckets.
2. **Smart Stock Search**: Search by Company Name, NSE Symbol, BSE Code, ISIN, Sector, or Industry.
3. **Complete Fundamental Analysis Engine**: Annual & Quarterly P&L, Balance Sheet, Cash Flow, 3Y/5Y CAGRs, Quarterly Result Analyzer, and 20+ ratios across Profitability, Valuation, Liquidity, Leverage, and Efficiency with sector-specific benchmarks (e.g., Banking vs IT vs Manufacturing).
4. **Company Growth, Management & Red Flag Detection**: Growth scenarios (Conservative/Base/Optimistic), Shareholding & Pledging breakdown, Auditor & RPT review, and 11+ automated red-flag checks with Risk Level, supporting data, source document, and neutral framing.
5. **Intelligent 100-Point Scoring System**: Separates Fundamental Business Quality (`85 pts` normalized) from Valuation (`15 pts`) and Investment Stance, with Data Coverage % and Confidence Level.
6. **Advanced Valuation Engine**: Relative Valuation + Interactive 10-Year DCF Calculator (with Bear/Base/Bull range, Margin of Safety, and 5x5 WACC vs Terminal Growth Sensitivity Matrix; Justified P/B model for Banks/NBFCs).
7. **Competitor Comparison & Stock Screener**: 2–5 stock comparison tool + 14-filter screener with 7 ready-made screens and saved custom filters.
8. **AI Stock Research Analyst & PDF Intelligence**: Bilingual Equity Research Reports, AI Financial Chat grounded strictly in verified company data, Research History snapshots, English/Hinglish PDF report export, and Annual Report PDF upload/extraction/comparison.
9. **Private Portfolio, Watchlist & Alerts**: Authenticated portfolio holdings, P&L, sector allocation, risk metrics, and watchlist price/PE/score/debt alert thresholds.

---

## Local Development Setup

### 1. Start Backend (FastAPI)
```bash
cd backend
.venv/bin/uvicorn app.main:app --reload --port 8000
```
API docs available at `http://localhost:8000/docs`.

### 2. Start Frontend (Next.js)
```bash
cd frontend
npm run dev
```
Open `http://localhost:3000`.

### 3. Demo Investor Account
Click **Sign In -> 1-Click Demo Investor Login** (or login with `demo@aistockintelligence.in` / `DemoPass@123`), or register a new private account.

### 4. Run Tests
```bash
cd backend && .venv/bin/pytest -v
cd frontend && npm run build
```

---

## Disclaimer
AI Stock Intelligence is an informational equity research platform, **not** personalized investment advice. Returns are never guaranteed.
