import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { serverFnRateLimitOk } from "./ratelimit";

// Live call translation — server side.
//
// One short speech segment (complete 16 kHz mono WAV, base64) in, transcript +
// translation out. Two real model calls through the Lovable AI Gateway:
//   1. openai/gpt-4o-transcribe   — speech-to-text
//   2. google/gemini-3.6-flash    — translation (fast, cheap, all 7 languages)
//
// Nothing is stored: the audio exists only for the lifetime of the request.
// Both calls run server-side so no provider credential ever reaches the client.

const LANG_NAME: Record<string, string> = {
  en: "English",
  fil: "Filipino (Tagalog)",
  ja: "Japanese",
  ko: "Korean",
  zh: "Chinese (Simplified)",
  hi: "Hindi",
  ur: "Urdu",
};

const STT_HINT: Record<string, string> = {
  en: "en",
  fil: "tl",
  ja: "ja",
  ko: "ko",
  zh: "zh",
  hi: "hi",
  ur: "ur",
};

// Cap: ~120 s of 16 kHz mono WAV (≈3.8 MB → ≈5.2 M base64 chars). Real
// segments are a few seconds (partial flush ≈ every 2.2 s); the cap only
// rejects abuse/mistakes.
const MAX_AUDIO_BASE64_LEN = 5_500_000;

const Input = z.object({
  audioBase64: z.string().min(64).max(MAX_AUDIO_BASE64_LEN),
  from: z.enum(["en", "fil", "ja", "ko", "zh", "hi", "ur"]),
  to: z.enum(["en", "fil", "ja", "ko", "zh", "hi", "ur"]),
  script: z.enum(["native", "roman"]).default("native"),
  /** Recent translated context, improves continuity for streamed fragments. */
  context: z.string().max(600).default(""),
});

export type TranslateChunkResult = {
  source: string;
  translated: string;
  /** Set when the segment held no usable speech. */
  empty?: boolean;
};

export const translateSpeechChunk = createServerFn({ method: "POST" })
  .inputValidator((data) => Input.parse(data))
  .handler(async ({ data }): Promise<TranslateChunkResult> => {
    // Live calls send a segment every ~2.2 s (≈27/min); 90/min leaves
    // headroom while stopping bulk credit burn from a single IP.
    if (!(await serverFnRateLimitOk("translate", 90))) {
      throw new Error("TRANSLATION_CONNECTION_ERROR: too many requests.");
    }
    const apiKey = process.env["LOVABLE_API_KEY"];
    if (!apiKey) throw new Error("TRANSLATION_CONNECTION_ERROR: AI gateway is not configured.");

    // ---- 1. speech -> text -------------------------------------------------
    const raw = atob(data.audioBase64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    if (bytes.length < 2048) return { source: "", translated: "", empty: true };

    const form = new FormData();
    form.append("model", "openai/gpt-4o-transcribe");
    form.append("file", new Blob([bytes], { type: "audio/wav" }), "segment.wav");
    const hint = STT_HINT[data.from];
    if (hint) form.append("language", hint);

    const sttRes = await fetch("https://ai.gateway.lovable.dev/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });
    if (!sttRes.ok) {
      const detail = await sttRes.text().catch(() => "");
      console.error("[translate] STT error:", sttRes.status, detail.slice(0, 300));
      throw new Error(`TRANSLATION_CONNECTION_ERROR: transcription ${sttRes.status}`);
    }
    const stt = (await sttRes.json()) as { text?: string };
    const source = (stt.text ?? "").trim();
    if (!source || /^[\s.,!?…-]*$/.test(source)) return { source: "", translated: "", empty: true };

    // ---- 2. text -> translated text ---------------------------------------
    if (data.from === data.to) return { source, translated: source };

    const target = LANG_NAME[data.to];
    const scriptRule =
      data.script === "roman" && (data.to === "hi" || data.to === "ur")
        ? ` Write the ${target} output in Roman/Latin script (e.g. "Main tumse baat kar raha hoon"), not in the native script.`
        : "";

    const chatRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-3.6-flash",
        temperature: 0.2,
        messages: [
          {
            role: "system",
            content:
              `You are a live speech interpreter. Translate the user's ${LANG_NAME[data.from]} speech fragment into ${target}.` +
              ` The fragment may be mid-sentence — translate only what is given, never invent a continuation or ask questions.` +
              ` Keep it natural and spoken, preserve tone and names. Reply with the translation only, no quotes or notes.` +
              scriptRule,
          },
          ...(data.context
            ? [{ role: "user" as const, content: `Earlier in this call (for context only): ${data.context}` }]
            : []),
          { role: "user", content: source },
        ],
      }),
    });
    if (!chatRes.ok) {
      const detail = await chatRes.text().catch(() => "");
      console.error("[translate] chat error:", chatRes.status, detail.slice(0, 300));
      throw new Error(`TRANSLATION_CONNECTION_ERROR: translation ${chatRes.status}`);
    }
    const chat = (await chatRes.json()) as { choices?: { message?: { content?: string } }[] };
    const translated = (chat.choices?.[0]?.message?.content ?? "").trim();
    if (!translated) throw new Error("TRANSLATION_CONNECTION_ERROR: empty translation");

    return { source, translated };
  });
