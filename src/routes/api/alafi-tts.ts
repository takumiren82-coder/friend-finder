import { createFileRoute } from "@tanstack/react-router";
import {
  ALAFI_VOICES,
  EdgeTtsError,
  synthesizeWithEdgeTts,
  type AlafiLang,
} from "@/lib/edge-tts";
import { runWorkersAiTts } from "@/lib/workers-ai";
import { ipRateLimitOk } from "@/lib/ratelimit";

// Alafi neural voice — POST { text, lang: "hi" | "en", rate?: 0.8–1.3 }
// Primary: Microsoft Edge neural TTS (hi-IN-SwaraNeural / en-IN-NeerjaNeural)
// → returns audio/mpeg. English fallback: Cloudflare Workers AI Deepgram
// Aura (English only — MeloTTS was retired 2026-11-20) → audio/mpeg. For
// Hindi there is deliberately NO Aura fallback: an English voice reading
// Devanagari sounds wrong, so Hindi returns 502 and the client uses the
// phone's own Google Hindi voice instead. The X-TTS-Engine header always
// says which one spoke. Both failing → 502 JSON with stage diagnostics,
// and the client falls back to browser TTS.

const MAX_TEXT = 800;

export const Route = createFileRoute("/api/alafi-tts")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!ipRateLimitOk(request, "alafi-tts", 60)) {
          return Response.json({ error: "too many requests" }, { status: 429 });
        }
        let body: { text?: string; lang?: string; rate?: number };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return Response.json({ error: "bad json" }, { status: 400 });
        }
        const text = (body.text ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
        if (!text) return Response.json({ error: "no text" }, { status: 400 });
        const lang: AlafiLang = body.lang === "en" ? "en" : "hi";
        const ratePct =
          typeof body.rate === "number" && body.rate >= 0.7 && body.rate <= 1.4
            ? (body.rate - 1) * 100
            : 0;
        const debug = (body as { debug?: boolean }).debug === true;

        let edgeStage = "unknown";
        let edgeError = "";
        let edgeBytes = 0;
        try {
          const mp3 = await synthesizeWithEdgeTts({ text, lang, ratePct });
          edgeBytes = mp3.length;
          if (!debug) {
            return new Response(mp3 as unknown as BodyInit, {
              headers: {
                "content-type": "audio/mpeg",
                "cache-control": "no-store",
                "x-tts-engine": "edge",
                "x-tts-voice": ALAFI_VOICES[lang].voice,
              },
            });
          }
        } catch (e) {
          // Edge unreachable from this runtime — try Workers AI TTS.
          edgeStage = e instanceof EdgeTtsError ? e.stage : "other";
          edgeError = e instanceof Error ? e.message : String(e);
        }

        // Hindi note: the Aura fallback is English-only — letting it read
        // Devanagari produces an English accent mangling Hindi. For Hindi,
        // when Edge/Swara is unreachable we return 502 on purpose so the
        // client falls back to the phone's own Google Hindi voice, which
        // pronounces Hindi properly. English keeps the Aura fallback.
        let melottsError = "";
        const fallback = lang === "hi"
          ? null
          : await Promise.race([
              runWorkersAiTts(text).catch((e) => {
                melottsError = e instanceof Error ? e.message : String(e);
                return null;
              }),
              new Promise<null>((r) => setTimeout(() => r(null), 12000)),
            ]);
        if (fallback) {
          if (debug) {
            // Stage + sizes only — raw upstream error text fingerprints
            // the backend stack and stays in the server log instead.
            console.error("[alafi-tts] edge failed:", edgeStage, edgeError);
            return Response.json({
              edge: { ok: edgeBytes > 0, stage: edgeStage, bytes: edgeBytes },
              aura: { ok: true, model: fallback.model, bytes: fallback.bytes.length },
            });
          }
          return new Response(fallback.bytes as unknown as BodyInit, {
            headers: {
              "content-type": fallback.mimeType,
              "cache-control": "no-store",
              "x-tts-engine": "workers-ai-aura",
              "x-tts-voice": fallback.model,
              "x-tts-edge-stage": edgeStage,
            },
          });
        }

        console.error(
          "[alafi-tts] all engines failed:",
          edgeStage,
          edgeError,
          melottsError,
        );
        return Response.json(
          {
            error: "tts unavailable",
            engine: "none",
            edge: { stage: edgeStage },
            fallback: { stage: melottsError ? "error" : "timed out / empty" },
          },
          { status: 502 },
        );
      },
    },
  },
});
