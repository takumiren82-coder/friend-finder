import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import type { YtHandle } from "./YouTubePlayer";
import { driveEmbedUrl, driveStreamUrl, parseDriveId } from "@/lib/watch";

// Google Drive player for Watch Together, exposing the exact same
// imperative handle as the YouTube / Gallery players so the room drives
// all three sources through one sync protocol.
//
// Two modes:
//  • "stream" (preferred): a native <video> on Drive's direct-download
//    URL. Full sync — play / pause / seek all work exactly like the
//    Private Gallery player, and long movies stream via range requests
//    while the file itself stays on Drive (no 25 MB gallery cap).
//  • "embed" (fallback): Drive refuses the direct stream for big files
//    (it serves a virus-scan HTML page instead of the video), so we drop
//    to the /preview iframe. An iframe exposes no playback API, so in
//    this mode the handle only tracks an estimated clock — real play /
//    pause happens inside the embed, by each viewer. The room is told
//    via onModeChange so it can let taps reach the iframe, and a note
//    under the player says sync is approximate.
//
// Seeks and plays requested before metadata arrives are queued and
// applied on loadedmetadata, same as the Gallery player.

interface Props {
  fileId: string;
  onReady?: () => void;
  /** 1 = playing, 2 = paused, 0 = ended, 3 = buffering — mirrors YouTube. */
  onStateChange?: (state: number) => void;
  onError?: () => void;
  /** Fires when the player switches between "stream" and "embed". */
  onModeChange?: (mode: "stream" | "embed") => void;
  className?: string;
}

type Mode = "stream" | "embed";

// How long to wait for the direct stream's metadata before assuming
// Drive blocked it and falling back to the preview embed.
const STREAM_TIMEOUT_MS = 12000;

