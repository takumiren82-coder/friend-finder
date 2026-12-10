import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Brush,
  Camera,
  Check,
  Clock,
  HelpCircle,
  ImagePlus,
  Loader2,
  MapPin,
  Music,
  Pause,
  Play,
  Save,
  Sparkles,
  Sticker,
  Timer,
  Type,
  Video,
  X,
} from "lucide-react";
import { BottomNav } from "@/components/BottomNav";
import { CameraCapture } from "@/components/CameraCapture";
import { getMyName } from "@/lib/identity";
import {
  loadSocial,
  myProfile,
  saveSocial,
  type SocialPost,
  type StoryItem,
} from "@/lib/social";
import {
  CAPTION_STYLES,
  MUSIC_ATTRIBUTION,
  NEALTH_STICKERS,
  STORY_SONGS,
} from "@/lib/story-music";
import { showToast } from "@/lib/toast";

// The story VIEWER (feed) renders these Pass 3 extras; the editor collects
// them here. Typed locally so the editor compiles against the extended
// StoryItem shape.
type StoryDraft = StoryItem & {
  poll?: { q: string; options: [string, string] };
  question?: string;
  countdownTo?: number;
  locTag?: string;
  drawing?: string;
  captionSize?: number;
};

const POST_DRAFT_KEY = "nealth_post_draft";
const SCHEDULED_POSTS_KEY = "nealth_scheduled_posts_v1";

export const Route = createFileRoute("/hub/create")({
  validateSearch: (s: Record<string, unknown>) => ({
    mode: s.mode === "story" ? ("story" as const) : ("post" as const),
    // Set by the + Create sheet's Camera entry — opens the in-app camera
    // (with filters) the moment this page mounts. Key stays ABSENT unless
    // requested so existing navigate() calls need no change.
    ...(s.camera === "1" ? { camera: "1" as const } : {}),
  }),
  component: CreatePage,
});

// Downscale an image file to a data URL (max 1080px) so posts/stories can
// persist in the local social store. Videos stay session object URLs.
function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1080 / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = reject;
    img.src = url;
  });
}

