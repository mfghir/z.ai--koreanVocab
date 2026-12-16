"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import ProgressRing from "@/components/ProgressRing";
import { useI18n } from "@/components/I18nProvider";
import { allDecks, smartDeck, smartPool } from "@/lib/data";
import { deckDisplayName } from "@/lib/i18n";
import { allContentLangs, addCustomLang, getActivityDays, getContentLang, getProgress, getQuizHistory, getStreak, saveContentLang } from "@/lib/storage";
import type { Deck, PackLang, QuizRecord } from "@/lib/types";

interface Stats {
  known: number;
  seen: number;
  accuracy: number | null;
  streak: number;
  activeDays: number;
  perDeck: Record<string, { known: number; total: number }>;
  quizzes: number;
  lastQuiz?: QuizRecord;
}

function DayCard({ deck, known }: { deck: Deck; known: number }) {
  const { t, num } = useI18n();
  const count = deck.count;
  const pct = count ? Math.round((known / count) * 100) : 0;
  const name = deckDisplayName(deck, t, num);
  return (
    <Link
      href={`/review?deck=${encodeURIComponent(deck.id)}`}
      className="rise group flex flex-col gap-2 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-extrabold text-slate-800">{name}</span>
        {deck.day && (
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-500">
            D{num(deck.day)}
          </span>
        )}
      </div>
      {deck.topicFa && <span className="truncate text-xs text-slate-500">{deck.topicFa}</span>}
      {!deck.topicFa && deck.kind === "custom" && (
        <span className="truncate text-xs text-slate-500">{t("home.aiDeck")}</span>
      )}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-gradient-to-l from-indigo-500 to-violet-500 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex justify-between text-[11px] text-slate-400">
        <span>{t("home.knownOf", { k: num(known), t: num(count) })}</span>
        <span className="font-bold text-indigo-500 opacity-0 transition group-hover:opacity-100">{t("home.start")}</span>
      </div>
    </Link>
  );
}

