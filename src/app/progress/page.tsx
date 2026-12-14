"use client";

import { useEffect, useMemo, useState } from "react";
import ProgressRing from "@/components/ProgressRing";
import { useI18n } from "@/components/I18nProvider";
import { allDecks, builtInCards } from "@/lib/data";
import { deckDisplayName, localeOf, UI_LANGS } from "@/lib/i18n";
import { getProgress, getQuizHistory, getStreak, getActivityDays, resetAll } from "@/lib/storage";
import type { UiLang } from "@/lib/i18n";
import type { CardProgress, QuizRecord } from "@/lib/types";

export default function ProgressPage() {
  const { t, num, lang, setLang } = useI18n();
  const [progress, setProgress] = useState<Record<string, CardProgress>>({});
  const [history, setHistory] = useState<QuizRecord[]>([]);
  const [streak, setStreak] = useState(0);
  const [activeDays, setActiveDays] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);

  const decks = useMemo(() => allDecks(), []);

  useEffect(() => {
    setProgress(getProgress());
    setHistory(getQuizHistory());
    setStreak(getStreak());
    setActiveDays(getActivityDays());
  }, []);

  const known = builtInCards.filter((c) => progress[c.key]?.k).length;
  const total = builtInCards.length;
  const seen = Object.values(progress).filter((p) => p.s > 0).length;
  const c = Object.values(progress).reduce((a, p) => a + p.c, 0);
  const w = Object.values(progress).reduce((a, p) => a + p.w, 0);
  const accuracy = c + w > 0 ? Math.round((c / (c + w)) * 100) : null;

  // last 10 quiz results as mini bars (most recent first)
  const recent = history.slice(0, 10);

  function faDate(ts: number): string {
    try {
      return new Intl.DateTimeFormat(localeOf(lang), { dateStyle: "short" }).format(new Date(ts));
    } catch {
      return new Date(ts).toLocaleDateString();
    }
  }

  function doReset() {
    resetAll();
    setProgress({});
    setHistory([]);
    setStreak(0);
    setActiveDays(0);
    setConfirmReset(false);
  }

  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-xl font-extrabold text-slate-800">{t("prog.title")}</h1>
        <p className="mt-1 text-xs text-slate-400">{t("prog.syncNote")}</p>
      </header>

      {/* language switcher */}
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <p className="mb-2 text-sm font-bold text-slate-700">{t("prog.language")}</p>
        <div className="flex flex-wrap gap-2">
          {UI_LANGS.map((l) => (
            <button
              key={l.code}
              onClick={() => setLang(l.code as UiLang)}
              className={`rounded-full px-3.5 py-2 text-xs font-bold transition ${
                lang === l.code
                  ? "bg-indigo-600 text-white shadow shadow-indigo-200"
                  : "bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:ring-indigo-300"
              }`}
            >
              {l.label}
            </button>
          ))}
        </div>
      </section>

      {/* overall */}
      <section className="flex items-center justify-around gap-4 rounded-3xl bg-white p-5 shadow-sm">
        <ProgressRing
          value={(known / total) * 100}
          size={120}
          sublabel={t("prog.ofWords")}
        />
        <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-center">
          <Mini label={t("prog.seen")} value={num(seen)} emoji="👀" />
          <Mini label={t("prog.activeDays")} value={num(activeDays)} emoji="📅" />
          <Mini label={t("prog.accuracy")} value={accuracy != null ? `${num(accuracy)}٪` : "—"} emoji="🎯" />
          <Mini label={t("prog.streak")} value={num(streak)} emoji="🔥" />
        </div>
      </section>

      {/* per-day */}
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-extrabold text-slate-700">{t("prog.perDay")}</h2>
        <div className="flex flex-col gap-3">
          {decks.map((d) => {
            let k = 0;
            if (d.kind === "day") {
              for (const card of builtInCards) if (card.deckId === d.id && progress[card.key]?.k) k++;
            }
            const pct = d.count ? Math.round((k / d.count) * 100) : 0;
            return (
              <div key={d.id} className="flex items-center gap-3">
                <span className="w-24 shrink-0 truncate text-xs font-bold text-slate-600">{deckDisplayName(d, t, num)}</span>
                <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-gradient-to-l from-indigo-500 to-violet-500 transition-all" style={{ width: `${pct}%` }} />
                </div>
                <span className="w-16 shrink-0 text-left text-[11px] text-slate-400">
                  {d.kind === "day" ? `${num(k)}/${num(d.count)}` : `${num(d.count)} ${t("prog.wordsUnit")}`}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* quiz history */}
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-slate-700">{t("prog.quizHistory")}</h2>
          <span className="text-xs text-slate-400">{t("prog.quizCount", { n: num(history.length) })}</span>
        </div>
        {recent.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">{t("prog.noQuiz")}</p>
        ) : (
          <>
            {/* mini bars */}
            <div className="mb-4 flex h-20 items-end justify-center gap-1.5" dir="ltr">
              {[...recent].reverse().map((r, i) => {
                const pct = Math.round((r.score / Math.max(r.total, 1)) * 100);
                return (
                  <div key={r.ts + "-" + i} className="flex w-6 flex-col items-center gap-1">
                    <span className="text-[9px] text-slate-400">{num(pct)}٪</span>
                    <div
                      className={`w-full rounded-t-md ${pct >= 80 ? "bg-emerald-400" : pct >= 50 ? "bg-indigo-400" : "bg-rose-400"}`}
                      style={{ height: `${Math.max(pct, 6)}%` }}
                    />
                  </div>
                );
              })}
            </div>
            <ul className="flex flex-col gap-2">
              {recent.map((r, i) => {
                const pct = Math.round((r.score / Math.max(r.total, 1)) * 100);
                return (
                  <li key={r.ts + "-" + i} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                    <span className="font-bold text-slate-600">{r.deckName}</span>
                    <span className={pct >= 80 ? "text-emerald-600" : pct >= 50 ? "text-indigo-600" : "text-rose-600"}>
                      {num(r.score)}/{num(r.total)}
                    </span>
                    <span className="text-slate-400">{faDate(r.ts)}</span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>

      {/* danger zone */}
      <section className="rounded-3xl border border-rose-100 bg-rose-50/50 p-5">
        <h2 className="text-sm font-extrabold text-rose-600">{t("prog.resetTitle")}</h2>
        <p className="mt-1 text-xs leading-5 text-rose-400">{t("prog.resetBody")}</p>
        {!confirmReset ? (
          <button onClick={() => setConfirmReset(true)} className="mt-3 rounded-full bg-rose-500 px-4 py-2 text-xs font-bold text-white transition active:scale-95">
            {t("prog.resetBtn")}
          </button>
        ) : (
          <div className="mt-3 flex gap-2">
            <button onClick={doReset} className="rounded-full bg-rose-600 px-4 py-2 text-xs font-bold text-white transition active:scale-95">
              {t("prog.resetYes")}
            </button>
            <button onClick={() => setConfirmReset(false)} className="rounded-full bg-white px-4 py-2 text-xs font-bold text-slate-500 ring-1 ring-slate-200">
              {t("prog.cancel")}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}

function Mini({ label, value, emoji }: { label: string; value: string; emoji: string }) {
  return (
    <div className="flex flex-col items-center">
      <span className="text-lg">{emoji}</span>
      <span className="text-base font-extrabold text-slate-800">{value}</span>
      <span className="text-[10px] text-slate-400">{label}</span>
    </div>
  );
}
