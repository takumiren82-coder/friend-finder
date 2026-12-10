// Private Gallery (Memory Vault) — shared listing helpers.
// The gallery page (hub.gallery) and the Watch Party "Private Gallery"
// picker both read the same Supabase Storage bucket, so the listing logic
// lives here once: files sit under `${room}/${uid}/...` in the `gallery`
// bucket, one folder per member, and are served via public URLs.

import { supabase, GALLERY_BUCKET } from "@/lib/supabase";

export interface GItem {
  name: string;
  url: string;
  path: string;
  /** Storage object creation time (ISO) — drives the date grouping. */
  createdAt: string;
  /** Uid folder the item lives under — the uploader. */
  owner: string;
}

export const isVideoName = (n: string) => /\.(mp4|mov|webm|m4v)$/i.test(n);

/** Pill format from the reference: "28 December, 2025". */
export function pillDate(iso: string) {
  const d = new Date(iso);
  return `${d.getDate()} ${d.toLocaleDateString("en-IN", { month: "long" })}, ${d.getFullYear()}`;
}

/** Human title from the stored file name ("1699…-ai-photo.png" → "Ai Photo"). */
export function titleOf(it: GItem) {
  const base = it.name
    .replace(/^\d{10,}-/, "")
    .replace(/\.[^.]+$/, "")
    .replace(/[-_]+/g, " ")
    .trim();
  if (!base || /^\d+$/.test(base)) return pillDate(it.createdAt);
  return base.replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface GalleryListResult {
  items: GItem[];
  /** Set when the storage backend could not be reached / answered. */
  error?: string;
}

/**
 * List every item in a room's shared gallery, newest first. Never throws —
 * a failed fetch comes back as `error` with an empty list so callers can
 * show an honest empty/failed state instead of inventing items.
 */
export async function listGalleryItems(room: string): Promise<GalleryListResult> {
  if (!room) return { items: [], error: "No room" };
  try {
    // Each member uploads under `${room}/${uid}/...`
    const { data: folders, error: ferr } = await supabase.storage
      .from(GALLERY_BUCKET)
      .list(room, { limit: 100 });
    if (ferr) return { items: [], error: ferr.message };
    const uidFolders = (folders ?? []).filter((f) => f.id === null).map((f) => f.name);
    const all: GItem[] = [];
    for (const uid of uidFolders) {
      const { data: files } = await supabase.storage
        .from(GALLERY_BUCKET)
        .list(`${room}/${uid}`, { limit: 200, sortBy: { column: "created_at", order: "desc" } });
      for (const f of files ?? []) {
        if (f.id === null) continue;
        const path = `${room}/${uid}/${f.name}`;
        const { data: pub } = supabase.storage.from(GALLERY_BUCKET).getPublicUrl(path);
        all.push({
          name: f.name,
          url: pub.publicUrl,
          path,
          createdAt: (f as { created_at?: string }).created_at ?? new Date(0).toISOString(),
          owner: uid,
        });
      }
    }
    all.sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
    return { items: all };
  } catch (e) {
    return { items: [], error: e instanceof Error ? e.message : "Failed to fetch" };
  }
}

/** Only the video files (mp4 / webm / mov / m4v) from a gallery listing. */
export function galleryVideos(items: GItem[]): GItem[] {
  return items.filter((i) => isVideoName(i.name));
}
