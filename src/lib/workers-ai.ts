// Cloudflare Workers AI fallback for the photo-stylize server functions
// (stylizeWithGemini in ghibli.functions.ts, stylizeAnime in
// anime-ai.functions.ts).
//
// Primary path stays the Lovable AI Gateway (LOVABLE_API_KEY). When that
// key is absent — e.g. the self-hosted Cloudflare deploy — this helper
// runs image-to-image on Cloudflare Workers AI instead, via the `AI`
// binding declared in the project-root wrangler.json (nitro merges it
// into the generated .output/server/wrangler.json at build time).
// No user signup and no API key: the binding is part of the worker.
//
// Model: @cf/runwayml/stable-diffusion-v1-5-img2img. It takes the source
// photo as a byte array plus a text prompt and returns a PNG stream.

const IMG2IMG_MODEL = "@cf/runwayml/stable-diffusion-v1-5-img2img";

// The model input wants the image as a plain number[], which costs ~8
// bytes of JS heap per byte of image. Cap the fallback input so a huge
// raw phone photo (the Status flow sends files unscaled) fails with a
// clear message instead of OOM-crashing the worker. The AI Photo flow
// downscales to ~1024px client-side, so it stays far below this.
const MAX_FALLBACK_BYTES = 6 * 1024 * 1024;

type AiBinding = {
  run: (model: string, inputs: Record<string, unknown>) => Promise<unknown>;
};

async function getAiBinding(): Promise<AiBinding | undefined> {
  try {
    // Dynamic import on purpose: "cloudflare:workers" exists only inside
    // the Workers runtime. Anywhere else this throws (or resolves to
    // nitro's dev shim without an AI binding) and we report unavailable.
    const mod = (await import("cloudflare:workers")) as {
      env?: Record<string, unknown>;
    };
    const ai = mod.env?.AI as AiBinding | undefined;
    if (ai && typeof ai.run === "function") return ai;
  } catch {
    // Not running on Cloudflare Workers.
  }
  return undefined;
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

export type WorkersAiStylizeResult = { b64: string; mimeType: "image/png" };

/**
 * Stylize a photo with Workers AI img2img.
 * Returns null when the AI binding is not available in this runtime
 * (caller then surfaces its "not configured" error). Throws on real
 * failures (oversized input, model error, unexpected response) so the
 * user sees an honest error instead of a silent no-op.
 */
export async function stylizeWithWorkersAi(opts: {
  imageBase64: string;
  prompt: string;
  negativePrompt?: string;
  strength?: number;
}): Promise<WorkersAiStylizeResult | null> {
  const ai = await getAiBinding();
  if (!ai) return null;

  const bytes = base64ToBytes(opts.imageBase64);
  if (bytes.length > MAX_FALLBACK_BYTES) {
    throw new Error(
      "Photo bahut badi hai AI conversion ke liye. Thodi chhoti / compressed photo try karo.",
    );
  }

  const result = await ai.run(IMG2IMG_MODEL, {
    prompt: opts.prompt,
    ...(opts.negativePrompt ? { negative_prompt: opts.negativePrompt } : {}),
    // The binding's img2img input is typed as a plain byte array.
    image: Array.from(bytes),
    strength: opts.strength ?? 0.7,
    num_steps: 20,
  });

  // The img2img model returns the PNG as a stream; some runtimes hand
  // back a Response wrapping it. Anything else is a real failure.
  if (result instanceof ReadableStream) {
    const buf = await new Response(result).arrayBuffer();
    return { b64: bytesToBase64(new Uint8Array(buf)), mimeType: "image/png" };
  }
  if (result instanceof Response) {
    const buf = await result.arrayBuffer();
    return { b64: bytesToBase64(new Uint8Array(buf)), mimeType: "image/png" };
  }
  throw new Error("Workers AI ne image return nahi ki (unexpected response).");
}

// ---------------------------------------------------------------------------
// Text/chat models (Alafi assistant). Tested separately from img2img: the
// temporary preview account may allow text models even where the image
// model was denied. Tries a small list of chat models in order and returns
// the first successful reply; null when the binding/models are unavailable
// (callers then fall back to the on-device brain).
const TEXT_MODELS = [
  "@cf/meta/llama-3.1-8b-instruct",
  "@cf/meta/llama-3.2-3b-instruct",
  "@cf/meta/llama-2-7b-chat-int8",
  "@cf/mistral/mistral-7b-instruct-v0.1",
];

export async function runWorkersAiText(
  messages: { role: string; content: string }[],
): Promise<{ text: string; model: string } | null> {
  const ai = await getAiBinding();
  if (!ai) return null;
  for (const model of TEXT_MODELS) {
    try {
      const out = (await ai.run(model, {
        messages,
        max_tokens: 512,
        temperature: 0.6,
      })) as { response?: string } | string;
      const text = typeof out === "string" ? out : out?.response;
      if (text && text.trim()) return { text: text.trim(), model };
    } catch {
      // try the next model
    }
  }
  return null;
}

// ---------------------------------------------------------------------------
// TTS fallback (Alafi voice) — used ONLY when Microsoft Edge neural TTS is
// unreachable from the Worker. MeloTTS (@cf/myshell-ai/melotts) was
// RETIRED by Cloudflare on 2026-11-20 (error 5028); its named replacement
// is Deepgram Aura: @cf/deepgram/aura-2-en (speaker "luna"), then
// @cf/deepgram/aura-1 (speaker "asteria"). Aura is ENGLISH ONLY — it
// cannot speak Hindi, so for Hindi this fallback will produce English-
// accented output at best; callers must report honestly which engine
// actually spoke (the route's X-TTS-Engine header does).
const AURA_MODELS: { model: string; speaker: string }[] = [
  { model: "@cf/deepgram/aura-2-en", speaker: "luna" },
  { model: "@cf/deepgram/aura-1", speaker: "asteria" },
];

export async function runWorkersAiTts(
  text: string,
): Promise<{ bytes: Uint8Array; mimeType: string; model: string }> {
  const ai = await getAiBinding();
  if (!ai) throw new Error("AI binding unavailable in this runtime");
  let lastError = "";
  for (const { model, speaker } of AURA_MODELS) {
    try {
      const out = await ai.run(model, { text, speaker });
      if (out instanceof ReadableStream) {
        const buf = await new Response(out).arrayBuffer();
        if (buf.byteLength) {
          return { bytes: new Uint8Array(buf), mimeType: "audio/mpeg", model };
        }
      } else if (out instanceof Response) {
        const buf = await out.arrayBuffer();
        if (buf.byteLength) {
          return { bytes: new Uint8Array(buf), mimeType: "audio/mpeg", model };
        }
      } else if (out instanceof ArrayBuffer && out.byteLength) {
        return { bytes: new Uint8Array(out), mimeType: "audio/mpeg", model };
      } else if (out instanceof Uint8Array && out.length) {
        return { bytes: out, mimeType: "audio/mpeg", model };
      } else if (
        out &&
        typeof out === "object" &&
        typeof (out as { audio?: string }).audio === "string"
      ) {
        return {
          bytes: base64ToBytes((out as { audio: string }).audio),
          mimeType: "audio/mpeg",
          model,
        };
      }
      lastError = `${model}: unexpected/empty response`;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
    }
  }
  throw new Error(lastError || "Aura TTS failed");
}
