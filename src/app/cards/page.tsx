"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import LangSelect from "@/components/LangSelect";
import { useI18n } from "@/components/I18nProvider";
import { builtInCards, dayDecks } from "@/lib/data";
import { allContentLangs, deleteDeck, getDecks, getContentLang, getProgress, saveDeck, saveProgress } from "@/lib/storage";
import { compactText, matchesQuery, normText } from "@/lib/search";
import type { Card, CustomDeck, PackLang } from "@/lib/types";

type CardRow = CustomDeck["cards"][number];

/** Browse & manage the cards of the chosen language in three views:
 *  "deck" = the user's own decks (edit / move / rename / delete), "day" = the
 *  built-in day-by-day curriculum, "all" = every card in one flat list. */
export default function CardsPage() {
  const { t, num } = useI18n();
  const [mode, setMode] = useState<"deck" | "day" | "all">("deck");
  const [decks, setDecks] = useState<CustomDeck[]>([]);
  const [cl, setCl] = useState<PackLang>("ko");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<{ deckId: string; index: number } | null>(null);
  const [form, setForm] = useState<CardRow | null>(null);
  /** "" = keep the card in its current deck; otherwise the id of the deck to move it into */
  const [moveTo, setMoveTo] = useState("");
  /** deck being renamed inline (null = none) */
  const [renaming, setRenaming] = useState<{ deckId: string; value: string } | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    setDecks(getDecks());
    setCl(getContentLang());
  }, []);

  // user decks of the selected language (+ their cards) filtered by the search query across all fields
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
        .filter(({ card }) => deckHit || cardHit(card, q, qc));
      if (cards.length) out.push({ deck: d, cards });
    }
    return out;
  }, [scoped, query]);

  // built-in day-by-day decks of the selected language
  const dayScoped = useMemo(() => dayDecks.filter((d) => d.lang === cl), [cl]);
  const dayFiltered = useMemo(() => {
    const q = normText(query);
    const qc = compactText(query);
    const out = dayScoped.map((d) => {
      const all = builtInCards.filter((c) => c.lang === d.lang && c.day === d.day);
      const cards = q
        ? all.filter((c) => matchesQuery(d.name, q, qc) || matchesQuery(`${d.topicKo ?? ""} ${d.topicFa ?? ""}`, q, qc) || cardHit(c, q, qc))
        : all;
      return { deck: d, cards };
    });
    return q ? out.filter((x) => x.cards.length > 0) : out;
  }, [dayScoped, query]);

  // every card of the language in one flat list (built-in first, then the user's decks)
  const allCards = useMemo(() => {
    const items: { card: Card; deckName: string; custom?: { deck: CustomDeck; index: number } }[] = [];
    for (const c of builtInCards) {
      if ((c.lang ?? "ko") === cl) items.push({ card: c, deckName: c.deckName });
    }
    for (const d of scoped) {
      for (let i = 0; i < d.cards.length; i++) {
        items.push({
          card: { ...d.cards[i], key: `u${d.id}:${i}`, deckId: `custom:${d.id}`, deckName: d.name },
          deckName: d.name,
          custom: { deck: d, index: i },
        });
      }
    }
    return items;
  }, [scoped, cl]);
  const allFiltered = useMemo(() => {
    const q = normText(query);
    const qc = compactText(query);
    if (!q) return allCards;
    return allCards.filter((it) => matchesQuery(it.deckName, q, qc) || cardHit(it.card, q, qc));
  }, [allCards, query]);

  /** search across every card field */
  function cardHit(c: Card | CardRow, q: string, qc: string): boolean {
    return (
      matchesQuery(c.korean, q, qc) ||
      matchesQuery(c.roman ?? "", q, qc) ||
      matchesQuery(c.english ?? "", q, qc) ||
      matchesQuery(c.persian ?? "", q, qc) ||
      matchesQuery(c.example_ko ?? "", q, qc) ||
      matchesQuery(c.example_roman ?? "", q, qc) ||
      matchesQuery(c.example_fa ?? "", q, qc)
    );
  }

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

  function saveRename() {
    if (!renaming) return;
    const deck = decks.find((d) => d.id === renaming.deckId);
    const name = renaming.value.trim();
    setRenaming(null);
    if (!deck || !name || name === deck.name) return;
    saveDeck({ ...deck, name });
    setDecks(getDecks());
    setStatus(t("cards.saved"));
  }

  function set(field: keyof CardRow, value: string) {
    setForm((f) => (f ? { ...f, [field]: value } : f));
  }

  /** one card row: the edit form when this card is being edited, otherwise the read row.
   *  custom = source deck + index for user cards (built-in curriculum cards are read-only). */
  function renderRow(key: string, c: Card | CardRow, opts?: { caption?: string; custom?: { deck: CustomDeck; index: number } }) {
    const custom = opts?.custom;
    const isEditing = custom && editing?.deckId === custom.deck.id && editing.index === custom.index;
    if (isEditing && form && custom) {
      const deck = custom.deck;
      return (
        <li key={key} className="rounded-2xl bg-indigo-50/60 p-3 ring-1 ring-indigo-200">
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
      <li key={key} className="flex items-center gap-2 rounded-2xl bg-slate-50 p-2.5">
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
          {opts?.caption && <p className="mt-0.5 truncate text-[10px] font-bold text-slate-400">🗂 {opts.caption}</p>}
        </div>
        {custom && (
          <>
            <button
              onClick={() => startEdit(custom.deck.id, custom.index, c as CardRow)}
              className="shrink-0 rounded-full bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-600 transition active:scale-95"
            >
              ✏️
            </button>
            <button
              onClick={() => removeCard(custom.deck.id, custom.index)}
              className="shrink-0 rounded-full bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-500 transition active:scale-95"
            >
              ✕
            </button>
          </>
        )}
      </li>
    );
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

      {/* three view modes in one place */}
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-100">
        {([
          ["deck", "🗂"],
          ["day", "📅"],
          ["all", "🌐"],
        ] as const).map(([m, icon]) => (
          <button
            key={m}
            onClick={() => setMode(m)}
            className={`rounded-xl py-2 text-xs font-extrabold transition ${
              mode === m ? "bg-indigo-600 text-white shadow" : "text-slate-500"
            }`}
          >
            {icon} {m === "deck" ? t("cards.modeDeck") : m === "day" ? t("cards.modeDay") : t("cards.modeAll")}
          </button>
        ))}
      </div>

      {/* search across every view and field */}
      {(decks.length > 0 || dayScoped.length > 0) && (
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

      {mode === "deck" &&
        (decks.length === 0 ? (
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
                  {renaming?.deckId === deck.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        value={renaming.value}
                        onChange={(e) => setRenaming({ deckId: deck.id, value: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") saveRename();
                          if (e.key === "Escape") setRenaming(null);
                        }}
                        autoFocus
                        dir="auto"
                        className="w-44 rounded-lg border border-indigo-300 bg-white px-2 py-1 text-sm font-bold text-slate-800 outline-none focus:border-indigo-500"
                      />
                      <button onClick={saveRename} className="shrink-0 rounded-full bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-white">
                        ✓
                      </button>
                      <button onClick={() => setRenaming(null)} className="shrink-0 rounded-full bg-white px-2.5 py-1 text-[11px] font-bold text-slate-500 ring-1 ring-slate-200">
                        ✕
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <h2 className="truncate text-sm font-extrabold text-slate-800">{deck.name}</h2>
                      <button
                        onClick={() => setRenaming({ deckId: deck.id, value: deck.name })}
                        title={t("cards.rename")}
                        className="shrink-0 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 transition active:scale-95"
                      >
                        ✏️
                      </button>
                    </div>
                  )}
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
                {cards.map(({ card: c, index: i }) => renderRow(`${deck.id}:${i}`, c))}
              </ul>
            </section>
          ))
        ))}

      {mode === "day" &&
        (dayScoped.length === 0 ? (
          <section className="rounded-3xl border border-dashed border-slate-200 bg-white/60 p-6 text-center">
            <span className="text-3xl">📅</span>
            <p className="mt-2 text-xs leading-5 text-slate-400">{t("cards.daysEmpty")}</p>
            <Link
              href="/ai"
              className="mt-3 inline-block rounded-full bg-gradient-to-l from-indigo-600 to-violet-600 px-4 py-2 text-xs font-extrabold text-white shadow transition active:scale-95"
            >
              {t("home.customCta")}
            </Link>
          </section>
        ) : dayFiltered.length === 0 ? (
          <p className="rounded-2xl bg-white p-6 text-center text-xs text-slate-400 shadow-sm">🔎 {t("cards.noResult")}</p>
        ) : (
          dayFiltered.map(({ deck, cards }) => (
            <section key={deck.id} className="rounded-3xl bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="truncate text-sm font-extrabold text-slate-800">{deck.name}</h2>
                  <p className="mt-0.5 truncate text-[11px] text-slate-400">
                    {deck.topicFa && <span>{deck.topicFa} · </span>}
                    {t("cards.cardsUnit", { n: num(cards.length) })}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Link
                    href={`/review?deck=${deck.id}`}
                    className="rounded-full bg-indigo-50 px-3 py-1.5 text-[11px] font-bold text-indigo-600"
                  >
                    {t("ai.review")}
                  </Link>
                  <Link
                    href={`/quiz?deck=${deck.id}`}
                    className="rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-600"
                  >
                    {t("ai.quiz")}
                  </Link>
                </div>
              </div>
              <ul className="mt-3 flex flex-col gap-2">
                {cards.map((c) => renderRow(c.key, c))}
              </ul>
            </section>
          ))
        ))}

      {mode === "all" &&
        (allCards.length === 0 ? (
          <section className="rounded-3xl border border-dashed border-slate-200 bg-white/60 p-6 text-center">
            <span className="text-3xl">🌐</span>
            <p className="mt-2 text-xs leading-5 text-slate-400">{t("cards.empty")}</p>
            <Link
              href="/ai"
              className="mt-3 inline-block rounded-full bg-gradient-to-l from-indigo-600 to-violet-600 px-4 py-2 text-xs font-extrabold text-white shadow transition active:scale-95"
            >
              {t("home.customCta")}
            </Link>
          </section>
        ) : allFiltered.length === 0 ? (
          <p className="rounded-2xl bg-white p-6 text-center text-xs text-slate-400 shadow-sm">🔎 {t("cards.noResult")}</p>
        ) : (
          <section className="rounded-3xl bg-white p-4 shadow-sm">
            <p className="text-[11px] font-bold text-slate-400">{t("cards.cardsUnit", { n: num(allFiltered.length) })}</p>
            <ul className="mt-3 flex flex-col gap-2">
              {allFiltered.map((it) => renderRow(it.card.key, it.card, { caption: it.deckName, custom: it.custom }))}
            </ul>
          </section>
        ))}

      <p className="pb-2 text-center text-[11px] leading-5 text-slate-400">{t("ai.offlineNote")}</p>
    </div>
  );
}