export const DrivePlayer = forwardRef<YtHandle, Props>(function DrivePlayer(
  { fileId, onReady, onStateChange, onError, onModeChange, className },
  ref,
) {
  const [id, setId] = useState(fileId);
  const [mode, setMode] = useState<Mode>("stream");
  const idRef = useRef(fileId);
  const modeRef = useRef<Mode>("stream");
  const elRef = useRef<HTMLVideoElement>(null);
  const readyRef = useRef(false);
  const readyFiredRef = useRef(false);
  const pendingSeek = useRef<number | null>(null);
  const pendingPlay = useRef(false);
  const fallTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Embed-mode clock: the iframe can't be driven, so we only estimate
  // where playback "should" be for the room's progress display.
  const clockBase = useRef(0);
  const clockStart = useRef(0);
  const clockPlaying = useRef(false);
  const cbReady = useRef(onReady);
  const cbState = useRef(onStateChange);
  const cbError = useRef(onError);
  const cbMode = useRef(onModeChange);
  cbReady.current = onReady;
  cbState.current = onStateChange;
  cbError.current = onError;
  cbMode.current = onModeChange;

  const setModeBoth = (m: Mode) => {
    if (modeRef.current === m) return;
    modeRef.current = m;
    setMode(m);
    cbMode.current?.(m);
  };

  const fireReady = () => {
    if (readyFiredRef.current) return;
    readyFiredRef.current = true;
    cbReady.current?.();
  };

  const clockNow = () =>
    clockBase.current +
    (clockPlaying.current ? (Date.now() - clockStart.current) / 1000 : 0);

  const clockPlay = () => {
    if (clockPlaying.current) return;
    clockPlaying.current = true;
    clockStart.current = Date.now();
    cbState.current?.(1);
  };

  const clockPause = () => {
    if (!clockPlaying.current) return;
    clockBase.current = clockNow();
    clockPlaying.current = false;
    cbState.current?.(2);
  };

  const clockSeek = (s: number) => {
    clockBase.current = s;
    if (clockPlaying.current) clockStart.current = Date.now();
  };

  const applyPending = () => {
    const el = elRef.current;
    if (!el) return;
    if (pendingSeek.current !== null) {
      try {
        el.currentTime = pendingSeek.current;
      } catch {
        /* ignore */
      }
      pendingSeek.current = null;
    }
    if (pendingPlay.current) {
      pendingPlay.current = false;
      void el.play().catch(() => {
        /* autoplay policy — the room's tap-to-start / watchdog retries */
      });
    }
  };

  // A new fileId prop (fresh mount for another Drive video): restart in
  // stream mode and retry the direct stream for the new file.
  useEffect(() => {
    if (fileId === idRef.current) return;
    idRef.current = fileId;
    setId(fileId);
    readyRef.current = false;
    clockBase.current = 0;
    clockPlaying.current = false;
    setModeBoth("stream");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileId]);

  // (Re)point the element at the current file while in stream mode, and
  // arm the blocked-stream fallback timer.
  useEffect(() => {
    if (mode !== "stream") return;
    const el = elRef.current;
    if (!el) return;
    const url = driveStreamUrl(id);
    if (el.src !== url) {
      readyRef.current = false;
      el.src = url;
      el.load();
    }
    if (fallTimer.current) clearTimeout(fallTimer.current);
    fallTimer.current = setTimeout(() => {
      if (!readyRef.current) setModeBoth("embed");
    }, STREAM_TIMEOUT_MS);
    return () => {
      if (fallTimer.current) clearTimeout(fallTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, id]);

  useImperativeHandle(
    ref,
    (): YtHandle => ({
      play: () => {
        if (modeRef.current === "embed") return clockPlay();
        const el = elRef.current;
        if (!el) return;
        if (!readyRef.current) {
          pendingPlay.current = true;
          return;
        }
        void el.play().catch(() => {
          /* ignore */
        });
      },
      pause: () => {
        if (modeRef.current === "embed") return clockPause();
        pendingPlay.current = false;
        elRef.current?.pause();
      },
      seek: (s) => {
        if (modeRef.current === "embed") return clockSeek(s);
        const el = elRef.current;
        if (!el) return;
        if (!readyRef.current) {
          pendingSeek.current = s;
          return;
        }
        try {
          el.currentTime = s;
        } catch {
          /* ignore */
        }
      },
      getTime: () => {
        if (modeRef.current === "embed") return clockNow();
        return elRef.current?.currentTime ?? 0;
      },
      getDuration: () => {
        if (modeRef.current === "embed") return 0;
        const d = elRef.current?.duration ?? 0;
        return Number.isFinite(d) ? d : 0;
      },
      isPlaying: () => {
        if (modeRef.current === "embed") return clockPlaying.current;
        const el = elRef.current;
        return !!el && !el.paused && !el.ended;
      },
      load: (idOrUrl, startAt = 0) => {
        const next = parseDriveId(idOrUrl);
        if (!next) return;
        if (next !== idRef.current) {
          // New file: retry the direct stream first, queue the start.
          idRef.current = next;
          setId(next);
          readyRef.current = false;
          pendingSeek.current = startAt;
          pendingPlay.current = true;
          clockSeek(startAt);
          clockPlaying.current = false;
          setModeBoth("stream");
          return;
        }
        if (modeRef.current === "embed") {
          clockSeek(startAt);
          clockPlay();
          return;
        }
        const el = elRef.current;
        if (!el) return;
        pendingSeek.current = startAt;
        pendingPlay.current = true;
        if (readyRef.current) applyPending();
      },
      mute: () => {
        if (modeRef.current === "embed") return;
        const el = elRef.current;
        if (el) el.muted = true;
      },
      unMute: () => {
        if (modeRef.current === "embed") return;
        const el = elRef.current;
        if (el) el.muted = false;
      },
      isMuted: () => {
        if (modeRef.current === "embed") return false;
        return elRef.current?.muted ?? false;
      },
      setVolume: (v) => {
        if (modeRef.current === "embed") return;
        const el = elRef.current;
        if (el) el.volume = Math.min(1, Math.max(0, v / 100));
      },
    }),
    [],
  );

  if (mode === "embed") {
    return (
      <div className={`relative ${className ?? "h-full w-full bg-black"}`}>
        <iframe
          key={id}
          src={driveEmbedUrl(id)}
          title="Google Drive video"
          className="h-full w-full"
          allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
          allowFullScreen
          onLoad={fireReady}
        />
        <p className="pointer-events-none absolute inset-x-3 bottom-2 rounded-full bg-black/65 px-3 py-1 text-center text-[10.5px] leading-snug text-neutral-200">
          Drive preview mode — sync approximate hai, sab apne player mein play
          dabakar host ke saath chalao.
        </p>
      </div>
    );
  }

  return (
    <video
      ref={elRef}
      src={driveStreamUrl(id)}
      playsInline
      preload="metadata"
      className={className ?? "h-full w-full bg-black object-contain"}
      onLoadedMetadata={() => {
        readyRef.current = true;
        if (fallTimer.current) clearTimeout(fallTimer.current);
        applyPending();
        fireReady();
      }}
      onPlay={() => cbState.current?.(1)}
      onPlaying={() => cbState.current?.(1)}
      onPause={() => cbState.current?.(2)}
      onEnded={() => cbState.current?.(0)}
      onWaiting={() => cbState.current?.(3)}
      onError={() => {
        // Direct stream refused or died (scan page / not shared / bad
        // file) — fall back to the preview embed instead of dying.
        setModeBoth("embed");
      }}
    />
  );
});
