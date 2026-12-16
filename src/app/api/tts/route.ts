import { NextRequest, NextResponse } from "next/server";
import { serverTts } from "@/lib/zai";

export const maxDuration = 60;

/** Server-side TTS: POST { text, lang } → audio/wav. Powers the "listen" button on
 *  phones whose browsers have no speech-synthesis voice for the language (most phones
 *  ship no Chinese voice, so speechSynthesis stays silent there). */
export async function POST(req: NextRequest) {
  let body: { text?: string; lang?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "درخواست نامعتبر است" }, { status: 400 });
  }

  const text = (body.text ?? "").toString().trim().slice(0, 300);
  if (!text) {
    return NextResponse.json({ error: "متنی ارسال نشده است" }, { status: 400 });
  }

  try {
    const resp = await serverTts(text, "tongtong", "wav");
    if (!resp) {
      return NextResponse.json({ error: "سرویس صوتی پیکربندی نشده است" }, { status: 503 });
    }
    if (!resp.ok) {
      const detail = (await resp.text()).slice(0, 200);
      throw new Error(`TTS request failed with status ${resp.status}: ${detail}`);
    }

    const ct = resp.headers.get("content-type") ?? "";
    if (ct.startsWith("audio/")) {
      const buf = await resp.arrayBuffer();
      return new NextResponse(buf, {
        headers: { "content-type": ct, "cache-control": "public, max-age=86400" },
      });
    }

    // JSON-shaped answer (some deployments) — accept common base64 fields
    const data = (await resp.json()) as { audio?: string; data?: string; audio_content?: string };
    const b64 = data?.audio ?? data?.data ?? data?.audio_content;
    if (typeof b64 === "string" && b64) {
      const buf = Buffer.from(b64.replace(/^data:audio\/\w+;base64,/, ""), "base64");
      return new NextResponse(new Uint8Array(buf), {
        headers: { "content-type": "audio/wav", "cache-control": "public, max-age=86400" },
      });
    }
    throw new Error("پاسخ صوتی قابل پردازش نبود");
  } catch (e) {
    const msg = e instanceof Error ? e.message : "خطای نامشخص در تولید صدا";
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
