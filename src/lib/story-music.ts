// Story music — free-license starter set, bundled with the app.
// All tracks are by Kevin MacLeod (incompetech.com), licensed under
// Creative Commons: By Attribution 4.0 (CC BY 4.0). They ship inside
// /public/music so stories never depend on an external service at runtime.
// Attribution (required by the license): "Music by Kevin MacLeod
// (incompetech.com) — CC BY 4.0 (creativecommons.org/licenses/by/4.0)".
export interface StorySong {
  id: string;
  title: string;
  artist: string;
  mood: string;
  src: string; // app-local path
  license: string;
}

export const STORY_SONGS: StorySong[] = [
  { id: "carefree", title: "Carefree", artist: "Kevin MacLeod", mood: "Happy • Chill", src: "/music/carefree.mp3", license: "CC BY 4.0" },
  { id: "wallpaper", title: "Wallpaper", artist: "Kevin MacLeod", mood: "Dreamy • Soft", src: "/music/wallpaper.mp3", license: "CC BY 4.0" },
  { id: "feelin-good", title: "Feelin Good", artist: "Kevin MacLeod", mood: "Upbeat • Fresh", src: "/music/feelin-good.mp3", license: "CC BY 4.0" },
  { id: "airport-lounge", title: "Airport Lounge", mood: "Smooth • Classy", artist: "Kevin MacLeod", src: "/music/airport-lounge.mp3", license: "CC BY 4.0" },
  { id: "local-forecast", title: "Local Forecast", artist: "Kevin MacLeod", mood: "Lo-fi • Cozy", src: "/music/local-forecast.mp3", license: "CC BY 4.0" },
  { id: "deep-haze", title: "Deep Haze", artist: "Kevin MacLeod", mood: "Moody • Night", src: "/music/deep-haze.mp3", license: "CC BY 4.0" },
  { id: "sneaky-snitch", title: "Sneaky Snitch", artist: "Kevin MacLeod", mood: "Funny • Sneaky", src: "/music/sneaky-snitch.mp3", license: "CC BY 4.0" },
  { id: "monkeys", title: "Monkeys Spinning Monkeys", artist: "Kevin MacLeod", mood: "Playful • Silly", src: "/music/monkeys.mp3", license: "CC BY 4.0" },
];

export const MUSIC_ATTRIBUTION =
  "Music by Kevin MacLeod (incompetech.com), licensed CC BY 4.0.";

// ------------------------------------------------------------- stickers
// The app's own sticker set (drawn as styled chips/SVG in the story
// editor — no third-party sticker artwork). `kind` picks the render style.
export interface StorySticker {
  id: string;
  label: string;
  kind: "wordmark" | "burst" | "pill" | "tag";
  emoji?: string;
}

export const NEALTH_STICKERS: StorySticker[] = [
  { id: "st-nealth", label: "NEALTH", kind: "wordmark" },
  { id: "st-vibes", label: "GOOD VIBES", kind: "burst", emoji: "✨" },
  { id: "st-party", label: "PARTY TIME", kind: "pill", emoji: "🎉" },
  { id: "st-world", label: "MY WORLD", kind: "tag", emoji: "🌐" },
  { id: "st-mood", label: "MOOD", kind: "pill", emoji: "🌙" },
  { id: "st-love", label: "LOVE IT", kind: "burst", emoji: "❤️" },
  { id: "st-fire", label: "ON FIRE", kind: "pill", emoji: "🔥" },
  { id: "st-plus", label: "PLUS", kind: "tag", emoji: "👑" },
  { id: "st-game", label: "GAME ON", kind: "pill", emoji: "🎮" },
  { id: "st-chai", label: "CHAI TIME", kind: "tag", emoji: "☕" },
  { id: "st-biker", label: "BIKER", kind: "burst", emoji: "🏍️" },
  { id: "st-study", label: "STUDY", kind: "pill", emoji: "📚" },
  { id: "st-birthday", label: "BIRTHDAY", kind: "burst", emoji: "🎂" },
  { id: "st-travel", label: "TRAVEL", kind: "tag", emoji: "✈️" },
  { id: "st-music", label: "MUSIC", kind: "pill", emoji: "🎧" },
  { id: "st-star", label: "STAR", kind: "burst", emoji: "⭐" },
];

// Caption styles ("apna tadka") for the story editor.
export interface CaptionStyle {
  id: string;
  label: string;
  className: string;
  style?: React.CSSProperties;
}

export const CAPTION_STYLES: CaptionStyle[] = [
  {
    id: "classic",
    label: "Classic",
    className: "bg-black/55 text-white backdrop-blur-sm rounded-2xl px-4 py-2 font-semibold",
  },
  {
    id: "neon",
    label: "Neon",
    className: "rounded-2xl px-4 py-2 font-bold text-white",
    style: {
      backgroundImage: "var(--gradient-primary)",
      boxShadow: "0 10px 26px -10px color-mix(in oklab, var(--gold) 80%, transparent)",
    },
  },
  {
    id: "typewriter",
    label: "Typewriter",
    className: "bg-[#f5efe0] text-[#221d12] rounded-md px-4 py-2 font-mono font-semibold tracking-tight",
  },
  {
    id: "bubble",
    label: "Bubble",
    className: "bg-white text-black rounded-full px-5 py-2 font-bold",
  },
  {
    id: "minimal",
    label: "Minimal",
    className: "text-white font-medium [text-shadow:0_2px_14px_rgba(0,0,0,0.85)]",
  },
  {
    id: "outline",
    label: "Outline",
    className: "px-4 py-2 font-black uppercase tracking-wide",
    style: {
      color: "transparent",
      WebkitTextStroke: "1.5px #ffffff",
      textShadow: "0 2px 12px rgba(0,0,0,0.45)",
    } as React.CSSProperties,
  },
  {
    id: "sunset",
    label: "Sunset",
    className: "px-4 py-2 font-extrabold",
    style: {
      backgroundImage: "linear-gradient(92deg,#f59e0b,#ec4899 55%,#8b5cf6)",
      WebkitBackgroundClip: "text",
      backgroundClip: "text",
      color: "transparent",
      filter: "drop-shadow(0 2px 10px rgba(0,0,0,0.55))",
    } as React.CSSProperties,
  },
  {
    id: "handwritten",
    label: "Handwritten",
    className: "px-4 py-2 text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.8)]",
    style: {
      fontFamily: "'Segoe Script','Bradley Hand','Comic Sans MS',cursive",
      fontWeight: 600,
      letterSpacing: "0.01em",
    } as React.CSSProperties,
  },
];
