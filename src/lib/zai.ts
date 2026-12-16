/* Server-side AI client helper (API routes only).
 *
 * Providers (tried in order, first success wins):
 *  1. Z.ai open platform — `ZAI_BASE_URL` + `ZAI_API_KEY` env vars (required on hosts
 *     like Vercel where the SDK's `.z-ai-config` file does not exist), falling back to
 *     `z-ai-web-dev-sdk` → `ZAI.create()` (reads `.z-ai-config` from cwd / home / /etc).
 *     Default models are the FREE flash tiers; wrong/unavailable model ids fall through
 *     the candidate chain automatically:
 *       chat   → ZAI_CHAT_MODEL   || glm-4.7-flash (free) → glm-4.5-flash (free)
 *       vision → ZAI_VISION_MODEL || glm-4.6v-flash (free) → glm-4.5v (paid)
 *       image  → ZAI_IMAGE_MODEL  || glm-image (paid ≈ $0.015) → cogview-4
 *  2. Google Gemini (FREE tier — key from https://aistudio.google.com/apikey, set as
 *     `GEMINI_API_KEY`) — used for chat/vision when Z.ai fails (overload 1305, balance
 *     1113, rate limits). Model chain: GEMINI_TEXT_MODEL || gemini-2.5-flash →
 *     gemini-2.5-flash-lite → gemini-2.0-flash.
 *
 * Transient failures (HTTP 429/503, code 1305 "temporarily overloaded", rate limits)
 * are retried with backoff before moving on. Balance errors (1113) surface immediately.
 *
 * Both providers expose the same minimal surface used by the routes:
 *   chat.completions.create({ messages, thinking?, model? })
 *   chat.completions.createVision({ model?, messages, thinking? })
 *   images.generations.create({ prompt, size?, model? })   [Z.ai only; Gemini throws]
 * `getZAI()` returns null when no provider is configured.
 */

import ZAI from "z-ai-web-dev-sdk";

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyObj = Record<string, any>;

export interface MinimalZai {
  chat: {
    completions: {
      create(body: { messages: AnyObj[]; thinking?: AnyObj; model?: string }): Promise<AnyObj>;
      createVision(body: { model?: string; messages: AnyObj[]; thinking?: AnyObj }): Promise<AnyObj>;
    };
  };
  images: {
    generations: {
      create(body: { prompt: string; size?: string; model?: string }): Promise<AnyObj>;
    };
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const ZAI_CHAT_MODELS = [process.env.ZAI_CHAT_MODEL, "glm-4.7-flash", "glm-4.5-flash"].filter(Boolean) as string[];
const ZAI_VISION_MODELS = [process.env.ZAI_VISION_MODEL, "glm-4.6v-flash", "glm-4.5v"].filter(Boolean) as string[];
const ZAI_IMAGE_MODELS = [process.env.ZAI_IMAGE_MODEL, "glm-image", "cogview-4"].filter(Boolean) as string[];
const GEMINI_MODELS = [process.env.GEMINI_TEXT_MODEL, "gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"].filter(Boolean) as string[];

/** Wrong/unavailable model id → skip straight to the next candidate. */
const MODEL_RETRY_RE = /1211|model.*(does not exist|not exist|not found|invalid|unsupported|unavailable)|invalid model|not_found/i;
/** Transient overload / rate limit → retry the same call after a short wait. */
const RETRYABLE_RE = /status 429|status 503|1305|1302|overload|temporarily|rate.?limit|too many requests|resource.?exhausted|quota/i;

/** True when the API rejected the request because the account has no balance / resource package. */
export function isBalanceError(msg: string): boolean {
  return /1113|insufficient balance|no resource package|please recharge/i.test(msg);
}

/** True when every provider is (still) answering "temporarily overloaded". */
export function isOverloadError(msg: string): boolean {
  return /1305|temporarily overloaded|status 429|status 503|rate.?limit|too many requests/i.test(msg);
}

async function retryTransient(fn: () => Promise<AnyObj>, delays: number[] = [2500, 6000]): Promise<AnyObj> {
  let lastErr: unknown;
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      lastErr = e;
      const msg = String((e as Error)?.message ?? e);
      if (i >= delays.length || !RETRYABLE_RE.test(msg) || isBalanceError(msg)) throw e;
      await sleep(delays[i]);
    }
  }
}

