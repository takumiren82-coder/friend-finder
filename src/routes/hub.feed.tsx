import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUp,
  Bell,
  ExternalLink,
  Globe,
  Heart,
  LayoutGrid,
  MapPin,
  Music,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Timer,
  X,
} from "lucide-react";
import { BottomNav } from "@/components/BottomNav";
import { Avatar, PostCard, VerifiedTick } from "@/components/ProfileView";
import { getMyName } from "@/lib/identity";
import {
  BOT_PROFILES,
  BOT_STORIES,
  feedPosts,
  formatCount,
  loadSocial,
  myProfile,
  profileByHandle,
  saveSocial,
  SHOW_BOT_POSTS_IN_FEED,
  timeAgo,
  type SocialProfile,
  type StoryItem,
} from "@/lib/social";
import {
  fetchLiveFeed,
  LIVE_POLL_MS,
  mergeLiveItems,
  type LiveItem,
} from "@/lib/live-feed";
import { CAPTION_STYLES, NEALTH_STICKERS, STORY_SONGS } from "@/lib/story-music";
import {
  EMPTY_POST_EXTRAS,
  EMPTY_STORY_EXTRAS,
  ensureNotifications,
  useLocalState,
  type PostExtras,
  type StoryExtras,
} from "@/lib/extras-store";
import { showToast } from "@/lib/toast";

export const Route = createFileRoute("/hub/feed")({
  component: FeedPage,
});

