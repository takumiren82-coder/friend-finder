import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { MessageCircle, Mic, MicOff, Volume2, VolumeX, X } from "lucide-react";
import { askAlafi, type AlafiMsg } from "@/lib/alafi-chat";
import { showToast } from "@/lib/toast";
import {
  ALAFI_LANG_KEY,
  ALAFI_POS_KEY,
  ALAFI_RATE_KEY,
  ALAFI_VOICE_KEY,
  speakAlafiAsync,
  stopAlafiSpeech,
  type AlafiLangSetting,
} from "@/lib/alafi-voice";

// Alafi — NEALTH's built-in AI assistant.
// Character (2026-12-08, user's own reference photo): a chibi anime girl
// with long straight white hair, brown-tinted sunglasses and a black
// oversized sweater. The user ordered the PHOTO ITSELF as her floating
// character (public/alafi.jpg, round-cropped in a premium frame) — the
// old hand-drawn SVG chibi (violet twin buns, gold star hairpin) is
// HIDDEN/RETIRED below, not deleted (hide-don't-delete rule).
//
// UX (2026-12-08, user's Gemini-Live brief):
//  • Floating ORB — a simple round circle, draggable, position persists.
//    Tap it → VOICE SESSION view: the user speaks (Web Speech API,
//    hi-IN default / en-IN), their words appear as LIVE captions, and
//    Alafi's reply is captioned too while she speaks it in her neural
//    girl voice (lib/alafi-voice → POST /api/alafi-tts). Minimal view:
//    orb + captions + close + mute. Nothing else.
//  • Full text chat + ALL her settings live in the Chats list now —
//    the pinned "Alafi" conversation → /hub/alafi (her control room).
// Brain: POST /api/alafi (Cloudflare Workers AI) via lib/alafi-chat,
// with the on-device brain as fallback.

// Alafi's face — the user's reference photo, cleanly cropped into a
// small round premium frame (ring + soft shadow). Used by the floating
// orb, the voice-session orb and her chat-screen avatar.
export function AlafiFace({ size = 56 }: { size?: number }) {
  return (
    <img
      src="/alafi.jpg"
      alt="Alafi"
      width={size}
      height={size}
      draggable={false}
      className="shrink-0 select-none rounded-full object-cover shadow-[0_4px_16px_rgba(0,0,0,0.5)] ring-2 ring-white/30"
      style={{ width: size, height: size, objectPosition: "50% 26%" }}
    />
  );
}

// RETIRED 2026-12-08 — the original hand-drawn SVG chibi (violet twin
// buns, gold star hairpin). Hidden, NOT deleted (hide-don't-delete rule):
// the code stays here untouched, but nothing renders it any more —
// AlafiFace above (the user's photo) replaced it everywhere.
export function AlafiFaceSvgRetired({ size = 56 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-label="Alafi" role="img">
      <defs>
        <linearGradient id="alafiHair" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#a78bfa" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
        <linearGradient id="alafiDress" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#c084fc" />
          <stop offset="100%" stopColor="#8b5cf6" />
        </linearGradient>
      </defs>
      {/* twin buns */}
      <circle cx="18" cy="24" r="12" fill="url(#alafiHair)" />
      <circle cx="82" cy="24" r="12" fill="url(#alafiHair)" />
      <circle cx="18" cy="24" r="5" fill="#fbbf24" opacity="0.9" />
      <circle cx="82" cy="24" r="5" fill="#fbbf24" opacity="0.9" />
      {/* chubby body */}
      <path d="M32 78 Q50 66 68 78 L72 96 Q50 102 28 96 Z" fill="url(#alafiDress)" />
      {/* round chubby face */}
      <ellipse cx="50" cy="50" rx="30" ry="27" fill="#ffe9d6" />
      {/* hair cap + fringe */}
      <path d="M20 50 Q18 22 50 20 Q82 22 80 50 Q74 34 62 38 Q58 28 50 33 Q42 28 38 38 Q26 34 20 50Z" fill="url(#alafiHair)" />
      {/* star hairpin */}
      <path d="M70 30 l2.2 4.6 5 .7 -3.6 3.5 .9 5 -4.5-2.4 -4.5 2.4 .9-5 -3.6-3.5 5-.7Z" fill="#fbbf24" stroke="#f59e0b" strokeWidth="0.8" />
      {/* eyes */}
      <ellipse cx="39" cy="54" rx="4.4" ry="6" fill="#2e1065" />
      <ellipse cx="61" cy="54" rx="4.4" ry="6" fill="#2e1065" />
      <circle cx="40.6" cy="51.6" r="1.8" fill="#fff" />
      <circle cx="62.6" cy="51.6" r="1.8" fill="#fff" />
      <circle cx="37.8" cy="57" r="0.9" fill="#fff" opacity="0.85" />
      <circle cx="59.8" cy="57" r="0.9" fill="#fff" opacity="0.85" />
      {/* brows */}
      <path d="M34 45 Q39 42.6 44 45" stroke="#7c3aed" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      <path d="M56 45 Q61 42.6 66 45" stroke="#7c3aed" strokeWidth="1.6" fill="none" strokeLinecap="round" />
      {/* blush */}
      <ellipse cx="29" cy="62" rx="5" ry="3" fill="#fda4af" opacity="0.75" />
      <ellipse cx="71" cy="62" rx="5" ry="3" fill="#fda4af" opacity="0.75" />
      {/* tiny open smile */}
      <path d="M45.5 63 Q50 68.5 54.5 63 Q50 65.4 45.5 63Z" fill="#e11d48" />
      {/* little hands */}
      <circle cx="30" cy="86" r="4.4" fill="#ffe9d6" />
      <circle cx="70" cy="86" r="4.4" fill="#ffe9d6" />
    </svg>
  );
}