/** Run one provider's model chain: retry transient errors, skip dead model ids. */
async function runChain(models: string[], fn: (model: string) => Promise<AnyObj>): Promise<AnyObj> {
  let lastErr: unknown;
  for (const model of models) {
    try {
      return await retryTransient(() => fn(model));
    } catch (e) {
      lastErr = e;
      const msg = String((e as Error)?.message ?? e);
      if (!MODEL_RETRY_RE.test(msg)) throw e;
    }
  }
  throw lastErr;
}

function headers(apiKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${apiKey}`,
    "X-Z-AI-From": "Z",
  };
}

async function postJson(url: string, apiKey: string, body: unknown): Promise<AnyObj> {
  const res = await fetch(url, {
    method: "POST",
    headers: headers(apiKey),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`API request failed with status ${res.status}: ${detail}`);
  }
  return (await res.json()) as AnyObj;
}

async function downloadImageAsBase64(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to download generated image: ${res.status}`);
  return Buffer.from(await res.arrayBuffer()).toString("base64");
}

/** Minimal REST client speaking the Z.ai open-platform protocol.
 *  Image results are returned as base64 whether the platform answers with a URL or inline b64. */
function envClient(baseUrl: string, apiKey: string): MinimalZai {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    chat: {
      completions: {
        create: (body) =>
          postJson(`${base}/chat/completions`, apiKey, {
            ...body,
            thinking: body.thinking ?? { type: "disabled" },
          }),
        createVision: (body) =>
          postJson(`${base}/chat/completions`, apiKey, {
            ...body,
            thinking: body.thinking ?? { type: "disabled" },
          }),
      },
    },
    images: {
      generations: {
        create: async (body) => {
          const result = await postJson(`${base}/images/generations`, apiKey, body);
          const rows: { url?: string; b64_json?: string; base64?: string }[] = result.data ?? [];
          const data = await Promise.all(
            rows.map(async (item) => {
              if (item?.url) return { base64: await downloadImageAsBase64(item.url), format: "png" };
              return { base64: item?.b64_json ?? item?.base64 ?? "", format: "png" };
            })
          );
          return { ...result, data };
        },
      },
    },
  };
}

/** Wrap a client so model-less calls run through its candidate chain. */
function withFallbacks(client: MinimalZai): MinimalZai {
  return {
    chat: {
      completions: {
        create: (body) => runChain(ZAI_CHAT_MODELS, (model) => client.chat.completions.create({ ...body, model })),
        createVision: (body) =>
          runChain(ZAI_VISION_MODELS, (model) => client.chat.completions.createVision({ ...body, model })),
      },
    },
    images: {
      generations: {
        create: (body) => runChain(ZAI_IMAGE_MODELS, (model) => client.images.generations.create({ ...body, model })),
      },
    },
  };
}

/* ---------------- Google Gemini provider (free tier) ---------------- */

interface GeminiPart {
  text?: string;
  inline_data?: { mime_type: string; data: string };
}

/** Map the Z.ai-style request to Gemini's generateContent shape. Non-user messages
 *  (our system prompt) become systemInstruction; data-URI images become inline_data. */
function geminiFromZaiBody(body: { messages: AnyObj[] }): {
  system?: string;
  contents: { role: "user" | "model"; parts: GeminiPart[] };
} {
  let system = "";
  let last: AnyObj | undefined;
  for (const m of body.messages) {
    if (m.role !== "user") {
      system = [system, typeof m.content === "string" ? m.content : ""].filter(Boolean).join("\n\n");
    } else {
      last = m;
    }
  }
  const parts: GeminiPart[] = [];
  const content = last?.content;
  if (typeof content === "string") {
    parts.push({ text: content });
  } else if (Array.isArray(content)) {
    for (const p of content) {
      if (p.type === "text" && p.text) parts.push({ text: p.text });
      if (p.type === "image_url" && p.image_url?.url) {
        const m = /^data:([^;]+);base64,([\s\S]*)$/.exec(p.image_url.url);
        if (m) parts.push({ inline_data: { mime_type: m[1], data: m[2] } });
      }
    }
  }
  if (!parts.some((p) => p.text)) parts.unshift({ text: "Create the flashcards." });
  return { system, contents: { role: "user", parts } };
}