function FeedPage() {
  const navigate = useNavigate();
  const me = myProfile(getMyName());
  const [state, setState] = useState(loadSocial);
  const [viewing, setViewing] = useState<StoryItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [sort, setSort] = useState<"latest" | "top">("latest");
  const [filter, setFilter] = useState<"all" | "following">("all");
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const touchStartY = useRef<number | null>(null);
  // Pass 7: Live internet content (bots ke posts ki jagah). Server
  // /api/live-feed se aata hai; har LIVE_POLL_MS pe polling karke naye
  // items merge hote hain, duplicates skip.
  const [liveItems, setLiveItems] = useState<LiveItem[]>([]);
  const [liveStatus, setLiveStatus] = useState<"loading" | "ok" | "error">("loading");
  const [liveRefreshing, setLiveRefreshing] = useState(false);
  const liveItemsRef = useRef<LiveItem[]>([]);
  liveItemsRef.current = liveItems;

  const refreshLive = async (merge: boolean) => {
    setLiveRefreshing(true);
    const res = await fetchLiveFeed();
    if (res.items.length > 0) {
      setLiveItems((prev) => (merge ? mergeLiveItems(prev, res.items) : res.items));
      setLiveStatus("ok");
    } else if (liveItemsRef.current.length === 0) {
      setLiveStatus("error");
    }
    setLiveRefreshing(false);
  };

  useEffect(() => {
    void refreshLive(false);
    const iv = window.setInterval(() => void refreshLive(true), LIVE_POLL_MS);
    return () => window.clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [postExtras] = useLocalState<PostExtras>("nealth_post_extras_v1", EMPTY_POST_EXTRAS);
  const [storyExtras, setStoryExtras] = useLocalState<StoryExtras>(
    "nealth_story_extras_v1",
    EMPTY_STORY_EXTRAS,
  );
  const [hasUnread, setHasUnread] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setLoading(false), 700);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    try {
      setHasUnread(ensureNotifications().some((n) => !n.read));
    } catch {
      setHasUnread(false);
    }
  }, []);

  // Pass 3 top-up: floating back-to-top button appears after a long scroll.
  // The hub shell scrolls an inner container ([data-hub-scroll]), not the
  // window — read/listen to that scroller (sticky-nav fix, 2026-12-08).
  const [showTop, setShowTop] = useState(false);
  useEffect(() => {
    const scroller = document.querySelector<HTMLElement>("[data-hub-scroll]");
    if (!scroller) return;
    const onScroll = () => setShowTop(scroller.scrollTop > 700);
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, []);

  const posts = useMemo(() => {
    let list = feedPosts(state);
    // Pass 7: flag OFF hai to bot authors ke posts feed mein render
    // nahi hote (data safe hai, sirf hide hai). Apne posts hamesha rahe.
    if (!SHOW_BOT_POSTS_IN_FEED) {
      list = list.filter((p) => {
        if (p.handle === me.handle) return true;
        const author = profileByHandle(p.handle, me);
        return !author?.bot;
      });
    }
    // Hide muted authors, hidden posts and reported posts.
    list = list.filter(
      (p) =>
        !postExtras.hiddenPosts.includes(p.id) &&
        !postExtras.reportedPosts.includes(p.id) &&
        !postExtras.mutedAuthors.includes(p.handle),
    );
    if (filter === "following") {
      list = list.filter((p) => state.following.includes(p.handle) || p.handle === me.handle);
    }
    if (sort === "top") {
      list = [...list].sort((a, b) => b.likes - a.likes);
    } else if (shuffleSeed > 0) {
      // Deterministic reshuffle after a pull-to-refresh.
      list = [...list]
        .map((p, i) => ({ p, k: Math.sin(shuffleSeed * 9973 + i * 131) }))
        .sort((a, b) => b.k - a.k)
        .map((x) => x.p);
    }
    return list;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, postExtras, filter, sort, shuffleSeed]);

  const myLatestStory = state.myStories[0];
  const stories: StoryItem[] = useMemo(
    () => [...state.myStories, ...BOT_STORIES],
    [state],
  );
  const suggestions = useMemo(
    () => BOT_PROFILES.filter((p) => !state.following.includes(p.handle)).slice(0, 6),
    [state.following],
  );

  const toggleLike = (id: string) => {
    setState((prev) => {
      const next = {
        ...prev,
        likedPosts: prev.likedPosts.includes(id)
          ? prev.likedPosts.filter((x) => x !== id)
          : [...prev.likedPosts, id],
      };
      saveSocial(next);
      return next;
    });
  };

  const toggleFollow = (handle: string) => {
    setState((prev) => {
      const next = {
        ...prev,
        following: prev.following.includes(handle)
          ? prev.following.filter((x) => x !== handle)
          : [...prev.following, handle],
      };
      saveSocial(next);
      return next;
    });
  };

  const openStory = (story: StoryItem) => {
    setStoryExtras((prev) =>
      prev.seen.includes(story.id) ? prev : { ...prev, seen: [...prev.seen, story.id] },
    );
    setViewing(story);
  };

  const doRefresh = () => {
    if (refreshing) return;
    setRefreshing(true);
    setPull(0);
    // Pull-to-refresh ab live internet content bhi taaza karta hai.
    void refreshLive(true);
    window.setTimeout(() => {
      setShuffleSeed((s) => s + 1);
      setState(loadSocial());
      setRefreshing(false);
      showToast("Feed refreshed");
    }, 650);
  };

  const scrollerTop = (e: React.TouchEvent) =>
    e.currentTarget.closest<HTMLElement>("[data-hub-scroll]")?.scrollTop ?? 0;
  const onTouchStart = (e: React.TouchEvent) => {
    touchStartY.current = scrollerTop(e) <= 0 ? e.touches[0].clientY : null;
  };
  const onTouchMove = (e: React.TouchEvent) => {
    if (touchStartY.current == null) return;
    const dy = e.touches[0].clientY - touchStartY.current;
    if (dy > 0 && scrollerTop(e) <= 0) setPull(Math.min(dy, 110));
  };
  const onTouchEnd = () => {
    if (pull > 70) doRefresh();
    else setPull(0);
    touchStartY.current = null;
  };

  const renderPost = (post: (typeof posts)[number]) => {
    const author = profileByHandle(post.handle, me);
    if (!author) return null;
    return (
      <PostCard
        key={post.id}
        post={post}
        author={author}
        liked={state.likedPosts.includes(post.id)}
        onLike={() => toggleLike(post.id)}
      />
    );
  };

  return (
    <div
      className="hub-screen-bg page-in min-h-screen pb-32"
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
    >
      <div className="mx-auto w-full max-w-md px-5 pt-5">
        <header
          className="sticky top-0 z-40 -mx-5 -mt-5 px-5 pb-3 pt-5 backdrop-blur-xl"
          style={{ background: "color-mix(in oklab, var(--background) 72%, transparent)" }}
        >
          <div className="flex items-center justify-between">
          <span className="font-heading text-[21px] font-bold tracking-tight">
            N<span style={{ color: "var(--gold-bright)" }}>3</span>
            <span className="ml-2 align-middle text-[12px] font-medium text-muted-foreground">
              My World
            </span>
          </span>
          <div className="flex items-center gap-2.5">
            <button type="button" aria-label="Search" className="icon-btn press" onClick={() => navigate({ to: "/hub/search" as never })}>
              <Search className="h-5 w-5" />
            </button>
            <button type="button" aria-label="Notifications" className="icon-btn press relative" onClick={() => navigate({ to: "/hub/notifications" as never })}>
              <Bell className="h-5 w-5" />
              {hasUnread && <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#e5484d]" />}
            </button>
            <button type="button" aria-label="Extras" className="icon-btn press" onClick={() => navigate({ to: "/hub/extras" as never })}>
              <LayoutGrid className="h-5 w-5" />
            </button>
            <button type="button" aria-label="Settings" className="icon-btn press" onClick={() => navigate({ to: "/hub/settings" })}>
              <Settings className="h-5 w-5" />
            </button>
          </div>
          </div>
        </header>

        {/* Pull-to-refresh indicator */}
        {(pull > 8 || refreshing) && (
          <div
            className="flex items-center justify-center gap-2 overflow-hidden text-[12px] font-medium text-muted-foreground transition-all"
            style={{ height: refreshing ? 36 : pull * 0.55 }}
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} style={!refreshing ? { transform: `rotate(${pull * 2.4}deg)` } : undefined} />
            {refreshing ? "Refreshing…" : pull > 70 ? "Release to refresh" : "Pull to refresh"}
          </div>
        )}

        {/* Story row */}
        <section className="scrollbar-none -mx-5 mt-5 flex gap-4 overflow-x-auto px-5 pb-1">
          <button
            type="button"
            className="press flex w-[70px] shrink-0 flex-col items-center gap-1.5"
            onClick={() =>
              myLatestStory
                ? openStory(myLatestStory)
                : navigate({ to: "/hub/create", search: { mode: "story" } })
            }
          >
            <span className="relative">
              <span className={myLatestStory && storyExtras.seen.includes(myLatestStory.id) ? "ember-ring ember-ring-seen rounded-full" : undefined}>
                <Avatar profile={me} size={64} ring={!!myLatestStory && !storyExtras.seen.includes(myLatestStory.id)} />
              </span>
              {!myLatestStory && (
                <span
                  className="absolute -bottom-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[var(--background)] text-white"
                  style={{ backgroundImage: "var(--gradient-primary)" }}
                >
                  <Plus className="h-3 w-3" strokeWidth={3} />
                </span>
              )}
            </span>
            <span className="text-[11.5px] text-muted-foreground">Your story</span>
          </button>
          {stories
            .filter((s) => s.handle !== me.handle)
            .map((story) => {
              const author = profileByHandle(story.handle, me);
              if (!author) return null;
              const seen = storyExtras.seen.includes(story.id);
              return (
                <button
                  key={story.id}
                  type="button"
                  className={`press flex w-[70px] shrink-0 flex-col items-center gap-1.5 ${seen ? "opacity-55" : ""}`}
                  onClick={() => openStory(story)}
                >
                  <span className={`ember-ring ${seen ? "ember-ring-seen" : ""}`}>
                    <Avatar profile={author} size={60} />
                  </span>
                  <span className="max-w-[70px] truncate text-[11.5px]">{author.name.split(" ")[0]}</span>
                </button>
              );
            })}
        </section>

        {/* Sort + filter chips */}
        <section className="scrollbar-none -mx-5 mt-4 flex gap-2 overflow-x-auto px-5 pb-1">
          <button type="button" className="ember-chip press" data-active={filter === "all"} onClick={() => setFilter("all")}>All</button>
          <button type="button" className="ember-chip press" data-active={filter === "following"} onClick={() => setFilter("following")}>Following</button>
          <span className="mx-1 w-px shrink-0 bg-white/10" />
          <button type="button" className="ember-chip press" data-active={sort === "latest"} onClick={() => setSort("latest")}>Latest</button>
          <button type="button" className="ember-chip press" data-active={sort === "top"} onClick={() => setSort("top")}>Top</button>
        </section>

        {/* Pass 7: Live internet content — bots ke posts ki jagah */}
        <section className="mt-6">
          <div className="flex items-center gap-2 px-1">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#e5484d] opacity-70" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-[#e5484d]" />
            </span>
            <h2 className="text-[15.5px] font-bold">Live · Internet se abhi</h2>
            <span className="rounded-full bg-[#e5484d]/15 px-2 py-0.5 text-[10.5px] font-bold uppercase tracking-wide text-[#ff6b6f]">
              Live
            </span>
            <span className="flex-1" />
            <button
              type="button"
              aria-label="Live feed refresh karo"
              className="icon-btn press"
              onClick={() => void refreshLive(true)}
            >
              <RefreshCw className={`h-4.5 w-4.5 ${liveRefreshing ? "animate-spin" : ""}`} />
            </button>
          </div>
          <p className="mt-1 px-1 text-[12px] text-muted-foreground">
            Asli websites se taaza topics, photos aur videos — har kuch minute mein khud update hota hai.
          </p>

          <div className="mt-3 space-y-4">
            {liveStatus === "loading" && liveItems.length === 0 ? (
              [0, 1].map((i) => (
                <div key={i} className="glass-card overflow-hidden rounded-[1.75rem] p-3.5">
                  <div className="flex items-center gap-3 px-1">
                    <div className="skeleton h-[46px] w-[46px] rounded-2xl" />
                    <div className="flex-1 space-y-2">
                      <div className="skeleton h-3.5 w-2/5 rounded-full" />
                      <div className="skeleton h-3 w-1/4 rounded-full" />
                    </div>
                  </div>
                  <div className="skeleton mt-3 h-3.5 w-3/4 rounded-full" />
                  <div className="skeleton mt-3 h-52 w-full rounded-[1.4rem]" />
                </div>
              ))
            ) : liveStatus === "error" && liveItems.length === 0 ? (
              <div className="glass-card rounded-[1.75rem] px-5 py-8 text-center">
                <Globe className="mx-auto h-8 w-8 text-muted-foreground" />
                <p className="mt-2 text-[14.5px] font-semibold">Live content abhi nahi aa raha</p>
                <p className="mt-1 text-[12.5px] text-muted-foreground">
                  Internet slow lag raha hai — thodi der mein khud phir try hoga, ya abhi dabao.
                </p>
                <button
                  type="button"
                  onClick={() => void refreshLive(false)}
                  className="press mx-auto mt-3 rounded-full px-4 py-2 text-[13px] font-semibold text-white"
                  style={{ backgroundImage: "var(--gradient-primary)" }}
                >
                  Phir try karo
                </button>
              </div>
            ) : (
              liveItems.map((item) => <LiveCard key={item.id} item={item} />)
            )}
          </div>
        </section>

        {/* Feed */}
        <section className="mt-5 space-y-4">
          {loading ? (
            <>
              {[0, 1].map((i) => (
                <div key={i} className="glass-card overflow-hidden rounded-[1.75rem] p-3.5">
                  <div className="flex items-center gap-3 px-1">
                    <div className="skeleton h-[46px] w-[46px] rounded-full" />
                    <div className="flex-1 space-y-2">
                      <div className="skeleton h-3.5 w-2/5 rounded-full" />
                      <div className="skeleton h-3 w-1/4 rounded-full" />
                    </div>
                  </div>
                  <div className="skeleton mt-3 h-3.5 w-3/4 rounded-full" />
                  <div className="skeleton mt-3 h-64 w-full rounded-[1.4rem]" />
                  <div className="skeleton mt-3 h-4 w-1/2 rounded-full" />
                </div>
              ))}
            </>
          ) : posts.length === 0 ? (
            liveItems.length === 0 ? (
              <div className="glass-card rounded-[1.75rem] px-5 py-10 text-center">
                <p className="text-[15px] font-semibold">Nothing here yet</p>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  {filter === "following" ? "Follow some people to fill this feed." : "Posts you hide or mute will disappear from here."}
                </p>
              </div>
            ) : null
          ) : (
            <>
              {posts.slice(0, 2).map(renderPost)}
              {suggestions.length > 0 && (
                <div className="glass-card overflow-hidden rounded-[1.75rem] p-4">
                  <p className="mb-3 px-1 text-[13.5px] font-bold">Suggested for you</p>
                  <div className="scrollbar-none -mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
                    {suggestions.map((p) => (
                      <SuggestionCard key={p.handle} profile={p} onFollow={() => toggleFollow(p.handle)} />
                    ))}
                  </div>
                </div>
              )}
              {posts.slice(2).map(renderPost)}
            </>
          )}
        </section>
      </div>

      {viewing && <StoryViewer story={viewing} me={me} onClose={() => setViewing(null)} />}
      {showTop && (
        <button
          type="button"
          aria-label="Back to top"
          onClick={() =>
            document
              .querySelector<HTMLElement>("[data-hub-scroll]")
              ?.scrollTo({ top: 0, behavior: "smooth" })
          }
          className="press pop-in fixed bottom-32 right-5 z-40 flex h-11 w-11 items-center justify-center rounded-full text-white shadow-2xl"
          style={{ backgroundImage: "var(--gradient-primary)" }}
        >
          <ArrowUp className="h-5 w-5" />
        </button>
      )}
      <BottomNav active="home" />
    </div>
  );
}

