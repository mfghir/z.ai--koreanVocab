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
    `Flat cute minimal vector illustration for the Korean vocabulary word "${korean}"` +
    (english ? ` (meaning: ${english})` : "") +
    `. Soft pastel colors, single centered subject, clean light background, no text, no letters, no watermark. Style: friendly educational flashcard art.`;

  try {
    const res = await zai.images.generations.create({ prompt, size: "1024x1024" });
    const b64 = res.data?.[0]?.base64;
    if (!b64) throw new Error("تصویری تولید نشد");
    return NextResponse.json({ image: b64 });
  } catch (e) {
    // Z.ai image gen is paid (≈$0.015/image) and can be overloaded — try the free
    // Pollinations endpoint next (no key needed; ~1 image / 45 s per network).
    try {
      const seed = Math.floor(Math.random() * 1_000_000);
      const pRes = await fetch(
        `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=1024&height=1024&nologo=true&seed=${seed}`,
        { signal: AbortSignal.timeout(110_000) }
      );
      const ct = pRes.headers.get("content-type") ?? "";
      if (pRes.ok && ct.startsWith("image/")) {
        const b64 = Buffer.from(await pRes.arrayBuffer()).toString("base64");
        return NextResponse.json({ image: b64 });
      }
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
