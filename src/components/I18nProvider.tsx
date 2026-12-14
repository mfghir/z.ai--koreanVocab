"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { getLangFromStorage, saveLangToStorage, translations } from "@/lib/i18n";
import type { TFn, UiLang } from "@/lib/i18n";
import { toFaDigits } from "@/lib/data";

interface I18nCtx {
  lang: UiLang;
  dir: "rtl" | "ltr";
  setLang: (l: UiLang) => void;
  t: TFn;
  num: (v: string | number) => string;
}

const Ctx = createContext<I18nCtx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<UiLang>("fa");

  useEffect(() => {
    setLangState(getLangFromStorage());
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "fa" ? "rtl" : "ltr";
  }, [lang]);

  const setLang = useCallback((l: UiLang) => {
    saveLangToStorage(l);
    setLangState(l);
  }, []);

  const t = useCallback<TFn>((key, vars) => {
    const pack = translations[lang] ?? translations.fa;
    let s: string = pack[key] ?? translations.fa[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    }
    return s;
  }, [lang]);

  const num = useCallback(
    (v: string | number) => (lang === "fa" ? toFaDigits(v) : String(v)),
    [lang]
  );

  return (
    <Ctx.Provider value={{ lang, dir: lang === "fa" ? "rtl" : "ltr", setLang, t, num }}>
      {children}
    </Ctx.Provider>
  );
}

export function useI18n(): I18nCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useI18n must be used inside I18nProvider");
  return ctx;
}
