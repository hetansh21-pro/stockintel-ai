"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Bookmark,
  Briefcase,
  Calendar,
  CandlestickChart,
  FileText,
  GitCompareArrows,
  Home,
  LogOut,
  Menu,
  Moon,
  Newspaper,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
  User,
  Wallet,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { apiFetch, formatCr, formatINR, formatPct } from "@/lib/api";
import { startBackgroundPrefetch } from "@/lib/backgroundPrefetch";
import { LANGUAGE_OPTIONS, pick4, tr } from "@/lib/i18n";
import { AuthModal } from "./AuthModal";
import { CompanyLogo } from "./CompanyLogo";
import { fastSearchStocks, getInstantCachedSearch } from "@/lib/fastSearch";
import { KeyboardShortcutProvider } from "./keyboard/KeyboardShortcutProvider";

const MAIN_NAV = [
  { href: "/", en: "Home", hi: "Home", hindi: "होम", gu: "હોમ", icon: Home },
  { href: "/charts", en: "Charts", hi: "Charts", hindi: "चार्ट", gu: "ચાર્ટ", icon: CandlestickChart },
  { href: "/ipo", en: "IPO", hi: "IPO", hindi: "आईपीओ", gu: "આઈપીઓ", icon: Calendar },
  { href: "/screener", en: "Screener", hi: "Screener", hindi: "स्क्रीनर", gu: "સ્ક્રીનર", icon: SlidersHorizontal },
  { href: "/compare", en: "Compare", hi: "Compare", hindi: "तुलना", gu: "સરખામણી", icon: GitCompareArrows },
  { href: "/news", en: "News", hi: "News", hindi: "समाचार", gu: "સમાચાર", icon: Newspaper },
];

const WORKSPACE_NAV = [
  { href: "/trading-account", en: "My Trading Account", hi: "My Trading Account", hindi: "मेरा ट्रेडिंग खाता", gu: "મારું ટ્રેડિંગ ખાતું", icon: Wallet },
  { href: "/portfolio", en: "Portfolio", hi: "Portfolio", hindi: "पोर्टफोलियो", gu: "પોર્ટફોલિયો", icon: Briefcase },
  { href: "/watchlist", en: "Watchlist", hi: "Watchlist", hindi: "वॉचलिस्ट", gu: "વોચલિસ્ટ", icon: Bookmark },
  { href: "/reports", en: "Reports", hi: "Reports", hindi: "रिपोर्ट्स", gu: "રિપોર્ટ્સ", icon: FileText },
  { href: "/settings", en: "Settings", hi: "Settings", hindi: "सेटिंग्स", gu: "સેટિંગ્સ", icon: Settings },
];

