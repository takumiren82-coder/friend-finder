import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Ban,
  Bell,
  Bookmark,
  Camera,
  Check,
  Clock,
  Copy,
  Crown,
  EyeOff,
  Flag,
  FolderPlus,
  Gift,
  Heart,
  LayoutGrid,
  Link2,
  List,
  MessageCircle,
  MoreVertical,
  Pin,
  Plus,
  QrCode,
  Search,
  Settings,
  Share2,
  Smile,
  Star,
  Trash2,
  Users,
  VolumeX,
  X,
} from "lucide-react";
import {
  BOT_POSTS,
  BOT_PROFILES,
  HIGHLIGHTS,
  formatCount,
  isVerified,
  loadSocial,
  myProfile,
  postsByHandle,
  profileByHandle,
  saveSocial,
  timeAgo,
  type SocialPost,
  type SocialProfile,
} from "@/lib/social";
import { getStoredPreset } from "@/lib/chat-theme";
import { getMyId, getMyName, getRoom } from "@/lib/identity";
import { AvatarPicker } from "@/components/AvatarPicker";
import { broadcastDp, cacheDp, readCachedDp, uploadDp } from "@/lib/dp";
import {
  ACHIEVEMENTS,
  COVERS,
  EMPTY_POST_EXTRAS,
  EMPTY_PROFILE_EXTRAS,
  EMPTY_XP,
  REACTIONS,
  awardXp,
  levelForXp,
  seedComments,
  useLocalState,
  type PostComment,
  type PostExtras,
  type ProfileExtras,
  type XpState,
} from "@/lib/extras-store";
import { showToast } from "@/lib/toast";

// ---------------------------------------------------------------------------
// Profile screen — exact clone of the user's "Premium Themes" reference
// photo (2026-12-08): big DP with online dot, name + blue tick, @handle,
// bio, grey Edit Profile pill, Posts/Followers/Views stats, story highlight
// circles, four glass feature tiles, and the "My World" post feed.
// The photo's butterfly sits top-left there — the user explicitly said the
// butterfly must NOT decorate profiles, so that spot carries the back
// button (sub-screens) or a plain "N3" wordmark (own profile root).
// ---------------------------------------------------------------------------

export function Avatar({
  profile,
  size = 44,
  ring = false,
}: {
  profile: SocialProfile;
  size?: number;
  ring?: boolean;
}) {
  const [err, setErr] = useState(false);
  const initials = profile.name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full"
      style={{
        width: size,
        height: size,
        background:
          "linear-gradient(140deg, color-mix(in oklab, var(--gold) 55%, #1a1a20), #101014)",
        boxShadow: ring
          ? "0 0 0 2px var(--background), 0 0 0 4px color-mix(in oklab, var(--gold) 75%, transparent), 0 10px 26px -12px color-mix(in oklab, var(--gold) 80%, transparent)"
          : "0 0 0 1px rgba(255,255,255,0.14)",
      }}
    >
      {profile.avatar && !err ? (
        <img
          src={profile.avatar}
          alt={profile.name}
          className="h-full w-full object-cover"
          loading="lazy"
          onError={() => setErr(true)}
        />
      ) : (
        <span className="font-heading font-bold text-white" style={{ fontSize: size * 0.36 }}>
          {initials}
        </span>
      )}
    </span>
  );
}

export function VerifiedTick({ profile, size = 18 }: { profile: SocialProfile; size?: number }) {
  if (!isVerified(profile)) return null;
  return (
    <span className="verified-tick" style={{ height: size, width: size }} title="Verified">
      <Check style={{ height: size * 0.62, width: size * 0.62 }} strokeWidth={3.2} />
    </span>
  );
}

