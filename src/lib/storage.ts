"use client";

import { DEFAULT_SETTINGS, type Card, type CustomDeck, type PackLang, type QuizRecord, type CardProgress, type Settings, type UserLang } from "./types";
import { scheduleCloudPush } from "./sync";

const K = {
  progress: "kv:progress:v1",
  quiz: "kv:quiz:v1",
  decks: "kv:decks:v1",
  activity: "kv:activity:v1",
  settings: "kv:settings:v1",
  contentLang: "kv:contentlang:v1",
  langs: "kv:langs:v1",
};

function loadJSON<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    scheduleCloudPush();
  } catch {
    /* quota exceeded — ignore */
  }
}

/* ---------------- progress ---------------- */

export function getProgress(): Record<string, CardProgress> {
  return loadJSON<Record<string, CardProgress>>(K.progress, {});
}

export function saveProgress(p: Record<string, CardProgress>) {
  saveJSON(K.progress, p);
}

export function markCard(key: string, known: boolean) {
  const p = getProgress();
  const cur = p[key] ?? { s: 0, c: 0, w: 0, k: 0 as 0 | 1, t: 0 };
  p[key] = {
    s: cur.s + 1,
    c: cur.c + (known ? 1 : 0),
    w: cur.w + (known ? 0 : 1),
    k: known ? 1 : 0,
    t: Date.now(),
  };
  saveProgress(p);
  bumpActivity();
}

export function resetAll() {
  for (const key of Object.values(K)) window.localStorage.removeItem(key);
  scheduleCloudPush(0);
}

/* ---------------- quiz history ---------------- */

export function getQuizHistory(): QuizRecord[] {
  return loadJSON<QuizRecord[]>(K.quiz, []);
}

export function addQuizRecord(r: QuizRecord) {
  const h = getQuizHistory();
  h.unshift(r);
  saveJSON(K.quiz, h.slice(0, 100));
  bumpActivity();
}

/* ---------------- custom decks ---------------- */

export function getDecks(): CustomDeck[] {
  return loadJSON<CustomDeck[]>(K.decks, []);
}

export function saveDeck(deck: CustomDeck) {
  const decks = getDecks();
  const i = decks.findIndex((d) => d.id === deck.id);
  if (i >= 0) decks[i] = deck;
  else decks.unshift(deck);
  saveJSON(K.decks, decks);
}

export function deleteDeck(id: string) {
  saveJSON(
    K.decks,
    getDecks().filter((d) => d.id !== id)
  );
}

/* ---------------- activity & streak ---------------- */

function getActivity(): Record<string, number> {
  return loadJSON<Record<string, number>>(K.activity, {});
}

function bumpActivity(n = 1) {
  const a = getActivity();
  const today = new Date().toISOString().slice(0, 10);
  a[today] = (a[today] ?? 0) + n;
  saveJSON(K.activity, a);
}

export function getStreak(): number {
  const a = getActivity();
  let streak = 0;
  const d = new Date();
  for (;;) {
    const key = d.toISOString().slice(0, 10);
    if ((a[key] ?? 0) > 0) {
      streak++;
      d.setDate(d.getDate() - 1);
    } else break;
  }
  return streak;
}

export function getActivityDays(): number {
  return Object.values(getActivity()).filter((n) => n > 0).length;
}

/* ---------------- settings ---------------- */

export function getSettings(): Settings {
  return { ...DEFAULT_SETTINGS, ...loadJSON<Partial<Settings>>(K.settings, {}) };
}

export function saveSettings(s: Settings) {
  saveJSON(K.settings, s);
}

/* ---------------- content language (built-in packs + user-added languages) ---------------- */

export function getCustomLangs(): UserLang[] {
  return loadJSON<UserLang[]>(K.langs, []);
}

function saveCustomLangs(list: UserLang[]) {
  saveJSON(K.langs, list);
}

function extractEmoji(s: string): string {
  const m = s.match(/\p{Extended_Pictographic}/u);
  return m ? m[0] : "🌐";
}

/** Add a user language; the label may contain an emoji which becomes the flag chip. */
export function addCustomLang(label: string): UserLang | null {
  const clean = label.trim();
  if (!clean) return null;
  const lang: UserLang = {
    code: `x${Date.now().toString(36)}${Math.floor(Math.random() * 36).toString(36)}`,
    label: clean,
    flag: extractEmoji(clean),
  };
  saveCustomLangs([...getCustomLangs(), lang]);
  return lang;
}

/** All selectable content languages: built-ins first, then user-added ones. */
export function allContentLangs(): { code: PackLang; label: string; flag: string }[] {
  const builtin = [
    { code: "ko", label: "کره‌ای", flag: "🇰🇷" },
    { code: "zh", label: "چینی", flag: "🇨🇳" },
    { code: "en", label: "انگلیسی", flag: "🇬🇧" },
  ];
  return [...builtin, ...getCustomLangs()];
}

export function getContentLang(): PackLang {
  if (typeof window === "undefined") return "ko";
  try {
    const raw = window.localStorage.getItem(K.contentLang);
    const known = raw === "ko" || raw === "zh" || raw === "en" || getCustomLangs().some((l) => l.code === raw);
    return known && raw ? raw : "ko";
  } catch {
    return "ko";
  }
}

export function saveContentLang(lang: PackLang) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(K.contentLang, lang);
  } catch {
    /* ignore */
  }
}
