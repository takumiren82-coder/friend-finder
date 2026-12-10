import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Download,
  Images,
  Loader2,
  Save,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { BottomNav } from "@/components/BottomNav";
import { CameraCapture } from "@/components/CameraCapture";
import { stylizeWithGemini } from "@/lib/ghibli.functions";
import { supabase, GALLERY_BUCKET } from "@/lib/supabase";
import { getMyId, getRoom } from "@/lib/identity";

export const Route = createFileRoute("/hub/ai-photo")({
  component: AiPhotoStyle,
});

// AI Photo Style — turn a photo into a premium modern anime illustration.
// The heavy lifting happens server-side in stylizeWithGemini (Lovable AI
// Gateway, key auto-provisioned and stays on the server — zero user setup).
// This page only picks/captures a photo, shrinks
// it, shows before/after, and can save the result to the shared Gallery.

const MAX_SIDE = 1024;

type AiStyle = "modern" | "watercolor" | "manga" | "cyberpunk" | "comic";
const STYLE_OPTIONS: Array<{ id: AiStyle; label: string }> = [
  { id: "modern", label: "Modern Anime" },
  { id: "watercolor", label: "Soft Watercolor" },
  { id: "manga", label: "Manga" },
  { id: "cyberpunk", label: "Cyberpunk Neon" },
  { id: "comic", label: "Comic Pop" },
];

// Pass 3: conversion history (last 8 results kept on-device).
const HISTORY_KEY = "nealth_ai_photo_history_v1";
interface HistoryItem {
  id: string;
  result: string;
  style: AiStyle;
  at: number;
}
function loadHistory(): HistoryItem[] {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as HistoryItem[];
  } catch {
    return [];
  }
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = src;
  });
}

/** Downscale a data-URL image to at most MAX_SIDE px and return raw base64. */
async function downscaleToBase64(srcDataUrl: string) {
  const img = await loadImage(srcDataUrl);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  ctx.drawImage(img, 0, 0, w, h);
  const dataUrl = c.toDataURL("image/jpeg", 0.85);
  return { b64: dataUrl.split(",")[1] ?? "", mimeType: "image/jpeg" as const, dataUrl };
}

function base64ToBlob(b64: string, mime: string): Blob {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

function fileToDataUrl(file: File) {
  return new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = rej;
    r.readAsDataURL(file);
  });
}

