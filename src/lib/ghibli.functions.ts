import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

// Server function: converts a photo into a premium modern anime
// illustration using the Google Gemini API directly
// (model: gemini-2.5-flash-image), with the user's own free AI Studio key.
//
// The key is read ONLY on the server from process.env.GEMINI_API_KEY and is
// never sent to the client. The client sends a base64 image (no data-URL
// prefix, downscaled to ~1024px on the client); we return a base64 image.
//
// Note: src/lib/anime-ai.functions.ts already offers a similar conversion
// through the Lovable AI Gateway (LOVABLE_API_KEY). This file is the
// direct-Google variant so the feature can run on a free Gemini API key
// from Google AI Studio instead of Lovable credits.

const GEMINI_MODEL = "gemini-2.5-flash-image";
const GEMINI_URL = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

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
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        "AI Photo Style is not configured yet. Add a free Gemini API key (GEMINI_API_KEY) to enable it.",
      );
    }

    let res: Response;
    try {
      res = await fetch(GEMINI_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: StylePrompts[data.style] ?? StylePrompts.modern },
                { inlineData: { mimeType: data.mimeType, data: data.imageBase64 } },
              ],
            },
          ],
          generationConfig: { responseModalities: ["IMAGE"] },
        }),
      });
    } catch {
      throw new Error("Could not reach the AI service. Check your connection and try again.");
    }

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      if (res.status === 429) {
        throw new Error("AI Photo Style is busy right now (free limit reached). Please try again in a minute.");
      }
      if (res.status === 400 && /API key/i.test(text)) {
        throw new Error("The Gemini API key looks invalid. Please check GEMINI_API_KEY.");
      }
      if (res.status === 403) {
        throw new Error("The Gemini API key was rejected. Please check GEMINI_API_KEY in Google AI Studio.");
      }
      throw new Error(`AI Photo Style failed (${res.status}). ${text.slice(0, 160)}`);
    }

    const json = (await res.json()) as {
      candidates?: Array<{
        content?: {
          parts?: Array<{ inlineData?: { data?: string; mimeType?: string }; text?: string }>;
        };
        finishReason?: string;
      }>;
    };

    const parts = json.candidates?.[0]?.content?.parts ?? [];
    const imagePart = parts.find((p) => p.inlineData?.data);
    if (!imagePart?.inlineData?.data) {
      // Gemini sometimes answers with only text (e.g. a safety refusal).
      const textPart = parts.find((p) => p.text)?.text;
      throw new Error(
        textPart
          ? `The AI could not convert this photo: ${textPart.slice(0, 160)}`
          : "The AI returned no image. Try a different photo.",
      );
    }

    return {
      b64: imagePart.inlineData.data,
      mimeType: imagePart.inlineData.mimeType || "image/png",
    };
  });
