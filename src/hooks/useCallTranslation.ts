import { useCallback, useEffect, useRef, useState } from "react";
import { translateSpeechChunk } from "@/lib/translate.functions";
import { downsampleTo16k, encodeWavBase64, rms } from "@/lib/translation/wav";
import type { LangCode, Script } from "@/lib/translation/languages";

// Live, incremental translation of the REMOTE side of an existing WebRTC call.
//
// Why the remote stream: the audio we translate is the audio we are already
// receiving and playing, so
//   * the microphone is initialised exactly ONCE by the call itself — this hook
//     never calls getUserMedia, so there is no repeated mic activation, no
//     permission re-prompt and no browser speech-recognition start/stop beep,
//   * translated output can never be re-captured by our own microphone
//     (no feedback loop), and
//   * each side translates what it hears into its own language, so voice /
//     language mapping can never be swapped between participants.
//
// Capture is a persistent Web Audio graph (one AudioContext, one source node)
// with voice-activity detection. Segments are flushed while the speaker is
// still talking (partial flush every ~2.2 s) so translation is progressive
// instead of waiting for the end of a sentence.

export type TranslationState =
  | "idle"
  | "connecting"
  | "listening"
  | "processing"
  | "degraded"
  | "unavailable";

export interface Caption {
  id: number;
  source: string;
  translated: string;
  partial: boolean;
  at: number;
}

type Diag =
  | "TRANSLATION_CONNECTING"
  | "TRANSLATION_CONNECTED"
  | "TRANSLATION_DISCONNECTED"
  | "VOICE_PROCESSING"
  | "TRANSLATION_ERROR";

const SPEECH_ON = 0.022; // RMS gate — ignores fan / keyboard / distant room noise
const SPEECH_OFF = 0.012;
const SILENCE_END_MS = 320; // end-of-utterance
const PARTIAL_MS = 2200; // progressive flush while still speaking
const MIN_SEGMENT_MS = 420;
const MAX_INFLIGHT = 2; // backlog guard: never let translation fall behind
const MAX_CAPTIONS = 4;

