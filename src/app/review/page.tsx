"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Flashcard from "@/components/Flashcard";
import LangSelect from "@/components/LangSelect";
import { useI18n } from "@/components/I18nProvider";
import { allDecks, cardsForDeck, deckLangOf, smartDeck, smartOrder, shuffled } from "@/lib/data";
import { deckDisplayName } from "@/lib/i18n";
import { getContentLang, getProgress, getSettings, markCard, saveSettings } from "@/lib/storage";
import { speak, hasVoice } from "@/lib/tts";
import type { Card, Deck } from "@/lib/types";

function ReviewInner() {
  const params = useSearchParams();
  const { t, num } = useI18n();
  const initial = params.get("deck");

  const [deckId, setDeckId] = useState(initial ?? "");
  const [idx, setIdx] = useState(0);
  const [settings, setSettings] = useState({ autoSpeak: false, rate: 1, showRoman: true });
  const [progress, setProgress] = useState<Record<string, { k: 0 | 1 }>>({});
  const [audioOk, setAudioOk] = useState(true);
  const [shuffle, setShuffle] = useState(false);
  const [ordered, setOrdered] = useState<Card[]>([]);

  const cl = deckLangOf(deckId);
  const decks = useMemo(
    () => (deckId ? [smartDeck(cl), ...allDecks().filter((d) => (d.lang ?? "ko") === cl)] : []),
    [deckId, cl]
  );
  const cards = useMemo<Card[]>(() => (deckId ? cardsForDeck(deckId) : []), [deckId]);

  useEffect(() => {
    setSettings(getSettings());
    setProgress(getProgress());
    if (!initial) setDeckId(`smart:${getContentLang()}`);
  }, []);

  // audio availability depends on the deck's content language
  useEffect(() => {
    setAudioOk(hasVoice(deckLangOf(deckId)));
  }, [deckId]);

  useEffect(() => {
    if (!cards.length) {
      setOrdered([]);
      setIdx(0);
      return;
    }
    // smart decks get the known/unknown-weighted random order; plain decks keep curriculum order
    const base = deckId.startsWith("smart:") ? smartOrder(cards, getProgress()) : cards;
    setOrdered(shuffle ? shuffled(base) : base);
    setIdx(0);
  }, [cards, shuffle, deckId]);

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

  if (!deckId) {
    return <div className="py-24 text-center text-sm text-slate-400">{t("review.loading")}</div>;
  }

  if (!card) {
    const isSmart = deckId.startsWith("smart:");
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-center text-slate-500">
        <span className="text-5xl">{isSmart ? "🌱" : "🗂️"}</span>
        <p>{isSmart ? t("review.emptyLang") : t("review.empty")}</p>
        {isSmart && (
          <Link
            href="/ai"
            className="mt-1 rounded-full bg-gradient-to-l from-indigo-600 to-violet-600 px-4 py-2 text-xs font-extrabold text-white shadow transition active:scale-95"
          >
            {t("home.customCta")}
          </Link>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold text-slate-800">{t("review.title")}</h1>
          <p className="text-xs text-slate-400">
            {t("review.hint")}
            {!audioOk && <span className="text-amber-500"> {t("review.noVoice")}</span>}
          </p>
        </div>
        {/* switching language jumps to its smart deck */}
        <LangSelect
          value={cl}
          onChange={(code) => {
            setDeckId(`smart:${code}`);
            setIdx(0);
          }}
        />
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
            {deckDisplayName(d, t, num)}
          </button>
        ))}
      </div>

      {/* session bar */}
      <div className="flex items-center justify-between rounded-2xl bg-white px-4 py-2.5 text-xs shadow-sm">
        <span className="font-bold text-slate-700">
          {deckDisplayName(
            decks.find((d) => d.id === deckId) ?? { kind: "custom", name: deckId },
            t,
            num
          )}
        </span>
        <span className="text-slate-400">
          {t("review.known")} <b className="text-emerald-600">{num(knownCount)}</b> / {num(ordered.length)}
        </span>
        <button
          onClick={() => setShuffle((s) => !s)}
          className={`rounded-full px-3 py-1 font-bold transition ${
            shuffle ? "bg-violet-100 text-violet-700" : "bg-slate-100 text-slate-500"
          }`}
        >
          🔀 {t("review.shuffle")}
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
          {t("review.autoSpeak")}
        </label>
        <label className="flex items-center gap-2 text-slate-600">
          {t("review.speed")}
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
          onClick={() => speak(card.korean, settings.rate, card.lang ?? "ko")}
          className="rounded-full bg-indigo-50 px-3 py-1.5 font-bold text-indigo-600"
        >
          🔊 {t("review.play")}
        </button>
      </div>
    </div>
  );
}

export default function ReviewPage() {
  const { t } = useI18n();
  return (
    <Suspense fallback={<div className="py-24 text-center text-sm text-slate-400">{t("review.loading")}</div>}>
      <ReviewInner />
    </Suspense>
  );
}