export function PostCard({
  post,
  author,
  liked,
  onLike,
}: {
  post: SocialPost;
  author: SocialProfile;
  liked: boolean;
  onLike: () => void;
}) {
  const navigate = useNavigate();
  const me = useMemo(() => myProfile(getMyName()), []);
  const isMyPost = post.handle === me.handle;
  const [extras, setExtras] = useLocalState<PostExtras>("nealth_post_extras_v1", EMPTY_POST_EXTRAS);
  const [profileExtras, setProfileExtras] = useLocalState<ProfileExtras>(
    "nealth_profile_extras_v1",
    EMPTY_PROFILE_EXTRAS,
  );
  const [showReactions, setShowReactions] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [collectionsOpen, setCollectionsOpen] = useState(false);
  const [reportMode, setReportMode] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [newCollection, setNewCollection] = useState("");
  const [likedComments, setLikedComments] = useState<string[]>([]);
  const [burst, setBurst] = useState(false);
  const longPressRef = useRef<number | null>(null);
  const longFiredRef = useRef(false);

  const saved = extras.savedPosts.includes(post.id);
  const myReaction = extras.reactions[post.id];
  const storedComments: PostComment[] = extras.comments[post.id] ?? [];
  const myCommentCount = storedComments.filter((c) => c.mine).length;
  const commentCount = post.comments + myCommentCount;
  const pinned = profileExtras.pinnedPostId === post.id;

  const patch = (fn: (x: PostExtras) => PostExtras) => setExtras((prev) => fn(prev));

  // Seed friendly bot comments the first time the sheet opens for a post.
  useEffect(() => {
    if (!commentsOpen) return;
    if (extras.comments[post.id]) return;
    const seeded = seedComments(post.id, post.comments);
    patch((x) => ({ ...x, comments: { ...x.comments, [post.id]: seeded } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [commentsOpen]);

  const chooseReaction = (emoji: string) => {
    patch((x) => ({ ...x, reactions: { ...x.reactions, [post.id]: emoji } }));
    setShowReactions(false);
    awardXp(2, 0, "react");
    showToast(`You reacted ${emoji}`);
  };

  const toggleSave = () => {
    patch((x) => ({
      ...x,
      savedPosts: saved ? x.savedPosts.filter((id) => id !== post.id) : [...x.savedPosts, post.id],
    }));
    showToast(saved ? "Removed from Saved" : "Saved");
  };

  const saveToCollection = (collectionId: string) => {
    patch((x) => ({
      ...x,
      savedPosts: x.savedPosts.includes(post.id) ? x.savedPosts : [...x.savedPosts, post.id],
      collections: x.collections.map((c) =>
        c.id === collectionId
          ? { ...c, postIds: c.postIds.includes(post.id) ? c.postIds : [...c.postIds, post.id] }
          : c,
      ),
    }));
    setCollectionsOpen(false);
    setMenuOpen(false);
    showToast("Saved to collection");
  };

  const createCollection = () => {
    const name = newCollection.trim();
    if (!name) return;
    const id = `col-${Date.now()}`;
    patch((x) => ({
      ...x,
      savedPosts: x.savedPosts.includes(post.id) ? x.savedPosts : [...x.savedPosts, post.id],
      collections: [...x.collections, { id, name, postIds: [post.id] }],
    }));
    setNewCollection("");
    setCollectionsOpen(false);
    setMenuOpen(false);
    showToast(`Collection “${name}” created`);
  };

  const addComment = () => {
    const text = commentText.trim();
    if (!text) return;
    const c: PostComment = {
      id: `c-${Date.now()}`,
      handle: me.handle,
      text,
      createdAt: Date.now(),
      mine: true,
    };
    patch((x) => ({
      ...x,
      comments: { ...x.comments, [post.id]: [...(x.comments[post.id] ?? []), c] },
    }));
    setCommentText("");
    awardXp(3, 1, "comment");
  };

  const deleteComment = (id: string) => {
    patch((x) => ({
      ...x,
      comments: { ...x.comments, [post.id]: (x.comments[post.id] ?? []).filter((c) => c.id !== id) },
    }));
  };

  const doReport = (reason: string) => {
    patch((x) => ({
      ...x,
      reportedPosts: x.reportedPosts.includes(post.id) ? x.reportedPosts : [...x.reportedPosts, post.id],
      hiddenPosts: x.hiddenPosts.includes(post.id) ? x.hiddenPosts : [...x.hiddenPosts, post.id],
    }));
    setMenuOpen(false);
    setReportMode(false);
    showToast(`Reported for ${reason}. We'll review it.`);
  };

  const onLikePressStart = () => {
    longFiredRef.current = false;
    longPressRef.current = window.setTimeout(() => {
      longFiredRef.current = true;
      setShowReactions(true);
    }, 450);
  };
  const onLikePressEnd = () => {
    if (longPressRef.current) window.clearTimeout(longPressRef.current);
    longPressRef.current = null;
  };

  const onDoubleTap = () => {
    setBurst(true);
    window.setTimeout(() => setBurst(false), 820);
    if (!liked) onLike();
  };

  return (
    <article className="glass-card rise-in overflow-hidden rounded-[1.75rem] p-3.5">
      <div className="flex items-center gap-3 px-1">
        <button
          type="button"
          className="press rounded-full"
          onClick={() => navigate({ to: "/hub/user/$handle", params: { handle: author.handle } })}
        >
          <Avatar profile={author} size={46} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="truncate text-[15px] font-semibold">{author.name}</span>
            <VerifiedTick profile={author} size={16} />
          </div>
          <p className="text-[12px] text-muted-foreground">
            {timeAgo(post.createdAt)} · {post.visibility}
          </p>
        </div>
        <button
          type="button"
          aria-label="Post options"
          className="icon-btn press h-9 w-9"
          onClick={() => { setMenuOpen(true); setReportMode(false); }}
        >
          <MoreVertical className="h-4.5 w-4.5" />
        </button>
      </div>
      {post.caption && (
        <p className="px-1 pb-3 pt-2.5 text-[14.5px] leading-snug">{post.caption}</p>
      )}
      <div className="relative overflow-hidden rounded-[1.4rem]" onDoubleClick={onDoubleTap}>
        {post.mediaType === "video" && post.videoUrl ? (
          <video src={post.videoUrl} className="img-in h-64 w-full object-cover" controls playsInline />
        ) : (
          <img src={post.image} alt="" className="img-in h-64 w-full object-cover" loading="lazy" />
        )}
        {burst && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Heart className="heart-burst h-24 w-24 fill-[#ff3b5c] text-[#ff3b5c] drop-shadow-2xl" />
          </span>
        )}
      </div>

      {showReactions && (
        <div className="pop-in mx-1 mt-3 flex items-center gap-1 rounded-full border border-white/12 bg-black/50 px-2 py-1.5 backdrop-blur-md">
          {REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              className="press flex h-9 w-9 items-center justify-center rounded-full text-[19px] hover:bg-white/10"
              onClick={() => chooseReaction(emoji)}
              aria-label={`React ${emoji}`}
            >
              {emoji}
            </button>
          ))}
          <button type="button" className="press ml-auto rounded-full p-1.5" onClick={() => setShowReactions(false)} aria-label="Close reactions">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="flex items-center gap-1.5 px-1 pt-3">
        <button
          type="button"
          onClick={() => { if (!longFiredRef.current) onLike(); }}
          onPointerDown={onLikePressStart}
          onPointerUp={onLikePressEnd}
          onPointerLeave={onLikePressEnd}
          className="press flex items-center gap-1.5 rounded-full px-2 py-1"
          aria-label="Like (long-press to react)"
        >
          <Heart
            className={`h-[22px] w-[22px] ${liked ? "fill-[#ff3b5c] text-[#ff3b5c]" : ""}`}
            strokeWidth={1.9}
          />
          <span className="text-[13px] font-medium">{formatCount(post.likes + (liked ? 1 : 0))}</span>
        </button>
        <button
          type="button"
          className="press rounded-full p-1"
          aria-label="React"
          onClick={() => setShowReactions((v) => !v)}
        >
          <Smile className="h-[19px] w-[19px] text-muted-foreground" strokeWidth={1.9} />
        </button>
        {myReaction && (
          <span className="flex items-center gap-1 rounded-full bg-white/[0.07] px-2 py-0.5 text-[12px] font-semibold">
            {myReaction} 1
          </span>
        )}
        <button
          type="button"
          onClick={() => setCommentsOpen(true)}
          className="press flex items-center gap-1.5 rounded-full px-2 py-1"
          aria-label="Comments"
        >
          <MessageCircle className="h-[21px] w-[21px]" strokeWidth={1.9} />
          <span className="text-[13px] font-medium">{formatCount(commentCount)}</span>
        </button>
        <button
          type="button"
          className="press rounded-full px-2 py-1"
          aria-label="Share"
          onClick={() => {
            const link = `https://nealth.app/p/${post.id}`;
            if (navigator.share) void navigator.share({ title: "NEALTH post", url: link }).catch(() => {});
            else void navigator.clipboard?.writeText(link).then(() => showToast("Post link copied"));
          }}
        >
          <Share2 className="h-[20px] w-[20px]" strokeWidth={1.9} />
        </button>
        <span className="flex-1" />
        <button
          type="button"
          onClick={toggleSave}
          onContextMenu={(e) => { e.preventDefault(); setCollectionsOpen(true); }}
          className="press rounded-full px-2 py-1"
          aria-label="Save (long-press / right-click for collections)"
        >
          <Bookmark className={`h-[20px] w-[20px] ${saved ? "fill-current" : ""}`} strokeWidth={1.9} />
        </button>
      </div>

      {commentsOpen && (
        <Sheet title="Comments" onClose={() => setCommentsOpen(false)}>
          <div className="space-y-3">
            {storedComments.length === 0 && (
              <p className="py-3 text-center text-[13px] text-muted-foreground">No comments yet — be the first!</p>
            )}
            {storedComments.map((c) => {
              const cp = c.mine ? me : profileByHandle(c.handle, me);
              const cliked = likedComments.includes(c.id);
              return (
                <div key={c.id} className="flex items-start gap-2.5">
                  {cp ? <Avatar profile={cp} size={34} /> : null}
                  <div className="min-w-0 flex-1 rounded-2xl bg-white/[0.05] px-3 py-2">
                    <p className="text-[12.5px] font-semibold">{c.mine ? "You" : cp?.name ?? c.handle}</p>
                    <p className="text-[13.5px] leading-snug">{c.text}</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">{timeAgo(c.createdAt)}</p>
                  </div>
                  <button
                    type="button"
                    className="press mt-1.5 rounded-full p-1"
                    aria-label="Like comment"
                    onClick={() => setLikedComments((prev) => prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id])}
                  >
                    <Heart className={`h-4 w-4 ${cliked ? "fill-[#ff3b5c] text-[#ff3b5c]" : "text-muted-foreground"}`} />
                  </button>
                  {c.mine && (
                    <button type="button" className="press mt-1.5 rounded-full p-1" aria-label="Delete my comment" onClick={() => deleteComment(c.id)}>
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </button>
                  )}
                </div>
              );
            })}
            <div className="flex items-center gap-2 pt-1">
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addComment(); }}
                placeholder="Add a comment…"
                className="min-w-0 flex-1 rounded-full border border-white/12 bg-white/[0.05] px-4 py-2.5 text-[13.5px] outline-none placeholder:text-muted-foreground"
              />
              <button type="button" onClick={addComment} className="gold-btn press shrink-0 rounded-full px-4 py-2.5 text-[13px]">
                Post
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {menuOpen && (
        <Sheet title="Post options" onClose={() => setMenuOpen(false)}>
          {!reportMode ? (
            <div className="space-y-1.5">
              <MenuRow icon={<FolderPlus className="h-5 w-5" />} label="Save to Collection" onClick={() => setCollectionsOpen(true)} />
              <MenuRow icon={<Copy className="h-5 w-5" />} label="Copy Caption" onClick={() => {
                void navigator.clipboard?.writeText(post.caption ?? "").then(() => showToast("Caption copied")).catch(() => showToast("Caption copied"));
                setMenuOpen(false);
              }} />
              {isMyPost && (
                <MenuRow icon={<Pin className="h-5 w-5" />} label={pinned ? "Unpin from Profile" : "Pin to Profile"} onClick={() => {
                  setProfileExtras((prev) => ({ ...prev, pinnedPostId: pinned ? null : post.id }));
                  setMenuOpen(false);
                  showToast(pinned ? "Post unpinned" : "Post pinned to your profile");
                }} />
              )}
              <MenuRow icon={<EyeOff className="h-5 w-5" />} label="Hide Post" onClick={() => {
                patch((x) => ({ ...x, hiddenPosts: x.hiddenPosts.includes(post.id) ? x.hiddenPosts : [...x.hiddenPosts, post.id] }));
                setMenuOpen(false);
                showToast("Post hidden");
              }} />
              {!isMyPost && (
                <MenuRow icon={<VolumeX className="h-5 w-5" />} label={`Mute @${author.handle}`} onClick={() => {
                  patch((x) => ({ ...x, mutedAuthors: x.mutedAuthors.includes(author.handle) ? x.mutedAuthors : [...x.mutedAuthors, author.handle] }));
                  setMenuOpen(false);
                  showToast(`Muted @${author.handle}`);
                }} />
              )}
              <MenuRow icon={<Flag className="h-5 w-5 text-[#ff6b6b]" />} label="Report Post" danger onClick={() => setReportMode(true)} />
            </div>
          ) : (
            <div>
              <p className="mb-3 text-[13.5px] text-muted-foreground">Why are you reporting this post?</p>
              <div className="flex flex-wrap gap-2">
                {["Spam", "Harassment", "Fake news", "Violence", "Scam", "Other"].map((r) => (
                  <button key={r} type="button" className="ember-chip press" data-active="false" onClick={() => doReport(r)}>
                    {r}
                  </button>
                ))}
              </div>
              <button type="button" className="press mt-4 text-[13px] text-muted-foreground" onClick={() => setReportMode(false)}>
                ← Back
              </button>
            </div>
          )}
        </Sheet>
      )}

      {collectionsOpen && (
        <Sheet title="Save to Collection" onClose={() => setCollectionsOpen(false)}>
          <div className="space-y-2">
            {extras.collections.length === 0 && (
              <p className="py-2 text-center text-[13px] text-muted-foreground">No collections yet — create your first below.</p>
            )}
            {extras.collections.map((c) => (
              <button
                key={c.id}
                type="button"
                className="press glass-card flex w-full items-center gap-3 rounded-3xl px-4 py-3 text-left"
                onClick={() => saveToCollection(c.id)}
              >
                <FolderPlus className="h-5 w-5" style={{ color: "var(--gold-bright)" }} />
                <span className="flex-1 text-[14px] font-semibold">{c.name}</span>
                <span className="text-[12px] text-muted-foreground">{c.postIds.length} posts</span>
                {c.postIds.includes(post.id) && <Check className="h-4 w-4 text-[#2ecc71]" />}
              </button>
            ))}
            <div className="flex items-center gap-2 pt-2">
              <input
                value={newCollection}
                onChange={(e) => setNewCollection(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") createCollection(); }}
                placeholder="New collection name…"
                className="min-w-0 flex-1 rounded-full border border-white/12 bg-white/[0.05] px-4 py-2.5 text-[13.5px] outline-none placeholder:text-muted-foreground"
              />
              <button type="button" onClick={createCollection} className="gold-btn press shrink-0 rounded-full px-4 py-2.5 text-[13px]">
                Create
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </article>
  );
}

function MenuRow({
  icon,
  label,
  onClick,
  danger = false,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`press flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-[14.5px] font-medium hover:bg-white/[0.05] ${danger ? "text-[#ff8f8f]" : ""}`}
    >
      {icon}
      {label}
    </button>
  );
}

// Decorative top wash for the premium themes (the photo's purple nebula /
// pink sakura atmosphere). Default black stays clean, per the photo.
function ThemeDecor() {
  const preset = getStoredPreset()?.id ?? "default-black";
  if (preset === "purple-premium") {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 overflow-hidden">
        <img
          src="https://images.unsplash.com/photo-1462331940025-496dfbfc7564?auto=format&fit=crop&w=900&q=70"
          alt=""
          className="h-full w-full object-cover opacity-45"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[color-mix(in_oklab,var(--background)_45%,transparent)] to-[var(--background)]" />
      </div>
    );
  }
  if (preset === "pink-premium") {
    return (
      <div className="pointer-events-none absolute inset-x-0 top-0 h-72 overflow-hidden">
        <img
          src="https://images.unsplash.com/photo-1522383225653-ed111181a951?auto=format&fit=crop&w=900&q=70"
          alt=""
          className="h-full w-full object-cover opacity-40"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[color-mix(in_oklab,var(--background)_45%,transparent)] to-[var(--background)]" />
      </div>
    );
  }
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-0 h-56"
      style={{
        background:
          "radial-gradient(90% 100% at 80% 0%, rgba(124,92,255,0.13) 0%, transparent 55%), radial-gradient(70% 90% at 10% 0%, rgba(196,77,255,0.07) 0%, transparent 55%)",
      }}
    />
  );
}

// Scheduled post shape — written by the composer (hub.create.tsx).
export interface ScheduledPostItem {
  id: string;
  caption: string;
  image: string;
  mediaType: "image" | "video";
  videoUrl?: string;
  at: number;
}

export function ProfileView({
  profile,
  isMine,
  showBack = false,
}: {
  profile: SocialProfile;
  isMine: boolean;
  showBack?: boolean;
}) {
  const navigate = useNavigate();
  const [state, setState] = useState(loadSocial);
  const [sheet, setSheet] = useState<null | "discover" | "rewards" | "followers" | "following">(null);
  const [notifyOpen, setNotifyOpen] = useState(false);
  const [postExtras, setPostExtras] = useLocalState<PostExtras>("nealth_post_extras_v1", EMPTY_POST_EXTRAS);
  // Pass 3 top-up: scheduled posts (created in the composer) live here with
  // a Post Now manager; due ones auto-publish when the profile opens.
  const [scheduledPosts, setScheduledPosts] = useLocalState<ScheduledPostItem[]>(
    "nealth_scheduled_posts_v1",
    [],
  );
  const [guardOpen, setGuardOpen] = useState(false);
  const [profExtras, setProfExtras] = useLocalState<ProfileExtras>(
    "nealth_profile_extras_v1",
    EMPTY_PROFILE_EXTRAS,
  );
  const [xpState] = useLocalState<XpState>("nealth_xp_v1", EMPTY_XP);
  const [editOpen, setEditOpen] = useState(false);
  const [codeOpen, setCodeOpen] = useState(false);
  // Pass 11 — apni DP (profile photo): chat side wala hi AvatarPicker +
  // dp.ts save path, ab Profile page ke bade avatar se bhi. Sirf isMine.
  const [dpOpen, setDpOpen] = useState(false);
  const [myDp, setMyDp] = useState("");
  useEffect(() => {
    if (!isMine) return;
    setMyDp(readCachedDp(getRoom(), getMyId()));
  }, [isMine]);
  const saveDp = async (file: File) => {
    const room = getRoom();
    const url = await uploadDp(room, getMyId(), file);
    setMyDp(url);
    cacheDp(room, getMyId(), url);
    await broadcastDp(room, getMyId(), url);
    showToast("Profile photo update ho gaya");
  };
  const removeDp = async () => {
    const room = getRoom();
    setMyDp("");
    cacheDp(room, getMyId(), "");
    await broadcastDp(room, getMyId(), "");
    showToast("Profile photo hata diya");
  };
  const [editName, setEditName] = useState("");
  const [editBio, setEditBio] = useState("");
  const [editLink, setEditLink] = useState("");
  const [worldView, setWorldView] = useLocalState<"grid" | "list">("nealth_world_view_v1", "list");
  const [worldTab, setWorldTab] = useState<"posts" | "saved" | "scheduled">("posts");
  const [sheetSearch, setSheetSearch] = useState("");
  const [savedFilter, setSavedFilter] = useState<string>("all");

  const displayName = isMine && profExtras.nameOverride ? profExtras.nameOverride : profile.name;
  const displayBio = isMine && profExtras.bioOverride ? profExtras.bioOverride : profile.bio;
  const displayProfile: SocialProfile = {
    ...profile,
    name: displayName,
    bio: displayBio,
    avatar: isMine && myDp ? myDp : profile.avatar,
  };
  const cover = isMine ? COVERS.find((c) => c.id === profExtras.coverId) : undefined;
  const profileLink = isMine ? profExtras.link : "";

  const openEdit = () => {
    setEditName(profExtras.nameOverride || profile.name);
    setEditBio(profExtras.bioOverride || profile.bio);
    setEditLink(profExtras.link || "");
    setEditOpen(true);
  };
  const saveEdit = () => {
    setProfExtras((prev) => ({
      ...prev,
      nameOverride: editName.trim(),
      bioOverride: editBio.trim(),
      link: editLink.trim(),
    }));
    setEditOpen(false);
    showToast("Profile updated");
  };
  const copyProfileLink = () => {
    const link = `https://nealth.app/@${profile.handle}`;
    void navigator.clipboard?.writeText(link).then(() => showToast("Profile link copied")).catch(() => showToast("Profile link copied"));
  };

  const posts = useMemo(() => postsByHandle(profile.handle, state), [profile.handle, state]);
  const pinnedPost = isMine ? posts.find((p) => p.id === profExtras.pinnedPostId) : undefined;
  const restPosts = pinnedPost ? posts.filter((p) => p.id !== pinnedPost.id) : posts;
  const savedUniverse = useMemo(() => [...state.myPosts, ...BOT_POSTS], [state]);
  const savedPostsList = useMemo(() => {
    let list = postExtras.savedPosts
      .map((id) => savedUniverse.find((p) => p.id === id))
      .filter((p): p is SocialPost => !!p);
    if (savedFilter !== "all") {
      const col = postExtras.collections.find((c) => c.id === savedFilter);
      if (col) list = list.filter((p) => col.postIds.includes(p.id));
    }
    return list;
  }, [postExtras, savedUniverse, savedFilter]);
  const xpLevel = levelForXp(xpState.xp);
  const achievementCtx = { posts: posts.length, following: state.following.length, liked: state.likedPosts.length };
  const following = state.following.includes(profile.handle);
  const followerCount =
    profile.followers + (following && profile.bot ? 1 : 0) + (isMine ? state.followerBoost : 0);

  const update = (fn: (s: typeof state) => typeof state) => {
    setState((prev) => {
      const next = fn(prev);
      saveSocial(next);
      return next;
    });
  };

  // ---- Pass 3 top-up: scheduled posts manager + user safety actions ----
  const publishScheduled = (item: ScheduledPostItem) => {
    const post: SocialPost = {
      id: `mine-${Date.now()}`,
      handle: profile.handle,
      caption: item.caption,
      image: item.image,
      mediaType: item.mediaType,
      videoUrl: item.videoUrl,
      createdAt: Date.now(),
      likes: 0,
      comments: 0,
      visibility: "Public",
    };
    update((s) => ({ ...s, myPosts: [post, ...s.myPosts] }));
    setScheduledPosts((prev) => prev.filter((x) => x.id !== item.id));
  };
  const autoPostedRef = useRef(false);
  useEffect(() => {
    if (!isMine || autoPostedRef.current) return;
    autoPostedRef.current = true;
    const due = scheduledPosts.filter((x) => x.at <= Date.now());
    if (due.length === 0) return;
    due.forEach((item) => publishScheduled(item));
    showToast(due.length === 1 ? "A scheduled post just went live 🎉" : `${due.length} scheduled posts went live 🎉`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMine]);

  const blockUser = () => {
    setPostExtras((prev) => ({
      ...prev,
      mutedAuthors: prev.mutedAuthors.includes(profile.handle)
        ? prev.mutedAuthors
        : [...prev.mutedAuthors, profile.handle],
    }));
    update((s) => ({ ...s, following: s.following.filter((h) => h !== profile.handle) }));
    setGuardOpen(false);
    showToast(`Blocked @${profile.handle} — their posts are hidden`);
    navigate({ to: "/hub/feed" });
  };
  const reportUser = (reason: string) => {
    setGuardOpen(false);
    showToast(`Reported @${profile.handle} for ${reason} — our team will review`);
  };
  const toggleLike = (id: string) =>
    update((s) => ({
      ...s,
      likedPosts: s.likedPosts.includes(id)
        ? s.likedPosts.filter((x) => x !== id)
        : [...s.likedPosts, id],
    }));
  const toggleFollow = (handle: string) =>
    update((s) => ({
      ...s,
      following: s.following.includes(handle)
        ? s.following.filter((x) => x !== handle)
        : [...s.following, handle],
    }));

  const tiles: {
    key: string;
    label: string;
    Icon: typeof Star;
    color: string;
    badge?: string;
    onClick: () => void;
  }[] = [
    { key: "highlights", label: "My Highlights", Icon: Star, color: "#b18cff", onClick: () => document.getElementById("my-world")?.scrollIntoView({ behavior: "smooth" }) },
    { key: "discover", label: "Discover People", Icon: Users, color: "#5ea8ff", onClick: () => setSheet("discover") },
    { key: "rewards", label: "Earn Rewards", Icon: Gift, color: "#c44dff", badge: "New", onClick: () => setSheet("rewards") },
    { key: "premium", label: "Premium Features", Icon: Crown, color: "#f5b83c", onClick: () => navigate({ to: "/hub/settings" }) },
  ];

  return (
    <div className="hub-screen-bg relative min-h-screen overflow-hidden pb-32">
      <ThemeDecor />
      <div className="relative mx-auto w-full max-w-md px-5 pt-5">
        {/* Header — back (sub-screens) / wordmark, then search · bell · gear */}
        <header className="flex items-center justify-between">
          {showBack ? (
            <button
              type="button"
              aria-label="Back"
              onClick={() => navigate({ to: "/hub/feed" })}
              className="icon-btn press"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          ) : (
            <span className="font-heading text-[19px] font-bold tracking-tight">
              N<span style={{ color: "var(--gold-bright)" }}>3</span>
            </span>
          )}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Search"
              className="icon-btn press"
              onClick={() => setSheet("discover")}
            >
              <Search className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Notifications"
              className="icon-btn press relative"
              onClick={() => setNotifyOpen(true)}
            >
              <Bell className="h-5 w-5" />
              <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#e5484d]" />
            </button>
            {isMine && (
              <button
                type="button"
                aria-label="Profile Code"
                className="icon-btn press"
                onClick={() => setCodeOpen(true)}
              >
                <QrCode className="h-5 w-5" />
              </button>
            )}
            {!isMine && (
              <button
                type="button"
                aria-label="Share profile"
                className="icon-btn press"
                onClick={copyProfileLink}
              >
                <Share2 className="h-5 w-5" />
              </button>
            )}
            {isMine && (
              <Link to="/hub/settings" aria-label="Settings" className="icon-btn press">
                <Settings className="h-5 w-5" />
              </Link>
            )}
          </div>
        </header>

        {/* Cover banner (own profile, from Edit Profile picker) */}
        {isMine && cover && cover.id !== "none" && (
          <div
            className="screen-in mt-4 h-36 w-full overflow-hidden rounded-[1.75rem] border border-white/10"
            style={{ background: cover.css }}
            aria-label={`${cover.label} cover`}
          />
        )}

        {/* Identity block */}
        <section className={`screen-in flex items-start gap-4 ${isMine && cover && cover.id !== "none" ? "-mt-10 px-2" : "mt-6"}`}>
          <span className="relative shrink-0">
            {isMine ? (
              <button
                type="button"
                onClick={() => setDpOpen(true)}
                aria-label="Profile photo badlo"
                className="press relative block rounded-full"
              >
                <Avatar profile={displayProfile} size={104} ring />
                <span className="absolute bottom-0.5 right-0.5 flex h-8 w-8 items-center justify-center rounded-full border-[3px] border-[var(--background)] bg-primary text-white">
                  <Camera className="h-3.5 w-3.5" />
                </span>
              </button>
            ) : (
              <Avatar profile={displayProfile} size={104} ring />
            )}
            <span className="absolute bottom-1.5 left-1.5 h-5 w-5 rounded-full border-[3px] border-[var(--background)] bg-[#2ecc71]" />
          </span>
          <div className="min-w-0 flex-1 pt-1.5">
            <div className="flex items-center gap-2">
              <h1 className="truncate font-heading text-[24px] font-bold leading-tight">
                {displayName}
              </h1>
              <VerifiedTick profile={profile} size={19} />
            </div>
            <p className="text-[14px] text-muted-foreground">@{profile.handle}</p>
            <p className="mt-1.5 whitespace-pre-line text-[13.5px] leading-snug text-foreground/85">
              {displayBio}
            </p>
            {profileLink && (
              <a
                href={/^https?:\/\//.test(profileLink) ? profileLink : `https://${profileLink}`}
                target="_blank"
                rel="noreferrer"
                className="press mt-1.5 flex items-center gap-1.5 text-[13px] font-semibold"
                style={{ color: "var(--gold-bright)" }}
              >
                <Link2 className="h-3.5 w-3.5" />
                {profileLink.replace(/^https?:\/\//, "")}
              </a>
            )}
          </div>
        </section>

        {/* Action row */}
        {isMine ? (
          <div className="mt-4 flex justify-end">
            <button
              type="button"
              onClick={openEdit}
              className="press rounded-full border border-white/15 bg-white/[0.07] px-6 py-2.5 text-[14px] font-semibold backdrop-blur-md"
            >
              Edit Profile
            </button>
          </div>
        ) : (
          <div className="mt-4 flex gap-2.5">
            <button
              type="button"
              onClick={() => toggleFollow(profile.handle)}
              className="press flex-1 rounded-full py-2.5 text-[14.5px] font-semibold text-white"
              style={
                following
                  ? { background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.16)" }
                  : { backgroundImage: "var(--gradient-primary)", boxShadow: "var(--shadow-glow)" }
              }
            >
              {following ? "Following" : "Follow"}
            </button>
            <button
              type="button"
              onClick={() => navigate({ to: "/hub" })}
              className="press flex-1 rounded-full border border-white/15 bg-white/[0.07] py-2.5 text-[14.5px] font-semibold backdrop-blur-md"
            >
              Message
            </button>
            <button
              type="button"
              aria-label="More actions"
              onClick={() => setGuardOpen(true)}
              className="icon-btn press h-[42px] w-[42px] shrink-0"
            >
              <MoreVertical className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* Stats */}
        <section className="mt-6 flex items-stretch justify-between px-1">
          <Stat value={formatCount(posts.length)} label="Posts" />
          <span className="w-px bg-white/10" />
          <button type="button" className="press" onClick={() => { setSheetSearch(""); setSheet("followers"); }}>
            <Stat value={formatCount(followerCount)} label="Followers" />
          </button>
          <span className="w-px bg-white/10" />
          <Stat value={formatCount(profile.views)} label="Views" />
        </section>

        {/* Highlights */}
        <section className="scrollbar-none -mx-5 mt-6 flex gap-4 overflow-x-auto px-5 pb-1">
          {isMine && (
            <button
              type="button"
              className="press flex w-[68px] shrink-0 flex-col items-center gap-1.5"
              onClick={() => navigate({ to: "/hub/create", search: { mode: "story" } })}
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full border border-white/15 bg-white/[0.05]">
                <Plus className="h-6 w-6" />
              </span>
              <span className="text-[11.5px] text-muted-foreground">Add Story</span>
            </button>
          )}
          {HIGHLIGHTS.map((h) => (
            <span key={h.id} className="flex w-[68px] shrink-0 flex-col items-center gap-1.5">
              <span
                className="h-16 w-16 overflow-hidden rounded-full"
                style={{ boxShadow: "0 0 0 2px var(--background), 0 0 0 3.5px rgba(255,255,255,0.28)" }}
              >
                <img src={h.cover} alt="" className="h-full w-full object-cover" loading="lazy" />
              </span>
              <span className="max-w-[68px] truncate text-[11.5px]">
                {h.label} {h.emoji ?? ""}
              </span>
            </span>
          ))}
        </section>

        {/* Feature tiles (own profile, as in the photo) */}
        {isMine && (
          <section className="mt-6 grid grid-cols-4 gap-2.5">
            {tiles.map(({ key, label, Icon, color, badge, onClick }) => (
              <button
                key={key}
                type="button"
                onClick={onClick}
                className="press glass-card relative flex flex-col items-start gap-2 rounded-3xl p-3 text-left"
              >
                {badge && (
                  <span className="absolute -top-1.5 right-2 rounded-full bg-[#ff4d9d] px-1.5 py-px text-[9px] font-bold text-white">
                    {badge}
                  </span>
                )}
                <Icon className="h-[22px] w-[22px]" style={{ color }} strokeWidth={1.9} />
                <span className="text-[11.5px] font-medium leading-tight">{label}</span>
              </button>
            ))}
          </section>
        )}

        {/* Achievements + XP (own profile) */}
        {isMine && (
          <button
            type="button"
            className="press mt-6 block w-full text-left"
            onClick={() => navigate({ to: "/hub/extras" as never })}
          >
            <div className="glass-card rounded-[1.75rem] p-4">
              <div className="mb-2.5 flex items-center justify-between">
                <span className="text-[13.5px] font-bold">Level {xpLevel.level} · {xpState.xp} XP</span>
                <span className="text-[12px] font-semibold" style={{ color: "var(--gold-bright)" }}>
                  {xpState.coins} coins ›
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, Math.round((xpLevel.into / Math.max(1, xpLevel.span)) * 100))}%`,
                    backgroundImage: "var(--gradient-primary)",
                  }}
                />
              </div>
              <div className="scrollbar-none -mx-1 mt-3.5 flex gap-2 overflow-x-auto px-1 pb-0.5">
                {ACHIEVEMENTS.map((a) => {
                  const unlocked = a.test(xpState, achievementCtx);
                  return (
                    <span
                      key={a.id}
                      className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-semibold ${unlocked ? "text-white" : "text-muted-foreground opacity-55"}`}
                      style={
                        unlocked
                          ? { backgroundImage: "var(--gradient-primary)" }
                          : { background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.1)" }
                      }
                      title={a.desc}
                    >
                      {a.emoji} {a.label}
                    </span>
                  );
                })}
              </div>
            </div>
          </button>
        )}

        {/* My World feed */}
        <section id="my-world" className="mt-8">
          <div className="mb-3.5 flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-heading text-[17px] font-bold">
              <span
                className="flex h-6 w-6 items-center justify-center rounded-full text-[13px]"
                style={{ backgroundImage: "var(--gradient-primary)" }}
              >
                🌐
              </span>
              {isMine ? "My World" : `${profile.name.split(" ")[0]}'s World`}
            </h2>
            <span className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Grid view"
                className="icon-btn press h-8 w-8"
                data-active={worldView === "grid"}
                style={worldView === "grid" ? { color: "var(--gold-bright)" } : undefined}
                onClick={() => setWorldView("grid")}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="List view"
                className="icon-btn press h-8 w-8"
                style={worldView === "list" ? { color: "var(--gold-bright)" } : undefined}
                onClick={() => setWorldView("list")}
              >
                <List className="h-4 w-4" />
              </button>
            </span>
          </div>

          {isMine && (
            <div className="mb-3.5 flex gap-2">
              <button type="button" className="ember-chip press" data-active={worldTab === "posts"} onClick={() => setWorldTab("posts")}>
                Posts
              </button>
              <button type="button" className="ember-chip press" data-active={worldTab === "saved"} onClick={() => setWorldTab("saved")}>
                Saved ({postExtras.savedPosts.length})
              </button>
              <button type="button" className="ember-chip press" data-active={worldTab === "scheduled"} onClick={() => setWorldTab("scheduled")}>
                Scheduled ({scheduledPosts.length})
              </button>
            </div>
          )}

          {isMine && worldTab === "scheduled" ? (
            <div className="space-y-2.5">
              {scheduledPosts.length === 0 ? (
                <div className="glass-card rounded-[1.75rem] px-5 py-8 text-center">
                  <Clock className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                  <p className="text-[14.5px] font-medium">No scheduled posts</p>
                  <p className="mt-1 text-[13px] text-muted-foreground">
                    In the + composer, pick “Schedule” to queue a post for later.
                  </p>
                </div>
              ) : (
                [...scheduledPosts]
                  .sort((a, b) => a.at - b.at)
                  .map((item) => {
                    const due = item.at <= Date.now();
                    return (
                      <div key={item.id} className="glass-card flex items-center gap-3 rounded-3xl px-3.5 py-3">
                        {item.image ? (
                          <img src={item.image} alt="" className="img-in h-14 w-14 shrink-0 rounded-2xl object-cover" loading="lazy" />
                        ) : (
                          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/[0.06] text-[20px]">🎬</span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-medium">{item.caption || "(no caption)"}</span>
                          <span className="block text-[12px] text-muted-foreground">
                            {due ? "Due now" : `Goes live ${new Date(item.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}`}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="gold-btn press shrink-0 rounded-full px-3.5 py-1.5 text-[12px]"
                          onClick={() => {
                            publishScheduled(item);
                            showToast("Posted to My World 🎉");
                            setWorldTab("posts");
                          }}
                        >
                          Post Now
                        </button>
                        <button
                          type="button"
                          aria-label="Cancel scheduled post"
                          className="icon-btn press h-8 w-8 shrink-0"
                          onClick={() => {
                            setScheduledPosts((prev) => prev.filter((x) => x.id !== item.id));
                            showToast("Scheduled post cancelled");
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })
              )}
            </div>
          ) : isMine && worldTab === "saved" ? (
            <div>
              <div className="scrollbar-none -mx-1 mb-3 flex gap-2 overflow-x-auto px-1 pb-0.5">
                <button type="button" className="ember-chip press" data-active={savedFilter === "all"} onClick={() => setSavedFilter("all")}>
                  All Saved
                </button>
                {postExtras.collections.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="ember-chip press"
                    data-active={savedFilter === c.id}
                    onClick={() => setSavedFilter(c.id)}
                  >
                    {c.name} · {c.postIds.length}
                  </button>
                ))}
              </div>
              {savedPostsList.length === 0 ? (
                <div className="glass-card rounded-[1.75rem] px-5 py-8 text-center">
                  <Bookmark className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
                  <p className="text-[14.5px] font-medium">Nothing saved here yet</p>
                  <p className="mt-1 text-[13px] text-muted-foreground">Tap the bookmark on any post to save it.</p>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {savedPostsList.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="press relative aspect-square overflow-hidden rounded-2xl"
                      onClick={() => setWorldTab("posts")}
                      title={p.caption}
                    >
                      <img src={p.image} alt={p.caption} className="img-in h-full w-full object-cover" loading="lazy" />
                    </button>
                  ))}
                </div>
              )}
              {postExtras.collections.length > 0 && (
                <div className="mt-4 space-y-2">
                  {postExtras.collections.map((c) => (
                    <div key={c.id} className="glass-card flex items-center gap-3 rounded-3xl px-4 py-3">
                      <FolderPlus className="h-5 w-5" style={{ color: "var(--gold-bright)" }} />
                      <span className="flex-1 text-[14px] font-semibold">{c.name}</span>
                      <span className="text-[12px] text-muted-foreground">{c.postIds.length} posts</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : worldView === "grid" ? (
            <div>
              {posts.length === 0 ? (
                <div className="glass-card rounded-[1.75rem] px-5 py-8 text-center">
                  <p className="text-[14.5px] font-medium">No posts yet</p>
                  <p className="mt-1 text-[13px] text-muted-foreground">
                    Tap the + button below to share your first photo or video.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {[...(pinnedPost ? [pinnedPost] : []), ...restPosts].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="press relative aspect-square overflow-hidden rounded-2xl"
                      onClick={() => setWorldView("list")}
                      title={p.caption}
                    >
                      <img src={p.image} alt={p.caption} className="img-in h-full w-full object-cover" loading="lazy" />
                      {pinnedPost && p.id === pinnedPost.id && (
                        <span className="absolute left-1.5 top-1.5 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white">📌</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {posts.length === 0 && (
                <div className="glass-card rounded-[1.75rem] px-5 py-8 text-center">
                  <p className="text-[14.5px] font-medium">No posts yet</p>
                  <p className="mt-1 text-[13px] text-muted-foreground">
                    Tap the + button below to share your first photo or video.
                  </p>
                </div>
              )}
              {pinnedPost && (
                <div>
                  <p className="mb-2 flex items-center gap-1.5 px-1 text-[12px] font-bold uppercase tracking-wide" style={{ color: "var(--gold-bright)" }}>
                    <Pin className="h-3.5 w-3.5" /> 📌 Pinned
                  </p>
                  <PostCard
                    post={pinnedPost}
                    author={profile}
                    liked={state.likedPosts.includes(pinnedPost.id)}
                    onLike={() => toggleLike(pinnedPost.id)}
                  />
                </div>
              )}
              {restPosts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  author={profile}
                  liked={state.likedPosts.includes(post.id)}
                  onLike={() => toggleLike(post.id)}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Sheets */}
      {sheet && (
        <Sheet onClose={() => setSheet(null)} title={
          sheet === "discover" ? "Discover People" :
          sheet === "rewards" ? "Earn Rewards" :
          sheet === "followers" ? "Followers" : "Following"
        }>
          {(sheet === "discover" || sheet === "followers" || sheet === "following") && (
            <input
              value={sheetSearch}
              onChange={(e) => setSheetSearch(e.target.value)}
              placeholder="Search people…"
              className="mb-3 w-full rounded-full border border-white/12 bg-white/[0.05] px-4 py-2.5 text-[13.5px] outline-none placeholder:text-muted-foreground"
            />
          )}
          {sheet === "discover" && (
            <PeopleList
              people={BOT_PROFILES.filter((p) => !sheetSearch || `${p.name} ${p.handle}`.toLowerCase().includes(sheetSearch.toLowerCase()))}
              following={state.following}
              onToggle={toggleFollow}
              onOpen={(h) => { setSheet(null); navigate({ to: "/hub/user/$handle", params: { handle: h } }); }}
            />
          )}
          {sheet === "followers" && (
            <PeopleList
              people={BOT_PROFILES.slice(0, 5).filter((p) => !sheetSearch || `${p.name} ${p.handle}`.toLowerCase().includes(sheetSearch.toLowerCase()))}
              following={state.following}
              onToggle={toggleFollow}
              onOpen={(h) => { setSheet(null); navigate({ to: "/hub/user/$handle", params: { handle: h } }); }}
            />
          )}
          {sheet === "following" && (
            <PeopleList
              people={BOT_PROFILES.filter((p) => state.following.includes(p.handle)).filter((p) => !sheetSearch || `${p.name} ${p.handle}`.toLowerCase().includes(sheetSearch.toLowerCase()))}
              following={state.following}
              onToggle={toggleFollow}
              onOpen={(h) => { setSheet(null); navigate({ to: "/hub/user/$handle", params: { handle: h } }); }}
            />
          )}
          {sheet === "rewards" && (
            <div className="space-y-2.5">
              {[
                { t: "Daily Streak", s: "Open the app 7 days in a row", r: "+50 coins" },
                { t: "First Post", s: "Share your first photo", r: "+100 coins" },
                { t: "Watch Party Host", s: "Host a party with 3+ friends", r: "+150 coins" },
                { t: "Reel Star", s: "Get 100 likes on your posts", r: "+200 coins" },
              ].map((x) => (
                <div key={x.t} className="glass-card flex items-center gap-3 rounded-3xl px-4 py-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl text-white" style={{ backgroundImage: "var(--gradient-primary)" }}>
                    <Gift className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold">{x.t}</span>
                    <span className="block truncate text-[12.5px] text-muted-foreground">{x.s}</span>
                  </span>
                  <span className="text-[13px] font-bold" style={{ color: "var(--gold-bright)" }}>{x.r}</span>
                </div>
              ))}
            </div>
          )}
        </Sheet>
      )}

      {notifyOpen && (
        <Sheet onClose={() => setNotifyOpen(false)} title="Notifications">
          <div className="space-y-2.5">
            {BOT_PROFILES.slice(0, 3).map((p, i) => (
              <div key={p.handle} className="glass-card flex items-center gap-3 rounded-3xl px-4 py-3">
                <Avatar profile={p} size={40} />
                <p className="min-w-0 flex-1 text-[13.5px] leading-snug">
                  <b>{p.name}</b>{" "}
                  {i === 0 ? "liked your post" : i === 1 ? "started following you" : "posted a new photo"}
                  <span className="block text-[12px] text-muted-foreground">{(i + 1) * 2}h ago</span>
                </p>
                <Heart className="h-4.5 w-4.5 shrink-0 text-[#ff3b5c]" />
              </div>
            ))}
          </div>
        </Sheet>
      )}

      {guardOpen && !isMine && (
        <Sheet onClose={() => setGuardOpen(false)} title={`@${profile.handle}`}>
          <div className="space-y-2 pb-2">
            <p className="pb-1 text-[12.5px] text-muted-foreground">Report this account</p>
            <div className="flex flex-wrap gap-2">
              {["Spam", "Harassment", "Fake account", "Inappropriate content"].map((r) => (
                <button key={r} type="button" className="ember-chip press" onClick={() => reportUser(r)}>
                  <Flag className="h-3.5 w-3.5" /> {r}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={blockUser}
              className="press mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-[#e5484d]/40 bg-[#e5484d]/10 py-3 text-[14.5px] font-semibold text-[#ff6b70]"
            >
              <Ban className="h-4.5 w-4.5" /> Block @{profile.handle}
            </button>
            <p className="text-center text-[11.5px] text-muted-foreground">
              Blocking hides their posts everywhere and unfollows them.
            </p>
          </div>
        </Sheet>
      )}

      {dpOpen && isMine && (
        <AvatarPicker
          currentUrl={myDp || null}
          onClose={() => setDpOpen(false)}
          onSave={saveDp}
          onDelete={myDp ? removeDp : undefined}
        />
      )}

      {editOpen && isMine && (
        <Sheet onClose={() => setEditOpen(false)} title="Edit Profile">
          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Cover</label>
              <div className="flex flex-wrap gap-2">
                {COVERS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="press h-11 w-16 overflow-hidden rounded-xl border-2"
                    style={{
                      background: c.css,
                      borderColor: profExtras.coverId === c.id ? "var(--gold)" : "rgba(255,255,255,0.14)",
                    }}
                    title={c.label}
                    onClick={() => setProfExtras((prev) => ({ ...prev, coverId: c.id }))}
                  >
                    {c.id === "none" && <span className="text-[10px] font-semibold text-muted-foreground">None</span>}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-[11.5px] text-muted-foreground">{COVERS.find((c) => c.id === profExtras.coverId)?.label} cover</p>
            </div>
            <div>
              <label className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Name</label>
              <input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-3 text-[14.5px] outline-none"
                placeholder="Your name"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Bio</label>
              <textarea
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                rows={3}
                className="w-full resize-none rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-3 text-[14.5px] outline-none"
                placeholder="Tell your world about you…"
              />
              <div className="mt-2 flex flex-wrap gap-2">
                {[
                  "Dream • Create • Explore ✨",
                  "Living my best life 🌸",
                  "Coffee → Code → Repeat ☕",
                  "Chasing sunrises 🌅",
                ].map((t) => (
                  <button key={t} type="button" className="ember-chip press" data-active={editBio === t} onClick={() => setEditBio(t)}>
                    {t}
                  </button>
                ))}
                <button
                  type="button"
                  className="ember-chip press"
                  onClick={() => {
                    const a = ["Dreamer", "Biker soul", "Night owl", "Creator", "Wanderer", "Music lover"];
                    const b = ["chasing sunrises 🌅", "collecting moments 📸", "building my world 🌐", "riding free roads 🏍️", "making art daily 🎨", "living loud 🎧"];
                    const c = ["Good vibes only ✨", "Stay curious 🔭", "Less perfection, more authenticity", "DM for collabs 💌", "EST. forever young", "Powered by chai ☕"];
                    const pick = (arr: string[]) => arr[Math.floor(Math.random() * arr.length)];
                    setEditBio(`${pick(a)} | ${pick(b)}\n${pick(c)}`);
                  }}
                >
                  🎲 Surprise me
                </button>
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">Link in bio</label>
              <input
                value={editLink}
                onChange={(e) => setEditLink(e.target.value)}
                className="w-full rounded-2xl border border-white/12 bg-white/[0.05] px-4 py-3 text-[14.5px] outline-none"
                placeholder="yourlink.com"
              />
            </div>
            <button type="button" onClick={saveEdit} className="gold-btn press w-full rounded-full py-3 text-[14.5px]">
              Save Profile
            </button>
          </div>
        </Sheet>
      )}

      {codeOpen && isMine && (
        <Sheet onClose={() => setCodeOpen(false)} title="Profile Code">
          <div className="flex flex-col items-center gap-3 pb-2">
            <ProfileCodeCanvas handle={profile.handle} />
            <p className="text-[13px] font-semibold text-muted-foreground">Profile Code</p>
            <p className="font-heading text-[17px] font-bold">@{profile.handle}</p>
            <div className="mt-1 flex gap-2.5">
              <button type="button" onClick={copyProfileLink} className="press rounded-full border border-white/15 bg-white/[0.07] px-5 py-2.5 text-[13.5px] font-semibold">
                Copy Link
              </button>
              <button
                type="button"
                className="gold-btn press rounded-full px-5 py-2.5 text-[13.5px]"
                onClick={() => {
                  const link = `https://nealth.app/@${profile.handle}`;
                  if (navigator.share) void navigator.share({ title: "My NEALTH profile", url: link }).catch(() => {});
                  else copyProfileLink();
                }}
              >
                Share
              </button>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** Deterministic pseudo-QR pattern drawn from the handle string. */
function ProfileCodeCanvas({ handle }: { handle: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const N = 25;
    const size = 220;
    const cell = size / N;
    let h = 2166136261;
    for (let i = 0; i < handle.length; i++) {
      h ^= handle.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    let seed = h >>> 0;
    const rnd = () => {
      seed ^= seed << 13; seed >>>= 0;
      seed ^= seed >> 17;
      seed ^= seed << 5; seed >>>= 0;
      return seed / 4294967296;
    };
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = "#111118";
    const finder = (fx: number, fy: number) => {
      ctx.fillRect(fx * cell, fy * cell, 7 * cell, 7 * cell);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect((fx + 1) * cell, (fy + 1) * cell, 5 * cell, 5 * cell);
      ctx.fillStyle = "#111118";
      ctx.fillRect((fx + 2) * cell, (fy + 2) * cell, 3 * cell, 3 * cell);
    };
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const inFinder = (x < 8 && y < 8) || (x >= N - 8 && y < 8) || (x < 8 && y >= N - 8);
        if (inFinder) continue;
        if (rnd() > 0.52) ctx.fillRect(x * cell, y * cell, cell, cell);
      }
    }
    finder(0, 0);
    finder(N - 7, 0);
    finder(0, N - 7);
  }, [handle]);
  return <canvas ref={ref} width={220} height={220} className="rounded-3xl border border-white/15" aria-label="Profile Code" />;
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <span className="flex min-w-[76px] flex-col items-center gap-0.5">
      <span className="font-heading text-[19px] font-bold leading-none">{value}</span>
      <span className="text-[12px] text-muted-foreground">{label}</span>
    </span>
  );
}

export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px]" onClick={onClose}>
      <div
        className="animate-slide-up premium-sheet max-h-[82vh] w-full max-w-md overflow-y-auto rounded-t-[2rem] px-5 pb-8 pt-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/20" />
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-heading text-lg font-semibold">{title}</h3>
          <button type="button" aria-label="Close" onClick={onClose} className="icon-btn press h-9 w-9">
            <X className="h-4.5 w-4.5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function PeopleList({
  people,
  following,
  onToggle,
  onOpen,
}: {
  people: SocialProfile[];
  following: string[];
  onToggle: (handle: string) => void;
  onOpen: (handle: string) => void;
}) {
  if (people.length === 0)
    return <p className="py-4 text-center text-[13.5px] text-muted-foreground">Nobody here yet.</p>;
  return (
    <div className="space-y-2.5">
      {people.map((p) => {
        const isF = following.includes(p.handle);
        return (
          <div key={p.handle} className="glass-card flex items-center gap-3 rounded-3xl px-4 py-3">
            <button type="button" className="press rounded-full" onClick={() => onOpen(p.handle)}>
              <Avatar profile={p} size={44} />
            </button>
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(p.handle)}>
              <span className="flex items-center gap-1.5">
                <span className="truncate text-[14.5px] font-semibold">{p.name}</span>
                <VerifiedTick profile={p} size={15} />
              </span>
              <span className="block truncate text-[12.5px] text-muted-foreground">
                @{p.handle} · {formatCount(p.followers)} followers
              </span>
            </button>
            <button
              type="button"
              onClick={() => onToggle(p.handle)}
              className="press shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold text-white"
              style={
                isF
                  ? { background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.16)" }
                  : { backgroundImage: "var(--gradient-primary)" }
              }
            >
              {isF ? "Following" : "Follow"}
            </button>
          </div>
        );
      })}
    </div>
  );
}

// Re-export for screens that need raw profile lookup with the current user.
export { profileByHandle };