// Pass 12 (2026-12-10, Feature D): the floating orb can be hidden by the
// user — double-tap the orb, then tap the little × that appears. The
// choice persists in localStorage and syncs with the Chats list (where
// the restore button lives on Alafi's pinned row) through a window
// event — the same bus pattern as lib/extras-store. Hide = frontend
// only; the Alafi feature/code is never deleted.
export const ALAFI_ORB_HIDDEN_KEY = "nealth_alafi_orb_hidden";
const ALAFI_ORB_EVENT = "nealth-alafi-orb";

export function isAlafiOrbHidden(): boolean {
  try {
    return localStorage.getItem(ALAFI_ORB_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}
export function setAlafiOrbHidden(hidden: boolean) {
  try {
    localStorage.setItem(ALAFI_ORB_HIDDEN_KEY, hidden ? "1" : "0");
  } catch {
    /* ignore */
  }
  try {
    window.dispatchEvent(new CustomEvent<boolean>(ALAFI_ORB_EVENT, { detail: hidden }));
  } catch {
    /* ignore */
  }
}
export function onAlafiOrbHiddenChange(cb: (hidden: boolean) => void): () => void {
  const handler = (e: Event) => cb((e as CustomEvent<boolean>).detail);
  window.addEventListener(ALAFI_ORB_EVENT, handler);
  return () => window.removeEventListener(ALAFI_ORB_EVENT, handler);
}

const GREETING_TEXT =
  "Hellooo! 🌸 Main Alafi hoon. Bas bolo — main sun rahi hoon, aur jawab bhi dungi!";

type Phase = "starting" | "listening" | "thinking" | "speaking" | "unsupported" | "denied";

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string };
  }>;
}

function getRecognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function readLang(): AlafiLangSetting {
  try {
    return localStorage.getItem(ALAFI_LANG_KEY) === "en" ? "en" : "hi";
  } catch {
    return "hi";
  }
}
function readVoiceOn(): boolean {
  try {
    return localStorage.getItem(ALAFI_VOICE_KEY) !== "off";
  } catch {
    return true;
  }
}
function readRate(): number {
  try {
    const v = Number(localStorage.getItem(ALAFI_RATE_KEY));
    return v >= 0.8 && v <= 1.3 ? v : 1.02;
  } catch {
    return 1.02;
  }
}

