/* Server-side Z.ai client helper (API routes only).
 *
 * Configuration priority:
 *  1. Environment variables — `ZAI_BASE_URL` + `ZAI_API_KEY`.
 *     Required on hosts like Vercel, where the SDK's `.z-ai-config` file does not exist.
 *     Works with the Z.ai open platform (https://docs.z.ai → base url https://api.z.ai/api/paas/v4).
 *  2. `z-ai-web-dev-sdk` → `ZAI.create()` — reads `.z-ai-config` from cwd / home / /etc
 *     (works in the sandbox and local development out of the box).
 *
 * Both paths expose the same minimal surface used by the routes:
 *   chat.completions.create({ messages, thinking?, model? })
 *   chat.completions.createVision({ model?, messages, thinking? })
 *   images.generations.create({ prompt, size?, model? })
 * `getZAI()` returns null when neither configuration source is available.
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

/** Minimal REST client speaking the Z.ai open-platform protocol:
 *  `POST {base}/chat/completions` (text + vision via multimodal content parts)
 *  and `POST {base}/images/generations`. */
function envClient(baseUrl: string, apiKey: string): MinimalZai {
  const base = baseUrl.replace(/\/+$/, "");
  return {
    chat: {
      completions: {
        create: (body) =>
          postJson(`${base}/chat/completions`, apiKey, {
            ...body,
            model: body.model ?? process.env.ZAI_CHAT_MODEL ?? "glm-4.6",
            thinking: body.thinking ?? { type: "disabled" },
          }),
        createVision: (body) =>
          postJson(`${base}/chat/completions`, apiKey, {
            ...body,
            model: body.model ?? process.env.ZAI_VISION_MODEL ?? "glm-4.5v",
            thinking: body.thinking ?? { type: "disabled" },
          }),
      },
    },
    images: {
      generations: {
        create: async (body) => {
          const result = await postJson(`${base}/images/generations`, apiKey, {
            model: process.env.ZAI_IMAGE_MODEL ?? "cogview-3-flash",
            ...body,
          });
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

let cached: MinimalZai | null | undefined;

/** Resolve the best available Z.ai client, or null when the service is not configured. */
export async function getZAI(): Promise<MinimalZai | null> {
  if (cached !== undefined) return cached;
  const baseUrl = process.env.ZAI_BASE_URL;
  const apiKey = process.env.ZAI_API_KEY;
  if (baseUrl && apiKey) {
    cached = envClient(baseUrl, apiKey);
    return cached;
  }
  try {
    cached = (await ZAI.create()) as unknown as MinimalZai;
  } catch {
    cached = null;
  }
  return cached;
}
