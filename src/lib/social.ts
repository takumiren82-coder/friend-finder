// ---------------------------------------------------------------------------
// Social layer (NEW logic — 2026-12-08 "Premium Themes" rebuild)
//
// The hub used to be chat/status only. This module adds the social graph the
// new profile design needs: posts, stories/highlights, follows, likes and a
// verified-badge rule. Until the server backend lands, everything lives in
// localStorage (the app's existing preference pattern) seeded with bot
// accounts so the app feels alive. Shapes are deliberately API-shaped
// (ids, handles, ISO timestamps) so the data layer can be swapped for the
// new server backend later without touching the screens.
// ---------------------------------------------------------------------------

export interface SocialProfile {
  handle: string; // without @
  name: string;
  avatar: string; // image URL ("" = initials fallback)
  bio: string;
  followers: number;
  following: number;
  views: number;
  premium: boolean; // Plus subscriber
  bot?: boolean;
}

export interface SocialPost {
  id: string;
  handle: string;
  caption: string;
  image: string;
  mediaType: "image" | "video";
  videoUrl?: string;
  createdAt: number; // epoch ms
  likes: number;
  comments: number;
  visibility: "Public" | "Friends" | "Private";
}

export interface Highlight {
  id: string;
  label: string;
  cover: string;
  emoji?: string;
}

export interface StoryItem {
  id: string;
  handle: string;
  image: string;
  createdAt: number;
  // Story editor extras (Snapchat-style): attached free-license song,
  // a draggable caption and NEALTH stickers.
  songId?: string;
  caption?: string;
  captionStyle?: string;
  captionY?: number; // 0–100 (% from top)
  stickers?: string[]; // sticker ids from NEALTH_STICKERS
  // Pass 3 story-editor extras: interactive poll, question sticker,
  // countdown, location tag, freehand drawing overlay, caption size.
  poll?: { q: string; options: [string, string] };
  question?: string;
  countdownTo?: number; // epoch ms the countdown ticks towards
  locTag?: string;
  drawing?: string; // dataURL overlay image
  captionSize?: number; // px font size for the caption
}

// ------------------------------------------------------------ verified rule
// Blue tick rule (written for this app): an account is verified when it is
// a Premium (Plus) account OR has crossed 5,000 followers. The user's own
// account is verified as the app owner/admin.
export function isVerified(p: Pick<SocialProfile, "followers" | "premium">): boolean {
  return p.premium || p.followers >= 5000;
}

