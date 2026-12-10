// Pass 7 — Live internet content for the Home feed.
//
// The feed used to be only seeded bot posts. The user asked for REAL
// content fetched from the internet instead, refreshing continuously.
// The Worker route /api/live-feed pulls from free, no-key public sources
// (Hacker News, Wikipedia, Openverse, Internet Archive), caches the
// result in KV for ~5 minutes, and returns one unified list. Items are
// always shown AS internet content — source name + LIVE badge — never
// dressed up as posts by fake users (honesty rule).

export interface LiveItem {
  id: string;
  type: "topic" | "photo" | "video";
  title: string;
  /** Short body / credit line, jab ho. */
  text?: string;
  /** Photo ka image URL ya video ka direct file URL. */
  mediaUrl?: string;
  /** Video poster image. */
  posterUrl?: string;
  /** Source ka naam, e.g. "Hacker News". */
  source: string;
  /** Original page jahan ye content rehta hai. */
  sourceUrl: string;
  /** Epoch ms. */
  ts: number;
}

export interface LiveFeedResponse {
  ok: boolean;
  fetchedAt: number;
  items: LiveItem[];
}

/** Server se live feed lao. Fail ho to khaali list + ok:false milega. */
export async function fetchLiveFeed(): Promise<LiveFeedResponse> {
  try {
    const res = await fetch("/api/live-feed", { headers: { accept: "application/json" } });
    if (!res.ok) return { ok: false, fetchedAt: Date.now(), items: [] };
    const data = (await res.json()) as LiveFeedResponse;
    if (!data || !Array.isArray(data.items)) {
      return { ok: false, fetchedAt: Date.now(), items: [] };
    }
    return data;
  } catch {
    return { ok: false, fetchedAt: Date.now(), items: [] };
  }
}

/**
 * Polling pe mile naye items ko purani list ke aage jodo — jo id pehle
 * se dikh raha hai use dobara mat lao (duplicates skip). List ko 60 pe
 * cap rakho taaki lambi session mein feed phool na jaye.
 */
export function mergeLiveItems(oldItems: LiveItem[], fresh: LiveItem[]): LiveItem[] {
  const seen = new Set(oldItems.map((i) => i.id));
  const added = fresh.filter((i) => !seen.has(i.id));
  if (added.length === 0) return oldItems;
  return [...added, ...oldItems].slice(0, 60);
}

/** Feed kitni der mein khud refresh hota hai (client polling). */
export const LIVE_POLL_MS = 4 * 60_000;