// Pass 7: ek live internet item ka card. Ye kisi user ka post NAHI hai —
// header mein source ka naam + LIVE badge saaf dikhta hai, aur poora
// card original website pe le jata hai (video yahin chalta hai).
function LiveCard({ item }: { item: LiveItem }) {
  const openSource = () => window.open(item.sourceUrl, "_blank", "noopener,noreferrer");
  return (
    <article className="glass-card overflow-hidden rounded-[1.75rem] p-3.5">
      <div className="flex items-center gap-3 px-1">
        <span
          className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl bg-white/[0.06] text-[17px] font-bold"
          style={{ color: "var(--gold-bright)" }}
        >
          {item.source.charAt(0)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5">
            <span className="truncate text-[14px] font-semibold">{item.source}</span>
            <span className="shrink-0 rounded-full bg-[#e5484d]/15 px-1.5 py-px text-[9.5px] font-bold uppercase tracking-wide text-[#ff6b6f]">
              Live
            </span>
          </p>
          <p className="text-[11.5px] text-muted-foreground">
            Internet se · {timeAgo(item.ts)}
          </p>
        </div>
        <Globe className="h-4.5 w-4.5 shrink-0 text-muted-foreground" />
      </div>

      {item.type === "photo" && item.mediaUrl && (
        <button type="button" className="press mt-3 block w-full" onClick={openSource} aria-label="Photo source kholo">
          <img
            src={item.mediaUrl}
            alt={item.title}
            loading="lazy"
            className="max-h-[420px] w-full rounded-[1.4rem] object-cover"
          />
        </button>
      )}
      {item.type === "video" && item.mediaUrl && (
        <video
          src={item.mediaUrl}
          poster={item.posterUrl}
          controls
          playsInline
          preload="metadata"
          className="mt-3 max-h-[420px] w-full rounded-[1.4rem] bg-black"
        />
      )}
      {item.type === "topic" && item.mediaUrl && (
        <button type="button" className="press mt-3 block w-full" onClick={openSource} aria-label="Topic kholo">
          <img
            src={item.mediaUrl}
            alt=""
            loading="lazy"
            className="max-h-56 w-full rounded-[1.4rem] object-cover"
          />
        </button>
      )}

      <button type="button" className="press mt-3 block w-full px-1 text-left" onClick={openSource}>
        <p className="text-[14.5px] font-semibold leading-snug">{item.title}</p>
        {item.text && (
          <p className="mt-1 line-clamp-3 text-[13px] leading-relaxed text-muted-foreground">
            {item.text}
          </p>
        )}
      </button>

      <div className="mt-2.5 flex items-center gap-1.5 px-1 text-[12px] font-medium text-muted-foreground">
        <ExternalLink className="h-3.5 w-3.5" />
        <button type="button" className="press" onClick={openSource}>
          {item.source} pe kholo
        </button>
      </div>
    </article>
  );
}

function SuggestionCard({ profile, onFollow }: { profile: SocialProfile; onFollow: () => void }) {
  const navigate = useNavigate();
  return (
    <div className="flex w-[132px] shrink-0 flex-col items-center gap-1.5 rounded-3xl border border-white/10 bg-white/[0.04] px-3 py-4 text-center">
      <button type="button" className="press rounded-full" onClick={() => navigate({ to: "/hub/user/$handle", params: { handle: profile.handle } })}>
        <Avatar profile={profile} size={56} />
      </button>
      <span className="flex max-w-full items-center gap-1">
        <span className="truncate text-[13px] font-semibold">{profile.name}</span>
        <VerifiedTick profile={profile} size={13} />
      </span>
      <span className="text-[11.5px] text-muted-foreground">{formatCount(profile.followers)} followers</span>
      <button
        type="button"
        onClick={onFollow}
        className="press mt-1 w-full rounded-full py-1.5 text-[12.5px] font-semibold text-white"
        style={{ backgroundImage: "var(--gradient-primary)" }}
      >
        Follow
      </button>
    </div>
  );
}

function StoryViewer({
  story,
  me,
  onClose,
}: {
  story: StoryItem;
  me: ReturnType<typeof myProfile>;
  onClose: () => void;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const song = STORY_SONGS.find((s) => s.id === story.songId);
  const author = profileByHandle(story.handle, me);
  const style = CAPTION_STYLES.find((s) => s.id === story.captionStyle) ?? CAPTION_STYLES[0];
  const [extras, setExtras] = useLocalState<StoryExtras>("nealth_story_extras_v1", EMPTY_STORY_EXTRAS);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const [reply, setReply] = useState("");
  const [nowTick, setNowTick] = useState(Date.now());
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  const liked = extras.liked.includes(story.id);
  const likeCount = (story.handle === me.handle ? 0 : 1) + (liked ? 1 : 0);
  const myVote = extras.pollVotes[story.id];

  useEffect(() => {
    if (song) {
      audioRef.current = new Audio(song.src);
      void audioRef.current.play().catch(() => {});
    }
    const started = Date.now();
    let elapsedBefore = 0;
    let pauseStart = 0;
    const iv = window.setInterval(() => {
      const now = Date.now();
      setNowTick(now);
      if (pausedRef.current) {
        if (!pauseStart) pauseStart = now;
        return;
      }
      if (pauseStart) {
        elapsedBefore += now - pauseStart;
        pauseStart = 0;
      }
      const elapsed = now - started - elapsedBefore;
      const pct = Math.min(100, (elapsed / 15000) * 100);
      setProgress(pct);
      if (pct >= 100) {
        window.clearInterval(iv);
        onClose();
      }
    }, 100);
    return () => {
      audioRef.current?.pause();
      window.clearInterval(iv);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!audioRef.current) return;
    if (paused) audioRef.current.pause();
    else void audioRef.current.play().catch(() => {});
  }, [paused]);

  const toggleLike = () => {
    setExtras((prev) => ({
      ...prev,
      liked: liked ? prev.liked.filter((x) => x !== story.id) : [...prev.liked, story.id],
    }));
  };

  const sendReply = () => {
    const text = reply.trim();
    if (!text) return;
    setExtras((prev) => ({
      ...prev,
      replies: { ...prev.replies, [story.id]: [...(prev.replies[story.id] ?? []), text] },
    }));
    setReply("");
    showToast("Reply sent");
  };

  const vote = (idx: number) => {
    if (myVote != null) return;
    setExtras((prev) => ({ ...prev, pollVotes: { ...prev.pollVotes, [story.id]: idx } }));
    showToast("Vote counted");
  };

  const countdownLeft = story.countdownTo ? Math.max(0, story.countdownTo - nowTick) : 0;
  const cd = {
    d: Math.floor(countdownLeft / 86_400_000),
    h: Math.floor((countdownLeft % 86_400_000) / 3_600_000),
    m: Math.floor((countdownLeft % 3_600_000) / 60_000),
    s: Math.floor((countdownLeft % 60_000) / 1000),
  };

  // Deterministic flavour split for poll percentages after voting.
  const pollSplit = (idx: number) => {
    let h = 0;
    for (let i = 0; i < story.id.length; i++) h = (h * 31 + story.id.charCodeAt(i)) >>> 0;
    const base = 38 + (h % 25); // 38–62 for option 0
    return idx === 0 ? base : 100 - base;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black">
      <div
        className="relative h-full w-full max-w-md overflow-hidden"
        onPointerDown={() => setPaused(true)}
        onPointerUp={() => setPaused(false)}
        onPointerLeave={() => setPaused(false)}
      >
        <img src={story.image} alt="" className="h-full w-full object-cover" />
        {story.drawing && (
          <img src={story.drawing} alt="" className="pointer-events-none absolute inset-0 h-full w-full object-contain" />
        )}
        <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/70 to-transparent" />
        <div className="absolute inset-x-3 top-3">
          <div className="h-1 overflow-hidden rounded-full bg-white/25">
            <div className="h-full rounded-full bg-white transition-[width] duration-100" style={{ width: `${progress}%` }} />
          </div>
          <div className="mt-3 flex items-center gap-2.5 px-1">
            {author && <Avatar profile={author} size={36} />}
            <span className="text-[14px] font-semibold text-white">{author?.name}</span>
            {paused && <span className="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold text-white">Paused</span>}
            <span className="flex-1" />
            {song && (
              <span className="flex items-center gap-1.5 rounded-full bg-black/50 px-3 py-1.5 text-[11.5px] text-white backdrop-blur-sm">
                <Music className="h-3.5 w-3.5" /> {song.title} · {song.artist}
              </span>
            )}
            <button type="button" aria-label="Close story" onClick={onClose} className="icon-btn press h-9 w-9" onPointerDown={(e) => e.stopPropagation()}>
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {story.locTag && (
          <span className="absolute left-4 top-24 flex items-center gap-1 rounded-full bg-black/55 px-3 py-1.5 text-[12px] font-semibold text-white backdrop-blur-sm">
            <MapPin className="h-3.5 w-3.5" /> {story.locTag}
          </span>
        )}
        {story.countdownTo && (
          <span className="absolute right-4 top-24 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-bold text-white" style={{ backgroundImage: "var(--gradient-primary)" }}>
            <Timer className="h-3.5 w-3.5" />
            {cd.d > 0 ? `${cd.d}d ` : ""}{String(cd.h).padStart(2, "0")}:{String(cd.m).padStart(2, "0")}:{String(cd.s).padStart(2, "0")}
          </span>
        )}

        {(story.stickers ?? []).map((sid, i) => {
          const st = NEALTH_STICKERS.find((x) => x.id === sid);
          if (!st) return null;
          return (
            <span
              key={sid}
              className="absolute rounded-full px-3 py-1.5 text-[12px] font-bold text-white"
              style={{
                top: `${16 + i * 10}%`,
                right: "5%",
                backgroundImage: "var(--gradient-primary)",
                boxShadow: "0 8px 20px -8px rgba(0,0,0,0.7)",
              }}
            >
              {st.emoji ? `${st.emoji} ` : ""}
              {st.label}
            </span>
          );
        })}

        {story.question && (
          <div className="absolute left-1/2 top-[30%] w-[78%] -translate-x-1/2 rounded-3xl bg-white px-4 py-3.5 text-center shadow-2xl">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#7c5cff]">Question</p>
            <p className="mt-1 text-[15px] font-semibold text-black">{story.question}</p>
          </div>
        )}

        {story.poll && (
          <div className="absolute inset-x-6 bottom-[24%] rounded-3xl bg-black/60 p-4 backdrop-blur-md" onPointerDown={(e) => e.stopPropagation()}>
            <p className="mb-2.5 text-center text-[14.5px] font-bold text-white">{story.poll.q}</p>
            <div className="space-y-2">
              {story.poll.options.map((opt, idx) => {
                const voted = myVote != null;
                const pct = voted ? pollSplit(idx) : 0;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={voted}
                    onClick={() => vote(idx)}
                    className="press relative w-full overflow-hidden rounded-full border border-white/25 bg-white/10 px-4 py-2.5 text-left text-[13.5px] font-semibold text-white"
                  >
                    {voted && (
                      <span className="absolute inset-y-0 left-0" style={{ width: `${pct}%`, backgroundImage: "var(--gradient-primary)", opacity: myVote === idx ? 0.85 : 0.35 }} />
                    )}
                    <span className="relative flex items-center justify-between">
                      <span>{opt}{myVote === idx ? " ✓" : ""}</span>
                      {voted && <span>{pct}%</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {story.caption && (
          <div
            className="absolute left-1/2 w-max max-w-[86%] -translate-x-1/2"
            style={{ top: `${story.captionY ?? 68}%` }}
          >
            <p
              className={`text-center leading-snug ${style.className}`}
              style={{ ...style.style, fontSize: story.captionSize ? `${story.captionSize}px` : "16px" }}
            >
              {story.caption}
            </p>
          </div>
        )}

        {/* Bottom bar: reply + like */}
        <div
          className="absolute inset-x-3 bottom-4 flex items-center gap-2.5"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <input
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") sendReply(); }}
            placeholder={`Reply to ${author?.name.split(" ")[0] ?? "story"}…`}
            className="min-w-0 flex-1 rounded-full border border-white/30 bg-black/45 px-4 py-3 text-[13.5px] text-white outline-none backdrop-blur-md placeholder:text-white/60"
          />
          {reply.trim() && (
            <button type="button" onClick={sendReply} className="gold-btn press shrink-0 rounded-full px-4 py-3 text-[13px]">
              Send
            </button>
          )}
          <button type="button" onClick={toggleLike} className="press flex shrink-0 flex-col items-center" aria-label="Like story">
            <Heart className={`h-7 w-7 ${liked ? "fill-[#ff3b5c] text-[#ff3b5c]" : "text-white"}`} />
            <span className="text-[10.5px] font-semibold text-white">{likeCount}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

// Keep BOT_PROFILES referenced for tree-shaken builds that reuse this file's
// discovery data later.
export { BOT_PROFILES };