const MOBILE_BOTTOM_NAV = [
  MAIN_NAV[0],
  MAIN_NAV[1],
  MAIN_NAV[2],
  MAIN_NAV[3],
  MAIN_NAV[4],
];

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
  const [compactSearchOpen, setCompactSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const mainScrollRef = useRef<HTMLElement>(null);
  const prevPathnameRef = useRef<string>(pathname);
  const isPopNavRef = useRef<boolean>(false);
  const isChartWorkspace = pathname === "/charts";

  useEffect(() => {
    const onOpenNav = () => setMobileMenuOpen(true);
    const onPopState = () => {
      isPopNavRef.current = true;
    };
    window.addEventListener("stockintel:open-nav", onOpenNav);
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("stockintel:open-nav", onOpenNav);
      window.removeEventListener("popstate", onPopState);
    };
  }, []);

  // Continuously save scroll position of the main scroll container per route
  useEffect(() => {
    const el = mainScrollRef.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        try {
          sessionStorage.setItem(`stockintel_scroll:${pathname}`, String(el.scrollTop));
        } catch {}
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      el.removeEventListener("scroll", onScroll);
    };
  }, [pathname]);

  useEffect(() => {
    startBackgroundPrefetch(tryLive);
  }, [tryLive]);

  // Warm up Next.js route JS chunks in the background so clicks open immediately
  useEffect(() => {
    const timer = window.setTimeout(() => {
      for (const item of [...MAIN_NAV, ...WORKSPACE_NAV]) {
        try {
          router.prefetch(item.href);
        } catch {}
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [router]);

  // Restore scroll position when returning to /ipo from an IPO detail page (or via browser Back)
  useEffect(() => {
    setPendingHref(null);
    const prev = prevPathnameRef.current;
    prevPathnameRef.current = pathname;

    const returningToIpo = pathname === "/ipo" && prev.startsWith("/ipo/");
    const shouldRestore = returningToIpo || isPopNavRef.current;
    isPopNavRef.current = false;

    const el = mainScrollRef.current;
    if (shouldRestore && el) {
      let saved = 0;
      try {
        saved = Number(sessionStorage.getItem(`stockintel_scroll:${pathname}`) || "0") || 0;
      } catch {}
      if (saved > 0) {
        const apply = () => {
          if (mainScrollRef.current) mainScrollRef.current.scrollTop = saved;
        };
        apply();
        const t1 = window.setTimeout(apply, 60);
        const t2 = window.setTimeout(apply, 220);
        return () => {
          window.clearTimeout(t1);
          window.clearTimeout(t2);
        };
      }
    }

    if (el) el.scrollTop = 0;
    window.scrollTo(0, 0);
  }, [pathname]);

  const handleNavStart = (href: string) => {
    setMobileMenuOpen(false);
    if (href !== pathname) {
      setPendingHref(href);
    }
  };

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => {
      document.removeEventListener("mousedown", handler);
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length >= 1) {
      const instant = getInstantCachedSearch(q, tryLive);
      if (instant) setSearchResults(instant);
    }
    const timer = setTimeout(() => {
      if (q.length >= 1 || dropdownOpen) {
        fastSearchStocks(q, tryLive)
          .then((rows) => setSearchResults(rows))
          .catch(() => {});
      }
    }, 90);
    return () => clearTimeout(timer);
  }, [query, dropdownOpen, tryLive]);

  const handleSelectStock = (symbol: string, shortName?: string) => {
    const clean = symbol.trim().toUpperCase();
    openStockTab(clean, shortName || clean);
    setDropdownOpen(false);
    setCompactSearchOpen(false);
    setMobileMenuOpen(false);
    setQuery("");
    const dest = `/stocks/${clean}`;
    if (dest !== pathname) setPendingHref(dest);
    router.push(dest);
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

  const activePath = pendingHref ?? pathname;
  const isRouteActive = (href: string) => (href === "/" ? activePath === "/" : activePath.startsWith(href));

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div className="space-y-4 p-4">
        {/* Clean Brand Header — Money Note layout */}
        <div className="flex items-center justify-between px-1">
          <Link href="/" onClick={() => setMobileMenuOpen(false)} className="flex items-center gap-2">
            <span className="text-base font-semibold tracking-tight" style={{ color: "var(--text-primary)" }}>
              stockintel
            </span>
            <ScreenerBarsIcon className="w-4 h-4" />
          </Link>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTheme(theme === "light" ? "dark" : "light")}
              title={theme === "light" ? "Switch to Dark Mode" : "Switch to Light Mode"}
              className="rounded-md p-1.5 transition hover:opacity-80"
              style={{ color: "var(--text-muted)", background: "var(--bg-elevated)" }}
            >
              {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {/* Clean 2-Button Data Mode Switcher (Money Note Workspace Switcher pattern) */}
        <div
          className="grid grid-cols-2 gap-1 rounded-lg border p-1"
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-app)" }}
          role="group"
          aria-label="Market Data Mode"
        >
          <button
            type="button"
            onClick={() => setTryLive(true)}
            className="flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition"
            style={
              tryLive
                ? { background: "var(--bg-hover)", color: "var(--text-primary)" }
                : { color: "var(--text-muted)" }
            }
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span>Live</span>
          </button>
          <button
            type="button"
            onClick={() => setTryLive(false)}
            className="flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-medium transition"
            style={
              !tryLive
                ? { background: "var(--bg-hover)", color: "var(--text-primary)" }
                : { color: "var(--text-muted)" }
            }
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Snapshot</span>
          </button>
        </div>

        {/* Clean 4-Language Pill Switcher */}
        <div
          className="grid grid-cols-4 gap-0.5 rounded-lg border p-1 text-[11px] font-semibold"
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-app)" }}
        >
          {LANGUAGE_OPTIONS.map((opt) => (
            <button
              key={opt.code}
              type="button"
              onClick={() => setLang(opt.code)}
              className="rounded-md py-1 text-center transition"
              style={
                lang === opt.code
                  ? { background: "var(--accent)", color: "var(--accent-fg)" }
                  : { color: "var(--text-muted)" }
              }
              title={opt.label}
            >
              {opt.shortLabel}
            </button>
          ))}
        </div>

        {/* Ultra-Clean Vertical Navigation */}
        <nav className="space-y-1" aria-label="Main Navigation">
          {MAIN_NAV.map((item) => {
            const active = isRouteActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => handleNavStart(item.href)}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[14.5px] transition"
                style={
                  active
                    ? { background: "rgba(79, 70, 229, 0.14)", color: "var(--accent)", fontWeight: 600 }
                    : { color: "var(--text-secondary)", fontWeight: 500 }
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{pick4(lang, item.en, item.hi, item.hindi, item.gu)}</span>
              </Link>
            );
          })}

          <div className="my-2 border-t" style={{ borderColor: "var(--border-subtle)" }} />

          {WORKSPACE_NAV.map((item) => {
            const active = isRouteActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => handleNavStart(item.href)}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[14.5px] transition"
                style={
                  active
                    ? { background: "rgba(79, 70, 229, 0.14)", color: "var(--accent)", fontWeight: 600 }
                    : { color: "var(--text-secondary)", fontWeight: 500 }
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{pick4(lang, item.en, item.hi, item.hindi, item.gu)}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Bottom Sidebar Account & Status Footer (Money Note style) */}
      <div className="border-t px-4 py-3 text-xs space-y-2" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
        {user ? (
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-semibold" style={{ color: "var(--text-primary)" }}>
              {user.full_name}
            </span>
            <button
              type="button"
              onClick={logout}
              title="Sign Out"
              className="rounded p-1 hover:opacity-80"
              style={{ color: "var(--text-muted)" }}
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              setAuthModalOpen(true);
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 font-semibold transition hover:opacity-90"
            style={{ borderColor: "var(--border-strong)", background: "var(--bg-elevated)", color: "var(--text-primary)" }}
          >
            <User className="h-3.5 w-3.5" />
            <span>{tr(lang, "signIn")}</span>
          </button>
        )}
        <div className="flex items-center justify-between text-[11px]">
          <span>NSE · BSE</span>
          <span>{tryLive ? "Live Feed" : "Snapshot"}</span>
        </div>
      </div>
    </div>
  );

  return (
    <KeyboardShortcutProvider
      onGlobalSlash={() => {
        inputRef.current?.focus();
        setDropdownOpen(true);
      }}
    >
    <div
      className="flex h-dvh w-full flex-col overflow-hidden md:flex-row"
      style={{ background: "var(--bg-app)", color: "var(--text-primary)" }}
    >
      <AuthModal />
      {pendingHref && (
        <div
          className="fixed top-0 left-0 right-0 z-[100] h-[2px] overflow-hidden pointer-events-none"
          style={{ background: "rgba(59,130,246,0.2)" }}
          aria-hidden="true"
        >
          <div className="h-full w-2/5 bg-blue-500 animate-pulse" style={{ marginLeft: "0%", width: "100%" }} />
        </div>
      )}

      {/* Mobile Header (< md) — hidden in full-screen Chart Workspace where TradingView bar handles nav */}
      {!isChartWorkspace && (
      <header
        className="flex shrink-0 items-center justify-between border-b px-4 py-2.5 md:hidden"
        style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle navigation menu"
            className="rounded p-1 transition hover:opacity-80"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Link href="/" className="flex items-center gap-1.5">
            <span className="text-base font-semibold tracking-tight">stockintel</span>
            <ScreenerBarsIcon className="h-4 w-4" />
          </Link>
          <span
            className="rounded border px-1.5 py-0.5 text-[10px] font-medium"
            style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-muted)" }}
          >
            {tryLive ? "Live" : "Snap"}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCompactSearchOpen((v) => !v)}
            aria-label="Search company"
            className="rounded-md border p-1.5"
            style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
          >
            <Search className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setTheme(theme === "light" ? "dark" : "light")}
            aria-label="Toggle theme"
            className="rounded-md border p-1.5"
            style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)", color: "var(--text-secondary)" }}
          >
            {theme === "light" ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </header>
      )}

      {/* Mobile Expandable Quick Search */}
      {!isChartWorkspace && compactSearchOpen && (
        <div
          className="border-b px-4 py-2.5 md:hidden shrink-0"
          style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
        >
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2" style={{ color: "var(--text-muted)" }} />
            <input
              value={query}
              autoFocus
              onKeyDown={handleSearchKeyDown}
              onChange={(e) => {
                setQuery(e.target.value);
                setDropdownOpen(true);
              }}
              placeholder={pick4(lang, "Search company (e.g. TCS, VEDL)...", "Company search karein...", "कंपनी खोजें (TCS, VEDL)...", "કંપની શોધો (TCS, VEDL)...")}
              className="w-full rounded-lg border pl-9 pr-9 py-2 text-sm focus:outline-none"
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
                className="mt-2 rounded-lg border shadow-xl max-h-72 overflow-y-auto"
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
                      <CompanyLogo symbol={s.symbol} name={s.company_name || s.short_name} website={s.website} initials={s.logo_initials} size="sm" />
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

      {/* Slide-Over Navigation Drawer (Mobile always, or Desktop when in Fullscreen Charts) */}
      {mobileMenuOpen && (
        <div className={isChartWorkspace ? "fixed inset-0 z-50 flex" : "fixed inset-0 z-50 flex md:hidden"}>
          <div className="w-64 border-r overflow-y-auto" style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}>
            {sidebarContent}
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Desktop Sidebar (hidden on /charts so TradingView workspace covers 100% width) */}
      {!isChartWorkspace && (
        <aside
          className="hidden w-60 shrink-0 border-r md:block overflow-y-auto"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          {sidebarContent}
        </aside>
      )}

      {/* Right Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Clean Slim Top Search + Open Stock Tabs Bar (hidden on /charts) */}
        {!isChartWorkspace && (
        <div
          id="app-main-header"
          className="hidden md:flex shrink-0 items-center justify-between gap-4 border-b px-6 py-2.5"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
        >
          <div className="relative flex-1 max-w-md" ref={searchRef}>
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
              placeholder={pick4(
                lang,
                "Search NSE/BSE stock (Press / to jump)...",
                "Company search karein (Press / )...",
                "कंपनी खोजें (जैसे TCS, VEDL)...",
                "કંપની શોધો (જેમ કે TCS, VEDL)..."
              )}
              className="w-full rounded-lg border pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-indigo-500/25"
              style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
            />
            {dropdownOpen && (searchResults.length > 0 || query.trim().length >= 2) && (
              <div
                className="absolute left-0 w-[440px] mt-1.5 rounded-xl border shadow-xl max-h-96 overflow-y-auto z-50"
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

          <div className="flex items-center gap-2 text-xs" style={{ color: "var(--text-muted)" }}>
            <span className="hidden lg:inline whitespace-nowrap">
              {pick4(
                lang,
                "Educational Research Only — Verify Before Investing",
                "Educational Research Only — Khud check karke invest karein",
                "केवल शैक्षिक शोध — निवेश से पहले स्वयं जांच करें",
                "ફક્ત શૈક્ષણિક સંશોધન — રોકાણ પહેલાં જાતે ચકાસો"
              )}
            </span>
          </div>
        </div>
        )}

        {/* Open Stock Tabs Strip (hidden on /charts) */}
        {!isChartWorkspace && openTabs.length > 0 && (
          <div
            className="shrink-0 border-b px-3.5 sm:px-6 py-1.5"
            style={{ borderColor: "var(--border-subtle)", background: "var(--bg-elevated)" }}
          >
            <div className="w-full flex items-center gap-1.5 overflow-x-auto no-scrollbar text-xs">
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

        {/* Scrollable Full-Width Workspace Area (Full-bleed viewport on /charts) */}
        <main
          id="app-main-scroll"
          ref={mainScrollRef}
          className={isChartWorkspace ? "min-h-0 flex-1 overflow-hidden" : "min-h-0 flex-1 overflow-y-auto"}
        >
          <div className={isChartWorkspace ? "h-full w-full p-0" : "w-full px-3.5 py-4 sm:px-6 sm:py-5"}>
            {children}

            {!isChartWorkspace && (
              <footer className="mt-10 border-t pt-5 pb-4 text-xs flex flex-wrap items-center justify-between gap-3" style={{ borderColor: "var(--border-subtle)", color: "var(--text-muted)" }}>
                <span>stockintel · NSE &amp; BSE Fundamental Intelligence</span>
                <span>{tr(lang, "informationalBanner")}</span>
              </footer>
            )}
          </div>
        </main>

        {/* Mobile Bottom 5-Tab Bar (Money Note pattern) */}
        <nav
          className="grid shrink-0 grid-cols-5 border-t px-1 pt-2 pb-[max(0.55rem,env(safe-area-inset-bottom))] md:hidden"
          style={{ background: "var(--bg-surface)", borderColor: "var(--border-subtle)" }}
          aria-label="Mobile Quick Navigation"
        >
          {MOBILE_BOTTOM_NAV.map((item) => {
            const active = isRouteActive(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={() => handleNavStart(item.href)}
                className="flex flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] leading-tight"
                style={{
                  color: active ? "var(--accent)" : "var(--text-muted)",
                  fontWeight: active ? 600 : 500,
                }}
              >
                <Icon className="h-5 w-5" />
                <span className="truncate">{pick4(lang, item.en, item.hi, item.hindi, item.gu)}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
    </KeyboardShortcutProvider>
  );
}
