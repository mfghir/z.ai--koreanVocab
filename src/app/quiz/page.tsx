"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { allDecks, cardsForDeck, toFaDigits } from "@/lib/data";
import { addQuizRecord, getProgress, markCard } from "@/lib/storage";
import { buildQuiz, type Question, type QuizType } from "@/lib/quiz";
import { hasKoreanVoice, speak } from "@/lib/tts";
import type { Card, Deck } from "@/lib/types";

const TYPE_LABEL: Record<QuizType, string> = {
  ko2fa: "معنی این کلمه چیست؟",
  fa2ko: "کدام گزینه معنی این عبارت است؟",
  audio2ko: "گوش کن — کدام کلمه پخش شد؟",
};

function QuizInner() {
  const params = useSearchParams();
  const initialDeck = params.get("deck") ?? "all";
  const [deckId, setDeckId] = useState(initialDeck);
  const [count, setCount] = useState(10);
  const [phase, setPhase] = useState<"setup" | "run" | "done">("setup");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [qi, setQi] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [audioOk, setAudioOk] = useState(true);
  const [wrongList, setWrongList] = useState<Card[]>([]);
  const [deckName, setDeckName] = useState("");

  const decks = useMemo(() => allDecks(), []);

  useEffect(() => {
    setAudioOk(hasKoreanVoice());
  }, []);

  function poolFor(id: string): Card[] {
    if (id === "all") {
      return decks.flatMap((d) => cardsForDeck(d.id));
    }
    return cardsForDeck(id);
  }

  function start() {
    const pool = poolFor(deckId);
    const qs = buildQuiz(pool, count, audioOk);
    if (!qs.length) return;
    const d = decks.find((x) => x.id === deckId);
    setDeckName(deckId === "all" ? "همه‌ی درس‌ها" : (d?.name ?? deckId));
    setQuestions(qs);
    setQi(0);
    setScore(0);
    setChosen(null);
    setWrongList([]);
    setPhase("run");
    const q0 = qs[0];
    if (q0.type === "audio2ko") speak(q0.card.korean);
  }

  function choose(optKey: string) {
    if (chosen) return;
    const q = questions[qi];
    const correct = optKey === q.card.key;
    setChosen(optKey);
    if (correct) setScore((s) => s + 1);
    else setWrongList((w) => [...w, q.card]);
    markCard(q.card.key, correct);
    if (q.type === "audio2ko") speak(q.card.korean);
  }

  function next() {
    if (qi + 1 >= questions.length) {
      addQuizRecord({ ts: Date.now(), deckName, score: score + 0, total: questions.length });
      setPhase("done");
      return;
    }
    const q = questions[qi + 1];
    setQi(qi + 1);
    setChosen(null);
    if (q.type === "audio2ko") setTimeout(() => speak(q.card.korean), 250);
  }

  if (phase === "setup") {
    const pool = poolFor(deckId);
    return (
      <div className="flex flex-col gap-5">
        <header>
          <h1 className="text-xl font-extrabold text-slate-800">آزمون 📝</h1>
          <p className="mt-1 text-xs text-slate-400">معنی، ترجمه و تلفظ را در قالب چهارگزینه‌ای بسنج</p>
        </header>

        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="mb-2 text-sm font-bold text-slate-700">مجموعه</p>
          <div className="no-scrollbar -mx-1 flex max-h-40 flex-wrap gap-2 overflow-y-auto px-1">
            <Chip active={deckId === "all"} onClick={() => setDeckId("all")} label="همه" badge={String(poolFor("all").length)} />
            {decks.map((d) => (
              <Chip key={d.id} active={deckId === d.id} onClick={() => setDeckId(d.id)} label={d.name} badge={String(d.count)} />
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-white p-4 shadow-sm">
          <p className="mb-2 text-sm font-bold text-slate-700">تعداد سوال</p>
          <div className="flex gap-2">
            {[5, 10, 15, 20].map((n) => (
              <Chip key={n} active={count === n} onClick={() => setCount(n)} label={toFaDigits(n)} />
            ))}
          </div>
        </section>

        {!audioOk && (
          <p className="rounded-2xl bg-amber-50 p-3 text-xs leading-5 text-amber-700 ring-1 ring-amber-200">
            ⚠️ صدای کره‌ای در این مرورگر در دسترس نیست؛ سوال‌های شنیداری حذف می‌شوند.
          </p>
        )}

        <button
          onClick={start}
          disabled={pool.length < 4}
          className="rounded-2xl bg-gradient-to-l from-indigo-600 to-violet-600 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-indigo-200 transition active:scale-95 disabled:opacity-40"
        >
          شروع آزمون ({toFaDigits(Math.min(count, pool.length))} سوال)
        </button>
      </div>
    );
  }

  if (phase === "done") {
    const pct = Math.round((score / questions.length) * 100);
    return (
      <div className="flex flex-col items-center gap-5 py-8 text-center">
        <div className="text-6xl">{pct >= 80 ? "🏆" : pct >= 50 ? "💪" : "🌱"}</div>
        <h1 className="text-2xl font-extrabold text-slate-800">پایان آزمون!</h1>
        <div className="rounded-3xl bg-white px-10 py-6 shadow-sm">
          <p className="text-4xl font-extrabold text-indigo-600">
            {toFaDigits(score)} / {toFaDigits(questions.length)}
          </p>
          <p className="mt-1 text-sm text-slate-400">{toFaDigits(pct)}٪ درست</p>
        </div>
        {wrongList.length > 0 && (
          <div className="w-full rounded-2xl bg-white p-4 text-right shadow-sm">
            <p className="mb-2 text-sm font-bold text-rose-600">مرور اشتباه‌ها</p>
            <ul className="flex flex-col gap-2">
              {wrongList.map((c) => (
                <li key={c.key} className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 px-3 py-2">
                  <span dir="ltr" className="font-kr text-sm font-bold text-slate-800">
                    {c.korean}
                  </span>
                  <span className="text-xs text-slate-500">{c.persian ?? c.english}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex w-full gap-2">
          <button onClick={() => setPhase("setup")} className="flex-1 rounded-2xl bg-white py-3 text-sm font-bold text-slate-600 ring-1 ring-slate-200 transition active:scale-95">
            آزمون جدید
          </button>
          <button onClick={start} className="flex-1 rounded-2xl bg-indigo-600 py-3 text-sm font-extrabold text-white shadow transition active:scale-95">
            تلاش دوباره 🔁
          </button>
        </div>
      </div>
    );
  }

  // running
  const q = questions[qi];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>
          سوال {toFaDigits(qi + 1)} از {toFaDigits(questions.length)}
        </span>
        <span className="font-bold text-emerald-600">✓ {toFaDigits(score)}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-slate-200">
        <div className="h-full rounded-full bg-gradient-to-l from-indigo-500 to-violet-500 transition-all" style={{ width: `${((qi + (chosen ? 1 : 0)) / questions.length) * 100}%` }} />
      </div>

      <section className="rounded-3xl bg-white p-6 text-center shadow-sm">
        <p className="text-xs font-bold text-indigo-500">{TYPE_LABEL[q.type]}</p>
        {q.type === "fa2ko" ? (
          <p className="mt-3 text-lg font-extrabold text-slate-800">{q.card.persian ?? q.card.english}</p>
        ) : (
          <>
            <p dir="ltr" className="font-kr mt-3 text-3xl font-bold text-slate-900">
              {q.type === "ko2fa" ? q.card.korean : "🔊 ؟؟؟"}
            </p>
            {q.type === "audio2ko" && (
              <button
                onClick={() => speak(q.card.korean)}
                className="mt-3 inline-flex items-center gap-2 rounded-full bg-indigo-50 px-5 py-2.5 text-sm font-bold text-indigo-600 transition active:scale-95"
              >
                🔊 پخش دوباره
              </button>
            )}
          </>
        )}
        {q.type === "ko2fa" && q.card.img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={q.card.img} alt="" className="mx-auto mt-4 h-28 w-28 rounded-2xl object-contain" />
        )}
      </section>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {q.options.map((opt) => {
          const isTarget = opt.key === q.card.key;
          const state = !chosen ? "idle" : isTarget ? "right" : opt.key === chosen ? "wrong" : "dim";
          return (
            <button
              key={opt.key}
              onClick={() => choose(opt.key)}
              disabled={!!chosen}
              className={`rounded-2xl border p-4 text-right transition active:scale-[0.98] ${
                state === "idle"
                  ? "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/40"
                  : state === "right"
                    ? "border-emerald-300 bg-emerald-50"
                    : state === "wrong"
                      ? "border-rose-300 bg-rose-50"
                      : "border-slate-100 bg-white opacity-45"
              }`}
            >
              {q.type === "fa2ko" ? (
                <span dir="ltr" className="font-kr text-base font-bold text-slate-800">
                  {opt.korean}
                </span>
              ) : (
                <span className="text-sm font-bold text-slate-700">{opt.persian ?? opt.english}</span>
              )}
              {state === "right" && <span className="ms-2 text-emerald-500">✓</span>}
              {state === "wrong" && <span className="ms-2 text-rose-500">✗</span>}
            </button>
          );
        })}
      </div>

      {chosen && (
        <button onClick={next} className="rounded-2xl bg-gradient-to-l from-indigo-600 to-violet-600 py-3 text-sm font-extrabold text-white shadow transition active:scale-95">
          {qi + 1 >= questions.length ? "دیدن نتیجه" : "سوال بعدی ←"}
        </button>
      )}
    </div>
  );
}

function Chip({ label, badge, active, onClick }: { label: string; badge?: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition ${
        active ? "bg-indigo-600 text-white shadow shadow-indigo-200" : "bg-slate-50 text-slate-600 ring-1 ring-slate-200 hover:ring-indigo-300"
      }`}
    >
      {label}
      {badge && <span className={`ms-1.5 rounded-full px-1.5 py-0.5 text-[10px] ${active ? "bg-white/20" : "bg-slate-200 text-slate-500"}`}>{toFaDigits(badge)}</span>}
    </button>
  );
}

export default function QuizPage() {
  return (
    <Suspense fallback={<div className="py-24 text-center text-sm text-slate-400">در حال بارگذاری…</div>}>
      <QuizInner />
    </Suspense>
  );
}
