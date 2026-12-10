import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Copy,
  Play,
  Send,
  Settings2,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AlafiFace } from "@/components/Alafi";
import { askAlafi, type AlafiMsg } from "@/lib/alafi-chat";
import {
  ALAFI_LANG_KEY,
  ALAFI_RATE_KEY,
  ALAFI_VOICE_KEY,
  speakAlafi,
  stopAlafiSpeech,
  type AlafiLangSetting,
} from "@/lib/alafi-voice";
import { showToast } from "@/lib/toast";

// Alafi — full chat screen (her "control room"), reached from the pinned
// Alafi conversation at the top of the Chats list. Same brain as the orb
// (lib/alafi-chat), same neural voice (lib/alafi-voice). ALL her settings
// live here: voice on/off, Hindi/English, voice speed, voice preview,
// brain status, clear history. The orb stays the quick voice mode.

const CHAT_KEY = "nealth_alafi_chat_v1";

const GREETING: AlafiMsg = {
  role: "assistant",
  content:
    "Hellooo! 🌸 Main Alafi hoon, NEALTH ki apni AI dost. App ke baare mein kuch bhi poochho — Reels, Watch Party, Stories, Themes — ya bas baat karo!",
};

const ACTION_CHIPS = [
  { label: "🪙 Coin", prompt: "Flip a coin" },
  { label: "🎲 Dice", prompt: "Roll a dice" },
  { label: "🧮 12+7", prompt: "12+7" },
  { label: "😂 Joke", prompt: "Tell me a joke" },
  { label: "✨ Quote", prompt: "Motivational quote" },
];

const CHIPS: Record<AlafiLangSetting, string[]> = {
  hi: ["Reels kaise kholun?", "Watch Party kaise join karun?", "Theme kaise badlun?", "Panic button kya hai?"],
  en: ["How do I open Reels?", "How do I join a Watch Party?", "How do I change the theme?", "What is the Panic Button?"],
};

function loadChat(): AlafiMsg[] {
  try {
    const raw = localStorage.getItem(CHAT_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AlafiMsg[];
      if (Array.isArray(parsed) && parsed.length) return parsed.slice(-60);
    }
  } catch {
    /* ignore */
  }
  return [GREETING];
}

export const Route = createFileRoute("/hub/alafi")({
  component: AlafiChatPage,
});