// ------------------------------------------------------------------- bots
const U = (id: string, w = 900) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=80`;

export const BOT_PROFILES: SocialProfile[] = [
  {
    handle: "iram.official",
    name: "Iram",
    avatar: U("photo-1494790108377-be9c29b29330", 400),
    bio: "Dream • Create • Explore ✨\nGood Vibes Only ♡",
    followers: 8500,
    following: 212,
    views: 2_300_000,
    premium: true,
    bot: true,
  },
  {
    handle: "arjun.rides",
    name: "Arjun Mehta",
    avatar: U("photo-1507003211169-0a1dd7228f2d", 400),
    bio: "Biker 🏍️ | Mountain roads > everything\nChasing sunrises",
    followers: 12400,
    following: 340,
    views: 890_000,
    premium: true,
    bot: true,
  },
  {
    handle: "sana.clicks",
    name: "Sana Khan",
    avatar: U("photo-1534528741775-53994a69daeb", 400),
    bio: "Photographer 📸 | Golden hour addict",
    followers: 3200,
    following: 512,
    views: 240_000,
    premium: false,
    bot: true,
  },
  {
    handle: "kabir.codes",
    name: "Kabir Shah",
    avatar: U("photo-1500648767791-00dcc994a43e", 400),
    bio: "Building apps at 2 AM 🌙\nCoffee → Code → Repeat",
    followers: 980,
    following: 189,
    views: 61_000,
    premium: false,
    bot: true,
  },
  {
    handle: "meera.moments",
    name: "Meera Joshi",
    avatar: U("photo-1517841905240-472988babdf9", 400),
    bio: "Collecting moments, not things 🌸",
    followers: 27400,
    following: 96,
    views: 4_100_000,
    premium: true,
    bot: true,
  },
  {
    handle: "dev.draws",
    name: "Dev Patel",
    avatar: U("photo-1506794778202-cad84cf45f1d", 400),
    bio: "Anime artist ✏️ | Commissions open",
    followers: 6100,
    following: 428,
    views: 730_000,
    premium: false,
    bot: true,
  },
  {
    handle: "zoya.styles",
    name: "Zoya Ansari",
    avatar: U("photo-1544005313-94ddf0286df2", 400),
    bio: "Fashion • Travel • Repeat 💅",
    followers: 15800,
    following: 264,
    views: 1_900_000,
    premium: true,
    bot: true,
  },
  {
    handle: "rohan.frames",
    name: "Rohan Verma",
    avatar: U("photo-1472099645785-5658abf4ff4e", 400),
    bio: "Filmmaker 🎬 | Every frame tells a story",
    followers: 4300,
    following: 371,
    views: 380_000,
    premium: false,
    bot: true,
  },
];

const H = 3600_000;
const now = Date.now();

export const BOT_POSTS: SocialPost[] = [
  {
    id: "p-iram-1",
    handle: "iram.official",
    caption: "Good Vibes Only ♡ ✨",
    image: U("photo-1470252649378-9c29740c9fa8"),
    mediaType: "image",
    createdAt: now - 2 * H,
    likes: 1284,
    comments: 96,
    visibility: "Public",
  },
  {
    id: "p-arjun-1",
    handle: "arjun.rides",
    caption: "Roads were empty, heart was full 🏍️💨",
    image: U("photo-1469854523086-02fe5d45ba35"),
    mediaType: "image",
    createdAt: now - 4 * H,
    likes: 862,
    comments: 41,
    visibility: "Public",
  },
  {
    id: "p-meera-1",
    handle: "meera.moments",
    caption: "Sakura season in my heart 🌸",
    image: U("photo-1522383225653-ed111181a951"),
    mediaType: "image",
    createdAt: now - 7 * H,
    likes: 3102,
    comments: 214,
    visibility: "Public",
  },
  {
    id: "p-sana-1",
    handle: "sana.clicks",
    caption: "The mountains called, I answered 🏔️",
    image: U("photo-1506905925346-21bda4d32df4"),
    mediaType: "image",
    createdAt: now - 11 * H,
    likes: 547,
    comments: 28,
    visibility: "Public",
  },
  {
    id: "p-dev-1",
    handle: "dev.draws",
    caption: "Night skies hit different ✨",
    image: U("photo-1519681393784-d120267933ba"),
    mediaType: "image",
    createdAt: now - 19 * H,
    likes: 733,
    comments: 52,
    visibility: "Public",
  },
  {
    id: "p-zoya-1",
    handle: "zoya.styles",
    caption: "Beach days are the best days 🌊",
    image: U("photo-1507525428034-b723cf961d3e"),
    mediaType: "image",
    createdAt: now - 26 * H,
    likes: 1950,
    comments: 137,
    visibility: "Public",
  },
  {
    id: "p-rohan-1",
    handle: "rohan.frames",
    caption: "City lights, late nights 🌃",
    image: U("photo-1514565131-fce0801e5785"),
    mediaType: "image",
    createdAt: now - 31 * H,
    likes: 689,
    comments: 33,
    visibility: "Public",
  },
  {
    id: "p-kabir-1",
    handle: "kabir.codes",
    caption: "Fuel for the next build ☕",
    image: U("photo-1495474472287-4d71bcdd2085"),
    mediaType: "image",
    createdAt: now - 44 * H,
    likes: 214,
    comments: 19,
    visibility: "Public",
  },
];

export const HIGHLIGHTS: Highlight[] = [
  { id: "h-day", label: "My Day", cover: U("photo-1470252649378-9c29740c9fa8", 300) },
  { id: "h-vibes", label: "Vibes", cover: U("photo-1490750967868-88aa4486c946", 300), emoji: "♡" },
  { id: "h-cute", label: "Cute", cover: U("photo-1518791841217-8f162f1e1131", 300), emoji: "🐾" },
  { id: "h-mood", label: "Mood", cover: U("photo-1519681393784-d120267933ba", 300), emoji: "🌙" },
];

export const BOT_STORIES: StoryItem[] = BOT_PROFILES.slice(0, 6).map((p, i) => ({
  id: `story-${p.handle}`,
  handle: p.handle,
  image: p.avatar,
  createdAt: now - (i + 1) * H,
}));

// ------------------------------------------------------------- own profile
export function myProfile(myName: string): SocialProfile {
  const handle =
    (myName || "you")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ".")
      .replace(/^\.+|\.+$/g, "") || "you";
  return {
    handle: `${handle}.official`,
    name: myName || "You",
    avatar: "",
    bio: "Dream • Create • Explore ✨\nGood Vibes Only ♡",
    followers: 125,
    following: 86,
    views: 12400,
    premium: true, // owner account
  };
}

// ------------------------------------------------------------ local store
const LS_KEY = "nealth_social_v1";

interface SocialState {
  likedPosts: string[];
  following: string[]; // handles
  myPosts: SocialPost[];
  myStories: StoryItem[];
  followerBoost: number; // follows gained from bots (display flavour)
}

const EMPTY: SocialState = {
  likedPosts: [],
  following: ["iram.official", "meera.moments"],
  myPosts: [],
  myStories: [],
  followerBoost: 0,
};

export function loadSocial(): SocialState {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return { ...EMPTY, ...(JSON.parse(raw) as SocialState) };
  } catch { /* ignore */ }
  return { ...EMPTY };
}

export function saveSocial(s: SocialState) {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(s));
  } catch { /* ignore */ }
}

export function profileByHandle(handle: string, mine?: SocialProfile): SocialProfile | null {
  if (mine && mine.handle === handle) return mine;
  return BOT_PROFILES.find((p) => p.handle === handle) ?? null;
}

export function postsByHandle(handle: string, state: SocialState): SocialPost[] {
  return [...state.myPosts, ...BOT_POSTS]
    .filter((p) => p.handle === handle)
    .sort((a, b) => b.createdAt - a.createdAt);
}

// Pass 7: Home feed mein bot posts dikhane ka switch. Ab OFF hai — feed
// mein bots ke seeded posts ki jagah /api/live-feed se aaya hua REAL
// internet content dikhta hai (Live section, hub.feed.tsx). Wapas true
// karne se purane bot posts feed mein laut aayenge; BOT_POSTS ka data
// delete NAHI hua hai, sirf render band hai (hide-don't-delete rule).
// Note: ye flag sirf Home feed pe lagta hai — search aur profile posts
// (postsByHandle) pehle jaise hi chalte hain.
export const SHOW_BOT_POSTS_IN_FEED = false;

export function feedPosts(state: SocialState): SocialPost[] {
  return [...state.myPosts, ...BOT_POSTS].sort((a, b) => b.createdAt - a.createdAt);
}

// --------------------------------------------------------------- formatting
export function formatCount(n: number): string {
  if (n >= 1_000_000) return `${trim(n / 1_000_000)}M`;
  if (n >= 1_000) return `${trim(n / 1_000)}K`;
  return `${n}`;
}
function trim(v: number): string {
  return v >= 100 ? `${Math.round(v)}` : v.toFixed(1).replace(/\.0$/, "");
}

/** "2h ago" style relative time, like the reference design. */
export function timeAgo(ts: number): string {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60_000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}