async function geminiGenerate(apiKey: string, model: string, body: { messages: AnyObj[] }): Promise<AnyObj> {
  const { system, contents } = geminiFromZaiBody(body);
  const generationConfig: AnyObj = { temperature: 0.7, maxOutputTokens: 16384 };
  if (model.startsWith("gemini-2.5")) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  const payload: AnyObj = { contents: [contents], generationConfig };
  if (system) payload.systemInstruction = { parts: [{ text: system }] };
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    throw new Error(`Gemini request failed with status ${res.status}: ${detail}`);
  }
  const out = (await res.json()) as AnyObj;
  const parts: GeminiPart[] = out?.candidates?.[0]?.content?.parts ?? [];
  const text = parts.map((p) => p.text ?? "").join("").trim();
  if (!text) throw new Error("Gemini returned an empty response");
  return { choices: [{ message: { content: text } }] };
}

function geminiClient(apiKey: string): MinimalZai {
  return {
    chat: {
      completions: {
        create: (body) => runChain(GEMINI_MODELS, (model) => geminiGenerate(apiKey, model, body)),
        createVision: (body) => runChain(GEMINI_MODELS, (model) => geminiGenerate(apiKey, model, body)),
      },
    },
    images: {
      generations: {
        // Gemini free tier has no image generation — the illustrate route falls back to Pollinations instead.
        create: async () => {
          throw new Error("Gemini provider does not support image generation");
        },
      },
    },
  };
}

/** Try each provider in order; first success wins, last error surfaces.
 *  Balance errors only disqualify the current provider; hard errors (bad input,
 *  no provider) abort immediately; overload keeps falling through. */
function composite(clients: MinimalZai[]): MinimalZai {
  async function across(fn: (c: MinimalZai) => Promise<AnyObj>): Promise<AnyObj> {
    let lastErr: unknown;
    for (const c of clients) {
      try {
        return await fn(c);
      } catch (e) {
        lastErr = e;
        const msg = String((e as Error)?.message ?? e);
        if (!isBalanceError(msg) && !isOverloadError(msg) && !MODEL_RETRY_RE.test(msg)) throw e;
      }
    }
    throw lastErr;
  }
  return {
    chat: {
      completions: {
        create: (body) => across((c) => c.chat.completions.create(body)),
        createVision: (body) => across((c) => c.chat.completions.createVision(body)),
      },
    },
    images: {
      generations: {
        create: (body) => across((c) => c.images.generations.create(body)),
      },
    },
  };
}

let cached: MinimalZai | null | undefined;

/** Resolve the best available AI client chain, or null when no provider is configured. */
export async function getZAI(): Promise<MinimalZai | null> {
  if (cached !== undefined) return cached;
  const clients: MinimalZai[] = [];
  const baseUrl = process.env.ZAI_BASE_URL;
  const apiKey = process.env.ZAI_API_KEY;
  if (baseUrl && apiKey) {
    clients.push(withFallbacks(envClient(baseUrl, apiKey)));
  } else {
    try {
      clients.push(withFallbacks((await ZAI.create()) as unknown as MinimalZai));
    } catch {
      /* SDK config missing — Gemini may still be available */
    }
  }
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) clients.push(geminiClient(geminiKey));
  cached = clients.length ? composite(clients) : null;
  return cached;
}

/** Z.ai text-to-speech — returns the raw audio Response, or null when no Z.ai provider
 *  is configured (Gemini has no TTS). Used by /api/tts so words can be spoken even on
 *  phones that ship no speech-synthesis voice for the language (e.g. Chinese). */
export async function serverTts(input: string, voice = "tongtong", responseFormat = "wav"): Promise<Response | null> {
  const baseUrl = process.env.ZAI_BASE_URL;
  const apiKey = process.env.ZAI_API_KEY;
  try {
    if (baseUrl && apiKey) {
      return await fetch(`${baseUrl.replace(/\/+$/, "")}/audio/tts`, {
        method: "POST",
        headers: headers(apiKey),
        body: JSON.stringify({ input, voice, response_format: responseFormat }),
      });
    }
    if (!baseUrl && !apiKey) {
      const zai = (await ZAI.create()) as unknown as {
        audio?: { tts?: { create: (b: AnyObj) => Promise<Response> } };
      };
      const r = await zai?.audio?.tts?.create({ input, voice, response_format: responseFormat });
      if (r) return r;
    }
  } catch {
    return null;
  }
  return null;
}