function AiPhotoStyle() {
  const navigate = useNavigate();
  const runStylize = useServerFn(stylizeWithGemini);
  const fileRef = useRef<HTMLInputElement>(null);

  const [original, setOriginal] = useState<string | null>(null); // data URL preview
  const [result, setResult] = useState<string | null>(null); // data URL of AI image
  const [style, setStyle] = useState<AiStyle>("modern");
  const [busy, setBusy] = useState(false);
  const [elapsed, setElapsed] = useState(0);

  // Live seconds counter while a conversion is running, so the AFTER box
  // shows real progress instead of a blank placeholder.
  useEffect(() => {
    if (!busy) {
      setElapsed(0);
      return;
    }
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  // Pass 3: before/after compare slider + conversion history + share.
  const [compare, setCompare] = useState(50);
  const [history, setHistory] = useState<HistoryItem[]>(loadHistory);

  const reset = () => {
    setOriginal(null);
    setResult(null);
    setError(null);
    setNote(null);
  };

  const onPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      setError("Please choose a photo (image file).");
      return;
    }
    setError(null);
    setNote(null);
    setResult(null);
    setOriginal(await fileToDataUrl(f));
  };

  const onCapture = (dataUrl: string) => {
    setShowCamera(false);
    setError(null);
    setNote(null);
    setResult(null);
    setOriginal(dataUrl);
  };

  const convert = async () => {
    if (!original || busy) return;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      const { b64, mimeType } = await downscaleToBase64(original);
      const res = await runStylize({ data: { imageBase64: b64, mimeType, style } });
      const url = `data:${res.mimeType};base64,${res.b64}`;
      setResult(url);
      setCompare(50);
      setHistory((prev) => {
        const next = [{ id: `h-${Date.now()}`, result: url, style, at: Date.now() }, ...prev].slice(0, 8);
        try {
          localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
        } catch { /* storage full — history is a nicety */ }
        return next;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Conversion failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  const saveToGallery = async () => {
    if (!result || saving) return;
    const room = getRoom();
    const myId = getMyId();
    if (!room || !myId) {
      setError("Connect with your partner in Chats first — the Gallery belongs to your room.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const b64 = result.split(",")[1] ?? "";
      const mime = result.slice(5, result.indexOf(";")) || "image/png";
      const blob = base64ToBlob(b64, mime);
      const path = `${room}/${myId}/${Date.now()}-ai-photo.png`;
      const { error: upErr } = await supabase.storage
        .from(GALLERY_BUCKET)
        .upload(path, blob, { upsert: true, contentType: mime });
      if (upErr) throw upErr;
      setNote("Saved to your Gallery (Memory Vault).");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save to Gallery.");
    } finally {
      setSaving(false);
    }
  };

  const shareResult = async () => {
    if (!result) return;
    try {
      const blob = base64ToBlob(result.split(",")[1] ?? "", result.slice(5, result.indexOf(";")) || "image/png");
      const file = new File([blob], "ai-photo-style.png", { type: blob.type || "image/png" });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.canShare?.({ files: [file] })) {
        await nav.share({ files: [file], title: "My NEALTH AI Photo" });
        return;
      }
      if (navigator.share) {
        await navigator.share({ title: "My NEALTH AI Photo", text: "Made with NEALTH AI Photo ✨" });
        return;
      }
      setNote("Sharing isn't supported here — use Download instead.");
    } catch {
      /* user cancelled the share sheet */
    }
  };

  return (
    <div className="hub-screen-bg screen-in min-h-screen pb-28">
      <div className="mx-auto max-w-2xl px-4 pt-4">
        <header className="mb-4 flex items-center gap-3">
          <button onClick={() => navigate({ to: "/hub" })} aria-label="Back" className="text-foreground">
            <ArrowLeft className="h-5 w-5" strokeWidth={1.8} />
          </button>
          <h1 className="min-w-0 flex-1 truncate font-heading text-[19px] font-bold tracking-tight text-foreground">
            AI Photo Style
          </h1>
          <Sparkles className="h-5 w-5 text-gold" strokeWidth={1.8} />
        </header>

        <p className="mb-4 text-xs leading-relaxed text-muted-foreground">
          Turn any photo into a high-quality modern anime illustration — clean line
          art, rich colors, cinematic light, same people and scene. One photo at a time.
        </p>

        {error && (
          <div className="mb-4 rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            {error}
          </div>
        )}
        {note && (
          <div className="mb-4 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
            {note}
          </div>
        )}

        {!original ? (
          <div className="ornate-card flex flex-col items-center gap-3 px-6 py-10 text-center">
            <Sparkles className="h-8 w-8 text-gold" strokeWidth={1.5} />
            <p className="text-sm text-foreground">Choose a photo to restyle</p>
            <div className="mt-2 flex flex-wrap justify-center gap-3">
              <button
                onClick={() => fileRef.current?.click()}
                className="gold-btn inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-sm"
              >
                <Images className="h-4 w-4" /> Pick Photo
              </button>
              <button
                onClick={() => setShowCamera(true)}
                className="inline-flex items-center gap-2 rounded-md border border-white/15 px-5 py-2.5 text-sm text-foreground"
              >
                <Camera className="h-4 w-4" /> Take Photo
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <figure>
                <img
                  src={original}
                  alt="Original"
                  className="aspect-[3/4] w-full rounded-lg object-cover"
                />
                <figcaption className="mt-1.5 text-center text-[11px] tracking-wide text-muted-foreground">
                  BEFORE
                </figcaption>
              </figure>
              <figure>
                {result ? (
                  <img
                    src={result}
                    alt="AI styled"
                    className="aspect-[3/4] w-full rounded-lg object-cover"
                  />
                ) : (
                  <div className="flex aspect-[3/4] w-full items-center justify-center rounded-lg border border-dashed border-white/15 px-4 text-center text-[11px] text-muted-foreground">
                    {busy ? (
                      <div className="flex w-full flex-col items-center gap-2.5">
                        <Loader2 className="h-7 w-7 animate-spin text-gold" />
                        <p className="text-xs font-semibold text-foreground">
                          Painting your anime version…
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          {elapsed}s elapsed · usually takes 10–30 seconds
                        </p>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-amber-500 to-yellow-300 transition-all duration-1000"
                            style={{ width: `${Math.min(92, 6 + elapsed * 3)}%` }}
                          />
                        </div>
                        <p className="animate-pulse text-[10px] tracking-wide text-muted-foreground">
                          Drawing lines · Adding colors · Final touches
                        </p>
                      </div>
                    ) : (
                      "Your anime version will appear here"
                    )}
                  </div>
                )}
                <figcaption className="mt-1.5 text-center text-[11px] tracking-wide text-muted-foreground">
                  AFTER
                </figcaption>
              </figure>
            </div>

            {result && (
              <div>
                <p className="mb-2 text-[11px] font-semibold tracking-widest text-muted-foreground">
                  COMPARE — DRAG TO WIPE
                </p>
                <div className="relative overflow-hidden rounded-lg">
                  <img src={result} alt="AI styled full" className="aspect-[3/4] w-full object-cover" />
                  <div className="absolute inset-0 overflow-hidden" style={{ width: `${compare}%` }}>
                    <img
                      src={original}
                      alt="Original full"
                      className="aspect-[3/4] h-full object-cover"
                      style={{ width: `${(100 / Math.max(compare, 1)) * 100}%`, maxWidth: "none" }}
                    />
                  </div>
                  <div
                    className="absolute inset-y-0 w-0.5 bg-white shadow-[0_0_12px_rgba(0,0,0,0.8)]"
                    style={{ left: `${compare}%` }}
                  />
                  <span className="absolute left-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white">BEFORE</span>
                  <span className="absolute right-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-semibold text-white">AFTER</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={compare}
                    onChange={(e) => setCompare(Number(e.target.value))}
                    aria-label="Compare before and after"
                    className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
                  />
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-[11px] font-semibold tracking-widest text-muted-foreground">
                STYLE
              </p>
              <div className="flex flex-wrap gap-2">
                {STYLE_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    onClick={() => {
                      setStyle(o.id);
                      setResult(null);
                    }}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all ${
                      style === o.id
                        ? "border-transparent bg-primary text-primary-foreground"
                        : "border-white/15 text-foreground"
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              {!result ? (
                <button
                  onClick={convert}
                  disabled={busy}
                  className="gold-btn inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-sm disabled:opacity-60"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {busy ? "Converting…" : "Convert to Anime Style"}
                </button>
              ) : (
                <>
                  <a
                    href={result}
                    download="ai-photo-style.png"
                    className="gold-btn inline-flex items-center gap-2 rounded-md px-5 py-2.5 text-sm"
                  >
                    <Download className="h-4 w-4" /> Download
                  </a>
                  <button
                    onClick={saveToGallery}
                    disabled={saving}
                    className="inline-flex items-center gap-2 rounded-md border border-white/15 px-5 py-2.5 text-sm text-foreground disabled:opacity-60"
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Save to Gallery
                  </button>
                  <button
                    onClick={() => void shareResult()}
                    className="inline-flex items-center gap-2 rounded-md border border-white/15 px-5 py-2.5 text-sm text-foreground"
                  >
                    <Share2 className="h-4 w-4" /> Share
                  </button>
                  <button
                    onClick={convert}
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-md border border-white/15 px-5 py-2.5 text-sm text-foreground disabled:opacity-60"
                  >
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                    Redo
                  </button>
                </>
              )}
              <button
                onClick={reset}
                className="inline-flex items-center gap-2 rounded-md px-3 py-2.5 text-sm text-muted-foreground"
              >
                <X className="h-4 w-4" /> Start Over
              </button>
            </div>
          </div>
        )}
        {history.length > 0 && (
          <div className="mt-6">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[11px] font-semibold tracking-widest text-muted-foreground">
                RECENT CONVERSIONS
              </p>
              <button
                type="button"
                className="text-[11px] font-medium text-muted-foreground underline-offset-2 hover:underline"
                onClick={() => {
                  setHistory([]);
                  try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ }
                }}
              >
                Clear history
              </button>
            </div>
            <div className="scrollbar-none -mx-4 flex gap-2.5 overflow-x-auto px-4 pb-1">
              {history.map((h) => (
                <button
                  key={h.id}
                  type="button"
                  className="press shrink-0 text-left"
                  onClick={() => {
                    setResult(h.result);
                    setStyle(h.style);
                    if (!original) setOriginal(h.result);
                    setNote(`Restored your ${STYLE_OPTIONS.find((s) => s.id === h.style)?.label ?? ""} conversion.`);
                  }}
                >
                  <img src={h.result} alt="" className="h-24 w-[72px] rounded-lg object-cover" loading="lazy" />
                  <span className="mt-1 block text-center text-[10px] text-muted-foreground">
                    {STYLE_OPTIONS.find((s) => s.id === h.style)?.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPick} />
      {showCamera && <CameraCapture onClose={() => setShowCamera(false)} onCapture={onCapture} />}
      <BottomNav active="gallery" />
    </div>
  );
}
