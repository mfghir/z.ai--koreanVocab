import { NextRequest, NextResponse } from "next/server";
import { getZAI, isBalanceError, isOverloadError } from "@/lib/zai";

export const maxDuration = 300;

/** Per-language prompt spec. The legacy field names (`korean`, `example_ko`) are kept for
 *  compatibility with the Card type — they simply hold the headword / example of the target
 *  language selected by the user. Unknown (user-added) languages fall back to a generic
 *  spec built from the language's display name. */
const LANG_SPECS: Record<string, { teacher: string; headword: string; roman: string; example: string; exampleRoman: string }> = {
  ko: {
    teacher: "an expert Korean language teacher building flashcards for a Persian-speaking learner",
    headword: '"korean" MUST be the word in Hangul. Keep particles/grammar exactly as in the source (e.g. "실력이 늘다").',
    roman: '"roman" is the Revised Romanization of the word.',
    example: '"example_ko" is a short natural Korean sentence (요-style polite) using the word.',
    exampleRoman: 'Omit "example_roman" (only Chinese flashcards use that field).',
  },
  zh: {
    teacher: "an expert Chinese language teacher building flashcards for a Persian-speaking learner",
    headword: '"korean" MUST be the word in Simplified Chinese characters (Hanzi), e.g. "复习". Include measure words/classifiers when the source has them.',
    roman: '"roman" is the Hanyu Pinyin of the word WITH tone marks (e.g. "fùxí").',
    example: '"example_ko" is a short natural Chinese sentence using the word.',
    exampleRoman:
      '"example_roman" is the Hanyu Pinyin of the whole example sentence WITH tone marks (e.g. "wǒ měitiān dōu fùxí Hànyǔ.") — it is required on every card.',
  },
  en: {
    teacher: "an expert English language teacher building flashcards for a Persian-speaking learner",
    headword: '"korean" MUST be the English word or phrase exactly as spelled in the source (e.g. "review").',
    roman: '"roman" is the IPA phonetic transcription in slashes (e.g. "/rɪˈvjuː/"); leave it empty only if you truly cannot transcribe it.',
    example: '"example_ko" is a short natural English sentence using the word.',
    exampleRoman: 'Omit "example_roman" (only Chinese flashcards use that field).',
  },
};

function specFor(lang: string, langName?: string): { teacher: string; headword: string; roman: string; example: string; exampleRoman: string } {
  const known = LANG_SPECS[lang];
  if (known) return known;
  // user-added language — derive a generic spec from its display name (strip flag emoji)
  const name =
    (langName ?? "")
      .replace(/\p{Extended_Pictographic}/gu, "")
      .replace(/[-–—:]/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "the target";
  return {
    teacher: `an expert ${name} language teacher building flashcards for a Persian-speaking learner`,
    headword: `"korean" MUST be the word in ${name}, exactly as spelled in the source (keep the native script).`,
    roman: '"roman" is a simple Latin transliteration of the word (leave it empty if the word is already in Latin script).',
    example: `"example_ko" is a short natural ${name} sentence using the word.`,
    exampleRoman: 'Omit "example_roman" unless the language is normally written in Chinese characters.',
  };
}

function systemPrompt(spec: { teacher: string; headword: string; roman: string; example: string; exampleRoman: string }): string {
  const s = spec;
  return `You are ${s.teacher}.
The user gives you either raw text (a word list, a topic, or a paragraph) or an image (a photo of textbook/flashcard pages).
Task: extract or compose the vocabulary items and return them as flashcards IN THE TARGET LANGUAGE of this prompt.

Rules:
- ${s.headword} This field holds the headword of the target language even though the field is named "korean" (legacy name).
- ${s.roman}
- "english" is a short English meaning of the word.
- "persian" must be natural, colloquial Persian (not word-by-word translation). Use ؛ to separate multiple senses.
- ${s.example} The field name "example_ko" is a legacy name — write the sentence in the TARGET LANGUAGE.
- ${s.exampleRoman}
- CRITICAL — scripts: "korean" and "example_ko" MUST be written in the TARGET language's own script. NEVER put Persian text there (Persian belongs ONLY in "persian" and "example_fa") and never an English sentence (English belongs only in "english").
- "example_fa" is the Persian translation of that sentence (omit the final period before translating naturally).
- "emoji": exactly one relevant emoji character for the meaning.
- If the input is an image of flashcards or a word list, extract EVERY entry visible (both sides if shown) and merge duplicates.
- If the input is a topic rather than a list, pick the 8-15 most useful intermediate-level words for that topic.
- Return ONLY a valid JSON array (no markdown fences, no commentary) shaped exactly like (the values below only demonstrate the SHAPE — always write "korean" and "example_ko" in the TARGET language's own script):
[
  {
    "korean": "<the word, in the target language's script>",
    "roman": "romanization / pinyin / IPA",
    "english": "English meaning",
    "persian": "معنی فارسی روان",
    "example_ko": "<a short sentence, in the target language's script>",
    "example_roman": "pinyin of the example sentence with tone marks (Chinese only — omit for other languages)",
    "example_fa": "ترجمه فارسی جمله",
    "emoji": "🌍"
  }
]`;
}

interface GenCard {
  korean: string;
  roman?: string;
  english?: string;
  persian?: string;
  example_ko?: string;
  example_fa?: string;
  /** pinyin of the example sentence — Chinese cards */
  example_roman?: string;
  emoji?: string;
  /** [x1, y1, x2, y2] normalized 0–1000 — picture region of this word in the uploaded sheet */
  bbox?: number[] | null;
}

function extractJsonArray(text: string): GenCard[] {
  let t = text.trim();
  // strip markdown fences if present
  t = t.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  const start = t.indexOf("[");
  const end = t.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) throw new Error("پاسخ مدل قابل پردازش نبود");
  const slice = t.slice(start, end + 1);
  try {
    return JSON.parse(slice) as GenCard[];
  } catch {
    // tolerate trailing commas
    const cleaned = slice.replace(/,\s*([\]}])/g, "$1");
    return JSON.parse(cleaned) as GenCard[];
  }
}

