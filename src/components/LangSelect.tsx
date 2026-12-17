"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/components/I18nProvider";
import { addCustomLang, allContentLangs, saveContentLang } from "@/lib/storage";
import type { PackLang } from "@/lib/types";

interface Props {
  value: PackLang;
  /** called after the choice was saved globally */
  onChange: (code: PackLang) => void;
}

/** Fixed top-bar pair shown on every tab: the 🗂 my-cards shortcut + the content-language
 *  select. Saves the language choice globally (so it persists across tabs) and broadcasts
 *  a "wl:lang" event for same-page listeners. The cards chip hides on /cards itself. */
export default function LangSelect({ value, onChange }: Props) {
  const { t } = useI18n();
  const pathname = usePathname();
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
    <div className="flex shrink-0 items-center gap-2">
      {pathname !== "/cards" && (
        <Link
          href="/cards"
          className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-indigo-600 shadow-sm transition active:scale-95"
        >
          🗂 {t("nav.cards")}
        </Link>
      )}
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
    </div>
  );
}
