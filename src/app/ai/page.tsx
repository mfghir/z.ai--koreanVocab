"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import LangSelect from "@/components/LangSelect";
import { useI18n } from "@/components/I18nProvider";
import { smartPool } from "@/lib/data";
import { allContentLangs, deleteDeck, getDecks, getContentLang, saveDeck } from "@/lib/storage";
import { compactText, matchesQuery, normText } from "@/lib/search";
import { cropDataUrl, fileToResizedDataUrl, shrinkDataUrl } from "@/lib/media";
import type { Card, CustomDeck, PackLang } from "@/lib/types";

interface DraftCard {
  korean: string;
  roman?: string;
  english?: string;
  persian?: string;
  example_ko?: string;
  example_fa?: string;
  /** pinyin of the example sentence — Chinese cards */
  example_roman?: string;
  emoji?: string;
  img?: string;
  illustrating?: boolean;
  /** [x1,y1,x2,y2] 0–1000 — picture region of this word inside the uploaded sheet photo */
  bbox?: number[] | null;
}

const EXAMPLE_TEXT = `예:
실력을 키우다
자기 계발
열심히 공부하다

یا فقط موضوع را بنویس، مثلاً:
۱۰ لغت مهم درباره‌ی آشپزی کره‌ای`;

export default function AiPage() {
  const { t, num } = useI18n();
  const [tab, setTab] = useState<"text" | "image">("text");
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<DraftCard[] | null>(null);
  const [deckName, setDeckName] = useState("");
  const [deckLang, setDeckLang] = useState<PackLang>("ko");
  const [saveTarget, setSaveTarget] = useState(""); // "" = create a new deck
  const [decks, setDecks] = useState<CustomDeck[]>([]);
  const [langs, setLangs] = useState<{ code: PackLang; label: string; flag: string }[]>([]);
  const [lookup, setLookup] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDecks(getDecks());
    setDeckLang(getContentLang());
    setLangs(allContentLangs());
  }, []);

  // dictionary lookup across every word of the selected language (hanzi, pinyin, meaning…)
  const lookResults = useMemo(() => {
    const q = normText(lookup);
    const qc = compactText(lookup);
    if (!q) return [] as Card[];
    const pool = smartPool(deckLang);
    const out: Card[] = [];
    for (const c of pool) {
      if (
        matchesQuery(c.korean, q, qc) ||
        matchesQuery(c.roman, q, qc) ||
        matchesQuery(c.english, q, qc) ||
        matchesQuery(c.persian, q, qc) ||
        matchesQuery(c.example_ko, q, qc) ||
        matchesQuery(c.example_roman, q, qc)
      ) {
        out.push(c);
        if (out.length >= 40) break;
      }
    }
    return out;
  }, [lookup, deckLang]);

  function langLabel(code: PackLang): string {
    const l = langs.find((x) => x.code === code);
    return l ? `${l.flag} ${l.label}` : code;
  }

  async function pickImage(f: File) {
    setError(null);
    try {
      const dataUrl = await fileToResizedDataUrl(f, 1280, 0.82);
      setImage(dataUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ai.errorGeneric"));
    }
  }

  /* paste an image from the clipboard (Ctrl+V / Cmd+V) — switches to the image tab */
  useEffect(() => {
    async function onPaste(e: ClipboardEvent) {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const it of Array.from(items)) {
        if (it.type.startsWith("image/")) {
          const f = it.getAsFile();
          if (f) {
            e.preventDefault();
            setTab("image");
            await pickImage(f);
          }
          break;
        }
      }
    }
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function generate() {
    setBusy(true);
    setError(null);
    setDrafts(null);
    const sourceImage = tab === "image" ? image : null;
    try {
      const langName = langs.find((l) => l.code === deckLang)?.label;
      const body =
        tab === "text"
          ? { mode: "text", text, lang: deckLang, langName }
          : { mode: "image", image, lang: deckLang, langName };
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? t("ai.errorGeneric"));
      const cards: DraftCard[] = (data.cards ?? []).map((c: DraftCard) => ({
        ...c,
        emoji: c.emoji || langs.find((l) => l.code === deckLang)?.flag || "🌍",
      }));
      if (!cards.length) throw new Error(t("ai.noWords"));
      setDrafts(cards);
      setStatus(t("ai.generated", { n: num(cards.length) }));

      // photo of an illustrated sheet → crop each word's picture out of the uploaded photo
      if (sourceImage) {
        for (let i = 0; i < cards.length; i++) {
          const bbox = cards[i].bbox;
          if (!bbox) continue;
          const cropped = await cropDataUrl(sourceImage, bbox, 320, 0.82);
          if (cropped) setDrafts((ds) => (ds ? ds.map((c, j) => (j === i ? { ...c, img: cropped } : c)) : ds));
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ai.errorGeneric"));
    } finally {
      setBusy(false);
    }
  }

  function patch(i: number, field: keyof DraftCard, value: string) {
    setDrafts((ds) => (ds ? ds.map((c, j) => (j === i ? { ...c, [field]: value } : c)) : ds));
  }

  function removeDraft(i: number) {
    setDrafts((ds) => (ds ? ds.filter((_, j) => j !== i) : ds));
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
      if (!res.ok) throw new Error(data.error ?? t("ai.errorGeneric"));
      const small = await shrinkDataUrl(`data:image/png;base64,${data.image}`, 320, 0.8);
      patch(i, "img", small);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ai.errorGeneric"));
    } finally {
      patch(i, "illustrating", "");
    }
  }

  async function illustrateAll() {
    if (!drafts) return;
    for (let i = 0; i < drafts.length; i++) {
      if (!drafts[i].img) {
        await illustrate(i);
        // small pause between cards — gentler on the image API rate limits
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }

  function save() {
    if (!drafts?.length) return;
    const cards = drafts.map(({ illustrating, bbox, ...c }) => c);
    const existing = getDecks().find((d) => d.id === saveTarget);
    if (existing) {
      // append the new cards to the existing deck of this language
      saveDeck({ ...existing, cards: [...existing.cards, ...cards] });
      setStatus(t("ai.appendedMsg", { n: num(cards.length), name: existing.name }));
    } else {
      saveDeck({
        id: `d${Date.now().toString(36)}`,
        name: deckName.trim() || t("ai.newDeck"),
        createdAt: Date.now(),
        lang: deckLang,
        cards,
      });
      setStatus(t("ai.savedMsg"));
    }
    setDecks(getDecks());
    setDrafts(null);
    setText("");
    setImage(null);
    setSaveTarget("");
  }

  function removeDeck(id: string) {
    deleteDeck(id);
    setDecks(getDecks());
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold text-slate-800">{t("ai.title")}</h1>
          <p className="mt-1 text-xs leading-5 text-slate-400">{t("ai.subtitle")}</p>
        </div>
        <div className="shrink-0 pt-1">
          <LangSelect value={deckLang} onChange={(code) => { setDeckLang(code); setSaveTarget(""); }} />
        </div>
      </header>

      {/* dictionary lookup — find any word of this language by hanzi, pinyin or meaning */}
      <section className="rounded-2xl bg-white p-3 shadow-sm">
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-sm text-slate-400">🔍</span>
          <input
            value={lookup}
            onChange={(e) => setLookup(e.target.value)}
            placeholder={t("ai.lookupPh")}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pe-3 ps-9 text-sm outline-none transition focus:border-indigo-400"
          />
        </div>
        {lookup.trim() && (
          <div className="mt-2 flex max-h-56 flex-col gap-1 overflow-y-auto">
            {lookResults.length === 0 ? (
              <p className="py-2 text-center text-xs text-slate-400">{t("ai.lookupNone")}</p>
            ) : (
              lookResults.map((c) => (
                <div key={c.key} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                  <div className="min-w-0">
                    <p dir="ltr" className="font-kr text-start text-sm font-bold text-slate-800">
                      {c.korean}
                    </p>
                    {c.roman && (
                      <p dir="ltr" className="text-start text-[11px] text-slate-400">
                        {c.roman}
                      </p>
                    )}
                  </div>
                  <p dir="auto" className="max-w-[55%] truncate text-xs text-slate-500">
                    {c.persian || c.english || "—"}
                  </p>
                </div>
              ))
            )}
          </div>
        )}
      </section>

      {/* tabs */}
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 shadow-sm">
        <button
          onClick={() => setTab("text")}
          className={`rounded-xl py-2.5 text-sm font-bold transition ${tab === "text" ? "bg-indigo-600 text-white shadow" : "text-slate-500"}`}
        >
          {t("ai.tabText")}
        </button>
        <button
          onClick={() => setTab("image")}
          className={`rounded-xl py-2.5 text-sm font-bold transition ${tab === "image" ? "bg-indigo-600 text-white shadow" : "text-slate-500"}`}
        >
          {t("ai.tabImage")}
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
            {t("ai.pick")}
          </button>
          <p className="text-center text-[11px] text-slate-400">📋 {t("ai.pasteHint")}</p>
          {image && (
            <div className="relative mx-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={image} alt="" className="max-h-56 rounded-2xl shadow-sm" />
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

      <p className="text-center text-[11px] text-slate-400">
        {t("ai.langLabel")}: <span className="font-extrabold text-indigo-600">{langLabel(deckLang)}</span>
      </p>

      <button
        onClick={generate}
        disabled={busy || (tab === "text" ? !text.trim() : !image)}
        className="rounded-2xl bg-gradient-to-l from-indigo-600 to-violet-600 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-indigo-200 transition active:scale-95 disabled:opacity-40"
      >
        {busy ? t("ai.generating") : t("ai.generate")}
      </button>

      {busy && (
        <div className="flex items-center justify-center gap-2 rounded-2xl bg-indigo-50 py-3 text-xs font-bold text-indigo-500">
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-300 border-t-indigo-600" />
          {t("ai.searching")}
        </div>
      )}

      {error && (
        <p className="rounded-2xl bg-rose-50 p-3 text-xs leading-5 text-rose-600 ring-1 ring-rose-200">
          ⚠️ {error}
          <br />
          <span className="text-rose-400">{t("home.footer2")}</span>
        </p>
      )}
      {!busy && !error && status && <p className="rounded-2xl bg-emerald-50 p-3 text-xs font-bold text-emerald-600">✓ {status}</p>}

      {/* draft preview */}
      {drafts && drafts.length > 0 && (
        <section className="flex flex-col gap-3 rounded-3xl bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-700">{t("ai.reviewEdit")}</h2>
            <button onClick={illustrateAll} className="rounded-full bg-violet-50 px-3 py-1.5 text-[11px] font-bold text-violet-600 ring-1 ring-violet-200">
              {t("ai.illustrateAll")}
            </button>
          </div>
          <input
            value={deckName}
            onChange={(e) => setDeckName(e.target.value)}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
            placeholder={t("ai.deckNamePh")}
          />
          {/* save target: append to an existing deck of this language, or create a new one */}
          <select
            value={saveTarget}
            onChange={(e) => setSaveTarget(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-400"
          >
            <option value="">➕ {t("ai.newDeckOpt")}</option>
            {decks
              .filter((d) => (d.lang ?? "ko") === deckLang)
              .map((d) => (
                <option key={d.id} value={d.id}>
                  ↳ {t("ai.existingDeck")} — {d.name}
                </option>
              ))}
          </select>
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
                    title={t("ai.illustrateOne")}
                    className="shrink-0 rounded-full bg-violet-100 px-2.5 py-1.5 text-xs transition active:scale-95 disabled:opacity-40"
                  >
                    {c.illustrating ? "…" : "🎨"}
                  </button>
                  <button
                    onClick={() => removeDraft(i)}
                    title={t("ai.deleteCard")}
                    className="shrink-0 rounded-full bg-rose-100 px-2.5 py-1.5 text-xs font-bold text-rose-500 transition active:scale-95"
                  >
                    ✕
                  </button>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <input
                    value={c.persian ?? ""}
                    onChange={(e) => patch(i, "persian", e.target.value)}
                    placeholder={t("ai.meaningPh")}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                  />
                  <input
                    value={c.english ?? ""}
                    onChange={(e) => patch(i, "english", e.target.value)}
                    placeholder={t("ai.englishPh")}
                    dir="ltr"
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                  />
                </div>
                {c.example_ko && (
                  <div dir="ltr" className="mt-2 truncate text-[11px] text-slate-400">
                    <span className="font-kr">{c.example_ko}</span>
                    {c.example_roman && <span className="italic"> — {c.example_roman}</span>}
                  </div>
                )}
              </div>
            ))}
          </div>
          <button onClick={save} className="rounded-2xl bg-emerald-500 py-3 text-sm font-extrabold text-white shadow transition active:scale-95">
            {t("ai.saveDeck", { n: num(drafts.length) })}
          </button>
        </section>
      )}

      {/* saved decks */}
      {decks.length > 0 && (
        <section className="rounded-3xl bg-white p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-700">{t("ai.myDecks")}</h2>
            <Link
              href="/cards"
              className="rounded-full bg-slate-100 px-3 py-1.5 text-[11px] font-bold text-slate-600 transition active:scale-95"
            >
              {t("cards.edit")} / {t("cards.delete")} ←
            </Link>
          </div>
          <ul className="flex flex-col gap-2">
            {decks.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-700">{d.name}</p>
                  <p className="text-[11px] text-slate-400">{t("ai.cardsUnit", { n: num(d.cards.length) })}</p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <Link
                    href={`/review?deck=custom:${d.id}`}
                    className="rounded-full bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-600"
                  >
                    {t("ai.review")}
                  </Link>
                  <Link
                    href={`/quiz?deck=custom:${d.id}`}
                    className="rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-600"
                  >
                    {t("ai.quiz")}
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

      <p className="pb-2 text-center text-[11px] leading-5 text-slate-400">{t("ai.offlineNote")}</p>
    </div>
  );
}
