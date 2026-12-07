import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { pseudoWaveform, waveformFromUrl } from "@/lib/chat-media";

interface Props {
  url: string;
  mine: boolean;
  /** Duration in ms if the sender recorded it. */
  durationMs?: number;
  seed: string;
}

const SPEEDS = [1, 1.5, 2] as const;
const BARS = 36;

function fmt(sec: number) {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** Messenger-style voice note: round play/pause, waveform with progress
 *  fill, duration label and a 1x/1.5x/2x speed toggle. The waveform is the
 *  real decoded audio when possible, a stable pseudo-waveform otherwise. */
export function VoiceNote({ url, mine, durationMs, seed }: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(durationMs ? durationMs / 1000 : 0);
  const [speedIdx, setSpeedIdx] = useState(0);
  const [bars, setBars] = useState<number[]>(() => pseudoWaveform(seed, BARS));

  useEffect(() => {
    let live = true;
    waveformFromUrl(url, BARS).then((w) => {
      if (live && w) setBars(w);
    });
    return () => {
      live = false;
    };
  }, [url]);

  const progress = dur > 0 ? Math.min(1, cur / dur) : 0;
  const filled = Math.floor(progress * BARS);

  const toggle = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => {});
    else a.pause();
  };

  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = audioRef.current;
    if (!a || !dur) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    a.currentTime = ratio * dur;
    setCur(a.currentTime);
  };

  const cycleSpeed = () => {
    const next = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(next);
    if (audioRef.current) audioRef.current.playbackRate = SPEEDS[next];
  };

  return (
    <div className="flex items-center gap-2.5 py-0.5" style={{ minWidth: 218 }}>
      <button
        onClick={toggle}
        aria-label={playing ? "Pause voice message" : "Play voice message"}
        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ring-1 ring-white/25 transition-transform active:scale-95 ${
          mine ? "vn-play-mine text-[#c40f1d]" : "vn-play text-white"
        }`}
      >
        {playing ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex h-8 cursor-pointer items-center gap-[2.5px]" onClick={seek} role="presentation">
          {bars.map((v, i) => (
            <span
              key={i}
              className={`w-[3px] shrink-0 rounded-full transition-colors ${
                i < filled ? (mine ? "bg-white" : "bg-primary") : mine ? "bg-white/40" : "bg-white/25"
              }`}
              style={{ height: `${Math.max(15, v * 100)}%` }}
            />
          ))}
        </div>
        <div className={`flex items-center justify-between text-[10px] font-medium tabular-nums ${mine ? "text-white/85" : "text-muted-foreground"}`}>
          <span>{playing || cur > 0 ? fmt(cur) : fmt(dur)}</span>
          <span>{dur > 0 && (playing || cur > 0) ? fmt(dur) : ""}</span>
        </div>
      </div>

      <button
        onClick={cycleSpeed}
        aria-label="Playback speed"
        className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold tabular-nums ${
          mine ? "bg-white/20 text-white" : "bg-white/10 text-foreground"
        }`}
      >
        {SPEEDS[speedIdx]}x
      </button>

      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCur(0);
        }}
        onTimeUpdate={(e) => setCur(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => {
          if (isFinite(e.currentTarget.duration)) setDur(e.currentTarget.duration);
        }}
      />
    </div>
  );
}
