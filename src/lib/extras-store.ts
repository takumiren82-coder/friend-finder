// ---------------------------------------------------------------------------
// Pass 3 shared stores (2026-12-08) — the "+150 features" pass.
//
// Everything here is local-first (localStorage), API-shaped like lib/social,
// and synced across mounted components through a tiny window event bus so
// e.g. a like on the Feed and the same post on a Profile stay consistent.
// ---------------------------------------------------------------------------
import { useEffect, useState } from "react";
import { BOT_PROFILES } from "@/lib/social";

const BUS = "nealth-store-sync";

function emit(key: string) {
  try {
    window.dispatchEvent(new CustomEvent<string>(BUS, { detail: key }));
  } catch {
    /* ignore */
  }
}

export function readLS<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return { ...(fallback as object), ...(JSON.parse(raw) as object) } as T;
  } catch {
    /* ignore */
  }
  return fallback;
}

export function writeLS(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
  emit(key);
}

/** useState persisted to localStorage, synced across components by key. */
export function useLocalState<T>(
  key: string,
  initial: T | (() => T),
): [T, (v: T | ((p: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    const init = typeof initial === "function" ? (initial as () => T)() : initial;
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw) as T;
    } catch {
      /* ignore */
    }
    return init;
  });

  useEffect(() => {
    const onSync = (e: Event) => {
      if ((e as CustomEvent<string>).detail !== key) return;
      try {
        const raw = localStorage.getItem(key);
        if (raw) setValue(JSON.parse(raw) as T);
      } catch {
        /* ignore */
      }
    };
    window.addEventListener(BUS, onSync);
    return () => window.removeEventListener(BUS, onSync);
  }, [key]);

  const set = (v: T | ((p: T) => T)) => {
    setValue((prev) => {
      const next = typeof v === "function" ? (v as (p: T) => T)(prev) : v;
      writeLS(key, next);
      return next;
    });
  };
  return [value, set];
}

// ------------------------------------------------------------- post extras
export interface PostComment {
  id: string;
  handle: string;
  text: string;
  createdAt: number;
  mine?: boolean;
}

export interface Collection {
  id: string;
  name: string;
  postIds: string[];
}

export interface PostExtras {
  reactions: Record<string, string>; // postId -> my emoji
  comments: Record<string, PostComment[]>;
  savedPosts: string[];
  collections: Collection[];
  hiddenPosts: string[];
  mutedAuthors: string[];
  reportedPosts: string[];
}

const POST_EXTRAS_KEY = "nealth_post_extras_v1";
export const EMPTY_POST_EXTRAS: PostExtras = {
  reactions: {},
  comments: {},
  savedPosts: [],
  collections: [],
  hiddenPosts: [],
  mutedAuthors: [],
  reportedPosts: [],
};

export function loadPostExtras(): PostExtras {
  return readLS<PostExtras>(POST_EXTRAS_KEY, EMPTY_POST_EXTRAS);
}
export function savePostExtras(x: PostExtras) {
  writeLS(POST_EXTRAS_KEY, x);
}

export const REACTIONS = ["❤️", "😂", "😮", "😢", "🔥", "👏"];

/** Deterministic friendly seed comments for a bot post (first open only). */
export function seedComments(postId: string, count: number): PostComment[] {
  const texts = [
    "This is so good! 🔥",
    "Love this vibe ✨",
    "Amazing shot!",
    "Goals 😍",
    "Keep them coming!",
    "Pure gold 🙌",
    "Wow, beautiful!",
    "This made my day 💜",
  ];
  let h = 0;
  for (let i = 0; i < postId.length; i++) h = (h * 31 + postId.charCodeAt(i)) >>> 0;
  const out: PostComment[] = [];
  for (let i = 0; i < Math.min(count, 3); i++) {
    const bot = BOT_PROFILES[(h + i * 3) % BOT_PROFILES.length];
    out.push({
      id: `seed-${postId}-${i}`,
      handle: bot.handle,
      text: texts[(h + i * 5) % texts.length],
      createdAt: Date.now() - (i + 2) * 3_600_000,
    });
  }
  return out;
}

// ------------------------------------------------------------ story extras
export interface StoryExtras {
  seen: string[];
  liked: string[];
  replies: Record<string, string[]>;
  pollVotes: Record<string, number>; // storyId -> chosen option index
}

const STORY_EXTRAS_KEY = "nealth_story_extras_v1";
export const EMPTY_STORY_EXTRAS: StoryExtras = { seen: [], liked: [], replies: {}, pollVotes: {} };
export function loadStoryExtras(): StoryExtras {
  return readLS<StoryExtras>(STORY_EXTRAS_KEY, EMPTY_STORY_EXTRAS);
}
export function saveStoryExtras(x: StoryExtras) {
  writeLS(STORY_EXTRAS_KEY, x);
}

// ------------------------------------------------------------- reel extras
export interface ReelExtras {
  watchLater: string[];
  comments: Record<string, PostComment[]>;
  hidden: string[];
  liked: string[];
}

