// Alafi's voice — shared by the floating orb (components/Alafi.tsx) and
// her full chat screen (routes/hub.alafi.tsx).
//
// PRIMARY: server-side neural TTS via POST /api/alafi-tts (Microsoft Edge
// voices — hi-IN-SwaraNeural for Hindi, en-IN-NeerjaNeural for English),
// played back as mp3 chunks. The browser's robotic speechSynthesis is
// ONLY a fallback when the endpoint/playback fails. Long replies are
// split into sentence chunks and played in order; a generation counter
// cancels stale speech whenever a new reply starts or speech is stopped.

export const ALAFI_POS_KEY = "nealth_alafi_pos";
export const ALAFI_LANG_KEY = "nealth_alafi_lang";
export const ALAFI_VOICE_KEY = "nealth_alafi_voice";
export const ALAFI_RATE_KEY = "nealth_alafi_rate";

export type AlafiLangSetting = "hi" | "en";

let speakGen = 0;
let currentAudio: HTMLAudioElement | null = null;

export function stripEmoji(text: string): string {
  return text.replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "");
}

export function chunkText(text: string, max = 200): string[] {
  const clean = stripEmoji(text).replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?।\n]+[.!?।]*/g) ?? [clean];
  const chunks: string[] = [];
  let cur = "";
  for (const part of sentences) {
    const s = part.trim();
    if (!s) continue;
    const joined = cur ? `${cur} ${s}` : s;
    if (joined.length <= max) {
      cur = joined;
    } else {
      if (cur) chunks.push(cur);
      cur = s.length <= max ? s : s.slice(0, max);
    }
  }
  if (cur) chunks.push(cur);
  return chunks.slice(0, 10);
}

function stopCurrentAudio() {
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.removeAttribute("src");
    } catch {
      /* ignore */
    }
    currentAudio = null;
  }
}

export function stopAlafiSpeech() {
  speakGen += 1;
  stopCurrentAudio();
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* ignore */
  }
}

function speakBrowser(
  text: string,
  lang: AlafiLangSetting,
  rate = 1.02,
  onEnd?: () => void,
) {
  try {
    const synth = window.speechSynthesis;
    if (!synth) {
      onEnd?.();
      return;
    }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(stripEmoji(text));
    const want = lang === "hi" ? "hi" : "en";
    const voices = synth.getVoices();
    const v =
      voices.find((x) => x.lang?.toLowerCase().startsWith(want) && /female|woman|zira|google/i.test(x.name)) ??
      voices.find((x) => x.lang?.toLowerCase().startsWith(want));
    if (v) u.voice = v;
    u.lang = lang === "hi" ? "hi-IN" : "en-IN";
    u.rate = rate;
    u.pitch = 1.25;
    if (onEnd) {
      u.onend = onEnd;
      u.onerror = onEnd;
    }
    synth.speak(u);
  } catch {
    onEnd?.();
  }
}

async function speakNeuralChunks(
  chunks: string[],
  lang: AlafiLangSetting,
  rate: number,
  gen: number,
  done: () => void,
) {
  for (let i = 0; i < chunks.length; i++) {
    if (gen !== speakGen) return done();
    let url: string | null = null;
    try {
      const res = await fetch("/api/alafi-tts", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: chunks[i], lang, rate }),
      });
      if (!res.ok) throw new Error(`tts ${res.status}`);
      const blob = await res.blob();
      if (!blob.size) throw new Error("tts empty");
      if (gen !== speakGen) return done();
      url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      currentAudio = audio;
      await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error("audio playback failed"));
        audio.play().catch(reject);
      });
    } catch {
      // Endpoint or playback failed mid-reply: speak the REST of the reply
      // with the browser voice instead of going silent, then finish.
      if (gen === speakGen) {
        speakBrowser(chunks.slice(i).join(" "), lang, rate, done);
      } else {
        done();
      }
      return;
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (gen === speakGen) currentAudio = null;
    }
  }
  done();
}

/** Speak and resolve when the speech finishes (or is superseded). */
export function speakAlafiAsync(
  text: string,
  lang: AlafiLangSetting,
  rate = 1.02,
): Promise<void> {
  return new Promise((resolve) => {
    const gen = ++speakGen;
    stopCurrentAudio();
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    const chunks = chunkText(text);
    if (!chunks.length) {
      resolve();
      return;
    }
    void speakNeuralChunks(chunks, lang, rate, gen, resolve);
  });
}

/** Fire-and-forget speech (chat replies). */
export function speakAlafi(text: string, lang: AlafiLangSetting, rate = 1.02) {
  void speakAlafiAsync(text, lang, rate);
}
