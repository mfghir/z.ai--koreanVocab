"use client";

import type { PackLang } from "./types";

const LANG_TAG: Record<PackLang, string> = { ko: "ko-KR", zh: "zh-CN", en: "en-US" };
const NAME_HINT: Record<PackLang, string> = { ko: "korean", zh: "chinese", en: "english" };

let voices: SpeechSynthesisVoice[] = [];
let supported =
  typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

function refresh() {
  if (!supported) return;
  voices = window.speechSynthesis.getVoices();
}

if (supported) {
  refresh();
  window.speechSynthesis.onvoiceschanged = refresh;
}

function norm(lang: string): string {
  return lang.toLowerCase().replace("_", "-");
}

function pickVoice(lang: PackLang): SpeechSynthesisVoice | null {
  if (!voices.length) refresh();
  const full = LANG_TAG[lang];
  const base = full.slice(0, 2);
  return (
    voices.find((v) => norm(v.lang ?? "").startsWith(full.toLowerCase())) ??
    voices.find((v) => norm(v.lang ?? "").startsWith(base)) ??
    voices.find((v) => v.name?.toLowerCase().includes(NAME_HINT[lang])) ??
    null
  );
}

/** Play TTS in the given pack language; returns false when unsupported. */
export function speak(text: string, rate = 1, lang: PackLang = "ko"): boolean {
  if (!supported || !text) return false;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LANG_TAG[lang];
    const v = pickVoice(lang);
    if (v) u.voice = v;
    u.rate = rate;
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}

/** Whether a TTS voice for this content language is available. */
export function hasVoice(lang: PackLang): boolean {
  if (!supported) return false;
  return pickVoice(lang) !== null;
}

export function hasKoreanVoice(): boolean {
  return hasVoice("ko");
}

export function ttsSupported(): boolean {
  return supported;
}
