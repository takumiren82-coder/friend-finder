// Chat media pipeline: compress → Supabase Storage → public URL.
//
// Why this exists: chat photos used to be inlined into the `messages.content`
// text column as base64 data URLs. A single phone photo became a ~8 MB text
// value in one insert + realtime payload, which on mobile networks looked
// exactly like a hang (no optimistic bubble, no error surface). Storage
// uploads follow the same bucket/path conventions as the working gallery
// (bucket "gallery", path `${room}/${myId}/${ts}-${name}`).
import { supabase, GALLERY_BUCKET } from "@/lib/supabase";

/** Downscale + re-encode an image to JPEG (max dimension ~1600px, q≈0.82). */
export async function compressImage(file: File | Blob, maxPx = 1600, quality = 0.82): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxPx / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.type === "image/jpeg") return file;
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const cx = canvas.getContext("2d");
    if (!cx) return file;
    cx.drawImage(bmp, 0, 0, w, h);
    bmp.close?.();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", quality));
    return blob ?? file;
  } catch {
    return file; // decode unsupported (e.g. HEIC on some browsers) → send original
  }
}

/** Upload a blob/file to the gallery bucket using the gallery's path style. */
export async function uploadChatMedia(
  room: string,
  myId: string,
  data: Blob,
  filename: string,
  contentType: string,
): Promise<string> {
  const safe = filename.replace(/[^\w.\-]/g, "_");
  const path = `${room}/${myId}/${Date.now()}-${safe}`;
  const { error } = await supabase.storage
    .from(GALLERY_BUCKET)
    .upload(path, data, { upsert: true, contentType });
  if (error) throw error;
  const { data: pub } = supabase.storage.from(GALLERY_BUCKET).getPublicUrl(path);
  if (!pub?.publicUrl) throw new Error("Upload finished but no URL was returned.");
  return pub.publicUrl;
}

export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const res = await fetch(dataUrl);
  return res.blob();
}

/** Deterministic pseudo-waveform (stable per seed) — fallback when the real
 *  audio cannot be decoded (streaming URL, exotic codec, decode error). */
export function pseudoWaveform(seed: string, bars = 36): number[] {
  let h = 2166136261;
  const out: number[] = [];
  for (let i = 0; i < bars; i++) {
    h ^= seed.charCodeAt(i % seed.length) + i * 31;
    h = Math.imul(h, 16777619);
    const v = ((h >>> 0) % 1000) / 1000;
    out.push(0.25 + 0.75 * Math.abs(Math.sin(i * 0.55) * 0.6 + v * 0.4));
  }
  return out;
}

const waveCache = new Map<string, number[]>();

/** Real waveform peaks decoded with WebAudio. Cached per URL. */
export async function waveformFromUrl(url: string, bars = 36): Promise<number[] | null> {
  const hit = waveCache.get(url);
  if (hit) return hit;
  try {
    const res = await fetch(url);
    const buf = await res.arrayBuffer();
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    const ac = new AC();
    const audio = await ac.decodeAudioData(buf);
    const ch = audio.getChannelData(0);
    const step = Math.max(1, Math.floor(ch.length / bars));
    const out: number[] = [];
    for (let i = 0; i < bars; i++) {
      let peak = 0;
      const start = i * step;
      for (let j = 0; j < step; j += Math.max(1, Math.floor(step / 24))) {
        const v = Math.abs(ch[start + j] ?? 0);
        if (v > peak) peak = v;
      }
      out.push(0.15 + 0.85 * Math.min(1, peak));
    }
    void ac.close().catch(() => {});
    waveCache.set(url, out);
    return out;
  } catch {
    return null;
  }
}
