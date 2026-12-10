// UI preferences (Pass 3, 2026-12-08) — app-wide comfort & safety settings
// that actually DO something: text size, reduced motion, high contrast,
// haptic tap feedback and a PIN app-lock for the hub.
import { useLocalState } from "@/lib/extras-store";

export type FontScale = "s" | "m" | "l" | "xl";

export interface UiPrefs {
  fontScale: FontScale;
  reduceMotion: boolean;
  highContrast: boolean;
  haptics: boolean;
  appLock: boolean;
  pinHash: string | null;
}

export const PREFS_KEY = "nealth_ui_prefs_v1";
export const DEFAULT_PREFS: UiPrefs = {
  fontScale: "m",
  reduceMotion: false,
  highContrast: false,
  haptics: false,
  appLock: false,
  pinHash: null,
};

export function useUiPrefs(): [UiPrefs, (v: UiPrefs | ((p: UiPrefs) => UiPrefs)) => void] {
  return useLocalState<UiPrefs>(PREFS_KEY, DEFAULT_PREFS);
}

/** Tiny non-crypto hash — the PIN only guards the local UI, not data. */
export function hashPin(pin: string): string {
  let h = 5381;
  for (let i = 0; i < pin.length; i++) h = ((h << 5) + h + pin.charCodeAt(i)) >>> 0;
  return `p${h.toString(36)}`;
}

const FONT_PX: Record<FontScale, string> = { s: "14.5px", m: "16px", l: "17.5px", xl: "19px" };

/** Apply prefs to the document root (CSS in styles.css keys off these). */
export function applyUiPrefs(p: UiPrefs) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.style.fontSize = FONT_PX[p.fontScale];
  root.dataset.motion = p.reduceMotion ? "reduced" : "full";
  root.dataset.contrast = p.highContrast ? "high" : "normal";
}

/** One soft vibration tick for press feedback (Android Chrome). */
export function hapticTick() {
  try {
    if (localStorage.getItem(PREFS_KEY)?.includes('"haptics":true')) {
      navigator.vibrate?.(10);
    }
  } catch {
    /* ignore */
  }
}

export const UNLOCK_KEY = "nealth_unlocked_session";
export function isUnlocked(): boolean {
  try {
    return sessionStorage.getItem(UNLOCK_KEY) === "1";
  } catch {
    return false;
  }
}
export function setUnlocked() {
  try {
    sessionStorage.setItem(UNLOCK_KEY, "1");
  } catch {
    /* ignore */
  }
}
/** Re-arm the PIN lock (Pass 12, 2026-12-10): the unlock flag must die
 * whenever the hub is left (Panic / Log Out) and whenever access is freshly
 * granted at the gate — otherwise one unlock silently lasted the whole
 * browser session and the PIN was never asked again on re-entry. */
export function clearUnlocked() {
  try {
    sessionStorage.removeItem(UNLOCK_KEY);
  } catch {
    /* ignore */
  }
}