const REEL_EXTRAS_KEY = "nealth_reel_extras_v1";
export const EMPTY_REEL_EXTRAS: ReelExtras = { watchLater: [], comments: {}, hidden: [], liked: [] };
export function loadReelExtras(): ReelExtras {
  return readLS<ReelExtras>(REEL_EXTRAS_KEY, EMPTY_REEL_EXTRAS);
}
export function saveReelExtras(x: ReelExtras) {
  writeLS(REEL_EXTRAS_KEY, x);
}

// ------------------------------------------------------------- chat extras
export interface ChatPoll {
  id: string;
  question: string;
  options: string[];
  votes: number[];
  myVote: number | null;
  createdAt: number;
}

export interface ChatExtras {
  starred: string[]; // message ids
  pinnedId: string | null;
  reactions: Record<string, string>; // messageId -> emoji
  draft: string;
  disappearing: boolean;
  polls: ChatPoll[];
  scheduled: { id: string; text: string; sendAt: number }[];
}

const EMPTY_CHAT_EXTRAS: ChatExtras = {
  starred: [],
  pinnedId: null,
  reactions: {},
  draft: "",
  disappearing: false,
  polls: [],
  scheduled: [],
};

export function chatExtrasKey(chatId: string) {
  return `nealth_chat_extras_${chatId}`;
}
export function loadChatExtras(chatId: string): ChatExtras {
  return readLS<ChatExtras>(chatExtrasKey(chatId), EMPTY_CHAT_EXTRAS);
}
export function saveChatExtras(chatId: string, x: ChatExtras) {
  writeLS(chatExtrasKey(chatId), x);
}

// ---------------------------------------------------------- profile extras
export interface ProfileExtras {
  coverId: string;
  link: string;
  pinnedPostId: string | null;
  nameOverride: string;
  bioOverride: string;
}

export const COVERS: { id: string; label: string; css: string }[] = [
  { id: "none", label: "None", css: "transparent" },
  { id: "nebula", label: "Nebula", css: "url(https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=900&q=70) center/cover" },
  { id: "sakura", label: "Sakura", css: "url(https://images.unsplash.com/photo-1522383225653-ed111181a951?auto=format&fit=crop&w=900&q=70) center/cover" },
  { id: "mountains", label: "Mountains", css: "url(https://images.unsplash.com/photo-1506905925346-21bda4d32df4?auto=format&fit=crop&w=900&q=70) center/cover" },
  { id: "ocean", label: "Ocean", css: "url(https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=900&q=70) center/cover" },
  { id: "city", label: "City", css: "url(https://images.unsplash.com/photo-1514565131-fce0801e5785?auto=format&fit=crop&w=900&q=70) center/cover" },
  { id: "violet", label: "Violet", css: "linear-gradient(120deg,#2a1656,#7c5cff 60%,#c44dff)" },
  { id: "sunset", label: "Sunset", css: "linear-gradient(120deg,#3b1030,#b13a6b 55%,#f59e0b)" },
];

const PROFILE_EXTRAS_KEY = "nealth_profile_extras_v1";
export const EMPTY_PROFILE_EXTRAS: ProfileExtras = {
  coverId: "none",
  link: "",
  pinnedPostId: null,
  nameOverride: "",
  bioOverride: "",
};
export function loadProfileExtras(): ProfileExtras {
  return readLS<ProfileExtras>(PROFILE_EXTRAS_KEY, EMPTY_PROFILE_EXTRAS);
}
export function saveProfileExtras(x: ProfileExtras) {
  writeLS(PROFILE_EXTRAS_KEY, x);
}

// ------------------------------------------------------------ notifications
export interface AppNotification {
  id: string;
  kind: "like" | "follow" | "comment" | "story" | "system" | "party";
  text: string;
  handle?: string;
  createdAt: number;
  read: boolean;
}

const NOTIF_KEY = "nealth_notifs_v1";

export function ensureNotifications(): AppNotification[] {
  const existing = readLS<AppNotification[] | null>(NOTIF_KEY, null);
  if (existing) return existing;
  const H = 3_600_000;
  const now = Date.now();
  const seed: AppNotification[] = [
    { id: "n1", kind: "like", handle: "meera.moments", text: "Meera Joshi liked your post", createdAt: now - 1 * H, read: false },
    { id: "n2", kind: "follow", handle: "kabir.codes", text: "Kabir Shah started following you", createdAt: now - 3 * H, read: false },
    { id: "n3", kind: "comment", handle: "sana.clicks", text: "Sana Khan commented: “Beautiful shot! 📸”", createdAt: now - 5 * H, read: false },
    { id: "n4", kind: "party", handle: "arjun.rides", text: "Arjun Mehta invited you to a Watch Party — “Friday Movie Night”", createdAt: now - 8 * H, read: false },
    { id: "n5", kind: "story", handle: "zoya.styles", text: "Zoya Ansari mentioned you in her story", createdAt: now - 12 * H, read: false },
    { id: "n6", kind: "like", handle: "dev.draws", text: "Dev Patel and 12 others liked your story", createdAt: now - 20 * H, read: true },
    { id: "n7", kind: "follow", handle: "rohan.frames", text: "Rohan Verma started following you", createdAt: now - 26 * H, read: true },
    { id: "n8", kind: "system", text: "Welcome to NEALTH Plus — your blue tick is active ✓", createdAt: now - 30 * H, read: true },
    { id: "n9", kind: "comment", handle: "iram.official", text: "Iram commented: “Good Vibes Only ♡”", createdAt: now - 40 * H, read: true },
    { id: "n10", kind: "party", text: "Watch Party “Lo-Fi Chill Room” is live now — 6 people watching", createdAt: now - 50 * H, read: true },
  ];
  writeLS(NOTIF_KEY, seed);
  return seed;
}

