import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  EyeOff,
  Heart,
  Loader2,
  MessageCircle,
  Play,
  Repeat,
  Send,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { LOCAL_REELS } from "@/data/reels-local";
import { BottomNav } from "@/components/BottomNav";
import {
  EMPTY_REEL_EXTRAS,
  awardXp,
  seedComments,
  useLocalState,
  type ReelExtras,
} from "@/lib/extras-store";
import { showToast } from "@/lib/toast";

export const Route = createFileRoute("/hub/reels")({
  component: ReelsFeed,
});

interface Reel {
  id: string;
  url: string;
}

// Fisher–Yates shuffle — fresh random order every mount, no resume logic.
function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const SPEEDS = [0.5, 1, 1.5, 2];

function ReelsFeed() {
  const [reels, setReels] = useState<Reel[]>([]);
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(() => {
    try {
      return localStorage.getItem("nealth_reels_muted") === "1";
    } catch {
      return false;
    }
  });
  const [extras, setExtras] = useLocalState<ReelExtras>(
    "nealth_reel_extras_v1",
    EMPTY_REEL_EXTRAS,
  );
  const [speed, setSpeed] = useState(1);
  const [loopOn, setLoopOn] = useState(true);
  const [wlOpen, setWlOpen] = useState(false);
  const [wlOnly, setWlOnly] = useState(false);
  const [commentReel, setCommentReel] = useState<Reel | null>(null);
  const [commentText, setCommentText] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const shareToStatus = (reel: Reel) =>
    navigate({ to: "/hub/status", search: { reelUrl: reel.url, reelId: reel.id } });

  useEffect(() => {
    let live = true;
    (async () => {
      const { data, error } = await supabase.from("reels").select("id,url");
      if (!live) return;
      if (error) console.error("Reels load failed:", error.message);
      const valid = ((data ?? []) as Reel[]).filter((r) => !!r.url);
      // Backend empty/unreachable: fall back to the built-in list so the
      // Reels screen still works.
      setReels(shuffle(valid.length > 0 ? valid : (LOCAL_REELS as Reel[])));
      setLoading(false);
    })();
    return () => {
      live = false;
    };
  }, []);

  const toggleMute = () => {
    setMuted((m) => {
      const next = !m;
      try {
        localStorage.setItem("nealth_reels_muted", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  // Display list: hidden reels removed; optional Watch-Later-only filter.
  const display = reels.filter(
    (r) => !extras.hidden.includes(r.id) && (!wlOnly || extras.watchLater.includes(r.id)),
  );
  const displayKey = display.map((r) => r.id).join(",");

  // Track which reel is centered.
  useEffect(() => {
    const root = containerRef.current;
    if (!root) return;
    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) {
            const idx = Number((e.target as HTMLElement).dataset.index);
            if (!Number.isNaN(idx)) setActive(idx);
          }
        }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll("[data-index]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayKey]);

  const toggleLike = (reelId: string, force?: boolean) => {
    setExtras((p) => {
      const has = p.liked.includes(reelId);
      const want = force ?? !has;
      if (want === has) return p;
      return {
        ...p,
        liked: want ? [...p.liked, reelId] : p.liked.filter((x) => x !== reelId),
      };
    });
  };

  const toggleWatchLater = (reelId: string) => {
    const has = extras.watchLater.includes(reelId);
    setExtras((p) => ({
      ...p,
      watchLater: has
        ? p.watchLater.filter((x) => x !== reelId)
        : [...p.watchLater, reelId],
    }));
    showToast(has ? "Removed from Watch Later" : "Saved to Watch Later 🔖");
  };

  const hideReel = (reelId: string) => {
    setExtras((p) => ({ ...p, hidden: [...p.hidden, reelId] }));
    showToast("Got it — you'll see less like this 🙈");
  };

  const openComments = (reel: Reel) => {
    setCommentReel(reel);
    setCommentText("");
    setExtras((p) =>
      p.comments[reel.id]
        ? p
        : { ...p, comments: { ...p.comments, [reel.id]: seedComments(reel.id, 2) } },
    );
  };

  const addComment = () => {
    if (!commentReel) return;
    const text = commentText.trim();
    if (!text) return;
    const rid = commentReel.id;
    setExtras((p) => ({
      ...p,
      comments: {
        ...p.comments,
        [rid]: [
          ...(p.comments[rid] ?? []),
          { id: `c-${Date.now()}`, handle: "you", text, createdAt: Date.now(), mine: true },
        ],
      },
    }));
    setCommentText("");
    awardXp(3, 1, "comment");
  };

  const jumpToReel = (reelId: string) => {
    const idx = display.findIndex((r) => r.id === reelId);
    if (idx < 0) {
      showToast("That reel isn't in the current feed");
      return;
    }
    setWlOpen(false);
    const root = containerRef.current;
    if (root) root.scrollTo({ top: idx * root.clientHeight, behavior: "smooth" });
    setActive(idx);
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-black">
        <p className="animate-pulse text-sm tracking-widest text-gold/70">LOADING REELS…</p>
        <BottomNav active="reels" />
      </div>
    );
  }

  if (reels.length === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-black px-6 text-center">
        <p className="font-heading text-lg tracking-widest text-gold">NO REELS YET</p>
        <p className="mt-2 max-w-xs text-xs text-muted-foreground">
          Add rows to the <span className="text-gold">reels</span> table with a direct MP4 link in the{" "}
          <span className="text-gold">url</span> column.
        </p>
        <BottomNav active="reels" />
      </div>
    );
  }

  const commentsFor = commentReel ? extras.comments[commentReel.id] ?? [] : [];

  return (
    <div className="fixed inset-0 bg-black">
      <div
        ref={containerRef}
        className="h-full w-full snap-y snap-mandatory overflow-y-scroll overscroll-contain"
        style={{ scrollbarWidth: "none", WebkitOverflowScrolling: "touch" }}
      >
        {display.map((reel, i) => (
          <ReelItem
            key={reel.id}
            reel={reel}
            index={i}
            isActive={i === active}
            shouldMount={Math.abs(i - active) <= 2}
            preloadAuto={Math.abs(i - active) <= 1}
            muted={muted}
            onToggleMute={toggleMute}
            liked={extras.liked.includes(reel.id)}
            onToggleLike={() => toggleLike(reel.id)}
            onLikeBurst={() => toggleLike(reel.id, true)}
            onShare={() => shareToStatus(reel)}
            speed={speed}
            onCycleSpeed={() =>
              setSpeed((s) => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length])
            }
            loopOn={loopOn}
            onToggleLoop={() => setLoopOn((v) => !v)}
            saved={extras.watchLater.includes(reel.id)}
            onToggleSave={() => toggleWatchLater(reel.id)}
            commentCount={(extras.comments[reel.id] ?? []).length}
            onOpenComments={() => openComments(reel)}
            onNotInterested={() => hideReel(reel.id)}
          />
        ))}
        {display.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <p className="font-heading text-lg tracking-widest text-gold">NOTHING HERE</p>
            <p className="mt-2 max-w-xs text-xs text-muted-foreground">
              {wlOnly
                ? "No Watch Later reels yet — tap the bookmark on a reel to save it here."
                : "You've hidden every reel in this feed."}
            </p>
            {wlOnly && (
              <button
                onClick={() => setWlOnly(false)}
                className="gold-btn press mt-4 rounded-full px-5 py-2 text-[13px] text-white"
              >
                Show all reels
              </button>
            )}
          </div>
        )}
      </div>

      {/* Reel position — always visible so the user can tell which reel
          they are on and how many there are (fix: "na pata chal raha
          kaun si reel hai"). */}
      {display.length > 0 && (
        <span className="pointer-events-none absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded-full bg-black/55 px-3.5 py-2 text-[11.5px] font-bold tracking-widest text-white backdrop-blur-md">
          REEL {active + 1} / {display.length}
        </span>
      )}

      {/* Watch Later entry — top-right over the feed */}
      <button
        onClick={() => setWlOpen(true)}
        aria-label="Watch Later"
        className="press absolute right-3 top-4 z-20 flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-black/45 text-white backdrop-blur-md"
      >
        <Bookmark className="h-5 w-5" />
        {extras.watchLater.length > 0 && (
          <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--gold)] px-1 text-[10px] font-bold text-black">
            {extras.watchLater.length}
          </span>
        )}
      </button>
      {wlOnly && (
        <span className="absolute left-3 top-4 z-20 rounded-full bg-black/55 px-3 py-2 text-[11px] font-semibold text-white backdrop-blur-md">
          🔖 Watch Later only
        </span>
      )}

      {/* Watch Later sheet */}
      {wlOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setWlOpen(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="premium-sheet animate-slide-up max-h-[70vh] w-full max-w-md overflow-y-auto rounded-t-[28px] px-4 pb-6 pt-3"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="flex items-center gap-2 px-1 pb-2">
              <p className="flex flex-1 items-center gap-2 font-heading text-[15px] font-semibold text-foreground">
                <Bookmark className="h-4.5 w-4.5 text-gold" /> Watch Later
              </p>
              <button
                className="ember-chip press"
                data-active={wlOnly}
                onClick={() => {
                  setWlOnly((v) => !v);
                  setWlOpen(false);
                }}
              >
                Watch Later only
              </button>
            </div>
            {extras.watchLater.length === 0 ? (
              <p className="px-1 py-4 text-center text-[13px] text-muted-foreground">
                Nothing saved yet — tap the bookmark on any reel.
              </p>
            ) : (
              <div className="space-y-1.5">
                {extras.watchLater.map((rid, n) => {
                  const r = reels.find((x) => x.id === rid);
                  return (
                    <button
                      key={rid}
                      onClick={() => jumpToReel(rid)}
                      className="flex w-full items-center gap-3 rounded-2xl bg-white/5 px-3.5 py-2.5 text-left ring-1 ring-white/10"
                    >
                      {r ? (
                        <video src={r.url} muted playsInline preload="metadata" className="h-12 w-9 shrink-0 rounded-lg object-cover" />
                      ) : (
                        <span className="h-12 w-9 shrink-0 rounded-lg bg-white/10" />
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] font-medium text-foreground">Saved reel #{n + 1}</span>
                        <span className="block text-[11px] text-muted-foreground">Tap to jump to it in the feed</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Comments sheet */}
      {commentReel && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setCommentReel(null)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="premium-sheet animate-slide-up flex max-h-[70vh] w-full max-w-md flex-col rounded-t-[28px] px-4 pb-5 pt-3"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <div className="flex items-center gap-2 px-1 pb-2">
              <p className="flex-1 font-heading text-[15px] font-semibold text-foreground">
                Comments · {commentsFor.length}
              </p>
              <button onClick={() => setCommentReel(null)} aria-label="Close comments" className="rounded-full p-1 text-muted-foreground hover:bg-white/5">
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
            <div className="flex-1 space-y-3 overflow-y-auto px-1 py-1">
              {commentsFor.length === 0 && (
                <p className="py-4 text-center text-[13px] text-muted-foreground">Be the first to comment 💬</p>
              )}
              {commentsFor.map((c) => (
                <div key={c.id} className="flex gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/10 font-heading text-[11px] font-bold text-white">
                    {c.handle.charAt(0).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="text-[12px] font-semibold text-foreground">
                      @{c.handle}
                      <span className="ml-2 font-normal text-muted-foreground">
                        {new Date(c.createdAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}
                      </span>
                    </p>
                    <p className="break-words text-[13.5px] text-foreground/90">{c.text}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-2 border-t border-white/10 pt-3">
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addComment()}
                placeholder="Add a comment…"
                maxLength={200}
                className="min-w-0 flex-1 rounded-full border border-border/60 bg-card/60 px-4 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-[var(--gold)]"
              />
              <button
                onClick={addComment}
                aria-label="Post comment"
                className="gold-btn flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      <BottomNav active="reels" />
    </div>
  );
}

function ReelItem({
  reel,
  index,
  isActive,
  shouldMount,
  preloadAuto,
  muted,
  onToggleMute,
  liked,
  onToggleLike,
  onLikeBurst,
  onShare,
  speed,
  onCycleSpeed,
  loopOn,
  onToggleLoop,
  saved,
  onToggleSave,
  commentCount,
  onOpenComments,
  onNotInterested,
}: {
  reel: Reel;
  index: number;
  isActive: boolean;
  shouldMount: boolean;
  preloadAuto: boolean;
  muted: boolean;
  onToggleMute: () => void;
  liked: boolean;
  onToggleLike: () => void;
  onLikeBurst: () => void;
  onShare: () => void;
  speed: number;
  onCycleSpeed: () => void;
  loopOn: boolean;
  onToggleLoop: () => void;
  saved: boolean;
  onToggleSave: () => void;
  commentCount: number;
  onOpenComments: () => void;
  onNotInterested: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [burst, setBurst] = useState(0);
  // First-frame readiness: the <video> stays transparent until it has
  // actually decoded a frame, and the active reel shows a loading
  // indicator meanwhile — a black void reads as "broken" (user report).
  const [ready, setReady] = useState(false);
  const isVideo = reel.url.includes("res.cloudinary.com") || reel.url.endsWith(".mp4");

  // Only the active reel plays; every other reel just pauses (NO rewind —
  // forcing currentTime = 0 on every swipe made scrolling feel sticky,
  // because each activation triggered a seek before playback could start).
  useEffect(() => {
    const v = videoRef.current;
    if (!isVideo || !v) return;
    if (isActive) {
      if (v.ended) v.currentTime = 0;
      v.muted = muted;
      v.playbackRate = speed;
      v.play().then(() => setPaused(false)).catch(() => setPaused(true));
    } else {
      v.pause();
      v.muted = true;
    }
  }, [isActive, isVideo]);

  // Keep the audible state of the active reel in sync with the mute toggle.
  useEffect(() => {
    const v = videoRef.current;
    if (isVideo && v && isActive) v.muted = muted;
  }, [muted, isActive, isVideo]);

  // Playback speed applies to the active video as soon as it changes.
  useEffect(() => {
    const v = videoRef.current;
    if (isVideo && v && isActive) v.playbackRate = speed;
  }, [speed, isActive, isVideo]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play();
      setPaused(false);
    } else {
      v.pause();
      setPaused(true);
    }
  };

  const onDoubleTap = () => {
    onLikeBurst();
    setBurst((b) => b + 1);
  };

  const seek = (e: React.MouseEvent) => {
    const v = videoRef.current;
    const bar = barRef.current;
    if (!v || !bar || !v.duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    v.currentTime = ratio * v.duration;
    setProgress(ratio);
  };

  const ctrlBtn =
    "flex h-11 w-11 items-center justify-center rounded-full border border-white/10 bg-black/40 text-white backdrop-blur-md transition-transform duration-200 ease-out active:scale-90";

  return (
    <section
      data-index={index}
      // snap-always = scroll-snap-stop: always — one swipe can never carry
      // past a single reel, and the container can never rest mid-reel.
      // Together with snap-mandatory on the container this is the
      // Instagram-grade one-reel-per-swipe physics.
      className="relative flex h-full w-full snap-start snap-always items-center justify-center"
    >
      {shouldMount ? (
        <>
          <video
            ref={videoRef}
            controls={false}
            playsInline
            loop={loopOn}
            muted={!isActive || muted}
            preload={preloadAuto ? "auto" : "metadata"}
            className={`h-full w-full object-cover transition-opacity duration-300 ${ready ? "opacity-100" : "opacity-0"}`}
            src={reel.url}
            onLoadedData={() => setReady(true)}
            onCanPlay={() => setReady(true)}
            onClick={togglePlay}
            onDoubleClick={onDoubleTap}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              if (v.duration) setProgress(v.currentTime / v.duration);
            }}
            onEnded={() => {
              if (!loopOn) setPaused(true);
            }}
          >
            Your browser does not support the video tag.
          </video>

          {isActive && !ready && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3">
              <Loader2 className="h-9 w-9 animate-spin text-white/85" />
              <p className="text-[12px] font-medium text-white/65">
                Reel load ho rahi hai…
              </p>
            </div>
          )}

          {burst > 0 && (
            <div key={burst} className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <Heart className="heart-burst h-24 w-24 fill-rose-500 text-rose-500 drop-shadow-[0_6px_24px_rgba(244,63,94,0.55)]" />
            </div>
          )}

          {paused && (
            <button
              onClick={togglePlay}
              aria-label="Play"
              className="absolute inset-0 flex items-center justify-center"
            >
              <span className="pop-in flex h-20 w-20 items-center justify-center rounded-full border border-white/15 bg-black/40 backdrop-blur-md">
                <Play className="h-9 w-9 fill-white text-white" />
              </span>
            </button>
          )}

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />

          <div className="absolute bottom-32 right-3 flex flex-col items-center gap-4">
            <button
              onClick={onToggleLike}
              aria-label="Like"
              className="flex flex-col items-center text-white transition-transform duration-200 ease-out active:scale-90"
            >
              <Heart
                className={`h-8 w-8 transition-all duration-200 ${liked ? "scale-110 fill-rose-500 text-rose-500" : "text-white"}`}
              />
            </button>
            <button onClick={onOpenComments} aria-label="Comments" className={`${ctrlBtn} relative`}>
              <MessageCircle className="h-5 w-5" />
              {commentCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--gold)] px-1 text-[10px] font-bold text-black">
                  {commentCount}
                </span>
              )}
            </button>
            <button onClick={onShare} aria-label="Share to Status" className={ctrlBtn}>
              <Send className="h-5 w-5" />
            </button>
            <button onClick={onToggleSave} aria-label="Watch Later" className={ctrlBtn}>
              <Bookmark className={`h-5 w-5 ${saved ? "fill-[var(--gold)] text-[var(--gold)]" : ""}`} />
            </button>
            <button onClick={onToggleMute} aria-label={muted ? "Unmute" : "Mute"} className={ctrlBtn}>
              {muted ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>
            <button onClick={onCycleSpeed} aria-label="Playback speed" className={`${ctrlBtn} text-[11px] font-bold`}>
              {speed}×
            </button>
            <button
              onClick={onToggleLoop}
              aria-label="Toggle loop"
              className={`${ctrlBtn} ${loopOn ? "" : "opacity-45"}`}
            >
              <Repeat className="h-5 w-5" />
            </button>
            <button onClick={onNotInterested} aria-label="Not interested" className={ctrlBtn}>
              <EyeOff className="h-5 w-5" />
            </button>
          </div>

          {/* Progress bar — tap to seek (active reel only) */}
          {isActive && (
            <div
              ref={barRef}
              onClick={seek}
              className="absolute inset-x-0 bottom-[76px] z-10 flex h-5 cursor-pointer items-end"
              aria-label="Seek"
            >
              <div className="h-[3px] w-full bg-white/25">
                <div
                  className="h-full bg-[var(--gold)] transition-[width] duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            </div>
          )}
        </>
      ) : (
        <div className="h-full w-full bg-black" />
      )}
    </section>
  );
}
