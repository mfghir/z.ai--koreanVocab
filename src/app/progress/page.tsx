"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ProgressRing from "@/components/ProgressRing";
import { useI18n } from "@/components/I18nProvider";
import { allDecks, smartPool } from "@/lib/data";
import { CONTENT_LANGS, deckDisplayName, localeOf, UI_LANGS } from "@/lib/i18n";
import { getProgress, getQuizHistory, getStreak, getActivityDays, resetAll } from "@/lib/storage";
import type { UiLang } from "@/lib/i18n";
import type { PackLang } from "@/lib/types";
import type { CardProgress, QuizRecord } from "@/lib/types";

interface LangStats {
  total: number;
  known: number;
  seen: number;
  accuracy: number | null;
  /** per-deck known counts for this language, in deck order */
  perDeck: Record<string, { known: number; total: number }>;
}

export default function ProgressPage() {
  const { t, num, lang, setLang } = useI18n();
  const [progress, setProgress] = useState<Record<string, CardProgress>>({});
  const [history, setHistory] = useState<QuizRecord[]>([]);
  const [streak, setStreak] = useState(0);
  const [activeDays, setActiveDays] = useState(0);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    setProgress(getProgress());
    setHistory(getQuizHistory());
    setStreak(getStreak());
    setActiveDays(getActivityDays());
  }, []);

  // one independent chart per content language
  const perLang = useMemo(() => {
    const out = {} as Record<PackLang, LangStats>;
    for (const { code } of CONTENT_LANGS) {
      const pool = smartPool(code);
      let known = 0;
      let seen = 0;
      let c = 0;
      let w = 0;
      const perDeck: LangStats["perDeck"] = {};
      for (const card of pool) {
        const p = progress[card.key];
        const d = (perDeck[card.deckId] ??= { known: 0, total: 0 });
        d.total++;
        if (p?.k) {
          known++;
          d.known++;
        }
        if (p?.s) seen++;
        c += p?.c ?? 0;
        w += p?.w ?? 0;
      }
      out[code] = {
        total: pool.length,
        known,
        seen,
        accuracy: c + w > 0 ? Math.round((c / (c + w)) * 100) : null,
        perDeck,
      };
    }
    return out;
  }, [progress]);

  // decks grouped by content language, in menu order
  const decksByLang = useMemo(() => {
    const out = {} as Record<PackLang, ReturnType<typeof allDecks>>;
    for (const { code } of CONTENT_LANGS) {
      out[code] = allDecks().filter((d) => (d.lang ?? "ko") === code);
    }
    return out;
  }, [progress]);

  const anyWords = CONTENT_LANGS.some(({ code }) => perLang[code].total > 0);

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

      {/* language switcher (UI) */}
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

      {/* one separate progress chart per language */}
      <h2 className="mt-1 text-lg font-extrabold text-slate-800">{t("prog.perLang")}</h2>
      {anyWords ? (
        CONTENT_LANGS.map(({ code, labelKey }) => {
          const s = perLang[code];
          const decks = decksByLang[code];
          if (s.total === 0) {
            return (
              <section key={code} className="rounded-3xl border border-dashed border-slate-200 bg-white/60 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-extrabold text-slate-600">{t(labelKey)}</h3>
                  <span className="text-[11px] text-slate-400">{t("home.langWords", { n: num(0) })}</span>
                </div>
                <p className="mt-2 text-xs leading-5 text-slate-400">{t("review.emptyLang")}</p>
                <Link
                  href="/ai"
                  className="mt-2 inline-block rounded-full bg-indigo-50 px-3.5 py-1.5 text-[11px] font-bold text-indigo-600"
                >
                  {t("home.customCta")}
                </Link>
              </section>
            );
          }
          return (
            <section key={code} className="rounded-3xl bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-extrabold text-slate-800">{t(labelKey)}</h3>
                <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-500">
                  {t("home.langWords", { n: num(s.total) })}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-around gap-4">
                <ProgressRing value={(s.known / s.total) * 100} size={104} sublabel={t("prog.ofWords")} />
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-center">
                  <Mini label={t("prog.seen")} value={num(s.seen)} emoji="👀" />
                  <Mini label={t("prog.accuracy")} value={s.accuracy != null ? `${num(s.accuracy)}٪` : "—"} emoji="🎯" />
                  <Mini label={t("prog.knownCount")} value={num(s.known)} emoji="✅" />
                  <Mini label={t("prog.streak")} value={num(streak)} emoji="🔥" />
                </div>
              </div>
              {decks.length > 0 && (
                <>
                  <h4 className="mb-2 mt-4 text-xs font-extrabold text-slate-500">{t("prog.perDeck")}</h4>
                  <div className="flex flex-col gap-2.5">
                    {decks.map((d) => {
                      const k = s.perDeck[d.id]?.known ?? 0;
                      const pct = d.count ? Math.round((k / d.count) * 100) : 0;
                      return (
                        <div key={d.id} className="flex items-center gap-3">
                          <span className="w-28 shrink-0 truncate text-xs font-bold text-slate-600">{deckDisplayName(d, t, num)}</span>
                          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className="h-full rounded-full bg-gradient-to-l from-indigo-500 to-violet-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-16 shrink-0 text-left text-[11px] text-slate-400">
                            {d.kind === "day" || d.kind === "custom" ? `${num(k)}/${num(d.count)}` : `${num(d.count)} ${t("prog.wordsUnit")}`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          );
        })
      ) : (
        <section className="rounded-3xl border border-dashed border-slate-200 bg-white/60 p-5 text-center">
          <span className="text-3xl">🌱</span>
          <p className="mt-2 text-xs leading-5 text-slate-400">{t("review.emptyLang")}</p>
          <Link
            href="/ai"
            className="mt-3 inline-block rounded-full bg-gradient-to-l from-indigo-600 to-violet-600 px-4 py-2 text-xs font-extrabold text-white shadow transition active:scale-95"
          >
            {t("home.customCta")}
          </Link>
        </section>
      )}

      {/* overall activity (shared across languages) */}
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-extrabold text-slate-700">{t("prog.overall")}</h2>
        <div className="grid grid-cols-2 gap-3">
          <Mini label={t("prog.streak")} value={num(streak)} emoji="🔥" />
          <Mini label={t("prog.activeDays")} value={num(activeDays)} emoji="📅" />
          <Mini label={t("prog.quizzes")} value={num(history.length)} emoji="📝" />
          <Mini label={t("prog.seen")} value={num(Object.values(progress).filter((p) => p.s > 0).length)} emoji="👀" />
        </div>
      </section>

      {/* quiz history */}
      <section className="rounded-3xl bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-slate-700">{t("prog.quizHistory")}</h2>
          <span className="text-xs text-slate-400">{t("prog.quizCount", { n: num(history.length) })}</span>
        </div>
        {history.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-400">{t("prog.noQuiz")}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {history.slice(0, 10).map((r, i) => {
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
