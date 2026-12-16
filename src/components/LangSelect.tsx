"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { addCustomLang, allContentLangs, saveContentLang } from "@/lib/storage";
import type { PackLang } from "@/lib/types";

interface Props {
  value: PackLang;
  /** called after the choice was saved globally */
  onChange: (code: PackLang) => void;
}

/** Compact content-language select — present on every tab. Saves the choice globally
 *  (so it persists across tabs) and broadcasts a "wl:lang" event for same-page listeners. */
export default function LangSelect({ value, onChange }: Props) {
  const { t } = useI18n();
  const [langs, setLangs] = useState<{ code: PackLang; label: string; flag: string }[]>([]);

  useEffect(() => {
    setLangs(allContentLangs());
  }, []);

  function pick(code: PackLang) {
    saveContentLang(code);
    onChange(code);
    window.dispatchEvent(new CustomEvent("wl:lang", { detail: code }));
  }

  return (
    <select
      value={value}
      onChange={(e) => {
        const v = e.target.value;
        if (v !== "__add") {
          pick(v);
          return;
        }
        const name = window.prompt(t("home.newLangPrompt") ?? "") ?? "";
        const lang = name.trim() ? addCustomLang(name.trim()) : null;
        setLangs(allContentLangs());
        if (lang) pick(lang.code);
      }}
      className="shrink-0 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-sm outline-none focus:border-indigo-400"
    >
      {langs.map((l) => (
        <option key={l.code} value={l.code}>
          {l.flag} {l.label}
        </option>
      ))}
      <option value="__add">{t("home.langAdd")}</option>
    </select>
  );
}
