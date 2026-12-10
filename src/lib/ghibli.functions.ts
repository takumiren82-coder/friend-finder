import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { stylizeWithWorkersAi } from "./workers-ai";
import { serverFnRateLimitOk } from "./ratelimit";

// Server function: converts a photo into a premium modern anime
// illustration using the Lovable AI Gateway — the exact same pattern as
// src/lib/anime-ai.functions.ts (stylizeAnime, used by Status creation):
// endpoint https://ai.gateway.lovable.dev/v1/images/generations, model
// google/gemini-3.1-flash-image, key from process.env.LOVABLE_API_KEY.
//
// LOVABLE_API_KEY is auto-provisioned by the Lovable platform, so this
// feature works with ZERO setup from the user — no API key to create,
// nothing to paste anywhere. The key is read only on the server and is
// never sent to the client.
//
// The client sends a base64 image (no data-URL prefix, downscaled to
// ~1024px on the client); we return a base64 PNG of the stylized image.

const StylePrompts: Record<string, string> = {
  modern:
    "Convert this photo into a high-quality modern anime illustration: clean detailed line art, rich vibrant colors, cinematic lighting, detailed background, keep the same people, faces, poses, composition and clothing recognizable. Do not add text, watermarks or extra characters. Output only the converted image.",
  watercolor:
    "Convert this photo into a soft watercolor anime illustration: gentle hand-painted washes, dreamy pastel colors, soft diffused lighting, delicate line work, keep the same people, faces, poses, composition and clothing recognizable. Do not add text, watermarks or extra characters. Output only the converted image.",
  manga:
    "Convert this photo into a black-and-white manga illustration: clean confident ink line art, screentone shading, dramatic contrast, detailed background, keep the same people, faces, poses, composition and clothing recognizable. Do not add text, watermarks or extra characters. Output only the converted image.",
  cyberpunk:
    "Convert this photo into a neon cyberpunk anime illustration: glowing neon accents in violet and cyan, rainy night-city atmosphere, dramatic rim lighting, clean detailed line art, keep the same people, faces, poses, composition and clothing recognizable. Do not add text, watermarks or extra characters. Output only the converted image.",
  comic:
    "Convert this photo into a bold comic-book illustration: thick ink outlines, halftone dot shading, vivid flat colors with strong highlights and shadows, dynamic pop-art feel, keep the same people, faces, poses, composition and clothing recognizable. Do not add text, watermarks or extra characters. Output only the converted image.",
};

// Stable Diffusion (Workers AI img2img fallback) responds better to
// keyword-style prompts than to the instruction-style prompts above.
// Same intent: same person, face, pose and composition as the photo.
const WorkersAiStylePrompts: Record<string, { prompt: string; strength: number }> = {
  modern: {
    prompt:
      "modern anime illustration of the same person from the photo, same face, same pose, same composition, clean detailed line art, vibrant colors, cinematic lighting, detailed background, high quality anime style",
    strength: 0.7,
  },
  watercolor: {
    prompt:
      "soft watercolor anime illustration of the same person from the photo, same face, same pose, same composition, gentle hand-painted washes, dreamy pastel colors, soft diffused lighting, delicate line work",
    strength: 0.65,
  },
  manga: {
    prompt:
      "black and white manga illustration of the same person from the photo, same face, same pose, same composition, clean confident ink line art, screentone shading, dramatic contrast, detailed background, monochrome",
    strength: 0.75,
  },
  cyberpunk: {
    prompt:
      "neon cyberpunk anime illustration of the same person from the photo, same face, same pose, same composition, glowing violet and cyan neon accents, rainy night city atmosphere, dramatic rim lighting, clean detailed line art",
    strength: 0.72,
  },
  comic: {
    prompt:
      "bold comic book illustration of the same person from the photo, same face, same pose, same composition, thick ink outlines, halftone dot shading, vivid flat colors, strong highlights and shadows, pop art style",
    strength: 0.7,
  },
};
const WORKERS_AI_NEGATIVE =
  "photograph, photorealistic, 3d render, text, watermark, logo, extra people, extra fingers, deformed hands, distorted face, blurry, low quality";

export type GhibliStyle = keyof typeof StylePrompts;

const ALLOWED_MIME = ["image/jpeg", "image/png", "image/webp"] as const;
// ~8 MB of image data once base64-decoded. The client downscales to 1024px,
// so a normal request is far below this; the cap only rejects abuse/mistakes.
const MAX_BASE64_LEN = 11_000_000;

export const stylizeWithGemini = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        imageBase64: z.string().min(100).max(MAX_BASE64_LEN),
        mimeType: z.enum(ALLOWED_MIME).default("image/jpeg"),
        style: z.enum(["modern", "watercolor", "manga", "cyberpunk", "comic"]).default("modern"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    // Unauthenticated by design (hub has no accounts) — per-IP cap so the
    // endpoint can't be used to burn the owner's AI credits in bulk.
    if (!(await serverFnRateLimitOk("ai-photo", 20))) {
      throw new Error("AI abhi busy hai (limit ho gayi hai). Ek minute baad phir try karo.");
    }
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) {
      // Outside Lovable there is no gateway key (e.g. the self-hosted
      // Cloudflare deploy) — fall back to Cloudflare Workers AI img2img
      // via the AI binding. If that binding is also unavailable, keep
      // the original honest "not ready" error.
      const sd = WorkersAiStylePrompts[data.style] ?? WorkersAiStylePrompts.modern;
      let fallback: Awaited<ReturnType<typeof stylizeWithWorkersAi>>;
      try {
        fallback = await stylizeWithWorkersAi({
          imageBase64: data.imageBase64,
          prompt: sd.prompt,
          negativePrompt: WORKERS_AI_NEGATIVE,
          strength: sd.strength,
        });
      } catch (e) {
        console.error("[ai-photo] Workers AI failed:", e instanceof Error ? e.message : e);
        throw new Error("AI Photo Style fail ho gaya. Thodi der baad phir try karo.");
      }
      if (!fallback) {
        throw new Error("AI Photo Style abhi ready nahi hai. Thodi der baad phir try karo.");
      }
      return fallback;
    }

    const prompt = StylePrompts[data.style] ?? StylePrompts.modern;
    const dataUrl = `data:${data.mimeType};base64,${data.imageBase64}`;

    let res: Response;
    try {
      res = await fetch("https://ai.gateway.lovable.dev/v1/images/generations", {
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
    } catch {
      throw new Error("AI service tak pahunch nahi paya. Connection check karke phir try karo.");
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("[ai-photo] gateway error:", res.status, text.slice(0, 300));
      if (res.status === 429) {
        throw new Error("AI abhi busy hai (limit ho gayi hai). Ek minute baad phir try karo.");
      }
      if (res.status === 402) {
        throw new Error("AI credits khatam ho gaye hain. Kuch der baad phir try karo.");
      }
      throw new Error(`AI Photo Style fail ho gaya (${res.status}).`);
    }

    const json = (await res.json()) as {
      data?: Array<{ b64_json?: string }>;
    };
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) {
      throw new Error("AI ne is photo ko convert nahi kiya. Dusri photo try karo.");
    }
    return { b64, mimeType: "image/png" };
  });
