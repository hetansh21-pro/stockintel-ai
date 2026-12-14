"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { Language } from "@/lib/i18n";

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  role: string;
  preferred_language: Language;
  preferred_theme: "dark" | "light";
}

export interface StockTabEntry {
  symbol: string;
  label: string;
}

interface AppContextType {
  lang: Language;
  setLang: (l: Language) => void;
  theme: "dark" | "light";
  setTheme: (t: "dark" | "light") => void;
  tryLive: boolean;
  setTryLive: (v: boolean) => void;
  openTabs: StockTabEntry[];
  openStockTab: (symbol: string, label?: string) => void;
  closeStockTab: (symbol: string) => void;
  user: AuthUser | null;
  token: string | null;
  authModalOpen: boolean;
  setAuthModalOpen: (v: boolean) => void;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, fullName: string, password: string) => Promise<void>;
  demoLogin: () => Promise<void>;
  logout: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Language>("en");
  const [theme, setThemeState] = useState<"dark" | "light">("light");
  const [tryLive, setTryLive] = useState<boolean>(true);
  const [openTabs, setOpenTabs] = useState<StockTabEntry[]>([]);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    const savedLang = localStorage.getItem("asi_lang") as Language | null;
    const savedTheme = localStorage.getItem("asi_theme_v2") as "dark" | "light" | null;
    const savedToken = localStorage.getItem("asi_token");
    const savedTabs = localStorage.getItem("asi_tabs_v2");
    if (savedLang === "en" || savedLang === "hi" || savedLang === "hindi" || savedLang === "gu") {
      setLangState(savedLang);
    }
    if (savedTheme === "dark" || savedTheme === "light") setThemeState(savedTheme);
    if (savedTabs) {
      try {
        const parsed = JSON.parse(savedTabs);
        if (Array.isArray(parsed)) setOpenTabs(parsed);
      } catch {}
    }
    if (savedToken) {
      setToken(savedToken);
      apiFetch<AuthUser>("/api/auth/me", {}, savedToken)
        .then((u) => setUser(u))
        .catch(() => {
          localStorage.removeItem("asi_token");
          setToken(null);
        });
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  const setLang = (l: Language) => {
    setLangState(l);
    localStorage.setItem("asi_lang", l);
    if (token) {
      apiFetch("/api/auth/preferences", { method: "PATCH", body: JSON.stringify({ preferred_language: l }) }, token).catch(() => {});
    }
  };

  const setTheme = (t: "dark" | "light") => {
    setThemeState(t);
    localStorage.setItem("asi_theme_v2", t);
    if (token) {
      apiFetch("/api/auth/preferences", { method: "PATCH", body: JSON.stringify({ preferred_theme: t }) }, token).catch(() => {});
    }
  };

  const login = async (email: string, password: string) => {
    const res = await apiFetch<{ access_token: string; user: AuthUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setToken(res.access_token);
    setUser(res.user);
    localStorage.setItem("asi_token", res.access_token);
    setAuthModalOpen(false);
  };

  const register = async (email: string, fullName: string, password: string) => {
    const res = await apiFetch<{ access_token: string; user: AuthUser }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ email, full_name: fullName, password, preferred_language: lang }),
    });
    setToken(res.access_token);
    setUser(res.user);
    localStorage.setItem("asi_token", res.access_token);
    setAuthModalOpen(false);
  };

  const demoLogin = async () => {
    await login("demo@aistockintelligence.in", "DemoPass@123");
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem("asi_token");
  };

  const openStockTab = (symbol: string, label?: string) => {
    const sym = symbol.trim().toUpperCase();
    setOpenTabs((prev) => {
      if (prev.some((t) => t.symbol === sym)) return prev;
      const next = [...prev, { symbol: sym, label: label || sym }].slice(-8);
      localStorage.setItem("asi_tabs_v2", JSON.stringify(next));
      return next;
    });
  };

  const closeStockTab = (symbol: string) => {
    const sym = symbol.trim().toUpperCase();
    setOpenTabs((prev) => {
      const next = prev.filter((t) => t.symbol !== sym);
      localStorage.setItem("asi_tabs_v2", JSON.stringify(next));
      return next;
    });
  };

  return (
    <AppContext.Provider
      value={{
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
        token,
        authModalOpen,
        setAuthModalOpen,
        login,
        register,
        demoLogin,
        logout,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}
