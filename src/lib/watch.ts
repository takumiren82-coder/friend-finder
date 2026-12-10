// Watch Together — shared types + local helpers.
// Room state lives entirely on the Supabase realtime channel (broadcast +
// presence), so no schema change is required.

export interface WatchVideo {
  id: string;
  title: string;
  channel: string;
  duration?: string;
  views?: string;
  thumb: string;
  /**
   * Where the video comes from. Absent on recents saved before the Private
   * Gallery source existed — those are all YouTube, so treat a missing
   * kind as "youtube".
   */
  kind?: "youtube" | "gallery" | "drive";
  /** Direct file URL (gallery Storage URL / Drive stream URL) — file sources only. */
  url?: string;
}

/** The effective source of a WatchVideo (legacy entries default to YouTube). */
export function videoKind(v: WatchVideo | null | undefined): "youtube" | "gallery" | "drive" {
  if (v?.kind === "gallery") return "gallery";
  if (v?.kind === "drive") return "drive";
  return "youtube";
}

export interface RoomSettings {
  name: string;
  privacy: "public" | "private";
  maxMembers: number;
  voiceChat: boolean;
  textChat: boolean;
  hostOnlyPlay: boolean;
  /** Feature I (Pass 12): host-controlled — jab ON ho tabhi members chat
   * message ko "Pin Song/Video" karke auto-play queue mein daal sakte
   * hain. Default OFF. Optional isliye taaki purane saved rooms (jinke
   * settings mein ye field nahi hai) bina crash ke OFF maane jayein. */
  pinMediaAllowed?: boolean;
}

export interface RecentRoom {
  code: string;
  name: string;
  video?: WatchVideo;
  at: number;
  host: boolean;
  settings: RoomSettings;
}

export interface WatchMember {
  id: string;
  name: string;
  host: boolean;
  mic: boolean;
  hand: boolean;
  avatar?: string;
}

export interface WatchChatMsg {
  id: string;
  from: string;
  name: string;
  text: string;
  at: number;
  reaction?: string;
}

export const DEFAULT_SETTINGS: RoomSettings = {
  name: "Movie Night 🍿",
  privacy: "private",
  maxMembers: 12,
  voiceChat: true,
  textChat: true,
  hostOnlyPlay: true,
  pinMediaAllowed: false,
};

const RECENT_KEY = "ember_watch_recent";
const HOST_KEY = (code: string) => `ember_watch_host_${code}`;

export function genRoomCode(name: string): string {
  const base = (name.replace(/[^a-zA-Z]/g, "").slice(0, 6) || "ROOM").toUpperCase();
  // 6 digits from a crypto RNG (was 4 digits from Math.random — only 9,000
  // combos and predictable, so room codes were easy to guess/brute-force).
  const n = new Uint32Array(1);
  crypto.getRandomValues(n);
  return `${base}-${String(100000 + (n[0] % 900000))}`;
}

export function readRecent(): RecentRoom[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? (arr as RecentRoom[]) : [];
  } catch {
    return [];
  }
}

export function saveRecent(room: RecentRoom) {
  if (typeof window === "undefined") return;
  const list = readRecent().filter((r) => r.code !== room.code);
  list.unshift(room);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 8)));
  } catch {
    /* quota */
  }
}

export function getRecent(code: string): RecentRoom | undefined {
  return readRecent().find((r) => r.code === code);
}

export function markHost(code: string) {
  if (typeof window !== "undefined") localStorage.setItem(HOST_KEY(code), "1");
}
export function isHostLocal(code: string): boolean {
  if (typeof window === "undefined") return false;
  return localStorage.getItem(HOST_KEY(code)) === "1";
}
/** Feature G (Pass 12): host transfer par purana host apna local host
 * claim chhod deta hai — warna dono devices "main host hoon" maanke
 * rejoin pe takra sakte the. Naya host markHost() se claim leta hai. */
export function clearHostLocal(code: string) {
  if (typeof window !== "undefined") localStorage.removeItem(HOST_KEY(code));
}

/** Extract a YouTube video id from a full URL, short URL or bare id. */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  const patterns = [
    /(?:youtube\.com\/watch\?[^#]*v=)([a-zA-Z0-9_-]{11})/,
    /(?:youtu\.be\/)([a-zA-Z0-9_-]{11})/,
    /(?:youtube\.com\/(?:embed|shorts|live)\/)([a-zA-Z0-9_-]{11})/,
  ];
  for (const re of patterns) {
    const m = s.match(re);
    if (m) return m[1];
  }
  return null;
}

/**
 * Extract a Google Drive file id from a share link or a bare id.
 * Handles /file/d/<id>/…, open?id=<id>, uc?export=download&id=<id> and any
 * other drive.google.com URL carrying an id= parameter.
 */
export function parseDriveId(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  const file = s.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (file) return file[1];
  if (/drive\.(google|usercontent\.google)\.com/.test(s)) {
    const param = s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    if (param) return param[1];
  }
  if (/^[a-zA-Z0-9_-]{10,}$/.test(s)) return s;
  return null;
}

/** Direct-stream URL for a Drive file (works while the file is link-shared). */
export function driveStreamUrl(id: string): string {
  return `https://drive.google.com/uc?export=download&id=${id}`;
}

/** Preview-embed URL — the fallback when Drive blocks the direct stream. */
export function driveEmbedUrl(id: string): string {
  return `https://drive.google.com/file/d/${id}/preview`;
}

/** Drive-generated thumbnail for a file (may 404 for files without one). */
export function driveThumbUrl(id: string): string {
  return `https://drive.google.com/thumbnail?id=${id}&sz=w400`;
}

export function fmtTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h > 0
    ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`
    : `${m}:${String(s).padStart(2, "0")}`;
}