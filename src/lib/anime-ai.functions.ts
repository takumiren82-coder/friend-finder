import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { stylizeWithWorkersAi } from "./workers-ai";
import { serverFnRateLimitOk } from "./ratelimit";

// Server function: transforms a photo into a Studio-Ghibli / anime style
// using the Lovable AI Gateway (Gemini 3.1 Flash Image – "Nano Banana 2").
// This gives ~WhatsApp-quality results because it's a real image model, not
// a hand-rolled canvas filter.
//
// The client sends a base64 JPEG/PNG (no data URL prefix). We return a
// base64 PNG of the stylized image.

const StylePrompts: Record<string, string> = {
  anime:
    "Redraw this exact photo in a beautiful hand-painted Studio Ghibli / Makoto Shinkai anime style. Preserve the subject, composition, pose and background layout precisely. Use soft cel-shading, clean confident line art, warm cinematic lighting, painterly watercolor textures and rich saturated colors. Do not add text, watermarks or extra characters. Output a single high-quality illustration only.",
  warm:
    "Redraw this photo as a warm, sun-drenched anime illustration with golden-hour lighting and gentle painterly brush strokes. Preserve subject, composition and layout exactly. No text or watermark.",
  moody:
    "Redraw this photo as a moody cinematic anime illustration with cool teal shadows, dramatic rim lighting and painterly detail. Preserve subject, composition and layout exactly. No text or watermark.",
  bw:
    "Redraw this photo as a black-and-white manga-style ink illustration with clean line art, screentones and dramatic contrast. Preserve subject, composition and layout exactly. No text or watermark.",
};

// Stable Diffusion (Workers AI img2img fallback) keyword-style versions
// of the prompts above — same intent: preserve subject, pose, layout.
const WorkersAiStylePrompts: Record<string, { prompt: string; strength: number }> = {
  anime: {
    prompt:
      "beautiful hand-painted anime illustration of the same person from the photo, same face, same pose, same composition and background layout, soft cel shading, clean confident line art, warm cinematic lighting, painterly textures, rich saturated colors",
    strength: 0.7,
  },
  warm: {
    prompt:
      "warm sun-drenched anime illustration of the same person from the photo, same face, same pose, same composition, golden hour lighting, gentle painterly brush strokes",
    strength: 0.65,
  },
  moody: {
    prompt:
      "moody cinematic anime illustration of the same person from the photo, same face, same pose, same composition, cool teal shadows, dramatic rim lighting, painterly detail",
    strength: 0.7,
  },
  bw: {
    prompt:
      "black and white manga style ink illustration of the same person from the photo, same face, same pose, same composition, clean line art, screentones, dramatic contrast, monochrome",
    strength: 0.75,
  },
};
const WORKERS_AI_NEGATIVE =
  "photograph, photorealistic, 3d render, text, watermark, logo, extra people, extra fingers, deformed hands, distorted face, blurry, low quality";

// Unlike the AI Photo flow, this caller (Status creation) sends the raw
// picked file without downscaling, so the cap is looser — ~15 MB of image
// data once base64-decoded. It exists to reject abuse/mistakes, not real use.
const MAX_BASE64_LEN = 20_000_000;

export const stylizeAnime = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        imageBase64: z.string().min(100).max(MAX_BASE64_LEN),
        // Allowlist: the value is interpolated into a data: URL sent to the
        // AI gateway, so it must be a plain image MIME type, nothing else.
        mimeType: z
          .string()
          .regex(/^image\/(jpeg|png|webp|gif|heic|heif|avif|bmp)$/)
          .default("image/jpeg"),
        style: z.enum(["anime", "warm", "moody", "bw"]).default("anime"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    // Unauthenticated by design (hub has no accounts) — per-IP cap so the
    // endpoint can't be used to burn the owner's AI credits in bulk.
    if (!(await serverFnRateLimitOk("anime-ai", 20))) {
      throw new Error("Anime AI is busy right now. Please try again in a moment.");
    }
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) {
      // No Lovable gateway key (e.g. the self-hosted Cloudflare deploy) —
      // fall back to Cloudflare Workers AI img2img via the AI binding.
      const sd = WorkersAiStylePrompts[data.style] ?? WorkersAiStylePrompts.anime;
      let fallback: Awaited<ReturnType<typeof stylizeWithWorkersAi>>;
      try {
        fallback = await stylizeWithWorkersAi({
          imageBase64: data.imageBase64,
          prompt: sd.prompt,
          negativePrompt: WORKERS_AI_NEGATIVE,
          strength: sd.strength,
        });
      } catch (e) {
        console.error("[anime-ai] Workers AI failed:", e instanceof Error ? e.message : e);
        throw new Error("Anime AI failed. Please try again in a moment.");
      }
      if (!fallback) throw new Error("AI is not configured. Please contact support.");
      return fallback;
    }

    const prompt = StylePrompts[data.style] ?? StylePrompts.anime;
    const dataUrl = `data:${data.mimeType};base64,${data.imageBase64}`;

    const res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3.1-flash-image",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
        modalities: ["image", "text"],
      }),
    });

    if (!res.ok) {
      // Upstream body stays in the server log — returning it would hand an
      // attacker the gateway's raw error text.
      const text = await res.text().catch(() => "");
      console.error("[anime-ai] gateway error:", res.status, text.slice(0, 300));
      if (res.status === 429) throw new Error("Anime AI is busy right now. Please try again in a moment.");
      if (res.status === 402) throw new Error("AI credits are exhausted. Please add credits in your workspace.");
      throw new Error(`Anime AI failed (${res.status}).`);
    }

    const json = (await res.json()) as {
      data?: Array<{ b64_json?: string }>;
    };
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new Error("Anime AI returned no image. Try a different photo.");
    return { b64, mimeType: "image/png" };
  });
