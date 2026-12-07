import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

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
};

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
        style: z.enum(["modern", "watercolor", "manga"]).default("modern"),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const apiKey = process.env.LOVABLE_API_KEY;
    if (!apiKey) {
      // On Lovable this key is auto-provisioned, so the user has nothing
      // to set up — this only fires if the app runs outside Lovable.
      throw new Error("AI Photo Style abhi ready nahi hai. Thodi der baad phir try karo.");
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
      if (res.status === 429) {
        throw new Error("AI abhi busy hai (limit ho gayi hai). Ek minute baad phir try karo.");
      }
      if (res.status === 402) {
        throw new Error("AI credits khatam ho gaye hain. Kuch der baad phir try karo.");
      }
      throw new Error(`AI Photo Style fail ho gaya (${res.status}). ${text.slice(0, 160)}`);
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
