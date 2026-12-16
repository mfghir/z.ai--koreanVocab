"use client";

import type { PackLang } from "./types";

const LANG_TAG: Record<string, string> = { ko: "ko-KR", zh: "zh-CN", en: "en-US" };
const NAME_HINT: Record<string, string> = { ko: "korean", zh: "chinese", en: "english" };

/** Languages routed to SERVER TTS first: most phones ship no Chinese speech voice,
 *  so on-device speechSynthesis stays silent there — /api/tts synthesizes the word
 *  on the server and we play it back through a plain <audio> element instead. */
const SERVER_FIRST = new Set(["zh"]);

/* ---------------- local speechSynthesis (desktop / offline) ---------------- */

let voices: SpeechSynthesisVoice[] = [];
/** Keep a reference to the active utterance — Chrome on Android drops unreferenced
 *  utterances before they finish, which sounds like "no audio at all". */
let currentUtterance: SpeechSynthesisUtterance | null = null;
const supported =
  typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

function refresh() {
  if (!supported) return;
  voices = window.speechSynthesis.getVoices();
}

if (supported) {
  refresh();
  window.speechSynthesis.onvoiceschanged = refresh;
}

function normTag(lang: string): string {
  return lang.toLowerCase().replace("_", "-");
}

function pickVoice(lang: string): SpeechSynthesisVoice | null {
  if (!voices.length) refresh();
  const full = LANG_TAG[lang];
  if (!full) return null; // custom language — no voice hint, the browser default is used
  const base = full.slice(0, 2);
  return (
    voices.find((v) => normTag(v.lang ?? "").startsWith(full.toLowerCase())) ??
    voices.find((v) => normTag(v.lang ?? "").startsWith(base)) ??
    voices.find((v) => v.name?.toLowerCase().includes(NAME_HINT[lang])) ??
    null
  );
}

function speakLocal(text: string, rate: number, lang: PackLang): boolean {
  if (!supported || !text) return false;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const tag = LANG_TAG[lang];
    if (tag) u.lang = tag;
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.rate = rate;
    currentUtterance = u;
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}

/* ---------------- server TTS via /api/tts ---------------- */

/** 44-byte silent WAV — playing it once inside a user gesture "unlocks" the shared
 *  audio element on iOS so later programmatic plays are allowed. */
const SILENT_WAV =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

let audioEl: HTMLAudioElement | null = null;

function el(): HTMLAudioElement {
  if (!audioEl) audioEl = new Audio();
  return audioEl;
}

if (typeof window !== "undefined") {
  // unlock media playback on the first tap (iOS requirement)
  window.addEventListener(
    "pointerdown",
    () => {
      try {
        const a = el();
        a.src = SILENT_WAV;
        a.play().catch(() => {});
      } catch {
        /* ignore */
      }
    },
    { once: true, capture: true }
  );
}

/** "lang|text" → object URL cache, so replays and back-and-forth flips are instant. */
const audioCache = new Map<string, string>();

async function playServer(text: string, rate: number, lang: PackLang): Promise<boolean> {
  const key = `${lang}|${text}`;
  try {
    let url = audioCache.get(key);
    if (!url) {
      const res = await fetch("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, lang }),
      });
      if (!res.ok) return false;
      const blob = await res.blob();
      if (!blob.type.startsWith("audio/")) return false;
      url = URL.createObjectURL(blob);
      if (audioCache.size > 80) {
        const first = audioCache.keys().next().value;
        if (first) {
          URL.revokeObjectURL(audioCache.get(first) ?? "");
          audioCache.delete(first);
        }
      }
      audioCache.set(key, url);
    }
    const a = el();
    a.pause();
    a.src = url;
    a.playbackRate = rate;
    await a.play();
    return true;
  } catch {
    return false;
  }
}

/* ---------------- public API ---------------- */

/** Play TTS in the given content language. Server-first for languages phones can't
 *  speak (Chinese), local speechSynthesis otherwise with a server fallback.
 *  Returns false only when nothing at all could be attempted. */
export function speak(text: string, rate = 1, lang: PackLang = "ko"): boolean {
  if (!text) return false;
  const code = String(lang);
  if (SERVER_FIRST.has(code)) {
    void playServer(text, rate, code).then((ok) => {
      if (!ok) speakLocal(text, rate, code);
    });
    return true;
  }
  const ok = speakLocal(text, rate, code);
  if (!ok) void playServer(text, rate, code); // e.g. English without a local voice
  return true;
}

/** Whether a TTS voice for this content language is available (server counts as one). */
export function hasVoice(lang: PackLang): boolean {
  const code = String(lang);
  if (SERVER_FIRST.has(code)) return true; // server voice always available
  if (!supported) return false;
  return pickVoice(lang) !== null;
}

export function hasKoreanVoice(): boolean {
  return hasVoice("ko");
}

export function ttsSupported(): boolean {
  return supported;
}
