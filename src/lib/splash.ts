// Splash screen (post-gate logo animation) — variant config.
//
// The splash shows once per session right after the passport gate
// validates, before the Private Hub opens (Instagram-style app-open
// animation).
//
// Pass 9 (user instruction): only ONE variant runs for now — "flare"
// (black background, purple glow) on EVERY theme. The variant table and
// the theme-preset store stay in place (hide-don't-delete); premium-based
// switching is parked, not removed. To re-enable it later, restore the
// preset switch in getSplashVariant():
//
//   Default (Black)  -> "flare"  (purple glow flare GIF)
//   Purple Premium   -> "purple" (purple space/horizon GIF)
//   Pink Premium     -> "purple" (reused — no separate pink asset yet)
//
// To add a variant later, drop the GIF in public/ and extend
// SPLASH_VARIANTS below.

export interface SplashVariant {
  id: string;
  src: string;
}

export const SPLASH_VARIANTS: Record<string, SplashVariant> = {
  flare: { id: "flare", src: "/splash-flare.gif" },
  purple: { id: "purple", src: "/splash-purple.gif" },
};

/** Total on-screen time of the splash, fade-out included. */
export const SPLASH_DURATION_MS = 3500;

/**
 * Smooth 30fps MP4 version of the flare reveal (ffmpeg minterpolate
 * from the GIF, ~3.4s). The GIF stays as poster/fallback underneath.
 * NOTE: the animation itself ends with the "N" logo + "NEALTH" text
 * reveal baked in — no separate wordmark overlay is needed (Pass 9).
 */
export const SPLASH_VIDEO_SRC = "/splash-logo.mp4";

const SHOWN_KEY = "nealth_splash_shown";

export function getSplashVariant(): SplashVariant {
  // Pass 9: fixed to "flare" for all themes (see header note). Premium
  // switching will be re-enabled here when the user asks for it.
  return SPLASH_VARIANTS.flare;
}

/** True when the splash already played in this browser session. */
export function splashAlreadyShown(): boolean {
  try {
    return sessionStorage.getItem(SHOWN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markSplashShown(): void {
  try {
    sessionStorage.setItem(SHOWN_KEY, "1");
  } catch {
    /* ignore */
  }
}
