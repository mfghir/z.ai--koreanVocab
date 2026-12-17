"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import LangSelect from "@/components/LangSelect";
import { useI18n } from "@/components/I18nProvider";
import { allContentLangs, deleteDeck, getDecks, getContentLang, getProgress, saveDeck, saveProgress } from "@/lib/storage";
import { compactText, matchesQuery, normText } from "@/lib/search";
import type { CustomDeck, PackLang } from "@/lib/types";

type CardRow = CustomDeck["cards"][number];

/** Manage every user-created deck: view, edit, search, and delete its cards. */
export default function CardsPage() {
  const { t, num } = useI18n();
  const [decks, setDecks] = useState<CustomDeck[]>([]);
  const [cl, setCl] = useState<PackLang>("ko");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ deckId: string; index: number } | null>(null);
  const [form, setForm] = useState<CardRow | null>(null);
  /** "" = keep the card in its current deck; otherwise the id of the deck to move it into */
  const [moveTo, setMoveTo] = useState("");
  const [status, setStatus] = useState("");

  useEffect(() => {
    setDecks(getDecks());
    setCl(getContentLang());
  }, []);

  // decks of the selected language (+ their cards) filtered by the search query across all fields
  const scoped = useMemo(() => decks.filter((d) => (d.lang ?? "ko") === cl), [decks, cl]);
  const filtered = useMemo(() => {
    const q = normText(query);
    const qc = compactText(query);
    if (!q) return scoped.map((d) => ({ deck: d, cards: d.cards.map((c, i) => ({ card: c, index: i })) }));
    const out: { deck: CustomDeck; cards: { card: CardRow; index: number }[] }[] = [];
    for (const d of scoped) {
      const deckHit = matchesQuery(d.name, q, qc);
      const cards = d.cards
        .map((card, index) => ({ card, index }))
        .filter(({ card }) =>
          deckHit ||
          matchesQuery(card.korean, q, qc) ||
          matchesQuery(card.roman, q, qc) ||
          matchesQuery(card.english, q, qc) ||
          matchesQuery(card.persian, q, qc) ||
          matchesQuery(card.example_ko, q, qc) ||
          matchesQuery(card.example_roman, q, qc) ||
          matchesQuery(card.example_fa, q, qc)
        );
      if (cards.length) out.push({ deck: d, cards });
    }
    return out;
  }, [scoped, query]);

  function langChip(code?: string) {
    const l = allContentLangs().find((x) => x.code === (code ?? "ko"));
    return l ? `${l.flag} ${l.label}` : `🌐 ${(code ?? "").slice(0, 10)}`;
  }

  function startEdit(deckId: string, index: number, card: CardRow) {
    setEditing({ deckId, index });
    setForm({ ...card });
    setMoveTo("");
  }

  function cancelEdit() {
    setEditing(null);
    setForm(null);
  }

  function saveEdit() {
    if (!editing || !form?.korean?.trim()) return;
    const deck = decks.find((d) => d.id === editing.deckId);
    if (!deck) return;
    const card = { ...form, korean: form.korean.trim() };
    const target = moveTo && moveTo !== deck.id ? decks.find((d) => d.id === moveTo) : null;
    if (target) {
      // move the card to another deck and carry its progress over to the new key
      const oldKey = `u${deck.id}:${editing.index}`;
      const newKey = `u${target.id}:${target.cards.length}`;
      saveDeck({ ...deck, cards: deck.cards.filter((_, i) => i !== editing.index) });
      saveDeck({ ...target, cards: [...target.cards, card] });
      const p = getProgress();
      if (p[oldKey]) {
        p[newKey] = p[oldKey];
        delete p[oldKey];
        saveProgress(p);
      }
    } else {
      const cards = [...deck.cards];
      cards[editing.index] = card;
      saveDeck({ ...deck, cards });
    }
    setDecks(getDecks());
    cancelEdit();
    setStatus(t("cards.saved"));
  }

  function removeCard(deckId: string, index: number) {
    if (!window.confirm(t("cards.deleteCardQ"))) return;
    const deck = decks.find((d) => d.id === deckId);
    if (!deck) return;
    saveDeck({ ...deck, cards: deck.cards.filter((_, i) => i !== index) });
    // indexes after the removed card shift down — remap their progress keys too
    const p = getProgress();
    let remapped = false;
    for (let i = index + 1; i < deck.cards.length; i++) {
      const from = `u${deckId}:${i}`;
      const to = `u${deckId}:${i - 1}`;
      if (p[from]) {
        p[to] = p[from];
        delete p[from];
        remapped = true;
      }
    }
    if (remapped) saveProgress(p);
    setDecks(getDecks());
  }

  function removeDeck(deckId: string) {
    if (!window.confirm(t("cards.deleteDeckQ"))) return;
    deleteDeck(deckId);
    setDecks(getDecks());
  }

  function set(field: keyof CardRow, value: string) {
    setForm((f) => (f ? { ...f, [field]: value } : f));
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-extrabold text-slate-800">{t("cards.title")}</h1>
          <p className="mt-1 text-xs leading-5 text-slate-400">{t("cards.subtitle")}</p>
        </div>
        <LangSelect value={cl} onChange={setCl} />
      </header>

      {/* search across every deck and field */}
      {decks.length > 0 && (
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-sm text-slate-400">🔍</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("cards.search")}
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pe-10 ps-10 text-sm shadow-sm outline-none transition focus:border-indigo-400"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              className="absolute inset-y-0 end-3 my-auto h-6 w-6 rounded-full bg-slate-100 text-[11px] font-bold text-slate-500"
            >
              ✕
            </button>
          )}
        </div>
      )}

      {status && <p className="rounded-2xl bg-emerald-50 p-3 text-xs font-bold text-emerald-600">✓ {status}</p>}

      {decks.length === 0 ? (
        <section className="rounded-3xl border border-dashed border-slate-200 bg-white/60 p-6 text-center">
          <span className="text-3xl">🗂</span>
          <p className="mt-2 text-xs leading-5 text-slate-400">{t("cards.empty")}</p>
          <Link
            href="/ai"
            className="mt-3 inline-block rounded-full bg-gradient-to-l from-indigo-600 to-violet-600 px-4 py-2 text-xs font-extrabold text-white shadow transition active:scale-95"
          >
            {t("home.customCta")}
          </Link>
        </section>
      ) : filtered.length === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-center text-xs text-slate-400 shadow-sm">🔎 {t("cards.noResult")}</p>
      ) : (
        filtered.map(({ deck, cards }) => (
          <section key={deck.id} className="rounded-3xl bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="truncate text-sm font-extrabold text-slate-800">{deck.name}</h2>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  {langChip(deck.lang)} · {t("cards.cardsUnit", { n: num(query ? cards.length : deck.cards.length) })}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Link
                  href={`/review?deck=custom:${deck.id}`}
                  className="rounded-full bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-600"
                >
                  {t("ai.review")}
                </Link>
                <Link
                  href={`/quiz?deck=custom:${deck.id}`}
                  className="rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-600"
                >
                  {t("ai.quiz")}
                </Link>
                <button
                  onClick={() => removeDeck(deck.id)}
                  className="rounded-full bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-500"
                >
                  🗑
                </button>
              </div>
            </div>

            <ul className="mt-3 flex flex-col gap-2">
              {cards.map(({ card: c, index: i }) => {
                const isEditing = editing?.deckId === deck.id && editing.index === i;
                if (isEditing && form) {
                  return (
                    <li key={i} className="rounded-2xl bg-indigo-50/60 p-3 ring-1 ring-indigo-200">
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={form.korean ?? ""}
                          onChange={(e) => set("korean", e.target.value)}
                          placeholder={t("cards.wordPh")}
                          dir="ltr"
                          className="font-kr rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-bold outline-none focus:border-indigo-400"
                        />
                        <input
                          value={form.roman ?? ""}
                          onChange={(e) => set("roman", e.target.value)}
                          placeholder={t("cards.romanPh")}
                          dir="ltr"
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                        <input
                          value={form.persian ?? ""}
                          onChange={(e) => set("persian", e.target.value)}
                          placeholder={t("cards.meaningPh")}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                        <input
                          value={form.english ?? ""}
                          onChange={(e) => set("english", e.target.value)}
                          placeholder="English"
                          dir="ltr"
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                        <input
                          value={form.example_ko ?? ""}
                          onChange={(e) => set("example_ko", e.target.value)}
                          placeholder={t("cards.examplePh")}
                          dir="ltr"
                          className="font-kr rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                        <input
                          value={form.example_roman ?? ""}
                          onChange={(e) => set("example_roman", e.target.value)}
                          placeholder={t("cards.exampleRomanPh")}
                          dir="ltr"
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                        <input
                          value={form.example_fa ?? ""}
                          onChange={(e) => set("example_fa", e.target.value)}
                          placeholder={t("cards.exampleFaPh")}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                        <input
                          value={form.emoji ?? ""}
                          onChange={(e) => set("emoji", e.target.value)}
                          placeholder={t("cards.emojiPh")}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none focus:border-indigo-400"
                        />
                      </div>
                      {decks.filter((d) => (d.lang ?? "ko") === cl && d.id !== deck.id).length > 0 && (
                        <select
                          value={moveTo}
                          onChange={(e) => setMoveTo(e.target.value)}
                          className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold text-slate-600 outline-none focus:border-indigo-400"
                        >
                          <option value="">📦 {t("cards.movePh")}</option>
                          {decks
                            .filter((d) => (d.lang ?? "ko") === cl && d.id !== deck.id)
                            .map((d) => (
                              <option key={d.id} value={d.id}>
                                🗂 {d.name}
                              </option>
                            ))}
                        </select>
                      )}
                      <div className="mt-2 flex gap-2">
                        <button onClick={saveEdit} className="rounded-full bg-emerald-500 px-4 py-1.5 text-[11px] font-bold text-white transition active:scale-95">
                          ✓ {t("cards.save")}
                        </button>
                        <button onClick={cancelEdit} className="rounded-full bg-white px-4 py-1.5 text-[11px] font-bold text-slate-500 ring-1 ring-slate-200">
                          {t("cards.cancel")}
                        </button>
                      </div>
                    </li>
                  );
                }
                return (
                  <li key={i} className="flex items-center gap-2 rounded-2xl bg-slate-50 p-2.5">
                    {c.img ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.img} alt="" className="h-11 w-11 shrink-0 rounded-xl object-contain" />
                    ) : (
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-white text-xl">{c.emoji ?? "🌍"}</span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p dir="ltr" className="font-kr truncate text-sm font-bold text-slate-800">
                        {c.korean}
                      </p>
                      <p dir="auto" className="truncate text-[11px] text-slate-500">
                        {c.persian || c.english || "—"}
                      </p>
                    </div>
                    <button
                      onClick={() => startEdit(deck.id, i, c)}
                      className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-600 transition active:scale-95"
                    >
                      ✏️
                    </button>
                    <button
                      onClick={() => removeCard(deck.id, i)}
                      className="shrink-0 rounded-full bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-500 transition active:scale-95"
                    >
                      ✕
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      <p className="pb-2 text-center text-[11px] leading-5 text-slate-400">{t("ai.offlineNote")}</p>
    </div>
  );
}
