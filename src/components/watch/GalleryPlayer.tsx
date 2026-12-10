import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import type { YtHandle } from "./YouTubePlayer";

// Native <video> player for Private Gallery files, exposing the exact same
// imperative handle as the YouTube player so the Watch Together room can
// drive both through one sync protocol (load / play / pause / seek /
// getTime / isPlaying / mute …).
//
// Long files (1–3 hour movies) are safe: the element uses
// preload="metadata", so the browser streams via HTTP range requests and
// only downloads the parts being watched — never the whole file up front.
//
// load() accepts either a direct file URL (gallery picks pass the URL) or
// any other id, in which case the current `src` prop is used. Seeks and
// plays requested before metadata arrives are queued and applied on
// loadedmetadata, so early sync calls from the room are never lost.

interface Props {
  src: string;
  onReady?: () => void;
  /** 1 = playing, 2 = paused, 0 = ended, 3 = buffering — mirrors YouTube. */
  onStateChange?: (state: number) => void;
  onError?: () => void;
  className?: string;
}

export const GalleryPlayer = forwardRef<YtHandle, Props>(function GalleryPlayer(
  { src, onReady, onStateChange, onError, className },
  ref,
) {
  const elRef = useRef<HTMLVideoElement>(null);
  const srcRef = useRef(src);
  srcRef.current = src;
  const readyRef = useRef(false);
  const readyFiredRef = useRef(false);
  const pendingSeek = useRef<number | null>(null);
  const pendingPlay = useRef(false);
  const cbReady = useRef(onReady);
  const cbState = useRef(onStateChange);
  const cbError = useRef(onError);
  cbReady.current = onReady;
  cbState.current = onStateChange;
  cbError.current = onError;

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

  // (Re)point the element whenever the src prop changes.
  useEffect(() => {
    const el = elRef.current;
    if (!el || !src) return;
    if (el.src !== src) {
      readyRef.current = false;
      el.src = src;
      el.load();
    }
  }, [src]);

  useImperativeHandle(
    ref,
    (): YtHandle => ({
      play: () => {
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
        pendingPlay.current = false;
        elRef.current?.pause();
      },
      seek: (s) => {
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
      getTime: () => elRef.current?.currentTime ?? 0,
      getDuration: () => {
        const d = elRef.current?.duration ?? 0;
        return Number.isFinite(d) ? d : 0;
      },
      isPlaying: () => {
        const el = elRef.current;
        return !!el && !el.paused && !el.ended;
      },
      load: (idOrUrl, startAt = 0) => {
        const el = elRef.current;
        if (!el) return;
        const url = /^https?:\/\//i.test(idOrUrl) ? idOrUrl : srcRef.current;
        pendingSeek.current = startAt;
        pendingPlay.current = true;
        if (url && el.src !== url) {
          readyRef.current = false;
          el.src = url;
          el.load();
          return; // pending seek/play apply on loadedmetadata
        }
        if (readyRef.current) applyPending();
      },
      mute: () => {
        const el = elRef.current;
        if (el) el.muted = true;
      },
      unMute: () => {
        const el = elRef.current;
        if (el) el.muted = false;
      },
      isMuted: () => elRef.current?.muted ?? false,
      setVolume: (v) => {
        const el = elRef.current;
        if (el) el.volume = Math.min(1, Math.max(0, v / 100));
      },
    }),
    [],
  );

  return (
    <video
      ref={elRef}
      src={src}
      playsInline
      preload="metadata"
      className={className ?? "h-full w-full bg-black object-contain"}
      onLoadedMetadata={() => {
        readyRef.current = true;
        applyPending();
        if (!readyFiredRef.current) {
          readyFiredRef.current = true;
          cbReady.current?.();
        }
      }}
      onPlay={() => cbState.current?.(1)}
      onPlaying={() => cbState.current?.(1)}
      onPause={() => cbState.current?.(2)}
      onEnded={() => cbState.current?.(0)}
      onWaiting={() => cbState.current?.(3)}
      onError={() => cbError.current?.()}
    />
  );
});