export function Alafi() {
  const navigate = useNavigate();
  // Feature D (Pass 12): orb hidden state (persisted) + the × reveal.
  const [orbHidden, setOrbHidden] = useState<boolean>(() => isAlafiOrbHidden());
  const [showClose, setShowClose] = useState(false);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => onAlafiOrbHiddenChange(setOrbHidden), []);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>("starting");
  const [userCaption, setUserCaption] = useState("");
  const [alafiCaption, setAlafiCaption] = useState("");
  const [voiceOn, setVoiceOn] = useState<boolean>(() => readVoiceOn());
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const raw = localStorage.getItem(ALAFI_POS_KEY);
      if (raw) return JSON.parse(raw) as { x: number; y: number };
    } catch {
      /* ignore */
    }
    return { x: -1, y: -1 };
  });
  const dragRef = useRef<{ sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

  const sessionRef = useRef<{ active: boolean; busy: boolean }>({
    active: false,
    busy: false,
  });
  const recogRef = useRef<SpeechRecognitionLike | null>(null);
  const historyRef = useRef<AlafiMsg[]>([]);
  const langRef = useRef<AlafiLangSetting>("hi");
  const voiceOnRef = useRef(true);
  const rateRef = useRef(1.02);

  useEffect(() => {
    if (pos.x < 0 && typeof window !== "undefined") {
      setPos({ x: window.innerWidth - 76, y: window.innerHeight - 210 });
    }
  }, [pos]);

  // Warm up the fallback browser voices (neural TTS doesn't need this,
  // but the fallback sounds better once voices are loaded).
  useEffect(() => {
    try {
      window.speechSynthesis?.getVoices();
    } catch {
      /* ignore */
    }
  }, []);

  const stopListening = useCallback(() => {
    try {
      recogRef.current?.stop();
    } catch {
      /* ignore */
    }
  }, []);

  const startListening = useCallback(() => {
    const session = sessionRef.current;
    if (!session.active || session.busy) return;
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      setPhase("unsupported");
      return;
    }
    // Fresh instance each turn — reusing a stopped instance is flaky on
    // Android Chrome.
    try {
      recogRef.current?.abort();
    } catch {
      /* ignore */
    }
    const rec = new Ctor();
    recogRef.current = rec;
    rec.lang = langRef.current === "hi" ? "hi-IN" : "en-IN";
    rec.continuous = false;
    rec.interimResults = true;
    rec.onresult = (ev) => {
      let interim = "";
      let finalText = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) finalText += r[0].transcript;
        else interim += r[0].transcript;
      }
      if (interim) setUserCaption(interim);
      if (finalText.trim()) {
        void handleUserSpeech(finalText.trim());
      }
    };
    rec.onerror = (ev) => {
      if (!sessionRef.current.active) return;
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        setPhase("denied");
      }
    };
    rec.onend = () => {
      // Recognition stopped on its own (silence). If the session is idle
      // in "listening", restart so she keeps listening hands-free.
      const s = sessionRef.current;
      if (s.active && !s.busy) {
        setTimeout(() => {
          if (sessionRef.current.active && !sessionRef.current.busy) {
            try {
              startListening();
            } catch {
              /* ignore */
            }
          }
        }, 350);
      }
    };
    setPhase("listening");
    try {
      rec.start();
    } catch {
      /* already started */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUserSpeech = useCallback(
    async (text: string) => {
      const session = sessionRef.current;
      if (!session.active || session.busy) return;
      session.busy = true;
      stopListening();
      setUserCaption(text);
      setPhase("thinking");
      historyRef.current = [
        ...historyRef.current,
        { role: "user" as const, content: text },
      ].slice(-10);
      const { reply } = await askAlafi(historyRef.current, langRef.current);
      if (!sessionRef.current.active) return;
      historyRef.current = [
        ...historyRef.current,
        { role: "assistant" as const, content: reply },
      ].slice(-10);
      setAlafiCaption(reply);
      setPhase("speaking");
      if (voiceOnRef.current) {
        await speakAlafiAsync(reply, langRef.current, rateRef.current);
      } else {
        await new Promise((r) => setTimeout(r, 1200));
      }
      session.busy = false;
      if (sessionRef.current.active) {
        setUserCaption("");
        startListening();
      }
    },
    [startListening, stopListening],
  );

  const openVoice = useCallback(() => {
    langRef.current = readLang();
    voiceOnRef.current = readVoiceOn();
    rateRef.current = readRate();
    setVoiceOn(voiceOnRef.current);
    historyRef.current = [];
    setUserCaption("");
    setAlafiCaption(GREETING_TEXT);
    setPhase("starting");
    setVoiceOpen(true);
    sessionRef.current = { active: true, busy: true };
    // Greet in her neural voice, then start listening.
    void (async () => {
      if (voiceOnRef.current) {
        await speakAlafiAsync(GREETING_TEXT, langRef.current, rateRef.current);
      } else {
        await new Promise((r) => setTimeout(r, 600));
      }
      sessionRef.current.busy = false;
      if (sessionRef.current.active) startListening();
    })();
  }, [startListening]);

  const closeVoice = useCallback(() => {
    sessionRef.current.active = false;
    sessionRef.current.busy = false;
    stopListening();
    stopAlafiSpeech();
    setVoiceOpen(false);
  }, [stopListening]);

  // Clean up if the component unmounts mid-session.
  useEffect(
    () => () => {
      sessionRef.current.active = false;
      try {
        recogRef.current?.abort();
      } catch {
        /* ignore */
      }
    },
    [],
  );

  const toggleMute = () => {
    const nv = !voiceOn;
    setVoiceOn(nv);
    voiceOnRef.current = nv;
    try {
      localStorage.setItem(ALAFI_VOICE_KEY, nv ? "on" : "off");
    } catch {
      /* ignore */
    }
    if (!nv) stopAlafiSpeech();
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const rect = btnRef.current?.getBoundingClientRect();
    dragRef.current = {
      sx: e.clientX,
      sy: e.clientY,
      ox: rect ? rect.left : pos.x,
      oy: rect ? rect.top : pos.y,
      moved: false,
    };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.sx;
    const dy = e.clientY - d.sy;
    if (Math.abs(dx) + Math.abs(dy) > 6) d.moved = true;
    if (d.moved) {
      const nx = Math.min(Math.max(4, d.ox + dx), window.innerWidth - 68);
      const ny = Math.min(Math.max(4, d.oy + dy), window.innerHeight - 68);
      setPos({ x: nx, y: ny });
    }
  };
  const hideOrb = useCallback(() => {
    if (tapTimer.current) {
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
    }
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setShowClose(false);
    closeVoice();
    setAlafiOrbHidden(true);
    showToast("Alafi ka button hide ho gaya — Chats mein Alafi wali row se wapas lao");
  }, [closeVoice]);

  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (d.moved) {
      try {
        localStorage.setItem(ALAFI_POS_KEY, JSON.stringify(pos));
      } catch {
        /* ignore */
      }
    } else if (tapTimer.current) {
      // Feature D: second tap inside the double-tap window — cancel the
      // pending voice toggle and reveal the × that hides the orb.
      clearTimeout(tapTimer.current);
      tapTimer.current = null;
      setShowClose(true);
      if (closeTimer.current) clearTimeout(closeTimer.current);
      closeTimer.current = setTimeout(() => setShowClose(false), 4000);
    } else {
      // Single tap keeps its old job (voice open/close), deferred by one
      // double-tap window (~300ms) so a double-tap can be told apart.
      tapTimer.current = setTimeout(() => {
        tapTimer.current = null;
        if (voiceOpen) closeVoice();
        else openVoice();
      }, 300);
    }
  };

  const phaseText: Record<Phase, string> = {
    starting: "Alafi aa rahi hai…",
    listening:
      langRef.current === "hi" ? "Sun rahi hoon… bolo 🎤" : "Listening… speak 🎤",
    thinking: "Soch rahi hoon…",
    speaking: "Alafi bol rahi hai…",
    unsupported:
      "Is browser mein voice input nahi chalta 🙏 — neeche Chat se likh kar baat karo.",
    denied:
      "Mic ki permission chahiye 🙏 — browser settings se mic allow karke phir try karo.",
  };

  return (
    <>
      {/* Floating draggable ORB — just a round circle (Gemini-style).
          Feature D: hidden entirely when the user hid it (restore from
          the Chats list, Alafi row). */}
      {!orbHidden && (
      <button
        ref={btnRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        aria-label="Alafi — tap to talk (drag to move)"
        className="fixed z-[65] flex h-16 w-16 touch-none items-center justify-center rounded-full shadow-[0_10px_30px_rgba(139,92,246,0.45)] ring-2 ring-[var(--gold)]/70 transition-transform active:scale-95"
        style={{
          left: pos.x >= 0 ? pos.x : undefined,
          top: pos.y >= 0 ? pos.y : undefined,
          right: pos.x < 0 ? 12 : undefined,
          bottom: pos.y < 0 ? 150 : undefined,
          background: "radial-gradient(circle at 32% 28%, #ede9fe, #c4b5fd 55%, #8b5cf6)",
        }}
      >
        <AlafiFace size={54} />
        <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-emerald-400 ring-2 ring-black/40">
          <span className="h-1.5 w-1.5 rounded-full bg-white" />
        </span>
      </button>
      )}
      {/* Feature D: the little × revealed by a double-tap on the orb.
          Tapping it hides the floating button (persisted choice). */}
      {!orbHidden && showClose && (
        <button
          type="button"
          aria-label="Alafi ka floating button hatao"
          onClick={hideOrb}
          className="press fixed z-[66] flex h-6 w-6 items-center justify-center rounded-full bg-[#e5484d] text-white shadow-lg ring-2 ring-black/40"
          style={{
            left: pos.x >= 0 ? pos.x + 46 : undefined,
            top: pos.y >= 0 ? pos.y - 6 : undefined,
            right: pos.x < 0 ? 6 : undefined,
            bottom: pos.y < 0 ? 206 : undefined,
          }}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}

      {/* VOICE SESSION — minimal: orb + live captions + close/mute. */}
      {voiceOpen && (
        <div className="fixed inset-0 z-[75] flex flex-col bg-[#07070c]/97 backdrop-blur-xl">
          <div className="flex items-center justify-between px-4 pt-5">
            <span className="rounded-full bg-[var(--gold)]/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-gold">
              Alafi · Voice
            </span>
            <button
              onClick={closeVoice}
              aria-label="End voice session"
              className="press flex h-10 w-10 items-center justify-center rounded-full bg-white/8 text-white ring-1 ring-white/15"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Orb with phase pulse */}
          <div className="flex flex-col items-center pt-8">
            <div className="relative flex items-center justify-center">
              {(phase === "listening" || phase === "speaking") && (
                <span className="absolute h-40 w-40 animate-ping rounded-full bg-violet-500/20 [animation-duration:1.6s]" />
              )}
              <span
                className={`relative flex h-32 w-32 items-center justify-center rounded-full ring-4 transition-all duration-500 ${
                  phase === "speaking"
                    ? "scale-105 ring-[var(--gold)]"
                    : phase === "listening"
                      ? "ring-emerald-400/70"
                      : "ring-white/15"
                }`}
                style={{
                  background:
                    "radial-gradient(circle at 32% 28%, #ede9fe, #c4b5fd 55%, #8b5cf6)",
                }}
              >
                <AlafiFace size={104} />
              </span>
            </div>
            <p className="mt-5 flex items-center gap-2 text-[13.5px] font-medium text-white/85">
              {phase === "listening" ? (
                <Mic className="h-4 w-4 text-emerald-400" />
              ) : phase === "speaking" ? (
                <Volume2 className="h-4 w-4 text-gold" />
              ) : null}
              {phaseText[phase]}
            </p>
          </div>

          {/* Live captions */}
          <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-end gap-3 overflow-hidden px-6 pb-4">
            {userCaption && (
              <div className="flex justify-end">
                <p className="max-w-[85%] rounded-2xl rounded-br-md bg-white/10 px-4 py-2.5 text-[15px] leading-relaxed text-white/90">
                  {userCaption}
                </p>
              </div>
            )}
            {alafiCaption && (
              <div className="flex justify-start">
                <p className="max-w-[88%] rounded-2xl rounded-bl-md px-4 py-3 text-[16.5px] font-medium leading-relaxed text-white"
                  style={{ background: "color-mix(in oklab, var(--gold) 22%, rgba(255,255,255,0.06))" }}
                >
                  {alafiCaption}
                </p>
              </div>
            )}
          </div>

          {/* Controls: mute + open full chat. That's all. */}
          <div className="mx-auto flex w-full max-w-md items-center justify-center gap-4 px-6 pb-10">
            <button
              onClick={toggleMute}
              aria-label={voiceOn ? "Mute Alafi's voice" : "Unmute Alafi's voice"}
              className={`press flex h-13 w-13 items-center justify-center rounded-full p-3.5 ring-1 ${
                voiceOn
                  ? "bg-white/8 text-white ring-white/15"
                  : "bg-[#e5484d]/20 text-[#ff8589] ring-[#e5484d]/40"
              }`}
            >
              {voiceOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
            </button>
            <button
              onClick={() => {
                closeVoice();
                navigate({ to: "/hub/alafi" });
              }}
              className="press flex items-center gap-2 rounded-full px-5 py-3.5 text-[13.5px] font-semibold text-white ring-1 ring-white/15"
              style={{ backgroundImage: "var(--gradient-primary)" }}
            >
              <MessageCircle className="h-4.5 w-4.5" />
              Chat kholo
            </button>
            <span className="flex h-13 w-13 items-center justify-center p-3.5 text-white/50">
              {phase === "listening" ? (
                <Mic className="h-5 w-5 text-emerald-400" />
              ) : (
                <MicOff className="h-5 w-5" />
              )}
            </span>
          </div>
        </div>
      )}
    </>
  );
}
