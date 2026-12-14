"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bookmark,
  Briefcase,
  ChevronDown,
  FileText,
  GitCompareArrows,
  Home,
  LogOut,
  Moon,
  Newspaper,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  User,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatCr, formatINR, formatPct } from "@/lib/api";
import { LANGUAGE_OPTIONS, tr } from "@/lib/i18n";
import { AuthModal } from "./AuthModal";
import { CompanyLogo } from "./CompanyLogo";

const PRIMARY_NAV = [
  { href: "/", en: "Home", hi: "Home", icon: Home },
  { href: "/screener", en: "Screens", hi: "Screens", icon: SlidersHorizontal },
  { href: "/compare", en: "Compare", hi: "Compare", icon: GitCompareArrows },
  { href: "/news", en: "News", hi: "News", icon: Newspaper },
];

const MORE_NAV = [
  { href: "/portfolio", en: "Portfolio", hi: "Portfolio", icon: Briefcase },
  { href: "/watchlist", en: "Watchlist", hi: "Watchlist", icon: Bookmark },
  { href: "/reports", en: "Reports", hi: "Reports", icon: FileText },
  { href: "/settings", en: "Settings", hi: "Settings", icon: Settings },
];

const ALL_NAV = [...PRIMARY_NAV, ...MORE_NAV.slice(0, 3)];