// Downscale a captured photo (data URL) to max 1080px, same budget as
// gallery picks, so camera shots persist in the local social store too.
function downscaleDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1080 / Math.max(img.width, img.height));
      if (scale >= 1) {
        resolve(dataUrl);
        return;
      }
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL("image/jpeg", 0.82));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function CreatePage() {
  const { mode, camera } = Route.useSearch();
  const navigate = useNavigate();
  const me = myProfile(getMyName());
  const fileRef = useRef<HTMLInputElement>(null);
  const [showCamera, setShowCamera] = useState(false);

  // Arriving from the Create sheet's Camera entry → open the camera now.
  useEffect(() => {
    if (camera === "1") setShowCamera(true);
  }, [camera]);

  const [media, setMedia] = useState<{ kind: "image" | "video"; url: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [caption, setCaption] = useState("");
  const [visibility, setVisibility] = useState<SocialPost["visibility"]>("Public");

  // Story editor state
  const [songId, setSongId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [captionStyle, setCaptionStyle] = useState(CAPTION_STYLES[0].id);
  const [captionY, setCaptionY] = useState(68); // % from top
  const [captionSize, setCaptionSize] = useState(16); // px, 12–26
  const [stickers, setStickers] = useState<string[]>([]);
  const [panel, setPanel] = useState<
    "music" | "caption" | "stickers" | "draw" | "poll" | "question" | "countdown" | "location" | null
  >(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef(false);

  // Pass 3 story extras: freehand drawing + sticker widgets.
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const undoStackRef = useRef<string[]>([]);
  const [hasDrawing, setHasDrawing] = useState(false);
  const [brushColor, setBrushColor] = useState("#ffffff");
  const [brushBig, setBrushBig] = useState(false);
  const [pollQ, setPollQ] = useState("");
  const [pollOpts, setPollOpts] = useState<[string, string]>(["Yes", "No"]);
  const [questionText, setQuestionText] = useState("");
  const [countdownLabel, setCountdownLabel] = useState("");
  const [countdownAt, setCountdownAt] = useState("");
  const [locTag, setLocTag] = useState("");

  // Post composer extras: local draft + scheduled posts.
  const [hasDraft, setHasDraft] = useState(false);

  useEffect(() => () => audioRef.current?.pause(), []);

  // Restore a saved post draft on mount (post mode only).
  useEffect(() => {
    if (mode === "story") return;
    try {
      const raw = localStorage.getItem(POST_DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw) as { caption?: string; image?: string; mediaType?: string };
      if (d.caption) setCaption(d.caption);
      if (d.image) setMedia({ kind: "image", url: d.image });
      setHasDraft(true);
      showToast("Draft restored 📝");
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pick = async (file: File) => {
    setBusy(true);
    // A fresh photo starts with a clean drawing layer.
    setHasDrawing(false);
    undoStackRef.current = [];
    try {
      if (file.type.startsWith("video/")) {
        setMedia({ kind: "video", url: URL.createObjectURL(file) });
      } else {
        setMedia({ kind: "image", url: await fileToDataUrl(file) });
      }
    } finally {
      setBusy(false);
    }
  };

  const togglePreview = (id: string, src: string) => {
    if (playingId === id) {
      audioRef.current?.pause();
      setPlayingId(null);
      return;
    }
    if (!audioRef.current) audioRef.current = new Audio();
    audioRef.current.src = src;
    void audioRef.current.play();
    setPlayingId(id);
  };

  const publishPost = () => {
    if (!media) return;
    const state = loadSocial();
    const post: SocialPost = {
      id: `mine-${Date.now()}`,
      handle: me.handle,
      caption: caption.trim(),
      image: media.kind === "image" ? media.url : "",
      mediaType: media.kind,
      videoUrl: media.kind === "video" ? media.url : undefined,
      createdAt: Date.now(),
      likes: 0,
      comments: 0,
      visibility,
    };
    saveSocial({ ...state, myPosts: [post, ...state.myPosts] });
    try {
      localStorage.removeItem(POST_DRAFT_KEY);
    } catch {
      /* ignore */
    }
    setHasDraft(false);
    navigate({ to: "/hub/profile" });
  };

  const publishStory = () => {
    if (!media || media.kind !== "image") return;
    const state = loadSocial();
    const countdownTo = countdownAt ? new Date(countdownAt).getTime() : NaN;
    const story: StoryDraft = {
      id: `story-mine-${Date.now()}`,
      handle: me.handle,
      image: media.url,
      createdAt: Date.now(),
      songId: songId ?? undefined,
      caption: caption.trim() || undefined,
      captionStyle,
      captionY,
      stickers,
      captionSize,
      poll:
        pollQ.trim() && pollOpts[0].trim() && pollOpts[1].trim()
          ? { q: pollQ.trim(), options: [pollOpts[0].trim(), pollOpts[1].trim()] }
          : undefined,
      question: questionText.trim() || undefined,
      countdownTo: Number.isFinite(countdownTo) ? countdownTo : undefined,
      locTag: locTag.trim() || undefined,
      drawing: hasDrawing ? canvasRef.current?.toDataURL("image/png") : undefined,
    };
    saveSocial({ ...state, myStories: [story, ...state.myStories] });
    navigate({ to: "/hub/feed" });
  };

  // ---- post draft / scheduling -------------------------------------------
  const saveDraft = () => {
    try {
      localStorage.setItem(
        POST_DRAFT_KEY,
        JSON.stringify({
          caption,
          // Videos are session blob URLs — persist the caption only, with a
          // note, and skip the blob itself.
          image: media?.kind === "image" ? media.url : undefined,
          mediaType: media?.kind,
          note: media?.kind === "video" ? "Video draft — re-pick the video to post it." : undefined,
        }),
      );
      setHasDraft(true);
      showToast("Draft saved 📝");
    } catch {
      showToast("Couldn't save the draft");
    }
  };

  const discardDraft = () => {
    try {
      localStorage.removeItem(POST_DRAFT_KEY);
    } catch {
      /* ignore */
    }
    setHasDraft(false);
    setCaption("");
    setMedia(null);
    showToast("Draft discarded");
  };

  const schedulePost = (at: number, label: string) => {
    if (!media) return;
    try {
      const raw = localStorage.getItem(SCHEDULED_POSTS_KEY);
      const list = raw ? (JSON.parse(raw) as unknown[]) : [];
      list.push({
        id: `sched-post-${Date.now()}`,
        caption: caption.trim(),
        image: media.kind === "image" ? media.url : "",
        mediaType: media.kind,
        at,
      });
      localStorage.setItem(SCHEDULED_POSTS_KEY, JSON.stringify(list));
      showToast(`Post scheduled · ${label} ⏰`);
    } catch {
      showToast("Couldn't schedule the post");
    }
  };

  // ---- freehand drawing ----------------------------------------------------
  const canvasPoint = (e: React.PointerEvent) => {
    const c = canvasRef.current;
    if (!c) return null;
    const rect = c.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * c.width,
      y: ((e.clientY - rect.top) / rect.height) * c.height,
    };
  };

  const drawStart = (e: React.PointerEvent) => {
    const c = canvasRef.current;
    const pt = canvasPoint(e);
    if (!c || !pt) return;
    // Snapshot for Undo before this stroke changes anything.
    undoStackRef.current = [...undoStackRef.current.slice(-19), c.toDataURL()];
    drawingRef.current = true;
    lastPtRef.current = pt;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = brushColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, (brushBig ? 9 : 4.5) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    setHasDrawing(true);
  };

  const drawMove = (e: React.PointerEvent) => {
    if (!drawingRef.current) return;
    const c = canvasRef.current;
    const pt = canvasPoint(e);
    const last = lastPtRef.current;
    if (!c || !pt || !last) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = brushColor;
    ctx.lineWidth = brushBig ? 9 : 4.5;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(last.x, last.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPtRef.current = pt;
  };

  const drawEnd = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const undoDraw = () => {
    const c = canvasRef.current;
    const prev = undoStackRef.current[undoStackRef.current.length - 1];
    if (!c || !prev) return;
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    const img = new Image();
    img.onload = () => {
      const ctx = c.getContext("2d");
      ctx?.clearRect(0, 0, c.width, c.height);
      ctx?.drawImage(img, 0, 0);
      setHasDrawing(undoStackRef.current.length > 0);
    };
    img.src = prev;
  };

  const clearDraw = () => {
    const c = canvasRef.current;
    if (!c) return;
    if (hasDrawing) undoStackRef.current = [...undoStackRef.current.slice(-19), c.toDataURL()];
    c.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setHasDrawing(false);
  };

  const onCaptionPointer = (e: React.PointerEvent) => {
    if (!dragRef.current || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const pct = ((e.clientY - rect.top) / rect.height) * 100;
    setCaptionY(Math.max(8, Math.min(88, Math.round(pct))));
  };

  const activeStyle = CAPTION_STYLES.find((s) => s.id === captionStyle) ?? CAPTION_STYLES[0];
  const isStory = mode === "story";

  return (
    <div className="hub-screen-bg min-h-screen pb-32">
      <div className="mx-auto w-full max-w-md px-5 pt-5">
        <header className="flex items-center gap-3">
          <button
            type="button"
            aria-label="Back"
            onClick={() => navigate({ to: "/hub/feed" })}
            className="icon-btn press"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-heading text-[20px] font-bold">
            {isStory ? "New Story" : "New Post"}
          </h1>
          <span className="flex-1" />
          {media && (
            <button
              type="button"
              onClick={isStory ? publishStory : publishPost}
              className="gold-btn press rounded-full px-5 py-2 text-[13.5px]"
            >
              {isStory ? "Share Story" : "Post"}
            </button>
          )}
        </header>

        <input
          ref={fileRef}
          type="file"
          accept={isStory ? "image/*" : "image/*,video/*"}
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void pick(f);
            e.target.value = "";
          }}
        />

        {!media ? (
          <div className="mt-6 space-y-3">
            {/* Camera first — the user couldn't find it when it was only
                reachable from chat/AI Photo. Big, labelled, obvious. */}
            <button
              type="button"
              onClick={() => setShowCamera(true)}
              className="press flex w-full items-center gap-4 rounded-[2rem] px-6 py-6 text-left text-white"
              style={{ backgroundImage: "var(--gradient-primary)", boxShadow: "var(--shadow-glow)" }}
            >
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white/20">
                <Camera className="h-7 w-7" />
              </span>
              <span>
                <span className="font-heading block text-[17px] font-bold">
                  📷 Camera — Photo Kheench
                </span>
                <span className="block text-[13px] text-white/85">
                  Beauty filters ke saath seedha photo lo
                </span>
              </span>
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="press glass-card flex w-full flex-col items-center gap-3 rounded-[2rem] px-6 py-10 text-center"
            >
              {busy ? (
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
              ) : (
                <span
                  className="flex h-16 w-16 items-center justify-center rounded-full text-white"
                  style={{ backgroundImage: "var(--gradient-primary)", boxShadow: "var(--shadow-glow)" }}
                >
                  {isStory ? <ImagePlus className="h-7 w-7" /> : <Video className="h-7 w-7" />}
                </span>
              )}
              <span className="font-heading text-[16px] font-semibold">
                {busy ? "Preparing…" : isStory ? "Gallery se photo chuno" : "Gallery se photo ya video chuno"}
              </span>
              <span className="max-w-[260px] text-[13px] text-muted-foreground">
                {isStory
                  ? "Then add a free song, a draggable caption and NEALTH stickers."
                  : "It will appear in your My World feed and on Home."}
              </span>
            </button>
          </div>
        ) : isStory ? (
          <>
            {/* Story stage — 9:16 editor with draggable caption + stickers */}
            <div
              ref={stageRef}
              className="relative mx-auto mt-6 aspect-[9/16] w-full max-w-[340px] select-none overflow-hidden rounded-[1.8rem] bg-black"
              onPointerMove={onCaptionPointer}
              onPointerUp={() => (dragRef.current = false)}
            >
              <img src={media.url} alt="" className="h-full w-full object-cover" draggable={false} />
              {/* Freehand drawing layer — above the photo, below the caption.
                  Pointer events only while the Draw panel is open. */}
              <canvas
                ref={canvasRef}
                width={540}
                height={960}
                className={`absolute inset-0 h-full w-full touch-none ${
                  panel === "draw" ? "pointer-events-auto" : "pointer-events-none"
                }`}
                onPointerDown={drawStart}
                onPointerMove={drawMove}
                onPointerUp={drawEnd}
                onPointerLeave={drawEnd}
              />
              {locTag.trim() && (
                <span className="absolute bottom-3 left-3 flex items-center gap-1 rounded-full bg-black/55 px-3 py-1.5 text-[11.5px] font-semibold text-white backdrop-blur-sm">
                  <MapPin className="h-3.5 w-3.5" /> {locTag.trim()}
                </span>
              )}
              {(pollQ.trim() || questionText.trim() || countdownAt) && (
                <div className="pointer-events-none absolute inset-x-3 bottom-12 flex flex-col items-center gap-1.5">
                  {pollQ.trim() && (
                    <span className="rounded-2xl bg-white px-3.5 py-2 text-center text-[12px] font-bold text-black shadow-lg">
                      {pollQ.trim()}
                      <span className="mt-1 flex gap-1.5">
                        {pollOpts.map((o, i) => (
                          <span key={i} className="flex-1 rounded-full bg-black/10 px-2.5 py-1 text-[11px] font-semibold">
                            {o || `Option ${i + 1}`}
                          </span>
                        ))}
                      </span>
                    </span>
                  )}
                  {questionText.trim() && (
                    <span className="rounded-2xl bg-black/65 px-3.5 py-2 text-center text-[12px] font-semibold text-white backdrop-blur-sm">
                      ❓ {questionText.trim()}
                    </span>
                  )}
                  {countdownAt && (
                    <span className="rounded-full bg-black/65 px-3.5 py-1.5 text-[11.5px] font-semibold text-white backdrop-blur-sm">
                      ⏰ {countdownLabel.trim() || "Countdown"} ·{" "}
                      {new Date(countdownAt).toLocaleString("en-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                  )}
                </div>
              )}
              {stickers.map((sid, i) => {
                const st = NEALTH_STICKERS.find((x) => x.id === sid);
                if (!st) return null;
                return (
                  <span
                    key={`${sid}-${i}`}
                    className="absolute rounded-full px-3 py-1.5 text-[12px] font-bold text-white"
                    style={{
                      top: `${14 + i * 11}%`,
                      right: "6%",
                      backgroundImage: "var(--gradient-primary)",
                      boxShadow: "0 8px 20px -8px rgba(0,0,0,0.7)",
                    }}
                  >
                    {st.emoji ? `${st.emoji} ` : ""}
                    {st.label}
                  </span>
                );
              })}
              {caption.trim() && (
                <div
                  className="absolute left-1/2 w-max max-w-[86%] -translate-x-1/2 touch-none"
                  style={{ top: `${captionY}%` }}
                  onPointerDown={(e) => {
                    dragRef.current = true;
                    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
                  }}
                >
                  <p className={`cursor-grab text-center leading-snug active:cursor-grabbing ${activeStyle.className}`} style={{ ...activeStyle.style, fontSize: captionSize }}>
                    {caption}
                  </p>
                </div>
              )}
              {songId && (
                <span className="absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1.5 text-[11.5px] font-medium text-white backdrop-blur-sm">
                  <Music className="h-3.5 w-3.5" />
                  {STORY_SONGS.find((s) => s.id === songId)?.title} · {STORY_SONGS.find((s) => s.id === songId)?.artist}
                </span>
              )}
              <button
                type="button"
                aria-label="Remove photo"
                onClick={() => setMedia(null)}
                className="icon-btn press absolute right-3 top-3 h-9 w-9"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
            <p className="mt-2.5 text-center text-[12px] text-muted-foreground">
              Tip: drag the caption up or down to place it, Snapchat-style.
            </p>

            {/* Editor tools */}
            <div className="mt-4 flex flex-wrap justify-center gap-2.5">
              {(
                [
                  { key: "music", label: "Song", Icon: Music },
                  { key: "caption", label: "Caption", Icon: Type },
                  { key: "stickers", label: "Stickers", Icon: Sticker },
                  { key: "draw", label: "Draw", Icon: Brush },
                  { key: "poll", label: "Poll", Icon: BarChart3 },
                  { key: "question", label: "Question", Icon: HelpCircle },
                  { key: "countdown", label: "Countdown", Icon: Timer },
                  { key: "location", label: "Location", Icon: MapPin },
                ] as const
              ).map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPanel(panel === key ? null : key)}
                  className="ember-chip press flex items-center gap-1.5"
                  data-active={panel === key}
                >
                  <Icon className="h-4 w-4" /> {label}
                </button>
              ))}
            </div>

            {panel === "music" && (
              <div className="glass-card mt-4 rounded-[1.6rem] p-3">
                <p className="px-1 pb-2 text-[12px] text-muted-foreground">
                  Free-license songs, stored with the app. {MUSIC_ATTRIBUTION}
                </p>
                <div className="space-y-1.5">
                  {STORY_SONGS.map((song) => {
                    const active = songId === song.id;
                    return (
                      <div
                        key={song.id}
                        className="flex items-center gap-3 rounded-2xl px-2.5 py-2"
                        style={active ? { background: "color-mix(in oklab, var(--gold) 14%, transparent)" } : undefined}
                      >
                        <button
                          type="button"
                          aria-label={playingId === song.id ? "Pause preview" : "Play preview"}
                          onClick={() => togglePreview(song.id, song.src)}
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
                          style={{ backgroundImage: "var(--gradient-primary)" }}
                        >
                          {playingId === song.id ? <Pause className="h-4.5 w-4.5" /> : <Play className="h-4.5 w-4.5" />}
                        </button>
                        <button
                          type="button"
                          className="min-w-0 flex-1 text-left"
                          onClick={() => setSongId(active ? null : song.id)}
                        >
                          <span className="block truncate text-[14px] font-semibold">{song.title}</span>
                          <span className="block truncate text-[12px] text-muted-foreground">
                            {song.artist} · {song.mood} · {song.license}
                          </span>
                        </button>
                        {active && <Check className="h-5 w-5 shrink-0 text-primary" />}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {panel === "caption" && (
              <div className="glass-card mt-4 rounded-[1.6rem] p-4">
                <input
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Write a caption…"
                  maxLength={90}
                  className="w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-[14.5px] outline-none placeholder:text-muted-foreground focus:border-[var(--gold)]"
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  {CAPTION_STYLES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="ember-chip press"
                      data-active={captionStyle === s.id}
                      onClick={() => setCaptionStyle(s.id)}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
                <div className="mt-3.5 flex items-center gap-3">
                  <span className="shrink-0 text-[12px] font-medium text-muted-foreground">
                    Size · {captionSize}px
                  </span>
                  <input
                    type="range"
                    min={12}
                    max={26}
                    step={1}
                    value={captionSize}
                    onChange={(e) => setCaptionSize(Number(e.target.value))}
                    className="min-w-0 flex-1 accent-[var(--gold)]"
                    aria-label="Caption size"
                  />
                </div>
              </div>
            )}

            {panel === "draw" && (
              <div className="glass-card mt-4 rounded-[1.6rem] p-4">
                <p className="pb-2.5 text-[12px] text-muted-foreground">
                  Draw right on the photo — pick a colour and brush, then doodle on the stage.
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  {["#ffffff", "#f43f5e", "#f59e0b", "#22c55e", "#38bdf8"].map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Brush colour ${c}`}
                      onClick={() => setBrushColor(c)}
                      className="press h-8 w-8 rounded-full ring-2"
                      style={{
                        background: c,
                        ["--tw-ring-color" as string]: brushColor === c ? "var(--gold)" : "rgba(255,255,255,0.2)",
                      }}
                    />
                  ))}
                  <button
                    type="button"
                    className="ember-chip press"
                    data-active={brushBig}
                    onClick={() => setBrushBig((v) => !v)}
                  >
                    Brush {brushBig ? "L" : "S"}
                  </button>
                  <span className="flex-1" />
                  <button type="button" onClick={undoDraw} className="ember-chip press">
                    Undo
                  </button>
                  <button type="button" onClick={clearDraw} className="ember-chip press">
                    Clear
                  </button>
                </div>
              </div>
            )}

            {panel === "poll" && (
              <div className="glass-card mt-4 rounded-[1.6rem] p-4">
                <input
                  value={pollQ}
                  onChange={(e) => setPollQ(e.target.value)}
                  placeholder="Poll question…"
                  maxLength={80}
                  className="w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-[14.5px] outline-none placeholder:text-muted-foreground focus:border-[var(--gold)]"
                />
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  {pollOpts.map((o, i) => (
                    <input
                      key={i}
                      value={o}
                      onChange={(e) =>
                        setPollOpts((p) => {
                          const next: [string, string] = [...p];
                          next[i] = e.target.value;
                          return next;
                        })
                      }
                      placeholder={`Option ${i + 1}`}
                      maxLength={24}
                      className="w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-2.5 text-sm outline-none placeholder:text-muted-foreground focus:border-[var(--gold)]"
                    />
                  ))}
                </div>
                <p className="pt-2.5 text-[12px] text-muted-foreground">
                  Viewers tap an option to vote in the story viewer.
                </p>
              </div>
            )}

            {panel === "question" && (
              <div className="glass-card mt-4 rounded-[1.6rem] p-4">
                <input
                  value={questionText}
                  onChange={(e) => setQuestionText(e.target.value)}
                  placeholder="Ask me anything…"
                  maxLength={80}
                  className="w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-[14.5px] outline-none placeholder:text-muted-foreground focus:border-[var(--gold)]"
                />
                <p className="pt-2.5 text-[12px] text-muted-foreground">
                  A question sticker viewers can answer from your story.
                </p>
              </div>
            )}

            {panel === "countdown" && (
              <div className="glass-card mt-4 rounded-[1.6rem] p-4">
                <input
                  value={countdownLabel}
                  onChange={(e) => setCountdownLabel(e.target.value)}
                  placeholder="Label — e.g. Birthday 🎂"
                  maxLength={40}
                  className="w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-[14.5px] outline-none placeholder:text-muted-foreground focus:border-[var(--gold)]"
                />
                <input
                  type="datetime-local"
                  value={countdownAt}
                  onChange={(e) => setCountdownAt(e.target.value)}
                  className="mt-2.5 w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-[14.5px] outline-none focus:border-[var(--gold)] [color-scheme:dark]"
                  aria-label="Countdown date and time"
                />
              </div>
            )}

            {panel === "location" && (
              <div className="glass-card mt-4 rounded-[1.6rem] p-4">
                <input
                  value={locTag}
                  onChange={(e) => setLocTag(e.target.value)}
                  placeholder="Add a place — e.g. Manali, HP"
                  maxLength={40}
                  className="w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-[14.5px] outline-none placeholder:text-muted-foreground focus:border-[var(--gold)]"
                />
                <p className="pt-2.5 text-[12px] text-muted-foreground">
                  Shows as a 📍 chip on your story.
                </p>
              </div>
            )}

            {panel === "stickers" && (
              <div className="glass-card mt-4 rounded-[1.6rem] p-4">
                <p className="pb-2.5 text-[12px] text-muted-foreground">
                  NEALTH's own sticker set — tap to add, tap again to remove.
                </p>
                <div className="flex flex-wrap gap-2">
                  {NEALTH_STICKERS.map((st) => {
                    const on = stickers.includes(st.id);
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() =>
                          setStickers(on ? stickers.filter((x) => x !== st.id) : [...stickers, st.id])
                        }
                        className="press rounded-full px-3.5 py-2 text-[12.5px] font-bold text-white"
                        style={{
                          backgroundImage: on ? "var(--gradient-primary)" : undefined,
                          background: on ? undefined : "rgba(255,255,255,0.07)",
                          border: "1px solid rgba(255,255,255,0.14)",
                        }}
                      >
                        {st.emoji ? `${st.emoji} ` : ""}
                        {st.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </>
        ) : (
          <>
            {/* Post composer */}
            <div className="relative mt-6 overflow-hidden rounded-[1.8rem] bg-black">
              {media.kind === "video" ? (
                <video src={media.url} className="max-h-[420px] w-full object-cover" controls playsInline />
              ) : (
                <img src={media.url} alt="" className="max-h-[420px] w-full object-cover" />
              )}
              <button
                type="button"
                aria-label="Remove media"
                onClick={() => setMedia(null)}
                className="icon-btn press absolute right-3 top-3 h-9 w-9"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
            <div className="glass-card mt-4 rounded-[1.6rem] p-4">
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                placeholder="Write a caption… ✨"
                rows={3}
                maxLength={220}
                className="w-full resize-none bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
              />
              <div className="mt-2 flex items-center gap-2 border-t border-white/[0.07] pt-3">
                <Sparkles className="h-4 w-4 text-muted-foreground" />
                <span className="text-[12.5px] text-muted-foreground">Visible to</span>
                <span className="flex-1" />
                {(["Public", "Friends", "Private"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    className="ember-chip press"
                    data-active={visibility === v}
                    onClick={() => setVisibility(v)}
                  >
                    {v}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3">
                <button
                  type="button"
                  onClick={saveDraft}
                  className="ember-chip press flex items-center gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" /> Save draft
                </button>
                {hasDraft && (
                  <button type="button" onClick={discardDraft} className="ember-chip press">
                    Discard draft
                  </button>
                )}
              </div>
              <div className="mt-3 border-t border-white/[0.07] pt-3">
                <p className="flex items-center gap-1.5 pb-2 text-[12.5px] text-muted-foreground">
                  <Clock className="h-4 w-4" /> Schedule this post
                </p>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { label: "In 10 sec (demo)", ms: 10_000 },
                      { label: "In 5 min", ms: 5 * 60_000 },
                      { label: "In 1 hour", ms: 3600_000 },
                    ] as const
                  ).map((o) => (
                    <button
                      key={o.label}
                      type="button"
                      className="ember-chip press"
                      onClick={() => schedulePost(Date.now() + o.ms, o.label)}
                    >
                      {o.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    className="ember-chip press"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 1);
                      d.setHours(9, 0, 0, 0);
                      schedulePost(d.getTime(), "Tomorrow 9 AM");
                    }}
                  >
                    Tomorrow 9 AM
                  </button>
                </div>
                <p className="pt-2 text-[11.5px] text-muted-foreground">
                  Scheduled posts wait on your Profile with a “Post Now” button.
                </p>
              </div>
            </div>
          </>
        )}
      </div>
      <BottomNav active="create" />
      {showCamera && (
        <CameraCapture
          onClose={() => setShowCamera(false)}
          onCapture={(dataUrl) => {
            setShowCamera(false);
            setHasDrawing(false);
            undoStackRef.current = [];
            void downscaleDataUrl(dataUrl).then((url) =>
              setMedia({ kind: "image", url }),
            );
          }}
        />
      )}
    </div>
  );
}