function AlafiChatPage() {
  const navigate = useNavigate();
  const [msgs, setMsgs] = useState<AlafiMsg[]>(() => loadChat());
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [brain, setBrain] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [lang, setLang] = useState<AlafiLangSetting>(() => {
    try {
      return localStorage.getItem(ALAFI_LANG_KEY) === "en" ? "en" : "hi";
    } catch {
      return "hi";
    }
  });
  const [voiceOn, setVoiceOn] = useState(() => {
    try {
      return localStorage.getItem(ALAFI_VOICE_KEY) !== "off";
    } catch {
      return true;
    }
  });
  const [rate, setRate] = useState(() => {
    try {
      const v = Number(localStorage.getItem(ALAFI_RATE_KEY));
      return v >= 0.8 && v <= 1.3 ? v : 1.02;
    } catch {
      return 1.02;
    }
  });
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs]);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_KEY, JSON.stringify(msgs.slice(-60)));
    } catch {
      /* ignore */
    }
  }, [msgs]);

  const send = useCallback(
    async (raw?: string) => {
      const text = (raw ?? input).trim();
      if (!text || busy) return;
      setInput("");
      const next = [...msgs, { role: "user" as const, content: text }];
      setMsgs(next);
      setBusy(true);
      const { reply, brain: b } = await askAlafi(next, lang);
      setBrain(b);
      setMsgs((p) => [...p, { role: "assistant", content: reply }]);
      setBusy(false);
      if (voiceOn) speakAlafi(reply, lang, rate);
    },
    [input, msgs, busy, lang, voiceOn, rate],
  );

  const previewVoice = () => {
    speakAlafi(
      lang === "hi"
        ? "Namaste! Main Alafi hoon. Ye meri asli awaaz hai — kaisi lagi?"
        : "Hello! I am Alafi. This is my real voice — how do I sound?",
      lang,
      rate,
    );
  };

  return (
    <div className="hub-screen-bg flex h-[100dvh] flex-col">
      {/* Header */}
      <header className="flex shrink-0 items-center gap-3 px-4 pb-3 pt-5">
        <button
          type="button"
          aria-label="Back"
          onClick={() => navigate({ to: "/hub" })}
          className="icon-btn press"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-gradient-to-br from-violet-300 to-purple-600 ring-1 ring-[var(--gold)]/60">
          <AlafiFace size={38} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="flex items-center gap-1.5 font-heading text-[15.5px] font-semibold text-foreground">
            Alafi
            <span className="rounded-full bg-[var(--gold)]/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-gold">
              AI Assistant
            </span>
          </p>
          <p className="text-[11.5px] text-muted-foreground">
            {brain === "workers-ai"
              ? "Online brain · Workers AI"
              : brain === "offline"
                ? "Offline brain · on-device"
                : "NEALTH ki dost 🌸 · neural awaaz"}
          </p>
        </div>
        <button
          onClick={() => {
            const nv = !voiceOn;
            setVoiceOn(nv);
            try {
              localStorage.setItem(ALAFI_VOICE_KEY, nv ? "on" : "off");
            } catch {
              /* ignore */
            }
            if (!nv) stopAlafiSpeech();
          }}
          aria-label="Toggle voice"
          className="rounded-full p-2 text-muted-foreground hover:bg-white/5 hover:text-foreground"
        >
          {voiceOn ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
        </button>
        <button
          onClick={() => setShowSettings((v) => !v)}
          aria-label="Alafi settings"
          className="rounded-full p-2 text-muted-foreground hover:bg-white/5 hover:text-foreground"
        >
          <Settings2 className="h-5 w-5" />
        </button>
      </header>

      {/* Settings — her control room */}
      {showSettings && (
        <div className="premium-sheet mx-4 mb-2 shrink-0 rounded-3xl border border-border px-4 py-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Alafi ki settings
          </p>

          <p className="mt-3 text-[12px] font-medium text-foreground">Bhasha / Language</p>
          <div className="mt-1.5 flex gap-2">
            {(["hi", "en"] as const).map((l) => (
              <button
                key={l}
                onClick={() => {
                  setLang(l);
                  try {
                    localStorage.setItem(ALAFI_LANG_KEY, l);
                  } catch {
                    /* ignore */
                  }
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  lang === l ? "gold-btn text-white" : "bg-white/5 text-muted-foreground ring-1 ring-border"
                }`}
              >
                {l === "hi" ? "हिंदी (Default)" : "English"}
              </button>
            ))}
          </div>

          <div className="mt-3.5 flex items-center gap-3">
            <span className="shrink-0 text-[12px] font-medium text-foreground">
              Voice speed · {rate.toFixed(2)}×
            </span>
            <input
              type="range"
              min={0.8}
              max={1.3}
              step={0.05}
              value={rate}
              onChange={(e) => {
                const v = Number(e.target.value);
                setRate(v);
                try {
                  localStorage.setItem(ALAFI_RATE_KEY, String(v));
                } catch {
                  /* ignore */
                }
              }}
              className="min-w-0 flex-1 accent-[var(--gold)]"
              aria-label="Voice speed"
            />
          </div>

          <div className="mt-3.5 flex flex-wrap gap-2">
            <button
              onClick={previewVoice}
              className="press flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold text-white"
              style={{ backgroundImage: "var(--gradient-primary)" }}
            >
              <Play className="h-3.5 w-3.5" /> Awaaz sun ke dekho
            </button>
            <button
              onClick={() => {
                stopAlafiSpeech();
                setMsgs([GREETING]);
                setBrain(null);
                showToast("Alafi ki chat saaf ho gayi 🌸");
              }}
              className="press flex items-center gap-1.5 rounded-full bg-white/5 px-3.5 py-2 text-xs font-semibold text-muted-foreground ring-1 ring-border"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear history
            </button>
          </div>

          <p className="mt-3 text-[11.5px] leading-relaxed text-muted-foreground">
            Brain: {brain === "workers-ai" ? "Online (Workers AI) — asli AI jawab" : brain === "offline" ? "Offline (on-device) — app guide se jawab" : "abhi test nahi hua — kuch poochho, status yahin dikhega"}.
            Awaaz: neural voice (server) — Hindi mein Swara, English mein Neerja. Orb wala
            voice mode bhi yahi settings use karta hai.
          </p>
        </div>
      )}

      {/* Messages */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
        {msgs.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[82%] px-3.5 py-2.5 text-[14px] leading-relaxed ${
                m.role === "user"
                  ? "ember-msg ember-msg-unseen text-white"
                  : "hub-bubble-theirs rounded-2xl rounded-bl-md text-foreground"
              }`}
            >
              <p className="whitespace-pre-wrap break-words">{m.content}</p>
              {m.role === "assistant" && (
                <span className="mt-1 flex gap-3">
                  <button
                    onClick={() => {
                      try {
                        void navigator.clipboard?.writeText(m.content);
                        showToast("Copied 📋");
                      } catch {
                        /* ignore */
                      }
                    }}
                    aria-label="Copy reply"
                    className="flex items-center gap-1 text-[10.5px] font-medium text-muted-foreground transition hover:text-foreground"
                  >
                    <Copy className="h-3 w-3" /> Copy
                  </button>
                  <button
                    onClick={() => speakAlafi(m.content, lang, rate)}
                    aria-label="Listen to reply"
                    className="flex items-center gap-1 text-[10.5px] font-medium text-muted-foreground transition hover:text-foreground"
                  >
                    <Volume2 className="h-3 w-3" /> Suno
                  </button>
                </span>
              )}
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="hub-bubble-theirs flex items-center gap-1.5 rounded-2xl rounded-bl-md px-3.5 py-3">
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:0ms]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:120ms]" />
              <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-muted-foreground [animation-delay:240ms]" />
            </div>
          </div>
        )}
      </div>

      {/* Quick chips */}
      <div className="flex shrink-0 gap-1.5 overflow-x-auto px-4 pb-1.5 [scrollbar-width:none]">
        {ACTION_CHIPS.map((c) => (
          <button
            key={c.label}
            onClick={() => void send(c.prompt)}
            className="press shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-semibold text-white ring-1 ring-white/15"
            style={{ backgroundImage: "var(--gradient-primary)" }}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="flex shrink-0 gap-1.5 overflow-x-auto px-4 pb-2 [scrollbar-width:none]">
        {CHIPS[lang].map((c) => (
          <button
            key={c}
            onClick={() => void send(c)}
            className="shrink-0 rounded-full bg-white/5 px-3 py-1.5 text-[11.5px] font-medium text-foreground ring-1 ring-border transition hover:bg-white/10"
          >
            {c}
          </button>
        ))}
      </div>

      {/* Composer */}
      <div className="flex shrink-0 items-center gap-2 px-4 pb-6 pt-1">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void send()}
          placeholder={lang === "hi" ? "Alafi se kuch poochho…" : "Ask Alafi anything…"}
          className="min-w-0 flex-1 rounded-full border border-border/60 bg-card/60 px-4 py-3 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-[var(--gold)]"
        />
        <button
          onClick={() => void send()}
          disabled={busy || !input.trim()}
          aria-label="Send to Alafi"
          className="gold-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-white disabled:opacity-40"
        >
          <Send className="h-4.5 w-4.5" />
        </button>
      </div>
    </div>
  );
}
