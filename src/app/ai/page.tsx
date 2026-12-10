"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { toFaDigits } from "@/lib/data";
import { deleteDeck, getDecks, saveDeck } from "@/lib/storage";
import { fileToResizedDataUrl, shrinkDataUrl } from "@/lib/media";
import type { CustomDeck } from "@/lib/types";

interface DraftCard {
  korean: string;
  roman?: string;
  english?: string;
  persian?: string;
  example_ko?: string;
  example_fa?: string;
  emoji?: string;
  img?: string;
  illustrating?: boolean;
}

const EXAMPLE_TEXT = `예:
실력을 키우다
자기 계발
열심히 공부하다

یا فقط موضوع را بنویس، مثلاً:
۱۰ لغت مهم درباره‌ی آشپزی کره‌ای`;

export default function AiPage() {
  const [tab, setTab] = useState<"text" | "image">("text");
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftCard[] | null>(null);
  const [deckName, setDeckName] = useState("دسته‌ی جدید");
  const [decks, setDecks] = useState<CustomDeck[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDecks(getDecks());
  }, []);

  async function pickImage(f: File) {
    setError(null);
    try {
      const dataUrl = await fileToResizedDataUrl(f, 1280, 0.82);
      setImage(dataUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطا در خواندن تصویر");
    }
  }

  async function generate() {
    setBusy(true);
    setError(null);
    setDrafts(null);
    try {
      const body =
        tab === "text"
          ? { mode: "text", text }
          : { mode: "image", image };
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "ساخت فلش‌کارت ناموفق بود");
      const cards: DraftCard[] = (data.cards ?? []).map((c: DraftCard) => ({
        ...c,
        emoji: c.emoji || "🇰🇷",
      }));
      if (!cards.length) throw new Error("هیچ لغتی پیدا نشد؛ ورودی را کامل‌تر کن.");
      setDrafts(cards);
      setStatus(`${toFaDigits(cards.length)} فلش‌کارت ساخته شد — بازبینی کن و ذخیره کن`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطای نامشخص");
    } finally {
      setBusy(false);
    }
  }

  function patch(i: number, field: keyof DraftCard, value: string) {
    setDrafts((ds) => (ds ? ds.map((c, j) => (j === i ? { ...c, [field]: value } : c)) : ds));
  }

  async function illustrate(i: number) {
    const card = drafts?.[i];
    if (!card?.korean) return;
    patch(i, "illustrating", "1");
    try {
      const res = await fetch("/api/illustrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ korean: card.korean, english: card.english ?? "" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "ساخت تصویر ناموفق بود");
      const small = await shrinkDataUrl(`data:image/png;base64,${data.image}`, 320, 0.8);
      patch(i, "img", small);
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطا در ساخت تصویر");
    } finally {
      patch(i, "illustrating", "");
    }
  }

  async function illustrateAll() {
    if (!drafts) return;
    for (let i = 0; i < drafts.length; i++) {
      if (!drafts[i].img) await illustrate(i);
    }
  }

  function save() {
    if (!drafts?.length) return;
    const id = `d${Date.now().toString(36)}`;
    saveDeck({
      id,
      name: deckName.trim() || "دسته‌ی جدید",
      createdAt: Date.now(),
      cards: drafts.map(({ illustrating, ...c }) => c),
    });
    setDecks(getDecks());
    setDrafts(null);
    setText("");
    setImage(null);
    setStatus(`ذخیره شد! از صفحه‌ی «مرور» یا «آزمون» قابل استفاده است.`);
  }

  function removeDeck(id: string) {
    deleteDeck(id);
    setDecks(getDecks());
  }

  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-xl font-extrabold text-slate-800">ساخت فلش‌کارت با هوش مصنوعی ✨</h1>
        <p className="mt-1 text-xs leading-5 text-slate-400">
          متن لغت‌ها را بچسبان یا عکس صفحه‌ی کتاب/فلش‌کارت را بفرست؛ برنامه خودش کلمه، معنی فارسی و انگلیسی،
          مثال و تصویر را می‌سازد.
        </p>
      </header>

      {/* tabs */}
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 shadow-sm">
        <button
          onClick={() => setTab("text")}
          className={`rounded-xl py-2.5 text-sm font-bold transition ${tab === "text" ? "bg-indigo-600 text-white shadow" : "text-slate-500"}`}
        >
          📝 از متن
        </button>
        <button
          onClick={() => setTab("image")}
          className={`rounded-xl py-2.5 text-sm font-bold transition ${tab === "image" ? "bg-indigo-600 text-white shadow" : "text-slate-500"}`}
        >
          📷 از عکس
        </button>
      </div>

      {tab === "text" ? (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={7}
          placeholder={EXAMPLE_TEXT}
          className="w-full resize-y rounded-2xl border border-slate-200 bg-white p-4 text-sm leading-6 shadow-sm outline-none transition focus:border-indigo-400"
        />
      ) : (
        <div className="flex flex-col gap-3">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && pickImage(e.target.files[0])}
          />
          <button
            onClick={() => fileRef.current?.click()}
            className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 py-8 text-sm font-bold text-indigo-500 transition hover:border-indigo-400"
          >
            <span className="text-4xl">📷</span>
            انتخاب یا گرفتن عکس
          </button>
          {image && (
            <div className="relative mx-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="پیش‌نمایش" className="max-h-56 rounded-2xl shadow-sm" />
              <button
                onClick={() => setImage(null)}
                className="absolute -left-2 -top-2 h-8 w-8 rounded-full bg-rose-500 text-sm font-bold text-white shadow"
              >
                ✕
              </button>
            </div>
          )}
        </div>
      )}

      <button
        onClick={generate}
        disabled={busy || (tab === "text" ? !text.trim() : !image)}
        className="rounded-2xl bg-gradient-to-l from-indigo-600 to-violet-600 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-indigo-200 transition active:scale-95 disabled:opacity-40"
      >
        {busy ? "در حال ساخت…" : "ساخت فلش‌کارت‌ها 🤖"}
      </button>

      {busy && (
        <div className="flex items-center justify-center gap-2 rounded-2xl bg-indigo-50 py-3 text-xs font-bold text-indigo-500">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-300 border-t-indigo-600" />
          دارم لغت‌ها را پیدا می‌کنم… چند لحظه صبر کن
        </div>
      )}

      {error && (
        <p className="rounded-2xl bg-rose-50 p-3 text-xs leading-5 text-rose-600 ring-1 ring-rose-200">
          ⚠️ {error}
          <br />
          <span className="text-rose-400">ساخت با هوش مصنوعی به اینترنت نیاز دارد.</span>
        </p>
      )}
      {!busy && !error && status && <p className="rounded-2xl bg-emerald-50 p-3 text-xs font-bold text-emerald-600">✓ {status}</p>}

      {/* draft preview */}
      {drafts && drafts.length > 0 && (
        <section className="flex flex-col gap-3 rounded-3xl bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-700">بازبینی و ویرایش</h2>
            <button onClick={illustrateAll} className="rounded-full bg-violet-50 px-3 py-1.5 text-[11px] font-bold text-violet-600 ring-1 ring-violet-200">
              🎨 تصویر برای همه
            </button>
          </div>
          <input
            value={deckName}
            onChange={(e) => setDeckName(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
            placeholder="نام دسته"
          />
          <div className="flex max-h-[420px] flex-col gap-2 overflow-y-auto">
            {drafts.map((c, i) => (
              <div key={i} className="rounded-2xl bg-slate-50 p-3">
                <div className="flex items-center gap-2">
                  {c.img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.img} alt="" className="h-12 w-12 rounded-xl object-contain" />
                  ) : c.illustrating ? (
                    <span className="h-12 w-12 animate-pulse rounded-xl bg-violet-100" />
                  ) : (
                    <span className="grid h-12 w-12 place-items-center rounded-xl bg-white text-2xl">{c.emoji}</span>
                  )}
                  <input
                    value={c.korean}
                    onChange={(e) => patch(i, "korean", e.target.value)}
                    dir="ltr"
                    className="font-kr flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-bold outline-none focus:border-indigo-400"
                  />
                  <button
                    onClick={() => illustrate(i)}
                    disabled={!!c.illustrating}
                    title="ساخت تصویر هوشمند"
                    className="shrink-0 rounded-full bg-violet-100 px-2.5 py-1.5 text-xs transition active:scale-95 disabled:opacity-40"
                  >
                    {c.illustrating ? "…" : "🎨"}
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <input
                    value={c.persian ?? ""}
                    onChange={(e) => patch(i, "persian", e.target.value)}
                    placeholder="معنی فارسی"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                  />
                  <input
                    value={c.english ?? ""}
                    onChange={(e) => patch(i, "english", e.target.value)}
                    placeholder="English"
                    dir="ltr"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                  />
                </div>
                {c.example_ko && (
                  <p dir="ltr" className="font-kr mt-2 truncate text-[11px] text-slate-400">
                    {c.example_ko}
                  </p>
                )}
              </div>
            ))}
          </div>
          <button onClick={save} className="rounded-2xl bg-emerald-500 py-3 text-sm font-extrabold text-white shadow transition active:scale-95">
            ذخیره دسته ({toFaDigits(drafts.length)} کارت) ✓
          </button>
        </section>
      )}

      {/* saved decks */}
      {decks.length > 0 && (
        <section className="rounded-3xl bg-white p-4 shadow-sm">
          <h2 className="mb-3 text-sm font-extrabold text-slate-700">دسته‌های من</h2>
          <ul className="flex flex-col gap-2">
            {decks.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-700">{d.name}</p>
                  <p className="text-[11px] text-slate-400">{toFaDigits(d.cards.length)} کارت</p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <Link
                    href={`/review?deck=custom:${d.id}`}
                    className="rounded-full bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-600"
                  >
                    مرور
                  </Link>
                  <Link
                    href={`/quiz?deck=custom:${d.id}`}
                    className="rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-600"
                  >
                    آزمون
                  </Link>
                  <button onClick={() => removeDeck(d.id)} className="rounded-full bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-500">
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="pb-2 text-center text-[11px] leading-5 text-slate-400">
        مرور و آزمون دسته‌ها آفلاین کار می‌کند؛ فقط «ساخت» و «تصویر هوشمند» به اینترنت نیاز دارند.
      </p>
    </div>
  );
}
