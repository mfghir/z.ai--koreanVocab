import { NextRequest, NextResponse } from "next/server";
import { getZAI, isBalanceError } from "@/lib/zai";

export const maxDuration = 300;

export async function POST(req: NextRequest) {
  const zai = await getZAI();
  if (!zai) {
    return NextResponse.json(
      { error: "سرویس هوش مصنوعی پیکربندی نشده است — متغیرهای ZAI_BASE_URL و ZAI_API_KEY را در تنظیمات هاست تنظیم کنید" },
      { status: 503 }
    );
  }

  let body: { korean?: string; english?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "درخواست نامعتبر است" }, { status: 400 });
  }

  const korean = (body.korean ?? "").trim();
  const english = (body.english ?? "").trim();
  if (!korean) {
    return NextResponse.json({ error: "کلمه ارسال نشده است" }, { status: 400 });
  }

  const prompt =
    `Cute simple watercolor storybook illustration of "${korean}"` +
    (english ? ` (meaning: ${english})` : "") +
    `. Soft pastel colors, gentle watercolor texture, one single centered object, clean white background, children's picture-book flashcard style, friendly and warm, no text, no letters, no watermark.`;

  try {
    const res = await zai.images.generations.create({ prompt, size: "1024x1024" });
    const b64 = res.data?.[0]?.base64;
    if (!b64) throw new Error("تصویری تولید نشد");
    return NextResponse.json({ image: b64 });
  } catch (e) {
    // Z.ai image gen is paid (≈$0.015/image) and can be overloaded — try the free
    // Pollinations endpoint next (no key needed; ~1 image / 45 s per network).
    try {
      const img = await pollinationsImage(prompt);
      if (img) return NextResponse.json({ image: img });
    } catch {
      /* fall through to the Z.ai error handling below */
    }
    const msg = e instanceof Error ? e.message : "خطای نامشخص در تولید تصویر";
    if (isBalanceError(msg)) {
      return NextResponse.json(
        {
          error:
            "تولید تصویر نیاز به شارژ حساب Z.ai دارد (هر تصویر ≈ ۰٫۰۱۵ دلار، خطای 1113). از z.ai/manage-apikey/billing مقدار کمی شارژ کنید، یا بدون تصویر ادامه دهید — ساخت کارت از متن و عکس با مدل‌های رایگان کار می‌کند.",
        },
        { status: 402 }
      );
    }
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}

/** Free Pollinations image generation (no key). Honors the "1 image / 45 s per
 *  network" free-tier limit by waiting once when the endpoint answers with a
 *  retry-after hint. Returns null when no image could be produced. */
async function pollinationsImage(prompt: string): Promise<string | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(
      `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true&seed=${Math.floor(Math.random() * 1_000_000)}`,
      { signal: AbortSignal.timeout(110_000) }
    );
    const ct = res.headers.get("content-type") ?? "";
    if (res.ok && ct.startsWith("image/")) {
      return Buffer.from(await res.arrayBuffer()).toString("base64");
    }
    if (attempt === 0) {
      // free limit reached — parse "Retry after Ns" and wait (bounded)
      const body = (await res.text()).slice(0, 500);
      const m = /retry after (\d+)/i.exec(body);
      const wait = Math.min(50, Math.max(3, m ? Number(m[1]) + 2 : 45));
      await new Promise((r) => setTimeout(r, wait * 1000));
    }
  }
  return null;
}
