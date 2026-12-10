"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import Flashcard from "@/components/Flashcard";
import { allDecks, cardsForDeck, toFaDigits } from "@/lib/data";
import { getProgress, getSettings, markCard, saveSettings } from "@/lib/storage";
import { speak, hasKoreanVoice } from "@/lib/tts";
import type { Card, Deck } from "@/lib/types";

function ReviewInner() {
  const params = useSearchParams();
  const initial = params.get("deck") ?? "day:1";

  const [deckId, setDeckId] = useState(initial);
  const [idx, setIdx] = useState(0);
  const [settings, setSettings] = useState({ autoSpeak: false, rate: 1, showRoman: true });
  const [progress, setProgress] = useState<Record<string, { k: 0 | 1 }>>({});
  const [audioOk, setAudioOk] = useState(true);
  const [shuffle, setShuffle] = useState(false);
  const [order, setOrder] = useState<number[]>([]);

  const decks = useMemo(() => allDecks(), []);
  const cards = useMemo<Card[]>(() => cardsForDeck(deckId), [deckId]);

  useEffect(() => {
    const s = getSettings();
    setSettings(s);
    setProgress(getProgress());
    setAudioOk(hasKoreanVoice());
  }, []);

  useEffect(() => {
    setOrder(cards.map((_, i) => i));
    setIdx(0);
  }, [cards, shuffle]);

  const ordered: Card[] = order.map((i) => cards[i]).filter(Boolean);
  const card = ordered[Math.min(idx, Math.max(ordered.length - 1, 0))];
  const knownCount = ordered.filter((c) => progress[c.key]?.k).length;

  function selectDeck(d: Deck) {
    setDeckId(d.id);
    setIdx(0);
  }

  function handleMark(known: boolean) {
    if (!card) return;
    markCard(card.key, known);
    setProgress(getProgress());
    if (idx < ordered.length - 1) setIdx(idx + 1);
  }

  if (!card) {
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-center text-slate-500">
        <span className="text-5xl">🗂️</span>
        <p>این مجموعه خالی است.</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-extrabold text-slate-800">مرور فلش‌کارت‌ها</h1>
        <p className="text-xs text-slate-400">
          ضربه روی کارت = برگرداندن · تلفظ با دکمه‌ی صوتی
          {!audioOk && <span className="text-amber-500"> (صدای کره‌ای روی این مرورگر یافت نشد)</span>}
        </p>
      </header>

      {/* deck chips */}
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {decks.map((d) => (
          <button
            key={d.id}
            onClick={() => selectDeck(d)}
            className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition ${
              d.id === deckId
                ? "bg-indigo-600 text-white shadow shadow-indigo-200"
                : "bg-white text-slate-600 ring-1 ring-slate-200 hover:ring-indigo-300"
            }`}
          >
            {d.name}
          </button>
        ))}
      </div>

      {/* session bar */}
      <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-2.5 text-xs shadow-sm">
        <span className="font-bold text-slate-700">{deckByIdName(decks, deckId)}</span>
        <span className="text-slate-400">
          بلدم: <b className="text-emerald-600">{toFaDigits(knownCount)}</b> / {toFaDigits(ordered.length)}
        </span>
        <button
          onClick={() => setShuffle((s) => !s)}
          className={`rounded-full px-3 py-1 font-bold transition ${
            shuffle ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-500"
          }`}
        >
          🔀 بُر زدن
        </button>
      </div>

      <Flashcard
        key={card.key + idx}
        card={card}
        index={idx}
        total={ordered.length}
        autoSpeak={settings.autoSpeak}
        showRoman={settings.showRoman}
        rate={settings.rate}
        onKnown={() => handleMark(true)}
        onAgain={() => handleMark(false)}
        onNext={() => setIdx(Math.min(idx + 1, ordered.length - 1))}
        onPrev={() => setIdx(Math.max(idx - 1, 0))}
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white p-3 text-xs shadow-sm">
        <label className="flex items-center gap-2 text-slate-600">
          <input
            type="checkbox"
            checked={settings.autoSpeak}
            onChange={(e) => {
              const v = e.target.checked;
              setSettings((s) => ({ ...s, autoSpeak: v }));
              saveSettings({ ...settings, autoSpeak: v });
            }}
            className="h-4 w-4 accent-indigo-600"
          />
          پخش خودکار تلفظ
        </label>
        <label className="flex items-center gap-2 text-slate-600">
          سرعت
          <input
            type="range"
            min={0.5}
            max={1.4}
            step={0.1}
            value={settings.rate}
            onChange={(e) => {
              const rate = Number(e.target.value);
              setSettings((s) => ({ ...s, rate }));
              saveSettings({ ...settings, rate });
            }}
            className="w-28 accent-indigo-600"
            dir="ltr"
          />
        </label>
        <button
          onClick={() => speak(card.korean, settings.rate)}
          className="rounded-full bg-indigo-50 px-3 py-1.5 font-bold text-indigo-600"
        >
          🔊 پخش تلفظ
        </button>
      </div>
    </div>
  );
}

function deckByIdName(decks: Deck[], id: string): string {
  return decks.find((d) => d.id === id)?.name ?? id;
}

export default function ReviewPage() {
  return (
    <Suspense fallback={<div className="py-24 text-center text-sm text-slate-400">در حال بارگذاری…</div>}>
      <ReviewInner />
    </Suspense>
  );
}
