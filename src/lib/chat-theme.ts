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
  { id: "teal", label: "Teal", gold: "#14b8a6", bright: "#22d3ee", dim: "#0f766e" },
  { id: "sakura", label: "Sakura", gold: "#ff5c8a", bright: "#ff8fab", dim: "#b0234f" },
];

// v4 keys: the Premium Themes rebuild (black Default + purple/pink
// premium) changed the default accent to violet. Versioning the keys means
// a device that stored an older default (ember red, gold, then teal) picks
// up the new violet default once, instead of the stale stored value masking
// the redesign; the picker keeps working as before.
const ACCENT_KEY = "ember_accent_v4";

const DEFAULT_ACCENT: Accent =
  ACCENTS.find((a) => a.id === "violet") ?? ACCENTS[0];

export function getAccent(): Accent {
  try {
    const id = localStorage.getItem(ACCENT_KEY);
    return ACCENTS.find((a) => a.id === id) ?? DEFAULT_ACCENT;
  } catch {
    return DEFAULT_ACCENT;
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
  // Restore the active preset's surfaces first (if any), then the accent on
  // top — a custom accent picked after a preset overrides the accent only and
  // must not wipe the preset's surface story.
  const preset = getStoredPreset();
  if (preset) applyPresetSurfaces(preset);
  // Decor layer hook (styles.css): premium themes get their glow/floral
  // backdrop from this attribute; no stored preset = the black Default.
  try {
    document.documentElement.dataset.appTheme = preset?.id ?? DEFAULT_PRESET.id;
  } catch { /* ignore */ }
  const accent = getAccent();
  applyAccent(accent);
  if (preset && preset.accent.id === accent.id) applyPresetGradient(preset);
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
  {
    id: "obsidian",
    label: "Obsidian",
    css: "radial-gradient(120% 60% at 50% 0%, rgba(20,184,166,0.10), transparent 60%), linear-gradient(180deg,#06231f 0%,#02120f 100%)",
    swatch: "radial-gradient(120% 60% at 50% 0%, rgba(20,184,166,0.35), transparent 60%), linear-gradient(180deg,#06231f,#02120f)",
  },
  {
    id: "abyss",
    label: "Abyss Teal",
    css: "radial-gradient(110% 55% at 50% 0%, rgba(47,189,187,0.08), transparent 60%), linear-gradient(170deg,#03211f 0%,#06302c 55%,#02100e 100%)",
    swatch: "radial-gradient(110% 55% at 50% 0%, rgba(47,189,187,0.30), transparent 60%), linear-gradient(170deg,#03211f,#06302c)",
  },
  {
    id: "nebula",
    label: "Nebula",
    css: "radial-gradient(100% 55% at 85% 0%, rgba(255,77,157,0.10), transparent 55%), radial-gradient(120% 60% at 10% 0%, rgba(124,92,255,0.15), transparent 60%), linear-gradient(180deg,#08060f 0%,#050409 100%)",
    swatch: "radial-gradient(100% 55% at 85% 0%, rgba(255,77,157,0.35), transparent 55%), radial-gradient(120% 60% at 10% 0%, rgba(124,92,255,0.40), transparent 60%), linear-gradient(180deg,#08060f,#050409)",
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

// --------------------------------------------------------- theme presets
// A preset sits ABOVE the accent system: picking one sets its surface story
// (app background / cards / sheets), its accent, a signature gradient for
// primary buttons + active states, and a matching default chat wallpaper.
// Picking a custom accent afterwards overrides the accent only — the preset's
// surfaces stay. Colour stories are an original mix: near-black surfaces and
// a single electric accent (Pinterest pattern research) with the mood of the
// user's own reference boards — gold-on-black, deep teal, violet-pink neon —
// without copying any reference branding or layout. (Gold was dropped as a
// story at the user's direction — Deep Teal is the default, Violet Neon the
// alternate.)
export interface ThemePreset {
  id: string;
  label: string;
  tagline: string;
  /** Premium themes show the crown / "Unlock with Plus" treatment. */
  premium?: boolean;
  accent: Accent;
  /** App-wide surface variables. */
  surfaces: {
    background: string;
    card: string;
    popover: string;
    secondary: string;
    muted: string;
  };
  /** Signature gradient for --gradient-primary (sheen on primary actions). */
  gradient: string;
  /** Built-in wallpaper applied globally when the preset is picked. */
  wallpaperId: string;
  /** Mini scene background for the picker card. */
  preview: string;
}

const violetAccent = ACCENTS.find((a) => a.id === "violet") ?? ACCENTS[0];
const sakuraAccent = ACCENTS.find((a) => a.id === "sakura") ?? ACCENTS[0];

// 2026-12-08 "Premium Themes" rebuild: the theme set is now an exact match
// of the user's reference photo — a black Default theme plus two premium
// variants (Purple Premium, Pink Premium/sakura) presented under
// "Premium Themes — Unlock with Plus". Deep Teal / Violet Neon are retired
// (user: "sab photo ko goli maar", exact clone of the new photo only).
export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "default-black",
    label: "Default Theme",
    tagline: "Clean. Simple. Timeless.",
    accent: violetAccent,
    surfaces: {
      background: "#050507",
      card: "#101014",
      popover: "#121216",
      secondary: "#17171d",
      muted: "#0b0b0f",
    },
    gradient: "linear-gradient(135deg, #7c5cff 0%, #a855f7 55%, #c44dff 100%)",
    wallpaperId: "default",
    preview:
      "url(\"https://images.unsplash.com/photo-1470252649378-9c29740c9fa8?auto=format&fit=crop&w=700&q=70\") center/cover, linear-gradient(165deg,#101014,#050507)",
  },
  {
    id: "purple-premium",
    label: "Purple Premium",
    tagline: "Unlock with Plus",
    premium: true,
    accent: violetAccent,
    surfaces: {
      background: "#0d0217",
      card: "#1a0730",
      popover: "#1a0730",
      secondary: "#230a40",
      muted: "#140427",
    },
    gradient: "linear-gradient(135deg, #7c3aed 0%, #a855f7 50%, #d946ef 100%)",
    wallpaperId: "nebula",
    preview:
      "url(\"https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=700&q=70\") center/cover, linear-gradient(165deg,#230a40,#0d0217)",
  },
  {
    id: "pink-premium",
    label: "Pink Premium",
    tagline: "Unlock with Plus",
    premium: true,
    accent: sakuraAccent,
    surfaces: {
      background: "#160410",
      card: "#2a0a1e",
      popover: "#2a0a1e",
      secondary: "#380d29",
      muted: "#200614",
    },
    gradient: "linear-gradient(135deg, #ff5c8a 0%, #ff8fab 55%, #ffb3c9 100%)",
    wallpaperId: "plum",
    preview:
      "url(\"https://images.unsplash.com/photo-1522383225653-ed111181a951?auto=format&fit=crop&w=700&q=70\") center/cover, linear-gradient(165deg,#380d29,#160410)",
  },
];

export const DEFAULT_PRESET: ThemePreset = THEME_PRESETS[0];

// v4: the Premium Themes rebuild replaced the preset set (Deep Teal /
// Violet Neon retired). A stored v3 choice no longer resolves, so devices
// land on the new black Default once instead of a stale theme.
const PRESET_KEY = "ember_theme_preset_v4";

export function getStoredPreset(): ThemePreset | null {
  try {
    const id = localStorage.getItem(PRESET_KEY);
    return THEME_PRESETS.find((p) => p.id === id) ?? null;
  } catch {
    return null;
  }
}

function applyPresetSurfaces(p: ThemePreset) {
  const root = document.documentElement.style;
  root.setProperty("--background", p.surfaces.background);
  root.setProperty("--card", p.surfaces.card);
  root.setProperty("--popover", p.surfaces.popover);
  root.setProperty("--secondary", p.surfaces.secondary);
  root.setProperty("--muted", p.surfaces.muted);
}

function applyPresetGradient(p: ThemePreset) {
  const root = document.documentElement.style;
  root.setProperty("--gradient-primary", p.gradient);
  root.setProperty(
    "--shadow-glow",
    `0 0 24px -6px color-mix(in oklab, ${p.accent.gold} 60%, transparent)`,
  );
}

/** Apply a full preset: surfaces + accent + signature gradient + wallpaper. */
export function applyPreset(p: ThemePreset) {
  applyPresetSurfaces(p);
  applyAccent(p.accent);
  applyPresetGradient(p);
  try {
    document.documentElement.dataset.appTheme = p.id;
  } catch { /* ignore */ }
  try {
    localStorage.setItem(PRESET_KEY, p.id);
  } catch { /* ignore */ }
  setWallpaper({ kind: "builtin", id: p.wallpaperId });
}

/**
 * The preset that fully matches current state (stored preset whose accent is
 * still the active one), or null when the user has customised past it.
 */
export function getActivePreset(): ThemePreset | null {
  const p = getStoredPreset();
  if (!p) return null;
  return p.accent.id === getAccent().id ? p : null;
}
