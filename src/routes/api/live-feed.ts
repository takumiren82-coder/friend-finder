import { createFileRoute } from "@tanstack/react-router";
import { getBackend } from "@/lib/backend.server";
import { ipRateLimitOk } from "@/lib/ratelimit";
import type { LiveItem } from "@/lib/live-feed";

// Pass 7 — Live internet feed for the Home screen.
//
// Free, no-API-key public sources (sab 2026-12-10 ko curl se verify
// kiye gaye, bina key ke asli data mila):
//   - Hacker News official API  → trending tech topics/posts
//   - Wikipedia featured feed   → din ka featured article, photo of the
//                                 day, most-read articles, news
//   - Openverse                 → CC photos (creator credit ke saath)
//   - Internet Archive          → Prelinger collection ke public-domain
//                                 videos, direct .mp4 stream links
//
// Result KV mein ~5 minute cache hota hai (key "live-feed:v1") taaki
// sources hammer na hon; KV na mile to in-isolate memory cache. Koi ek
// source fail ho jaye to baaki ke items phir bhi aate hain — poora feed
// ek source pe depend nahi karta.

const CACHE_KEY = "live-feed:v1";
const CACHE_TTL_MS = 5 * 60_000;
const FETCH_TIMEOUT_MS = 7_000;

interface CachedFeed {
  at: number;
  items: LiveItem[];
}

let memCache: CachedFeed | null = null;

// ---------------------------------------------------------------- helpers

async function fetchJson<T>(url: string): Promise<T | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "user-agent": "NEALTH-live-feed/1.0", accept: "application/json" },
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

function truncate(s: string, n: number): string {
  const clean = s.replace(/\s+/g, " ").trim();
  return clean.length > n ? `${clean.slice(0, n - 1)}…` : clean;
}

