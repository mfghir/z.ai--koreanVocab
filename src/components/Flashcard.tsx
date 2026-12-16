"use client";

import { useState } from "react";
import { speak } from "@/lib/tts";
import { useI18n } from "@/components/I18nProvider";
import { meaningOf } from "@/lib/i18n";
import type { Card, PackLang } from "@/lib/types";

interface Props {
  card: Card;
  index: number;
  total: number;
  autoSpeak: boolean;
  showRoman: boolean;
  rate: number;
  onKnown: () => void;
  onAgain: () => void;
  onNext: () => void;
  onPrev: () => void;
}

function Speaker({ text, rate, lang, label, className }: { text: string; rate: number; lang: PackLang; label: string; className?: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        speak(text, rate, lang);
      }}
      className={`inline-flex items-center gap-1 rounded-full bg-indigo-50 px-3 py-1.5 text-sm font-bold text-indigo-600 transition active:scale-95 hover:bg-indigo-100 ${className ?? ""}`}
      aria-label={label}
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M11 5 6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.4 5.6a9 9 0 0 1 0 12.8" />
      </svg>
      {label}
    </button>
  );
}

export default function Flashcard(props: Props) {
  const { card, index, total, autoSpeak, showRoman, rate, onKnown, onAgain, onNext, onPrev } = props;
  const { t, num, lang } = useI18n();
  const [flipped, setFlipped] = useState(false);
  const meaning = meaningOf(card, lang);
  const cardLang: PackLang = card.lang ?? "ko";

  function toggle() {
    const next = !flipped;
    setFlipped(next);
    if (next && autoSpeak) speak(card.korean, rate, cardLang);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{t("card.counter", { n: num(index + 1), total: num(total) })}</span>
        {card.topicFa && <span className="truncate ps-4 text-xs">{card.topicFa}</span>}
      </div>

      <div className="flip-scene" style={{ minHeight: 340 }}>
        <div
          className={`flip-inner ${flipped ? "flipped" : ""}`}
          style={{ minHeight: 340 }}
          onClick={toggle}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              toggle();
            }
            if (e.key === "ArrowLeft") onNext();
            if (e.key === "ArrowRight") onPrev();
          }}
        >
          {/* front */}
          <div className="flip-face flip-front flex flex-col items-center justify-center gap-3 rounded-3xl border border-slate-100 bg-white p-6 shadow-sm">
            {card.img ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={card.img} alt="" className="h-36 w-36 rounded-2xl object-contain" />
            ) : (
              <span className="text-7xl leading-none">{card.emoji ?? "🌍"}</span>
            )}
            <div dir="ltr" className="font-kr text-center text-3xl font-bold leading-snug text-slate-900">
              {card.korean}
            </div>
            {showRoman && card.roman && (
              <div dir="ltr" className="text-center text-sm italic text-slate-400">
                {card.roman}
              </div>
            )}
            <Speaker text={card.korean} rate={rate} lang={cardLang} label={t("card.pronounce")} />
            <span className="mt-1 text-xs text-slate-400">{t("card.tapHint")}</span>
          </div>

          {/* back */}
          <div className="flip-face flip-back flex flex-col justify-center gap-3 overflow-y-auto rounded-3xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-violet-50 p-6 shadow-sm">
            <div dir="ltr" className="font-kr text-center text-2xl font-bold text-slate-900">
              {card.korean}
            </div>
            {meaning.primary && (
              <div className="text-center text-lg font-bold text-indigo-700">{meaning.primary}</div>
            )}
            {meaning.secondary && (
              <div dir="auto" className="text-center text-sm text-slate-500">
                {meaning.secondary}
              </div>
            )}
            {card.example_ko && (
              <div className="rounded-2xl bg-white/80 p-3">
                  <div dir="ltr" className="font-kr text-right text-base leading-relaxed text-slate-800">
                  {card.example_ko}
                </div>
                {card.example_roman && (
                  <div dir="ltr" className="text-center text-xs italic leading-relaxed text-slate-400">
                    {card.example_roman}
                  </div>
                )}
                {card.example_fa && (
                  <div className="mt-2 border-t border-dashed border-slate-200 pt-2 text-sm text-slate-600">
                    {card.example_fa}
                  </div>
                )}
                <div className="mt-2 text-center">
                  <Speaker text={card.example_ko} rate={rate} lang={cardLang} label={t("card.pronounce")} className="!py-1 !text-xs" />
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* navigation row: prev / flip / next */}
      <div className="grid grid-cols-3 gap-2">
        <button
          onClick={onPrev}
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-white px-2 py-3 text-sm font-bold text-slate-600 shadow-sm ring-1 ring-slate-200 transition active:scale-95"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4 rtl:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 18 9 12l6-6" />
          </svg>
          {t("card.prev")}
        </button>
        <button
          onClick={toggle}
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-white px-2 py-3 text-sm font-bold text-indigo-600 shadow-sm ring-1 ring-indigo-200 transition active:scale-95"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
            <path d="M3 3v5h5" />
          </svg>
          {t("card.flip")}
        </button>
        <button
          onClick={onNext}
          className="flex items-center justify-center gap-1.5 rounded-2xl bg-white px-2 py-3 text-sm font-bold text-slate-600 shadow-sm ring-1 ring-slate-200 transition active:scale-95"
        >
          {t("card.next")}
          <svg viewBox="0 0 24 24" className="h-4 w-4 rtl:rotate-180" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>

      {/* answer row: don't know / know */}
      <div className="grid grid-cols-2 gap-2">
        <button
          onClick={() => {
            onAgain();
            setFlipped(false);
          }}
          className="rounded-2xl bg-rose-50 px-2 py-3.5 text-sm font-bold text-rose-600 ring-1 ring-rose-200 transition active:scale-95"
        >
          ✗ {t("card.dontKnow")}
        </button>
        <button
          onClick={() => {
            onKnown();
            setFlipped(false);
          }}
          className="rounded-2xl bg-emerald-500 px-2 py-3.5 text-sm font-bold text-white shadow-sm shadow-emerald-200 transition active:scale-95"
        >
          ✓ {t("card.know")}
        </button>
      </div>
    </div>
  );
}