export function ScreenerBarsIcon({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="13" width="4" height="8" rx="1.2" fill="#22c55e" />
      <rect x="10" y="8" width="4" height="13" rx="1.2" fill="#22c55e" />
      <rect x="17" y="3" width="4" height="18" rx="1.2" fill="#22c55e" />
    </svg>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    lang,
    setLang,
    theme,
    setTheme,
    tryLive,
    setTryLive,
    openTabs,
    openStockTab,
    closeStockTab,
    user,
    setAuthModalOpen,
    logout,
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [compactSearchOpen, setCompactSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreMenuOpen(false);
      }
    };
    const keyHandler = (e: KeyboardEvent) => {
      if (e.key === "/" && document.activeElement?.tagName !== "INPUT" && document.activeElement?.tagName !== "TEXTAREA") {
        e.preventDefault();
        inputRef.current?.focus();
        setDropdownOpen(true);
      }
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("keydown", keyHandler);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("keydown", keyHandler);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (query.trim().length >= 1 || dropdownOpen) {
        apiFetch<{ results: any[] }>(`/api/stocks/search?q=${encodeURIComponent(query.trim())}&include_live=${tryLive}`)
          .then((d) => setSearchResults(d.results || []))
          .catch(() => setSearchResults([]));
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [query, dropdownOpen, tryLive]);

  const handleSelectStock = (symbol: string, shortName?: string) => {
    const clean = symbol.trim().toUpperCase();
    openStockTab(clean, shortName || clean);
    setDropdownOpen(false);
    setCompactSearchOpen(false);
    setQuery("");
    router.push(`/stocks/${clean}`);
  };

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && query.trim()) {
      e.preventDefault();
      if (searchResults.length > 0) {
        handleSelectStock(searchResults[0].symbol, searchResults[0].short_name);
      } else {
        handleSelectStock(query.trim().toUpperCase());
      }
    }
  };

  const isHome = pathname === "/";

  return (
    <div className="min-h-screen flex flex-col" style={{ background: "var(--bg-app)", color: "var(--text-primary)" }}>
      <AuthModal />

      {/* Screener.in Inspired Clean Top Navigation */}
      <header
        id="app-main-header"
        className="sticky top-0 z-40 border-b"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="max-w-[1400px] mx-auto px-4 md:px-6 h-14 flex items-center justify-between gap-3">
          {/* Left: Brand + Clean 4 Core Nav Links + More Dropdown (zero crowding) */}
          <div className="flex items-center gap-3 xl:gap-5 shrink-0">
            <Link href="/" className="flex items-center gap-2 shrink-0">
              <span className="text-base font-bold tracking-tight">stockintel</span>
              <ScreenerBarsIcon className="w-4 h-4" />
            </Link>

            <nav className="hidden lg:flex items-center gap-1">
              {PRIMARY_NAV.map((item) => {
                const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="relative inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition touch-manipulation whitespace-nowrap shrink-0"
                    style={
                      active
                        ? { background: "rgba(79,70,229,0.12)", color: "var(--accent)" }
                        : { color: "var(--text-secondary)" }
                    }
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{lang === "hi" ? item.hi : item.en}</span>
                  </Link>
                );
              })}

              <div className="relative" ref={moreRef}>
                <button
                  type="button"
                  onClick={() => setMoreMenuOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold tracking-wide transition whitespace-nowrap shrink-0"
                  style={
                    MORE_NAV.some((m) => pathname.startsWith(m.href))
                      ? { background: "rgba(79,70,229,0.12)", color: "var(--accent)" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  <span>{lang === "hi" ? "More" : "More"}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {moreMenuOpen && (
                  <div
                    className="absolute left-0 mt-1.5 w-44 rounded-xl border shadow-xl py-1.5 z-50"
                    style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
                  >
                    {MORE_NAV.map((item) => {
                      const active = pathname.startsWith(item.href);
                      const Icon = item.icon;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={() => setMoreMenuOpen(false)}
                          className="flex items-center gap-2 px-3.5 py-2 text-xs font-semibold transition hover:opacity-85"
                          style={{
                            color: active ? "var(--accent)" : "var(--text-primary)",
                            background: active ? "rgba(79,70,229,0.08)" : "transparent",
                          }}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{lang === "hi" ? item.hi : item.en}</span>
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            </nav>
          </div>

          {/* Center-Right: Clean Search + Controls (guaranteed non-overlapping) */}
          <div className="flex items-center gap-2 flex-1 min-w-0 justify-end">
            {!isHome && (
              <>
                <button
                  type="button"
                  onClick={() => setCompactSearchOpen((v) => !v)}
                  className="md:hidden inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition shrink-0"
                  style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
                  title={lang === "hi" ? "Company search karein" : "Search company"}
                >
                  <Search className="w-3.5 h-3.5" />
                </button>

                <div className="relative hidden md:block flex-1 max-w-[210px] min-w-[125px]" ref={searchRef}>
                  <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: "var(--text-muted)" }} />
                  <input
                    ref={inputRef}
                    value={query}
                    onFocus={() => setDropdownOpen(true)}
                    onKeyDown={handleSearchKeyDown}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setDropdownOpen(true);
                    }}
                    placeholder={lang === "hi" ? "Company search..." : "Search company..."}
                    className="w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs bg-transparent focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                    style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
                  />
                  {dropdownOpen && (searchResults.length > 0 || query.trim().length >= 2) && (
                    <div
                      className="absolute right-0 w-[400px] mt-1.5 rounded-xl border shadow-xl max-h-96 overflow-y-auto z-50"
                      style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
                    >
                      {searchResults.map((s) => (
                        <button
                          key={s.symbol}
                          onClick={() => handleSelectStock(s.symbol, s.short_name)}
                          className="w-full text-left px-3.5 py-2.5 border-b last:border-b-0 flex items-center justify-between gap-3 transition hover:opacity-85"
                          style={{ borderColor: "var(--border-subtle)" }}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <CompanyLogo symbol={s.symbol} website={s.website} initials={s.logo_initials} size="md" />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold truncate">
                                {s.company_name} <span className="font-mono font-normal" style={{ color: "var(--text-muted)" }}>({s.symbol})</span>
                              </div>
                              <div className="text-xs truncate" style={{ color: "var(--text-muted)" }}>
                                {s.exchange} · {s.industry}
                              </div>
                            </div>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            {s.current_price !== null && s.current_price !== undefined ? (
                              <>
                                <div className="text-sm font-semibold">{formatINR(s.current_price)}</div>
                                <div className={`text-xs ${s.daily_change_pct >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                                  {formatPct(s.daily_change_pct)} · {formatCr(s.market_cap_cr)}
                                </div>
                              </>
                            ) : (
                              <span className="text-xs font-medium" style={{ color: "var(--accent)" }}>Analyze →</span>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}

            <button
              onClick={() => setTryLive(!tryLive)}
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition shrink-0"
              style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
              title="Toggle Yahoo Finance delayed live quotes"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${tryLive ? "bg-emerald-500" : "bg-amber-500"}`} />
              <Activity className="w-3 h-3" />
              <span>{tryLive ? "Live" : "Snapshot"}</span>
            </button>

            <div
              className="flex items-center rounded-lg border p-0.5 text-[11px] font-semibold shrink-0"
              style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
            >
              {LANGUAGE_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => setLang(opt.code)}
                  className="px-1.5 sm:px-2 py-0.5 rounded-md transition whitespace-nowrap"
                  style={
                    lang === opt.code
                      ? { background: "var(--accent)", color: "var(--accent-fg)" }
                      : { color: "var(--text-secondary)" }
                  }
                >
                  <span className="hidden sm:inline">{opt.label}</span>
                  <span className="sm:hidden">{opt.shortLabel}</span>
                </button>
              ))}
            </div>

            <button
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              className="p-1.5 rounded-lg border transition shrink-0"
              style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
              aria-label="Toggle theme"
              title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
            >
              {theme === "light" ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>

            {user ? (
              <button
                onClick={logout}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition shrink-0"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)" }}
              >
                <span className="hidden md:inline font-semibold">{user.full_name}</span>
                <LogOut className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold tracking-wide transition shrink-0"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-surface)", color: "var(--text-primary)" }}
              >
                <User className="w-3.5 h-3.5" />
                <span>LOGIN</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Expandable Search Drawer for <768px mobile screens */}
        {!isHome && compactSearchOpen && (
          <div className="md:hidden border-t px-4 py-2.5" style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}>
            <div className="max-w-xl mx-auto relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--text-muted)" }} />
              <input
                value={query}
                autoFocus
                onKeyDown={handleSearchKeyDown}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setDropdownOpen(true);
                }}
                placeholder={lang === "hi" ? "Company ya symbol search karein (e.g. TCS, VEDL)..." : "Search company or symbol (e.g. TCS, VEDL)..."}
                className="w-full rounded-lg border pl-9 pr-9 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
                style={{ borderColor: "var(--border-strong)", background: "var(--bg-card)" }}
              />
              <button
                type="button"
                onClick={() => setCompactSearchOpen(false)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded"
                aria-label="Close search"
              >
                <X className="w-4 h-4" style={{ color: "var(--text-muted)" }} />
              </button>
              {searchResults.length > 0 && query.trim().length >= 1 && (
                <div
                  className="mt-2 rounded-xl border shadow-xl max-h-72 overflow-y-auto"
                  style={{ background: "var(--bg-card)", borderColor: "var(--border-strong)" }}
                >
                  {searchResults.map((s) => (
                    <button
                      key={s.symbol}
                      onClick={() => handleSelectStock(s.symbol, s.short_name)}
                      className="w-full text-left px-3.5 py-2.5 border-b last:border-b-0 flex items-center justify-between gap-3"
                      style={{ borderColor: "var(--border-subtle)" }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CompanyLogo symbol={s.symbol} website={s.website} initials={s.logo_initials} size="sm" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold truncate">{s.company_name} ({s.symbol})</div>
                          <div className="text-xs truncate" style={{ color: "var(--text-muted)" }}>{s.exchange} · {s.industry}</div>
                        </div>
                      </div>
                      <span className="text-xs font-semibold shrink-0" style={{ color: "var(--accent)" }}>
                        {s.current_price ? formatINR(s.current_price) : "Analyze →"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Always-visible Touch & Tablet Tab Bar (<1024px) */}
        <nav
          className="lg:hidden border-t px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar"
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-surface)" }}
        >
          {ALL_NAV.map((item) => {
            const active = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap touch-manipulation shrink-0 transition"
                style={
                  active
                    ? { background: "var(--accent)", color: "#ffffff" }
                    : { color: "var(--text-secondary)", background: "var(--bg-elevated)" }
                }
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{lang === "hi" ? item.hi : item.en}</span>
              </Link>
            );
          })}
        </nav>

        {/* Open Stock Tabs Strip (only visible when user has opened stocks) */}
        {openTabs.length > 0 && (
          <div
            className="border-t px-4 md:px-6 py-1.5"
            style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
          >
            <div className="max-w-[1360px] mx-auto flex items-center gap-1.5 overflow-x-auto text-xs">
              <Link href="/" className="px-2.5 py-1 rounded-md font-medium whitespace-nowrap" style={{ color: "var(--text-muted)" }}>
                Home
              </Link>
              {openTabs.map((tItem) => {
                const isTabActive = pathname === `/stocks/${tItem.symbol}`;
                return (
                  <div
                    key={tItem.symbol}
                    className="flex items-center gap-1.5 pl-2 pr-1.5 py-1 rounded-md whitespace-nowrap transition"
                    style={
                      isTabActive
                        ? { background: "var(--bg-card)", color: "var(--text-primary)", border: "1px solid var(--border-strong)" }
                        : { color: "var(--text-muted)" }
                    }
                  >
                    <Link href={`/stocks/${tItem.symbol}`} className="flex items-center gap-1.5 font-mono text-xs font-semibold">
                      <CompanyLogo symbol={tItem.symbol} size="sm" />
                      <span>{tItem.symbol}</span>
                    </Link>
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        closeStockTab(tItem.symbol);
                        if (isTabActive) router.push("/");
                      }}
                      className="p-0.5 rounded opacity-60 hover:opacity-100"
                      aria-label={`Close ${tItem.symbol}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 px-4 md:px-6 py-6 max-w-[1360px] w-full mx-auto">{children}</main>

      {/* Screener.in-Style Clean Footer */}
      <footer className="border-t mt-10" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
        <div className="max-w-[1360px] mx-auto px-4 md:px-6 py-8 grid grid-cols-1 md:grid-cols-4 gap-6 text-xs">
          <div className="md:col-span-2 space-y-2">
            <div className="flex items-center gap-2 font-bold text-sm">
              <span>stockintel</span>
              <ScreenerBarsIcon className="w-4 h-4" />
            </div>
            <p style={{ color: "var(--text-secondary)" }}>
              {lang === "hi"
                ? "Indian equities ke liye intelligent fundamental analysis, valuation aur AI research platform."
                : "Stock analysis, fundamental intelligence, and DCF valuation tool for investors in India."}
            </p>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>{tr(lang, "informationalBanner")}</p>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold">Platform</div>
            <div className="flex flex-col gap-1" style={{ color: "var(--text-secondary)" }}>
              <Link href="/screener" className="hover:underline">Stock Screener</Link>
              <Link href="/compare" className="hover:underline">Peer Comparison</Link>
              <Link href="/reports" className="hover:underline">Research Reports & PDF AI</Link>
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-semibold">Theme & Language</div>
            <div className="flex flex-col gap-1.5 items-start" style={{ color: "var(--text-secondary)" }}>
              <button onClick={() => setTheme(theme === "light" ? "dark" : "light")} className="hover:underline inline-flex items-center gap-1.5">
                {theme === "light" ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{theme === "light" ? "Light (Click for Dark)" : "Dark (Click for Light)"}</span>
              </button>
              <button onClick={() => setLang(lang === "en" ? "hi" : "en")} className="hover:underline">
                Language: {lang === "en" ? "English" : "Hinglish"}
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
