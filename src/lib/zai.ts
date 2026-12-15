/* Server-side Z.ai client helper (API routes only).
 *
 * Configuration priority:
 *  1. Environment variables — `ZAI_BASE_URL` + `ZAI_API_KEY`.
 *     Required on hosts like Vercel, where the SDK's `.z-ai-config` file does not exist.
 *     Works with the Z.ai open platform (https://docs.z.ai → base url https://api.z.ai/api/paas/v4).
 *  2. `z-ai-web-dev-sdk` → `ZAI.create()` — reads `.z-ai-config` from cwd / home / /etc
 *     (works in the sandbox and local development out of the box).
 *
 * Model selection (default = the FREE flash tiers on the Z.ai platform):
 *   chat   → ZAI_CHAT_MODEL   || glm-4.7-flash   (fallback glm-4.5-flash)   — free
 *   vision → ZAI_VISION_MODEL || glm-4.6v-flash                              — free
 *   image  → ZAI_IMAGE_MODEL  || glm-image       (fallback cogview-4)        — paid per image
 * If the configured/default model does not exist on the platform, the next candidate
 * is tried automatically. Balance/quota errors (429 / code 1113) are NOT retried —
 * they are surfaced to the caller so a friendly message can be shown.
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

const CHAT_MODELS = [process.env.ZAI_CHAT_MODEL, "glm-4.7-flash", "glm-4.5-flash"].filter(Boolean) as string[];
const VISION_MODELS = [process.env.ZAI_VISION_MODEL, "glm-4.6v-flash", "glm-4.5v"].filter(Boolean) as string[];
const IMAGE_MODELS = [process.env.ZAI_IMAGE_MODEL, "glm-image", "cogview-4"].filter(Boolean) as string[];

/** Errors worth trying the next model for: wrong/unavailable model id.
 *  Balance (1113), rate limits and network errors must propagate immediately. */
const MODEL_RETRY_RE = /1211|model.*(does not exist|not exist|not found|invalid|unsupported|unavailable)|invalid model/i;

/** True when the API rejected the request because the account has no balance / resource package. */
export function isBalanceError(msg: string): boolean {
  return /1113|insufficient balance|no resource package|please recharge/i.test(msg);
}

async function runChain(models: string[], fn: (model: string) => Promise<AnyObj>): Promise<AnyObj> {
  let lastErr: unknown;
  for (const model of models) {
    try {
      return await fn(model);
    } catch (e) {
      lastErr = e;
      const msg = String((e as Error)?.message ?? e);
      if (!MODEL_RETRY_RE.test(msg)) throw e;
    }
  }
  throw lastErr;
}

/** Wrap any underlying client so model-less calls use the candidate chain above. */
function withFallbacks(client: MinimalZai): MinimalZai {
  return {
    chat: {
      completions: {
        create: (body) => runChain(CHAT_MODELS, (model) => client.chat.completions.create({ ...body, model })),
        createVision: (body) =>
          runChain(VISION_MODELS, (model) => client.chat.completions.createVision({ ...body, model })),
      },
    },
    images: {
      generations: {
        create: (body) => runChain(IMAGE_MODELS, (model) => client.images.generations.create({ ...body, model })),
      },
    },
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
 *  and `POST {base}/images/generations`. Image results are returned as base64
 *  whether the platform answers with a URL or inline b64. */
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

let cached: MinimalZai | null | undefined;

/** Resolve the best available Z.ai client, or null when the service is not configured. */
export async function getZAI(): Promise<MinimalZai | null> {
  if (cached !== undefined) return cached;
  const baseUrl = process.env.ZAI_BASE_URL;
  const apiKey = process.env.ZAI_API_KEY;
  if (baseUrl && apiKey) {
    cached = withFallbacks(envClient(baseUrl, apiKey));
    return cached;
  }
  try {
    cached = withFallbacks((await ZAI.create()) as unknown as MinimalZai);
  } catch {
    cached = null;
  }
  return cached;
}
