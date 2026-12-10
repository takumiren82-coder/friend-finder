import { useEffect } from "react";
import {
  getSplashVariant,
  SPLASH_DURATION_MS,
  SPLASH_VIDEO_SRC,
} from "@/lib/splash";

/**
 * Pass 9: the flare animation already ends with the "N" logo +
 * "NEALTH" text revealed inside it, so the old separate wordmark
 * overlay below is a duplicate. It is switched OFF here (hide-don't-
 * delete) — flip this flag to bring the overlay back.
 */
const SHOW_WORDMARK_OVERLAY = false;

/**
 * Full-screen NEALTH splash, shown once per session after the passport
 * gate validates and before the Private Hub transition. Plays the
 * smooth 30fps MP4 of the flare logo-reveal (see lib/splash.ts); the
 * GIF sits underneath as poster/fallback. The whole overlay fades out
 * at ~3.5s, then onDone fires.
 */
export function SplashScreen({ onDone }: { onDone: () => void }) {
  const variant = getSplashVariant();

  useEffect(() => {
    const t = setTimeout(onDone, SPLASH_DURATION_MS);
    return () => clearTimeout(t);
  }, [onDone]);

  return (
    <div className="animate-splash-out fixed inset-0 z-[110] flex items-center justify-center overflow-hidden bg-black">
      <img
        src={variant.src}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
      />
      <video
        src={SPLASH_VIDEO_SRC}
        poster={variant.src}
        autoPlay
        muted
        playsInline
        className="absolute inset-0 h-full w-full object-cover"
      />
      {SHOW_WORDMARK_OVERLAY && (
        <h1 className="animate-splash-word font-heading relative text-6xl font-extrabold tracking-[0.22em] text-white drop-shadow-[0_0_30px_rgba(139,92,246,0.65)]">
          NEALTH
        </h1>
      )}
    </div>
  );
}