function stripHtml(s: string): string {
  return s
    .replace(/<[^>]*>/g, " ")
    .replace(/&[a-z#0-9]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------------------------------------------------------------- sources

interface HnItem {
  id: number;
  type?: string;
  title?: string;
  url?: string;
  by?: string;
  score?: number;
  time?: number;
}

async function fromHackerNews(): Promise<LiveItem[]> {
  const ids = await fetchJson<number[]>(
    "https://hacker-news.firebaseio.com/v0/topstories.json",
  );
  if (!ids?.length) return [];
  const top = ids.slice(0, 14);
  const items = await Promise.all(top.map((id) => fetchJson<HnItem>(
    `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
  )));
  const out: LiveItem[] = [];
  for (const it of items) {
    if (!it || it.type !== "story" || !it.title) continue;
    out.push({
      id: `hn-${it.id}`,
      type: "topic",
      title: it.title,
      text: `${it.score ?? 0} points · ${it.by ?? "kisi user"} ne post kiya`,
      source: "Hacker News",
      sourceUrl: it.url ?? `https://news.ycombinator.com/item?id=${it.id}`,
      ts: (it.time ?? Math.floor(Date.now() / 1000)) * 1000,
    });
  }
  return out;
}

interface WikiPage {
  titles?: { normalized?: string };
  normalizedtitle?: string;
  title?: string;
  extract?: string;
  description?: string | { text?: string };
  thumbnail?: { source?: string };
  originalimage?: { source?: string };
  content_urls?: { desktop?: { page?: string } };
}
interface WikiFeatured {
  tfa?: WikiPage;
  image?: WikiPage;
  mostread?: { articles?: WikiPage[] };
  news?: Array<{ story?: string; links?: WikiPage[] }>;
}

function wikiDateStr(d: Date): string {
  return d.toISOString().slice(0, 10).replaceAll("-", "/");
}

async function fromWikipedia(): Promise<LiveItem[]> {
  // Aaj ka featured feed; na mile to kal ka try karo (timezone edge).
  let feed = await fetchJson<WikiFeatured>(
    `https://en.wikipedia.org/api/rest_v1/feed/featured/${wikiDateStr(new Date())}`,
  );
  if (!feed) {
    const y = new Date(Date.now() - 86_400_000);
    feed = await fetchJson<WikiFeatured>(
      `https://en.wikipedia.org/api/rest_v1/feed/featured/${wikiDateStr(y)}`,
    );
  }
  if (!feed) return [];
  const out: LiveItem[] = [];
  const now = Date.now();
  const pageUrl = (p: WikiPage) =>
    p.content_urls?.desktop?.page ??
    `https://en.wikipedia.org/wiki/${encodeURIComponent((p.titles?.normalized ?? p.title ?? "").replace(/\s+/g, "_"))}`;
  const pageTitle = (p: WikiPage) =>
    p.titles?.normalized ?? p.normalizedtitle ?? (p.title ?? "").replace(/_/g, " ");

  if (feed.tfa?.extract) {
    out.push({
      id: `wiki-tfa-${pageTitle(feed.tfa)}`,
      type: "topic",
      title: pageTitle(feed.tfa),
      text: truncate(feed.tfa.extract, 240),
      mediaUrl: feed.tfa.thumbnail?.source,
      source: "Wikipedia",
      sourceUrl: pageUrl(feed.tfa),
      ts: now,
    });
  }
  const img = feed.image;
  if (img?.thumbnail?.source || img?.originalimage?.source) {
    const desc =
      typeof img.description === "string" ? img.description : img.description?.text;
    out.push({
      id: `wiki-img-${pageTitle(img)}`,
      type: "photo",
      title: pageTitle(img) || "Photo of the Day",
      text: desc ? truncate(desc, 180) : "Wikipedia Photo of the Day",
      mediaUrl: img.originalimage?.source ?? img.thumbnail?.source,
      source: "Wikipedia",
      sourceUrl: pageUrl(img),
      ts: now,
    });
  }
  for (const a of (feed.mostread?.articles ?? []).slice(0, 5)) {
    if (!a.extract) continue;
    out.push({
      id: `wiki-mr-${pageTitle(a)}`,
      type: "topic",
      title: pageTitle(a),
      text: truncate(a.extract, 200),
      mediaUrl: a.thumbnail?.source,
      source: "Wikipedia",
      sourceUrl: pageUrl(a),
      ts: now,
    });
  }
  for (const n of (feed.news ?? []).slice(0, 2)) {
    const link = n.links?.[0];
    const storyText = n.story ? truncate(stripHtml(n.story), 200) : "";
    if (!link || !storyText) continue;
    out.push({
      id: `wiki-news-${pageTitle(link)}`,
      type: "topic",
      title: pageTitle(link),
      text: storyText,
      mediaUrl: link.thumbnail?.source,
      source: "Wikipedia",
      sourceUrl: pageUrl(link),
      ts: now,
    });
  }
  return out;
}

interface OpenverseResult {
  id?: string;
  title?: string;
  url?: string;
  foreign_landing_url?: string;
  creator?: string;
  license?: string;
}
interface OpenverseResponse {
  results?: OpenverseResult[];
}

const PHOTO_QUERIES = [
  "nature landscape",
  "city night lights",
  "ocean waves",
  "mountain sunrise",
  "wild animals",
  "old architecture",
];

async function fromOpenverse(): Promise<LiveItem[]> {
  const q = PHOTO_QUERIES[Math.floor(Date.now() / 3_600_000) % PHOTO_QUERIES.length];
  const data = await fetchJson<OpenverseResponse>(
    `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=10&license_type=all`,
  );
  if (!data?.results?.length) return [];
  const now = Date.now();
  const out: LiveItem[] = [];
  for (const r of data.results) {
    if (!r.url) continue;
    const credit = r.creator
      ? `Photo: ${r.creator}${r.license ? ` · License ${r.license.toUpperCase()}` : ""}`
      : "Openverse se free-license photo";
    out.push({
      id: `ov-${r.id ?? r.url}`,
      type: "photo",
      title: r.title?.trim() || "Internet se photo",
      text: credit,
      mediaUrl: r.url,
      source: "Openverse",
      sourceUrl: r.foreign_landing_url ?? r.url,
      ts: now,
    });
  }
  return out.slice(0, 8);
}

interface IaSearchDoc {
  identifier?: string;
  title?: string;
  date?: string;
}
interface IaSearchResponse {
  response?: { docs?: IaSearchDoc[] };
}
interface IaFile {
  name?: string;
  format?: string;
  size?: string;
}
interface IaMetadata {
  metadata?: { title?: string };
  files?: IaFile[];
}

function pickMp4(files: IaFile[]): string | null {
  const mp4s = files.filter((f) => f.name?.toLowerCase().endsWith(".mp4"));
  if (mp4s.length === 0) return null;
  const small = mp4s.find((f) => (f.format ?? "").includes("512Kb"));
  if (small?.name) return small.name;
  const sized = mp4s
    .map((f) => ({ name: f.name as string, size: Number.parseInt(f.size ?? "", 10) || Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.size - b.size);
  return sized[0]?.name ?? null;
}

async function fromInternetArchive(): Promise<LiveItem[]> {
  // Prelinger collection: public-domain classic films/ads — verified
  // direct .mp4 links. Page ghuma ke variety rakho (har ghante agli).
  const page = (Math.floor(Date.now() / 3_600_000) % 3) + 1;
  const search = await fetchJson<IaSearchResponse>(
    "https://archive.org/advancedsearch.php?q=collection%3Aprelinger" +
      "&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=date" +
      `&sort%5B%5D=downloads+desc&rows=6&page=${page}&output=json`,
  );
  const docs = (search?.response?.docs ?? []).filter((d) => d.identifier);
  if (docs.length === 0) return [];
  const out: LiveItem[] = [];
  await Promise.all(
    docs.map(async (doc) => {
      const id = doc.identifier as string;
      const meta = await fetchJson<IaMetadata>(`https://archive.org/metadata/${id}`);
      if (!meta?.files) return;
      const file = pickMp4(meta.files);
      if (!file) return;
      const dateTs = doc.date ? Date.parse(doc.date) : NaN;
      out.push({
        id: `ia-${id}`,
        type: "video",
        title: meta.metadata?.title ?? doc.title ?? id,
        text: "Public domain classic video · Internet Archive",
        mediaUrl: `https://archive.org/download/${id}/${encodeURIComponent(file)}`,
        posterUrl: `https://archive.org/services/img/${id}`,
        source: "Internet Archive",
        sourceUrl: `https://archive.org/details/${id}`,
        ts: Number.isNaN(dateTs) ? Date.now() : dateTs,
      });
    }),
  );
  return out;
}

// ---------------------------------------------------------------- assembly

/** Buckets ko round-robin mila ke feed varied rakho: video, photo, topic… */
function interleave(buckets: LiveItem[][]): LiveItem[] {
  const out: LiveItem[] = [];
  const queues = buckets.map((b) => [...b]);
  let progressed = true;
  while (progressed && out.length < 32) {
    progressed = false;
    for (const q of queues) {
      const item = q.shift();
      if (item) {
        out.push(item);
        progressed = true;
        if (out.length >= 32) break;
      }
    }
  }
  return out;
}

async function fetchFresh(): Promise<LiveItem[]> {
  const [hn, wiki, photos, videos] = await Promise.allSettled([
    fromHackerNews(),
    fromWikipedia(),
    fromOpenverse(),
    fromInternetArchive(),
  ]);
  const val = (r: PromiseSettledResult<LiveItem[]>) =>
    r.status === "fulfilled" ? r.value : [];
  return interleave([val(videos), val(photos), val(wiki), val(hn)]);
}

async function readKvCache(): Promise<CachedFeed | null> {
  try {
    const be = await getBackend();
    if (!be) return null;
    const raw = await be.kv.get(CACHE_KEY, "arrayBuffer");
    if (!raw) return null;
    const parsed = JSON.parse(new TextDecoder().decode(raw)) as CachedFeed;
    if (!parsed || typeof parsed.at !== "number" || !Array.isArray(parsed.items)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeKvCache(feed: CachedFeed): Promise<void> {
  try {
    const be = await getBackend();
    if (!be) return;
    await be.kv.put(CACHE_KEY, JSON.stringify(feed));
  } catch {
    // Cache write fail ho to koi baat nahi — feed phir bhi serve hoga.
  }
}

async function getLiveFeed(): Promise<CachedFeed> {
  const now = Date.now();
  if (memCache && now - memCache.at < CACHE_TTL_MS) return memCache;
  const kv = await readKvCache();
  if (kv && now - kv.at < CACHE_TTL_MS) {
    memCache = kv;
    return kv;
  }
  const items = await fetchFresh();
  // Sab sources fail ho jayein to purana cache hi de do (empty se behtar).
  if (items.length === 0 && (kv ?? memCache)) return (kv ?? memCache) as CachedFeed;
  const feed: CachedFeed = { at: now, items };
  memCache = feed;
  await writeKvCache(feed);
  return feed;
}

// ---------------------------------------------------------------- route

export const Route = createFileRoute("/api/live-feed")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!ipRateLimitOk(request, "live-feed", 90)) {
          return Response.json(
            { ok: false, fetchedAt: Date.now(), items: [], error: "Too many requests" },
            { status: 429 },
          );
        }
        const feed = await getLiveFeed();
        return Response.json(
          { ok: feed.items.length > 0, fetchedAt: feed.at, items: feed.items },
          { headers: { "cache-control": "public, max-age=120" } },
        );
      },
    },
  },
});