export function pushNotification(n: Omit<AppNotification, "id" | "createdAt" | "read">) {
  const list = ensureNotifications();
  const item: AppNotification = {
    ...n,
    id: `n-${Date.now()}`,
    createdAt: Date.now(),
    read: false,
  };
  writeLS(NOTIF_KEY, [item, ...list].slice(0, 60));
}

// ------------------------------------------------------------ XP & rewards
export interface XpState {
  xp: number;
  coins: number;
  streak: number;
  lastCheckin: string; // yyyy-mm-dd
  checkins: string[];
  spinLast: string; // yyyy-mm-dd
  counts: Record<string, number>; // action counters for achievements
}

const XP_KEY = "nealth_xp_v1";
export const EMPTY_XP: XpState = {
  xp: 0,
  coins: 120,
  streak: 0,
  lastCheckin: "",
  checkins: [],
  spinLast: "",
  counts: {},
};

export function loadXp(): XpState {
  return readLS<XpState>(XP_KEY, EMPTY_XP);
}
export function saveXp(x: XpState) {
  writeLS(XP_KEY, x);
}

export function todayKey(d = new Date()): string {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** Award XP (+coins) and bump an action counter. Returns the new state. */
export function awardXp(xp: number, coins: number, action?: string): XpState {
  const cur = loadXp();
  const next: XpState = {
    ...cur,
    xp: cur.xp + xp,
    coins: cur.coins + coins,
    counts: action
      ? { ...cur.counts, [action]: (cur.counts[action] ?? 0) + 1 }
      : cur.counts,
  };
  saveXp(next);
  return next;
}

export function levelForXp(xp: number): { level: number; into: number; span: number } {
  // Level n needs 50*n*(n-1)/… simple curve: thresholds grow by 50 each level.
  let level = 1;
  let need = 50;
  let rest = xp;
  while (rest >= need) {
    rest -= need;
    level += 1;
    need += 50;
  }
  return { level, into: rest, span: need };
}

export interface Achievement {
  id: string;
  emoji: string;
  label: string;
  desc: string;
  test: (xp: XpState, social: { posts: number; following: number; liked: number }) => boolean;
}

export const ACHIEVEMENTS: Achievement[] = [
  { id: "first-post", emoji: "📸", label: "First Post", desc: "Share your first post", test: (_x, s) => s.posts >= 1 },
  { id: "poster-5", emoji: "🖼️", label: "On a Roll", desc: "Share 5 posts", test: (_x, s) => s.posts >= 5 },
  { id: "social-5", emoji: "👥", label: "Social Spark", desc: "Follow 5 people", test: (_x, s) => s.following >= 5 },
  { id: "liker-10", emoji: "❤️", label: "Generous Heart", desc: "Like 10 posts", test: (_x, s) => s.liked >= 10 },
  { id: "streak-3", emoji: "🔥", label: "3-Day Streak", desc: "Check in 3 days in a row", test: (x) => x.streak >= 3 },
  { id: "streak-7", emoji: "⚡", label: "Week Warrior", desc: "Check in 7 days in a row", test: (x) => x.streak >= 7 },
  { id: "xp-500", emoji: "🌟", label: "Rising Star", desc: "Earn 500 XP", test: (x) => x.xp >= 500 },
  { id: "xp-2000", emoji: "👑", label: "NEALTH Royalty", desc: "Earn 2,000 XP", test: (x) => x.xp >= 2000 },
  { id: "coins-500", emoji: "🪙", label: "Coin Collector", desc: "Hold 500 coins", test: (x) => x.coins >= 500 },
  { id: "explorer", emoji: "🧭", label: "Explorer", desc: "Use 10 different Extras tools", test: (x) => (x.counts["tool"] ?? 0) >= 10 },
  { id: "gamer", emoji: "🎮", label: "Game Night", desc: "Play 5 mini-games", test: (x) => (x.counts["game"] ?? 0) >= 5 },
  { id: "chatter", emoji: "💬", label: "Chatterbox", desc: "React or comment 10 times", test: (x) => (x.counts["react"] ?? 0) + (x.counts["comment"] ?? 0) >= 10 },
];
