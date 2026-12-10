"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import ProgressRing from "@/components/ProgressRing";
import { allDecks, builtInCards, toFaDigits } from "@/lib/data";
import { getActivityDays, getProgress, getQuizHistory, getStreak } from "@/lib/storage";
import type { QuizRecord } from "@/lib/types";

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

function DayCard({ id, name, topicFa, count, known, day }: { id: string; name: string; topicFa?: string; count: number; known: number; day?: string }) {
  const pct = count ? Math.round((known / count) * 100) : 0;
  return (
    <Link
      href={`/review?deck=${encodeURIComponent(id)}`}
      className="rise group flex flex-col gap-2 rounded-2xl border border-slate-100 bg-white p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex items-center justify-between">
        <span className="text-sm font-extrabold text-slate-800">{name}</span>
        {day && (
          <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-500">
            D{toFaDigits(day)}
          </span>
        )}
      </div>
      {topicFa && <span className="truncate text-xs text-slate-500">{topicFa}</span>}
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-gradient-to-l from-indigo-500 to-violet-500 transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="flex justify-between text-[11px] text-slate-400">
        <span>{toFaDigits(known)} از {toFaDigits(count)} بلدم</span>
        <span className="font-bold text-indigo-500 opacity-0 transition group-hover:opacity-100">شروع ←</span>
      </div>
    </Link>
  );
}

export default function HomePage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const decks = useMemo(() => allDecks(), []);

  useEffect(() => {
    const progress = getProgress();
    const quizzes = getQuizHistory();
    const perDeck: Stats["perDeck"] = {};
    let known = 0;
    let c = 0;
    let w = 0;
    for (const card of builtInCards) {
      const p = progress[card.key];
      const d = (perDeck[card.deckId] ??= { known: 0, total: 0 });
      d.total++;
      if (p?.k) {
        known++;
        d.known++;
      }
      c += p?.c ?? 0;
      w += p?.w ?? 0;
    }
    setStats({
      known,
      seen: Object.values(progress).filter((p) => p.s > 0).length,
      accuracy: c + w > 0 ? Math.round((c / (c + w)) * 100) : null,
      streak: getStreak(),
      activeDays: getActivityDays(),
      perDeck,
      quizzes: quizzes.length,
      lastQuiz: quizzes[0],
    });
  }, []);

  return (
    <div className="flex flex-col gap-6">
      {/* hero */}
      <section className="rise relative overflow-hidden rounded-3xl bg-gradient-to-bl from-indigo-600 via-indigo-500 to-violet-600 p-6 text-white shadow-lg shadow-indigo-200">
        <div className="absolute -left-8 -top-10 h-40 w-40 rounded-full bg-white/10" />
        <div className="absolute -bottom-14 right-10 h-44 w-44 rounded-full bg-white/10" />
        <div className="relative flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-extrabold">안녕! 👋</h1>
            <p className="mt-1 text-sm text-indigo-100">فلش‌کارت‌های کره‌ای — با تصویر، تلفظ صوتی و آزمون</p>
            <div className="mt-3 flex gap-2">
              <Link href="/review" className="rounded-full bg-white px-4 py-2 text-xs font-extrabold text-indigo-600 shadow transition active:scale-95">
                شروع مرور
              </Link>
              <Link href="/quiz" className="rounded-full bg-white/15 px-4 py-2 text-xs font-bold text-white ring-1 ring-white/30 transition active:scale-95">
                آزمون سریع
              </Link>
            </div>
          </div>
          <div className="shrink-0 text-center">
            <div className="text-4xl">🔥</div>
            <div className="mt-1 rounded-full bg-white/15 px-3 py-1 text-xs font-bold ring-1 ring-white/25">
              {stats ? `${toFaDigits(stats.streak)} روز` : "—"}
            </div>
          </div>
        </div>
      </section>

      {/* stats row */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="flex flex-col items-center gap-2 rounded-2xl bg-white p-4 shadow-sm">
          <ProgressRing
            value={stats ? (stats.known / builtInCards.length) * 100 : 0}
            size={86}
            stroke={8}
            sublabel="بلدم"
          />
          <span className="text-xs text-slate-500">
            {stats ? `${toFaDigits(stats.known)} / ${toFaDigits(builtInCards.length)} لغت` : "…"}
          </span>
        </div>
        <StatCard emoji="👀" label="مرورشده" value={stats ? toFaDigits(stats.seen) : "…"} />
        <StatCard emoji="🎯" label="دقت پاسخ" value={stats?.accuracy != null ? `${toFaDigits(stats.accuracy)}٪` : "—"} />
        <StatCard emoji="📝" label="آزمون‌ها" value={stats ? toFaDigits(stats.quizzes) : "…"} />
      </section>

      {stats?.lastQuiz && (
        <Link href="/progress" className="flex items-center justify-between rounded-2xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-sm text-indigo-700">
          <span>آخرین آزمون: {stats.lastQuiz.deckName}</span>
          <span className="font-extrabold">
            {toFaDigits(stats.lastQuiz.score)}/{toFaDigits(stats.lastQuiz.total)} 🎯
          </span>
        </Link>
      )}

      {/* decks */}
      <section className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold text-slate-800">درس‌ها</h2>
          <span className="text-xs text-slate-400">{toFaDigits(decks.length)} مجموعه</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {decks.map((d) => (
            <DayCard
              key={d.id}
              id={d.id}
              name={d.name}
              topicFa={d.kind === "day" ? d.topicFa : "دسته‌ی ساخته‌شده با هوش مصنوعی"}
              count={d.count}
              known={stats?.perDeck[d.id]?.known ?? 0}
              day={d.day}
            />
          ))}
        </div>
      </section>

      <section className="rounded-2xl bg-white p-4 text-sm shadow-sm">
        <div className="flex items-start gap-3">
          <span className="text-2xl">🤖</span>
          <div className="flex-1">
            <p className="font-bold text-slate-700">فلش‌کارت خودت بساز</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              عکس صفحه‌ی کتاب یا متن لغت‌ها را بفرست تا هوش مصنوعی خودش فلش‌کارت‌ها را با تصویر بسازد و به
              مرور و آزمون اضافه کند.
            </p>
            <Link
              href="/ai"
              className="mt-2 inline-block rounded-full bg-gradient-to-l from-indigo-600 to-violet-600 px-4 py-2 text-xs font-extrabold text-white shadow transition active:scale-95"
            >
              ساخت با هوش مصنوعی ✨
            </Link>
          </div>
        </div>
      </section>

      <p className="pb-2 text-center text-[11px] leading-5 text-slate-400">
        بعد از باز کردن اولیه، مرور و آزمون بدون اینترنت هم کار می‌کند.
        <br />
        فقط ساخت فلش‌کارت با هوش مصنوعی به اینترنت نیاز دارد.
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