export function useCallTranslation(opts: {
  /** Remote MediaStream from the peer connection. */
  stream: MediaStream | null;
  enabled: boolean;
  /** Language the peer speaks. */
  from: LangCode | null;
  /** Language I want to read/hear. */
  to: LangCode | null;
  script?: Script;
}) {
  const { stream, enabled, from, to, script = "native" } = opts;
  const [state, setState] = useState<TranslationState>("idle");
  const [captions, setCaptions] = useState<Caption[]>([]);
  const [error, setError] = useState<string | null>(null);

  const ctxRef = useRef<AudioContext | null>(null);
  const srcRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const procRef = useRef<ScriptProcessorNode | null>(null);
  const sinkRef = useRef<GainNode | null>(null);
  const bufRef = useRef<Float32Array[]>([]);
  const preRollRef = useRef<Float32Array[]>([]);
  const speakingRef = useRef(false);
  const silenceMsRef = useRef(0);
  const segMsRef = useRef(0);
  const inFlightRef = useRef(0);
  const failStreakRef = useRef(0);
  const idRef = useRef(0);
  const contextRef = useRef<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const lastDiagRef = useRef<Diag | null>(null);
  const cfgRef = useRef({ from, to, script });
  cfgRef.current = { from, to, script };

  // Diagnostics: one line per state transition, never a per-frame log spam.
  const diag = useCallback((d: Diag, detail?: unknown) => {
    if (lastDiagRef.current === d && d !== "TRANSLATION_ERROR") return;
    lastDiagRef.current = d;
    if (import.meta.env.DEV) console.debug(`[translate] ${d}`, detail ?? "");
  }, []);

  const send = useCallback(
    async (samples: Float32Array, inputRate: number, partial: boolean) => {
      const cfg = cfgRef.current;
      if (!cfg.from || !cfg.to) return;
      if (inFlightRef.current >= MAX_INFLIGHT) return; // drop rather than lag behind
      const pcm = downsampleTo16k([samples], inputRate);
      const audioBase64 = encodeWavBase64(pcm);
      const ac = new AbortController();
      abortRef.current = ac;
      inFlightRef.current += 1;
      setState("processing");
      diag("VOICE_PROCESSING", { ms: Math.round((pcm.length / 16000) * 1000), partial });
      try {
        const res = await translateSpeechChunk({
          data: {
            audioBase64,
            from: cfg.from,
            to: cfg.to,
            script: cfg.script,
            context: contextRef.current.slice(-2).join(" "),
          },
          signal: ac.signal,
        });
        failStreakRef.current = 0;
        setError(null);
        diag("TRANSLATION_CONNECTED");
        if (!res.empty && res.translated) {
          contextRef.current.push(res.source);
          if (contextRef.current.length > 4) contextRef.current.shift();
          idRef.current += 1;
          const caption: Caption = {
            id: idRef.current,
            source: res.source,
            translated: res.translated,
            partial,
            at: Date.now(),
          };
          setCaptions((prev) => [...prev, caption].slice(-MAX_CAPTIONS));
        }
      } catch (e) {
        if (ac.signal.aborted) return;
        failStreakRef.current += 1;
        diag("TRANSLATION_ERROR", e);
        const msg = e instanceof Error ? e.message : "TRANSLATION_CONNECTION_ERROR";
        setError(
          msg.includes("429")
            ? "Translation is rate limited. Call audio is still active."
            : "Translation temporarily unavailable. Call audio is still active.",
        );
        // The call itself is never touched: we degrade, retry, and recover.
        setState(failStreakRef.current >= 3 ? "unavailable" : "degraded");
      } finally {
        inFlightRef.current = Math.max(0, inFlightRef.current - 1);
        if (inFlightRef.current === 0 && failStreakRef.current === 0) setState("listening");
      }
    },
    [diag],
  );

  useEffect(() => {
    if (!enabled || !stream || !from || !to || from === to) {
      setState("idle");
      return;
    }
    setState("connecting");
    diag("TRANSLATION_CONNECTING");

    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AC();
    ctxRef.current = ctx;
    void ctx.resume().catch(() => {});
    const source = ctx.createMediaStreamSource(stream);
    srcRef.current = source;
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    procRef.current = proc;
    // Muted sink: keeps the processor pumping without adding a second audible
    // path (the call's own <audio> element stays the only playback route).
    const sink = ctx.createGain();
    sink.gain.value = 0;
    sinkRef.current = sink;

    const frameMs = (4096 / ctx.sampleRate) * 1000;
    const preRollFrames = Math.max(1, Math.round(220 / frameMs));

    const flush = (partial: boolean) => {
      const chunks = bufRef.current;
      bufRef.current = [];
      const ms = segMsRef.current;
      segMsRef.current = 0;
      if (!chunks.length || ms < MIN_SEGMENT_MS) return;
      let total = 0;
      for (const c of chunks) total += c.length;
      const merged = new Float32Array(total);
      let o = 0;
      for (const c of chunks) {
        merged.set(c, o);
        o += c.length;
      }
      void send(merged, ctx.sampleRate, partial);
    };

    proc.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0);
      const frame = new Float32Array(input.length);
      frame.set(input);
      const level = rms(frame);

      if (!speakingRef.current) {
        // Keep a short pre-roll so the first syllable is never clipped.
        preRollRef.current.push(frame);
        if (preRollRef.current.length > preRollFrames) preRollRef.current.shift();
        if (level > SPEECH_ON) {
          speakingRef.current = true;
          silenceMsRef.current = 0;
          bufRef.current = preRollRef.current.slice();
          segMsRef.current = bufRef.current.length * frameMs;
          preRollRef.current = [];
        }
        return;
      }

      bufRef.current.push(frame);
      segMsRef.current += frameMs;
      if (level < SPEECH_OFF) {
        silenceMsRef.current += frameMs;
        if (silenceMsRef.current >= SILENCE_END_MS) {
          speakingRef.current = false;
          silenceMsRef.current = 0;
          flush(false);
        }
        return;
      }
      silenceMsRef.current = 0;
      // Still talking → emit a partial so output stays progressive.
      if (segMsRef.current >= PARTIAL_MS) flush(true);
    };

    source.connect(proc);
    proc.connect(sink);
    sink.connect(ctx.destination);
    setState("listening");

    return () => {
      diag("TRANSLATION_DISCONNECTED");
      abortRef.current?.abort();
      abortRef.current = null;
      proc.onaudioprocess = null;
      try {
        source.disconnect();
        proc.disconnect();
        sink.disconnect();
      } catch {
        /* already torn down */
      }
      void ctx.close().catch(() => {});
      ctxRef.current = null;
      srcRef.current = null;
      procRef.current = null;
      sinkRef.current = null;
      bufRef.current = [];
      preRollRef.current = [];
      speakingRef.current = false;
      silenceMsRef.current = 0;
      segMsRef.current = 0;
      inFlightRef.current = 0;
      failStreakRef.current = 0;
      contextRef.current = [];
      lastDiagRef.current = null;
      setState("idle");
      setCaptions([]);
    };
  }, [enabled, stream, from, to, diag, send]);

  // Automatic recovery: after a hard failure, try again shortly. The mic and
  // the peer connection are never restarted.
  useEffect(() => {
    if (state !== "unavailable") return;
    const t = setTimeout(() => {
      failStreakRef.current = 0;
      setState("listening");
      setError(null);
    }, 6000);
    return () => clearTimeout(t);
  }, [state]);

  return { state, captions, error };
}