/** Validate + order a model-provided bbox; undefined when it can't be a real region. */
function cleanBbox(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw) || raw.length !== 4 || !raw.every((v) => typeof v === "number" && isFinite(v))) return undefined;
  const [x1, y1, x2, y2] = raw as number[];
  const left = Math.max(0, Math.min(1000, Math.min(x1, x2)));
  const top = Math.max(0, Math.min(1000, Math.min(y1, y2)));
  const right = Math.min(1000, Math.max(x1, x2));
  const bottom = Math.min(1000, Math.max(y1, y2));
  // too small / degenerate to be an illustration region
  if (right - left < 15 || bottom - top < 15) return undefined;
  return [Math.round(left), Math.round(top), Math.round(right), Math.round(bottom)];
}

function sanitize(cards: GenCard[]): GenCard[] {
  return cards
    .filter((c) => c && typeof c.korean === "string" && c.korean.trim())
    .slice(0, 60)
    .map((c) => fixScript(c))
    .map((c) => ({
      korean: c.korean.trim(),
      roman: typeof c.roman === "string" ? c.roman.trim() : undefined,
      english: typeof c.english === "string" ? c.english.trim() : undefined,
      persian: typeof c.persian === "string" ? c.persian.trim() : undefined,
      example_ko: typeof c.example_ko === "string" ? c.example_ko.trim() : undefined,
      example_fa: typeof c.example_fa === "string" ? c.example_fa.trim() : undefined,
      example_roman: typeof c.example_roman === "string" ? c.example_roman.trim() : undefined,
      emoji: typeof c.emoji === "string" && c.emoji.trim() ? [...c.emoji.trim()][0] : undefined,
      bbox: cleanBbox(c.bbox),
    }));
}

/** Guard: the model sometimes writes the example sentence in Persian. Persian text
 *  belongs in "example_fa" — move it there and leave "example_ko" empty instead of
 *  showing a Persian sentence as the target-language example. */
function fixScript(c: GenCard): GenCard {
  const hasPersian = (s?: string) => !!s && /[\u0600-\u06FF\u0750-\u077F\uFB50-\uFDFF\uFE70-\uFEFF]/.test(s);
  if (hasPersian(c.example_ko)) {
    const fa = (c.example_ko ?? "").trim();
    return {
      ...c,
      example_fa: c.example_fa && c.example_fa.trim() ? c.example_fa : fa,
      example_ko: undefined,
    };
  }
  return c;
}

