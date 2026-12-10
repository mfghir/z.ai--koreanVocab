"use client";

import raw from "@/data/vocab.json";
import { cardImage } from "@/data/images";
import { getDecks } from "./storage";
import type { Card, Deck, VocabEntry } from "./types";

const vocab = raw as VocabEntry[];

export const builtInCards: Card[] = vocab.map((v) => ({
  key: `b${v.id}`,
  korean: v.korean,
  roman: v.roman,
  english: v.english,
  persian: v.persian,
  example_ko: v.example_ko,
  example_fa: v.example_fa,
  emoji: v.emoji,
  img: cardImage(v.id),
  deckId: `day:${v.day}`,
  deckName: `روز ${toFaDigits(v.day)} — ${v.topic_fa}`,
  day: v.day,
  topicKo: v.topic_ko,
  topicFa: v.topic_fa,
}));

function daySortKey(day: string): number {
  return parseInt(day.split("-")[0], 10);
}

/** Built-in day decks in curriculum order. */
export const dayDecks: Deck[] = (() => {
  const map = new Map<string, { topicKo: string; topicFa: string; count: number }>();
  for (const c of builtInCards) {
    if (!c.day) continue;
    const cur = map.get(c.day);
    if (cur) cur.count++;
    else map.set(c.day, { topicKo: c.topicKo ?? "", topicFa: c.topicFa ?? "", count: 1 });
  }
  return [...map.entries()]
    .sort((a, b) => daySortKey(a[0]) - daySortKey(b[0]))
    .map(([day, v]) => ({
      id: `day:${day}`,
      name: `روز ${toFaDigits(day)}`,
      kind: "day" as const,
      day,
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

export function cardsForDeck(deckId: string): Card[] {
  if (deckId.startsWith("day:")) {
    const day = deckId.slice(4);
    return builtInCards.filter((c) => c.day === day);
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
