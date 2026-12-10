"use client";

import type { Card } from "./types";

export type QuizType = "ko2fa" | "fa2ko" | "audio2ko";

export interface Question {
  type: QuizType;
  card: Card;
  options: Card[];
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Build a mixed quiz: Korean→Persian, Persian→Korean and audio→Korean.
 * `audio2ko` questions are only generated when a Korean TTS voice exists.
 */
export function buildQuiz(pool: Card[], count: number, audioEnabled: boolean): Question[] {
  const usable = pool.filter((c) => c.korean && (c.persian || c.english));
  if (usable.length < 4) return [];
  const types: QuizType[] = ["ko2fa", "fa2ko"];
  if (audioEnabled) types.push("audio2ko");

  const picked = shuffle(usable).slice(0, Math.min(count, usable.length));
  return picked.map((card, i) => {
    const type = types[i % types.length];
    const distractors = shuffle(usable.filter((c) => c.key !== card.key)).slice(0, 3);
    return { type, card, options: shuffle([card, ...distractors]) };
  });
}
