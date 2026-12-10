"use client";

let voices: SpeechSynthesisVoice[] = [];
let koreanVoice: SpeechSynthesisVoice | null = null;
let supported =
  typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";

function refresh() {
  if (!supported) return;
  voices = window.speechSynthesis.getVoices();
  koreanVoice =
    voices.find((v) => v.lang?.toLowerCase().startsWith("ko")) ??
    voices.find((v) => v.name?.toLowerCase().includes("korean")) ??
    null;
}

if (supported) {
  refresh();
  window.speechSynthesis.onvoiceschanged = refresh;
}

/** Play Korean TTS; returns false when unsupported. */
export function speak(text: string, rate = 1): boolean {
  if (!supported) return false;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ko-KR";
    if (koreanVoice) u.voice = koreanVoice;
    u.rate = rate;
    window.speechSynthesis.speak(u);
    return true;
  } catch {
    return false;
  }
}

export function hasKoreanVoice(): boolean {
  if (!supported) return false;
  if (!koreanVoice) refresh();
  return koreanVoice !== null;
}

export function ttsSupported(): boolean {
  return supported;
}
