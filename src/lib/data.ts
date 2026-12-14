"use client";

import rawKo from "@/data/vocab.json";
import rawZh from "@/data/vocab_zh.json";
import rawEn from "@/data/vocab_en.json";
import { cardImage } from "@/data/images";
import { getDecks } from "./storage";
import type { Card, Deck, PackLang, VocabEntry } from "./types";

interface PackDef {
  lang: PackLang;
  rows: VocabEntry[];
  /** progress-key prefix: b42 (ko), z2001 (zh), e3001 (en) */
  keyPrefix: string;
  /** deck-id namespace: day:N (ko), zh:N, en:N */
  deckPrefix: string;
  /** bundled card illustrations exist only for the Korean pack */
  hasImages: boolean;
}

const PACKS: PackDef[] = [
  { lang: "ko", rows: rawKo as VocabEntry[], keyPrefix: "b", deckPrefix: "day", hasImages: true },
  { lang: "zh", rows: rawZh as VocabEntry[], keyPrefix: "z", deckPrefix: "zh", hasImages: false },
  { lang: "en", rows: rawEn as VocabEntry[], keyPrefix: "e", deckPrefix: "en", hasImages: false },
];

export const builtInCards: Card[] = PACKS.flatMap((p) =>
  p.rows.map((v) => ({
    key: `${p.keyPrefix}${v.id}`,
    lang: p.lang,
    korean: v.korean,
    roman: v.roman,
    english: v.english,
    persian: v.persian,
    example_ko: v.example_ko,
    example_fa: v.example_fa,
    emoji: v.emoji,
    img: p.hasImages ? cardImage(v.id) : undefined,
    deckId: `${p.deckPrefix}:${v.day}`,
    deckName: `روز ${toFaDigits(v.day)} — ${v.topic_fa}`,
    day: v.day,
    topicKo: v.topic_ko,
    topicFa: v.topic_fa,
  }))
);

function daySortKey(day: string): number {
  return parseInt(day.split("-")[0], 10);
}

const PACK_ORDER: Record<PackLang, number> = { ko: 0, zh: 1, en: 2 };

/** Built-in day decks in pack order (ko → zh → en), curriculum order within each. */
export const dayDecks: Deck[] = (() => {
  const map = new Map<string, { lang: PackLang; topicKo: string; topicFa: string; count: number; day: string }>();
  for (const p of PACKS) {
    for (const c of builtInCards) {
      if (c.lang !== p.lang || !c.day) continue;
      const id = `${p.deckPrefix}:${c.day}`;
      const cur = map.get(id);
      if (cur) cur.count++;
      else map.set(id, { lang: p.lang, topicKo: c.topicKo ?? "", topicFa: c.topicFa ?? "", count: 1, day: c.day });
    }
  }
  return [...map.entries()]
    .sort((a, b) => {
      const pa = PACK_ORDER[a[1].lang] - PACK_ORDER[b[1].lang];
      return pa !== 0 ? pa : daySortKey(a[1].day) - daySortKey(b[1].day);
    })
    .map(([id, v]) => ({
      id,
      name: `روز ${toFaDigits(v.day)}`,
      kind: "day" as const,
      lang: v.lang,
      day: v.day,
      topicKo: v.topicKo,
      topicFa: v.topicFa,
      count: v.count,
    }));
})();

export function customDecks(): Deck[] {
  return getDecks().map((d) => ({
    id: `custom:${d.id}`,
    name: d.name,
    kind: "custom" as const,
    count: d.cards.length,
  }));
}

export function allDecks(): Deck[] {
  return [...dayDecks, ...customDecks()];
}

export function deckById(id: string): Deck | undefined {
  return allDecks().find((d) => d.id === id);
}

/** TTS/content language of a deck id ("ko" for the Korean pack and custom/AI decks). */
export function deckLangOf(deckId: string): PackLang {
  if (deckId.startsWith("zh:")) return "zh";
  if (deckId.startsWith("en:")) return "en";
  return "ko";
}

export function cardsForDeck(deckId: string): Card[] {
  for (const p of PACKS) {
    const prefix = `${p.deckPrefix}:`;
    if (deckId.startsWith(prefix)) {
      const day = deckId.slice(prefix.length);
      return builtInCards.filter((c) => c.lang === p.lang && c.day === day);
    }
  }
  if (deckId.startsWith("custom:")) {
    const rawId = deckId.slice(7);
    const deck = getDecks().find((d) => d.id === rawId);
    if (!deck) return [];
    return deck.cards.map((c, i) => ({
      key: `u${deck.id}:${i}`,
      korean: c.korean,
      roman: c.roman,
      english: c.english,
      persian: c.persian,
      example_ko: c.example_ko,
      example_fa: c.example_fa,
      emoji: c.emoji,
      img: c.img,
      deckId: deckId,
      deckName: deck.name,
    }));
  }
  return [];
}

/** Persian digits helper */
export function toFaDigits(s: string | number): string {
  return String(s).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}
