// Chat wallpaper + accent system (no backend schema — localStorage, which is
// this app's existing preference pattern: name, room codes, DPs, cover toggle
// all live there too).

// ---------------------------------------------------------------- accents
export interface Accent {
  id: string;
  label: string;
  gold: string;
  bright: string;
  dim: string;
}

export const ACCENTS: Accent[] = [
  { id: "ember", label: "Ember", gold: "#ff2e3f", bright: "#ff5b5b", dim: "#a3121c" },
  { id: "sapphire", label: "Sapphire", gold: "#2f6bff", bright: "#5b8cff", dim: "#173f9e" },
  { id: "emerald", label: "Emerald", gold: "#0e9f6e", bright: "#2fbf8f", dim: "#0a5c40" },
  { id: "violet", label: "Violet", gold: "#7c5cff", bright: "#9d85ff", dim: "#46309e" },
  { id: "amber", label: "Amber", gold: "#d9930d", bright: "#f2b13c", dim: "#7a5205" },
  { id: "teal", label: "Teal", gold: "#0e9594", bright: "#2fbdbb", dim: "#075857" },
];

const ACCENT_KEY = "ember_accent";

export function getAccent(): Accent {
  try {
    const id = localStorage.getItem(ACCENT_KEY);
    return ACCENTS.find((a) => a.id === id) ?? ACCENTS[0];
  } catch {
    return ACCENTS[0];
  }
}

/** Retint the whole app by overriding the palette's source CSS variables. */
export function applyAccent(a: Accent) {
  const root = document.documentElement.style;
  root.setProperty("--gold", a.gold);
  root.setProperty("--gold-bright", a.bright);
  root.setProperty("--gold-dim", a.dim);
  root.setProperty("--primary", a.gold);
  root.setProperty("--accent", a.gold);
  root.setProperty("--destructive", a.gold);
  root.setProperty("--ring", a.gold);
  root.setProperty("--border", `color-mix(in oklab, ${a.gold} 22%, transparent)`);
  root.setProperty("--input", `color-mix(in oklab, ${a.gold} 18%, transparent)`);
  root.setProperty("--gradient-primary", `linear-gradient(135deg, ${a.gold} 0%, ${a.bright} 100%)`);
  root.setProperty("--shadow-glow", `0 0 22px -6px color-mix(in oklab, ${a.gold} 65%, transparent)`);
  try {
    localStorage.setItem(ACCENT_KEY, a.id);
  } catch { /* ignore */ }
}

export function applyStoredAccent() {
  applyAccent(getAccent());
}

// -------------------------------------------------------------- wallpapers
export interface Wallpaper {
  id: string;
  label: string;
  /** CSS background value for the chat surface ("" = app default). */
  css: string;
  /** Swatch preview background. */
  swatch: string;
}

export const WALLPAPERS: Wallpaper[] = [
  { id: "default", label: "Default", css: "", swatch: "linear-gradient(180deg,#0b0a0d,#050506)" },
  { id: "midnight", label: "Midnight", css: "#0a0a0e", swatch: "#0a0a0e" },
  { id: "deepsea", label: "Deep Sea", css: "linear-gradient(170deg,#06121f 0%,#0a2438 55%,#061018 100%)", swatch: "linear-gradient(170deg,#06121f,#0a2438)" },
  { id: "plum", label: "Plum Dusk", css: "linear-gradient(170deg,#170a20 0%,#2a1233 55%,#0d0714 100%)", swatch: "linear-gradient(170deg,#170a20,#2a1233)" },
  { id: "forest", label: "Forest", css: "linear-gradient(170deg,#071510 0%,#0e2a1e 55%,#050d09 100%)", swatch: "linear-gradient(170deg,#071510,#0e2a1e)" },
  {
    id: "dots",
    label: "Dots",
    css: "radial-gradient(rgba(255,255,255,0.055) 1px, transparent 1.4px) 0 0/22px 22px, #0a0a0d",
    swatch: "radial-gradient(rgba(255,255,255,0.25) 1px, transparent 1.4px) 0 0/10px 10px, #0a0a0d",
  },
  {
    id: "grid",
    label: "Grid",
    css: "linear-gradient(rgba(255,255,255,0.035) 1px, transparent 1px) 0 0/100% 26px, linear-gradient(90deg, rgba(255,255,255,0.035) 1px, transparent 1px) 0 0/26px 100%, #09090c",
    swatch: "linear-gradient(rgba(255,255,255,0.18) 1px, transparent 1px) 0 0/100% 8px, linear-gradient(90deg, rgba(255,255,255,0.18) 1px, transparent 1px) 0 0/8px 100%, #09090c",
  },
];

const WP_GLOBAL_KEY = "ember_chat_wallpaper";
const wpRoomKey = (room: string) => `ember_chat_wallpaper_room_${room}`;

export interface WallpaperChoice {
  kind: "builtin" | "custom";
  id: string; // builtin id, or "custom"
  url?: string; // for custom photo
}

export function getWallpaper(room?: string | null): WallpaperChoice {
  try {
    if (room) {
      const per = localStorage.getItem(wpRoomKey(room));
      if (per) return JSON.parse(per) as WallpaperChoice;
    }
    const g = localStorage.getItem(WP_GLOBAL_KEY);
    if (g) return JSON.parse(g) as WallpaperChoice;
  } catch { /* ignore */ }
  return { kind: "builtin", id: "default" };
}

export function setWallpaper(choice: WallpaperChoice, room?: string | null, perChat = false) {
  try {
    if (perChat && room) localStorage.setItem(wpRoomKey(room), JSON.stringify(choice));
    else localStorage.setItem(WP_GLOBAL_KEY, JSON.stringify(choice));
  } catch { /* ignore */ }
}

export function clearPerChatWallpaper(room: string) {
  try {
    localStorage.removeItem(wpRoomKey(room));
  } catch { /* ignore */ }
}

/** Resolve a choice to a CSS background string ("" = default surface). */
export function wallpaperCss(choice: WallpaperChoice): string {
  if (choice.kind === "custom" && choice.url) {
    return `url("${choice.url}") center/cover no-repeat, #0a0a0d`;
  }
  return WALLPAPERS.find((w) => w.id === choice.id)?.css ?? "";
}