export async function POST(req: NextRequest) {
  const zai = await getZAI();
  if (!zai) {
    return NextResponse.json(
      { error: "سرویس هوش مصنوعی پیکربندی نشده است — متغیرهای ZAI_BASE_URL و ZAI_API_KEY را در تنظیمات هاست تنظیم کنید" },
      { status: 503 }
    );
  }

  let body: { mode?: string; text?: string; image?: string; lang?: string; langName?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "درخواست نامعتبر است" }, { status: 400 });
  }

  const mode = body.mode === "image" ? "image" : "text";
  const lang = typeof body.lang === "string" && body.lang.trim() ? body.lang.trim() : "ko";
  const langLabel =
    (body.langName ?? "").replace(/\p{Extended_Pictographic}/gu, "").trim() || lang.toUpperCase();
  const prompt = systemPrompt(specFor(lang, body.langName));

  try {
    let raw: string | undefined;

    if (mode === "image") {
      const image = body.image ?? "";
      if (!image.startsWith("data:image/")) {
        return NextResponse.json({ error: "تصویر معتبر ارسال نشده است" }, { status: 400 });
      }
      const completion = await zai.chat.completions.createVision({
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text:
                  prompt +
                  "\n\nInput: an image (photo of flashcards, a textbook page, or a word list). " +
                  `Extract ALL vocabulary entries visible in the image — the words are expected to be in the target language (${langLabel}); ` +
                  "take the meanings and example sentences shown, and fill in any missing fields yourself. " +
                  "For EVERY extracted word you MUST fill roman, english, persian, example_ko, example_fa and emoji, even when they are not visible in the image. " +
                  `"example_ko" MUST be a natural sentence WRITTEN IN ${langLabel} using the word — never copy the Persian meaning into it; the Persian translation of the sentence goes to "example_fa". ` +
                  '"roman" must use the target language\'s standard romanization (Hanyu Pinyin WITH tone marks for Chinese, Revised Romanization for Korean, IPA for English); produce it yourself when it is not visible in the image. ' +
                  'For Chinese, "example_roman" must be the Hanyu Pinyin of the example sentence with tone marks — produce it yourself; for other languages omit "example_roman".\n' +
                  'ADDITIONAL TASK — pictures: for every card also return "bbox": [x1, y1, x2, y2], four integers from 0 to 1000, ' +
                  "the bounding box of the illustration/picture region that belongs to this word in the provided image " +
                  "(normalized to the image width and height, origin at the top-left). " +
                  'If the word has no picture in the image, set "bbox": null.',
              },
              { type: "image_url", image_url: { url: image } },
            ],
          },
        ],
        thinking: { type: "disabled" },
      });
      raw = completion.choices?.[0]?.message?.content;
    } else {
      const text = (body.text ?? "").trim();
      if (!text) {
        return NextResponse.json({ error: "متن ورودی خالی است" }, { status: 400 });
      }
      const completion = await zai.chat.completions.create({
        messages: [
          { role: "assistant", content: prompt },
          { role: "user", content: `Create flashcards from this input:\n\n${text.slice(0, 8000)}` },
        ],
        thinking: { type: "disabled" },
      });
      raw = completion.choices?.[0]?.message?.content;
    }

    if (!raw) throw new Error("پاسخی از مدل دریافت نشد");
    const cards = sanitize(extractJsonArray(raw));
    return NextResponse.json({ cards, lang });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "خطای نامشخص در پردازش";
    if (isBalanceError(msg)) {
      return NextResponse.json(
        {
          error:
            "موجودی حساب Z.ai شما تمام شده است (خطای 1113). ساخت فلش‌کارت از «متن» و «عکس» با مدل‌های رایگان باید کار کند؛ اگر این خطا را می‌بینید یعنی مدل پولی تنظیم شده یا اعتبار رایگان به پایان رسیده — از z.ai/manage-apikey/billing حساب را شارژ کنید یا کلید رایگان Google Gemini را در متغیر GEMINI_API_KEY تنظیم کنید تا خودکار به آن سوئیچ شود.",
        },
        { status: 402 }
      );
    }
    if (isOverloadError(msg)) {
      return NextResponse.json(
        {
          error:
            "سرویس هوش مصنوعی این لحظه شلوغ است (خطای 1305) — برنامه چند بار با تأخیر تلاش کرد و موفق نشد. چند لحظه بعد دوباره امتحان کنید؛ معمولاً دوباره کار می‌کند. برای پایداری بیشتر، کلید رایگان Google Gemini (از aistudio.google.com/apikey) را در متغیر محیطی GEMINI_API_KEY بگذارید تا در این حالت خودکار به آن سوئیچ شود.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
