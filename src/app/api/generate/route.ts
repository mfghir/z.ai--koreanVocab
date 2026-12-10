import { NextRequest, NextResponse } from "next/server";
import ZAI from "z-ai-web-dev-sdk";

export const maxDuration = 300;

const SCHEMA = `[
  {
    "korean": "کلمه به خط هانگول",
    "roman": "romanization",
    "english": "English meaning",
    "persian": "معنی فارسی روان",
    "example_ko": "جمله‌ی نمونه کره‌ای با این کلمه",
    "example_fa": "ترجمه فارسی جمله",
    "emoji": "یک ایموجی مرتبط"
  }
]`;

const SYSTEM_PROMPT = `You are an expert Korean language teacher building flashcards for a Persian-speaking learner.
The user gives you either raw text (a word list, a topic, or a paragraph) or an image (a photo of textbook/flashcard pages).
Task: extract or compose the vocabulary items and return them as flashcards.

Rules:
- "korean" MUST be in Hangul. Keep particles/grammar exactly as in the source (e.g. "실력이 늘다").
- "roman" is the Revised Romanization of the word.
- "persian" must be natural, colloquial Persian (not word-by-word translation). Use ؛ to separate multiple senses.
- "example_ko" is a short natural Korean sentence (요-style polite) using the word.
- "example_fa" is its Persian translation (omit the final period before translating naturally).
- "emoji": exactly one relevant emoji character for the meaning.
- If the input is an image of flashcards, extract EVERY card visible (both sides if shown) and merge duplicates.
- If the input is a topic rather than a list, pick the 8-15 most useful intermediate-level words for that topic.
- Return ONLY a valid JSON array (no markdown fences, no commentary) shaped exactly like:
${SCHEMA}`;

interface GenCard {
  korean: string;
  roman?: string;
  english?: string;
  persian?: string;
  example_ko?: string;
  example_fa?: string;
  emoji?: string;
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

function sanitize(cards: GenCard[]): GenCard[] {
  return cards
    .filter((c) => c && typeof c.korean === "string" && c.korean.trim())
    .slice(0, 60)
    .map((c) => ({
      korean: c.korean.trim(),
      roman: typeof c.roman === "string" ? c.roman.trim() : undefined,
      english: typeof c.english === "string" ? c.english.trim() : undefined,
      persian: typeof c.persian === "string" ? c.persian.trim() : undefined,
      example_ko: typeof c.example_ko === "string" ? c.example_ko.trim() : undefined,
      example_fa: typeof c.example_fa === "string" ? c.example_fa.trim() : undefined,
      emoji: typeof c.emoji === "string" && c.emoji.trim() ? [...c.emoji.trim()][0] : undefined,
    }));
}

export async function POST(req: NextRequest) {
  let zai;
  try {
    zai = await ZAI.create();
  } catch {
    return NextResponse.json(
      { error: "سرویس هوش مصنوعی در دسترس نیست (پیکربندی SDK را بررسی کنید)" },
      { status: 503 }
    );
  }

  let body: { mode?: string; text?: string; image?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "درخواست نامعتبر است" }, { status: 400 });
  }

  const mode = body.mode === "image" ? "image" : "text";

  try {
    let raw: string | undefined;

    if (mode === "image") {
      const image = body.image ?? "";
      if (!image.startsWith("data:image/")) {
        return NextResponse.json({ error: "تصویر معتبر ارسال نشده است" }, { status: 400 });
      }
      const completion = await zai.chat.completions.createVision({
        model: "glm-4.5v",
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text:
                  SYSTEM_PROMPT +
                  "\n\nInput: an image (photo of flashcards, a textbook page, or a word list). " +
                  "Extract ALL vocabulary flashcards visible in the image — take the meanings and example sentences shown, and fill in any missing fields yourself. " +
                  "For EVERY extracted word you MUST fill roman, english, persian, example_ko, example_fa and emoji, even when they are not visible in the image.",
              },
              { type: "image_url", image_url: { url: image } },
            ],
          },
        ],
        thinking: { type: "disabled" },
      });
      raw = completion.choices[0]?.message?.content;
    } else {
      const text = (body.text ?? "").trim();
      if (!text) {
        return NextResponse.json({ error: "متن ورودی خالی است" }, { status: 400 });
      }
      const completion = await zai.chat.completions.create({
        messages: [
          { role: "assistant", content: SYSTEM_PROMPT },
          { role: "user", content: `Create flashcards from this input:\n\n${text.slice(0, 8000)}` },
        ],
        thinking: { type: "disabled" },
      });
      raw = completion.choices[0]?.message?.content;
    }

    if (!raw) throw new Error("پاسخی از مدل دریافت نشد");
    const cards = sanitize(extractJsonArray(raw));
    return NextResponse.json({ cards });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "خطای نامشخص در پردازش";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