export default function HomePage() {
  const { t, num } = useI18n();
  const [stats, setStats] = useState<Stats | null>(null);
  const [cl, setCl] = useState<PackLang>("ko");
  const [langs, setLangs] = useState<{ code: PackLang; label: string; flag: string }[]>([]);

  useEffect(() => {
    setCl(getContentLang());
    setLangs(allContentLangs());
  }, []);

  // recompute stats whenever the selected language changes
  useEffect(() => {
    const progress = getProgress();
    const quizzes = getQuizHistory();
    const pool = smartPool(cl);
    const perDeck: Stats["perDeck"] = {};
    let known = 0;
    let seen = 0;
    let c = 0;
    let w = 0;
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
    setStats({
      known,
      seen,
      accuracy: c + w > 0 ? Math.round((c / (c + w)) * 100) : null,
      streak: getStreak(),
      activeDays: getActivityDays(),
      perDeck,
      quizzes: quizzes.length,
      lastQuiz: quizzes[0],
    });
  }, [cl]);

  const smart = useMemo(() => smartDeck(cl), [cl]);
  const dayDecks = useMemo(() => allDecks().filter((d) => d.kind === "day" && (d.lang ?? "ko") === cl), [cl]);
  const customs = useMemo(() => allDecks().filter((d) => d.kind === "custom" && (d.lang ?? "ko") === cl), [cl]);

  function pick(lang: PackLang) {
    setCl(lang);
    saveContentLang(lang);
  }

  function onLangSelect(code: string) {
    if (code !== "__add") {
      pick(code);
      return;
    }
    const name = window.prompt(t("home.newLangPrompt") ?? "") ?? "";
    const created = name.trim() ? addCustomLang(name.trim()) : null;
    setLangs(allContentLangs());
    if (created) pick(created.code);
  }

  return (
    <div className="flex flex-col gap-6">
      {/* content language — compact select in the corner + my-cards shortcut */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-500">{t("home.contentLang")}</span>
        <div className="flex items-center gap-2">
          <Link
            href="/cards"
            className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-indigo-600 shadow-sm transition active:scale-95"
          >
            🗂 {t("nav.cards")}
          </Link>
          <select
            value={cl}
            onChange={(e) => onLangSelect(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 shadow-sm outline-none focus:border-indigo-400"
          >
            {langs.map((l) => (
              <option key={l.code} value={l.code}>
                {l.flag} {l.label}
              </option>
            ))}
            <option value="__add">{t("home.langAdd")}</option>
          </select>
        </div>
      </div>

      {/* hero */}
      <section className="rise relative overflow-hidden rounded-3xl bg-gradient-to-bl from-indigo-600 via-indigo-500 to-violet-600 p-6 text-white shadow-lg shadow-indigo-200">
        <div className="absolute -left-8 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <div className="absolute -bottom-14 right-10 h-44 w-44 rounded-full bg-white/10" />
        <div className="relative flex items-center justify-between gap-4">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.25em] text-indigo-100">Word Loop</div>
            <h1 className="mt-1 text-2xl font-extrabold">{t("home.hello")} 👋</h1>
            <p className="mt-1 text-sm text-indigo-100">{t("home.tagline")}</p>
            <div className="mt-3 flex gap-2">
              <Link href={`/review?deck=smart:${cl}`} className="rounded-full bg-white px-4 py-2 text-xs font-extrabold text-indigo-600 shadow transition active:scale-95">
                {t("home.startReview")}
              </Link>
              <Link href="/quiz" className="rounded-full bg-white/15 px-4 py-2 text-xs font-bold text-white ring-1 ring-white/30 transition active:scale-95">
                {t("home.quickQuiz")}
              </Link>
            </div>
          </div>
          <div className="shrink-0 text-center">
            <div className="text-4xl">🔥</div>
            <div className="mt-1 rounded-full bg-white/15 px-3 py-1 text-xs font-bold ring-1 ring-white/25">
              {stats ? t("home.days", { n: num(stats.streak) }) : "—"}
            </div>
          </div>
        </div>
      </section>

      {/* smart review — the default mode */}
      <section className="rise relative overflow-hidden rounded-3xl bg-gradient-to-bl from-emerald-500 via-emerald-500 to-teal-600 p-5 text-white shadow-lg shadow-emerald-200">
        <div className="absolute -right-8 -top-10 h-36 w-36 rounded-full bg-white/10" />
        <div className="relative flex items-start gap-3">
          <span className="text-3xl">🧠</span>
          <div className="flex-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold">{t("home.smart")}</h2>
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold ring-1 ring-white/25">
                {t("home.langWords", { n: num(smart.count) })}
              </span>
            </div>
            <p className="mt-1 text-xs leading-5 text-emerald-50">{t("home.smartBody")}</p>
            <Link
              href={`/review?deck=smart:${cl}`}
              className="mt-3 inline-block rounded-full bg-white px-4 py-2 text-xs font-extrabold text-emerald-600 shadow transition active:scale-95"
            >
              {t("home.smartCta")}
            </Link>
          </div>
        </div>
      </section>

      {/* stats row */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-white p-4 shadow-sm">
          <ProgressRing
            value={stats && smart.count ? (stats.known / smart.count) * 100 : 0}
            size={86}
            stroke={8}
            sublabel={t("home.knownSub")}
          />
          <span className="text-xs text-slate-500">
            {stats ? t("home.wordsOf", { k: num(stats.known), t: num(smart.count) }) : "…"}
          </span>
        </div>
        <StatCard emoji="👀" label={t("home.seen")} value={stats ? num(stats.seen) : "…"} />
        <StatCard emoji="🎯" label={t("home.accuracy")} value={stats?.accuracy != null ? `${num(stats.accuracy)}٪` : "—"} />
        <StatCard emoji="📝" label={t("home.quizzes")} value={stats ? num(stats.quizzes) : "…"} />
      </section>

      {stats?.lastQuiz && (
        <Link href="/progress" className="flex items-center justify-between rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-sm text-indigo-700">
          <span>{t("home.lastQuiz")} {stats.lastQuiz.deckName}</span>
          <span className="font-extrabold">
            {num(stats.lastQuiz.score)}/{num(stats.lastQuiz.total)} 🎯
          </span>
        </Link>
      )}

      {/* lessons — the optional day-by-day mode */}
      {dayDecks.length > 0 && (
        <section className="flex flex-col gap-3">
          <div>
            <h2 className="text-lg font-extrabold text-slate-800">{t("home.lessons")}</h2>
            <p className="mt-0.5 text-xs text-slate-400">{t("home.lessonsSub")}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {dayDecks.map((d) => (
              <DayCard key={d.id} deck={d} known={stats?.perDeck[d.id]?.known ?? 0} />
            ))}
          </div>
        </section>
      )}

      {customs.length > 0 && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="mt-1 text-sm font-extrabold text-violet-500">{t("home.customSection")}</h3>
            <Link
              href="/cards"
              className="rounded-full bg-violet-50 px-3 py-1.5 text-[11px] font-bold text-violet-600 transition active:scale-95"
            >
              {t("cards.edit")} / {t("cards.delete")} ←
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {customs.map((d) => (
              <DayCard
                key={d.id}
                deck={d}
                known={stats?.perDeck[d.id]?.known ?? 0}
              />
            ))}
          </div>
        </section>
      )}

      <section className="rounded-2xl bg-white p-4 text-sm shadow-sm">
        <div className="flex items-start gap-3">
          <span className="text-2xl">🤖</span>
          <div className="flex-1">
            <p className="font-bold text-slate-700">{t("home.customTitle")}</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">{t("home.customBody")}</p>
            <Link
              href="/ai"
              className="mt-2 inline-block rounded-full bg-gradient-to-l from-indigo-600 to-violet-600 px-4 py-2 text-xs font-extrabold text-white shadow transition active:scale-95"
            >
              {t("home.customCta")}
            </Link>
          </div>
        </div>
      </section>

      <p className="pb-2 text-center text-[11px] leading-5 text-slate-400">
        {t("home.footer1")}
        <br />
        {t("home.footer2")}
      </p>
    </div>
  );
}

function StatCard({ emoji, label, value }: { emoji: string; label: string; value: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-white p-4 shadow-sm">
      <span className="text-2xl">{emoji}</span>
      <span className="text-lg font-extrabold text-slate-800">{value}</span>
      <span className="text-xs text-slate-400">{label}</span>
    </div>
  );
}
