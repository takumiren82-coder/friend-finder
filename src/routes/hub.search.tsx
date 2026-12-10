import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { ArrowLeft, Clock, Flame, Search, SearchX, X } from "lucide-react";
import { BottomNav } from "@/components/BottomNav";
import { Avatar, VerifiedTick } from "@/components/ProfileView";
import { getMyName } from "@/lib/identity";
import {
  BOT_PROFILES,
  BOT_STORIES,
  HIGHLIGHTS,
  feedPosts,
  formatCount,
  loadSocial,
  myProfile,
  profileByHandle,
  saveSocial,
} from "@/lib/social";
import { useLocalState } from "@/lib/extras-store";

// Route is registered in the generated route tree on the next build; the
// cast keeps tsc green while parallel Pass 3 work is still in flight.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const Route = createFileRoute("/hub/search")({
  component: SearchPage,
});

const RECENT_KEY = "nealth_recent_searches_v1";
const TRENDING = ["Watch Party", "Free Fire", "Alan Walker", "Sakura", "Bike rides", "Anime art", "Lo-fi", "Golden hour"];

function SearchPage() {
  const navigate = useNavigate();
  const me = myProfile(getMyName());
  const [query, setQuery] = useState("");
  const [social, setSocial] = useState(loadSocial);
  const [recents, setRecents] = useLocalState<string[]>(RECENT_KEY, []);

  const q = query.trim().toLowerCase();

  const people = useMemo(() => {
    const all = [...BOT_PROFILES, me];
    if (!q) return [];
    return all.filter((p) => `${p.name} ${p.handle} ${p.bio}`.toLowerCase().includes(q));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const posts = useMemo(() => {
    if (!q) return [];
    return feedPosts(social).filter((p) => p.caption.toLowerCase().includes(q));
  }, [q, social]);

  const storyMatches = useMemo(() => {
    if (!q) return [];
    return BOT_STORIES.filter((s) => {
      const author = profileByHandle(s.handle, me);
      return author ? `${author.name} ${author.handle}`.toLowerCase().includes(q) : false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const highlightMatches = useMemo(() => {
    if (!q) return [];
    return HIGHLIGHTS.filter((h) => h.label.toLowerCase().includes(q));
  }, [q]);

  const hasResults = people.length > 0 || posts.length > 0 || storyMatches.length > 0 || highlightMatches.length > 0;

  const toggleFollow = (handle: string) => {
    setSocial((prev) => {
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

  const commitSearch = (term: string) => {
    const t = term.trim();
    if (!t) return;
    setRecents((prev) => [t, ...prev.filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 8));
  };

  const pickTerm = (term: string) => {
    setQuery(term);
    commitSearch(term);
  };

  return (
    <div className="hub-screen-bg page-in min-h-screen pb-32">
      <div className="mx-auto w-full max-w-md px-5 pt-5">
        <header className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="icon-btn press" onClick={() => navigate({ to: "/hub/feed" })}>
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-white/12 bg-white/[0.05] px-4 py-2.5">
            <Search className="h-4.5 w-4.5 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") commitSearch(query); }}
              placeholder="Search people, posts, stories…"
              autoFocus
              className="min-w-0 flex-1 bg-transparent text-[14.5px] outline-none placeholder:text-muted-foreground"
            />
            {query && (
              <button type="button" aria-label="Clear search" className="press shrink-0" onClick={() => setQuery("")}>
                <X className="h-4 w-4 text-muted-foreground" />
              </button>
            )}
          </div>
        </header>

        {!q && (
          <>
            {recents.length > 0 && (
              <section className="mt-6">
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 text-[13.5px] font-bold">
                    <Clock className="h-4 w-4 text-muted-foreground" /> Recent searches
                  </h2>
                  <button type="button" className="press text-[12.5px] font-semibold" style={{ color: "var(--gold-bright)" }} onClick={() => setRecents([])}>
                    Clear
                  </button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {recents.map((r) => (
                    <button key={r} type="button" className="ember-chip press" data-active="false" onClick={() => pickTerm(r)}>
                      {r}
                    </button>
                  ))}
                </div>
              </section>
            )}
            <section className="mt-6">
              <h2 className="mb-2.5 flex items-center gap-1.5 text-[13.5px] font-bold">
                <Flame className="h-4 w-4" style={{ color: "var(--gold-bright)" }} /> Trending searches
              </h2>
              <div className="flex flex-wrap gap-2">
                {TRENDING.map((t) => (
                  <button key={t} type="button" className="ember-chip press" data-active="false" onClick={() => pickTerm(t)}>
                    {t}
                  </button>
                ))}
              </div>
            </section>
            <section className="mt-8">
              <h2 className="mb-3 text-[13.5px] font-bold">Discover people</h2>
              <div className="space-y-2.5">
                {BOT_PROFILES.slice(0, 4).map((p) => (
                  <PersonRow
                    key={p.handle}
                    profile={p}
                    following={social.following.includes(p.handle)}
                    onToggle={() => toggleFollow(p.handle)}
                    onOpen={() => { commitSearch(p.name); navigate({ to: "/hub/user/$handle", params: { handle: p.handle } }); }}
                  />
                ))}
              </div>
            </section>
          </>
        )}

        {q && !hasResults && (
          <div className="glass-card mt-10 rounded-[1.75rem] px-5 py-10 text-center">
            <SearchX className="mx-auto mb-2.5 h-7 w-7 text-muted-foreground" />
            <p className="text-[15px] font-semibold">No results for “{query.trim()}”</p>
            <p className="mt-1 text-[13px] text-muted-foreground">Try a name, @handle or a word from a caption.</p>
          </div>
        )}

        {q && people.length > 0 && (
          <section className="mt-6">
            <h2 className="mb-3 text-[13.5px] font-bold">People</h2>
            <div className="space-y-2.5">
              {people.map((p) => (
                <PersonRow
                  key={p.handle}
                  profile={p}
                  following={social.following.includes(p.handle)}
                  isMe={p.handle === me.handle}
                  onToggle={() => toggleFollow(p.handle)}
                  onOpen={() => { commitSearch(p.name); navigate({ to: "/hub/user/$handle", params: { handle: p.handle } }); }}
                />
              ))}
            </div>
          </section>
        )}

        {q && (storyMatches.length > 0 || highlightMatches.length > 0) && (
          <section className="mt-7">
            <h2 className="mb-3 text-[13.5px] font-bold">Stories & Highlights</h2>
            <div className="scrollbar-none -mx-5 flex gap-4 overflow-x-auto px-5 pb-1">
              {storyMatches.map((s) => {
                const author = profileByHandle(s.handle, me);
                if (!author) return null;
                return (
                  <span key={s.id} className="flex w-[68px] shrink-0 flex-col items-center gap-1.5">
                    <span className="ember-ring">
                      <Avatar profile={author} size={60} />
                    </span>
                    <span className="max-w-[68px] truncate text-[11.5px]">{author.name.split(" ")[0]}</span>
                  </span>
                );
              })}
              {highlightMatches.map((h) => (
                <span key={h.id} className="flex w-[68px] shrink-0 flex-col items-center gap-1.5">
                  <span className="h-16 w-16 overflow-hidden rounded-full" style={{ boxShadow: "0 0 0 2px var(--background), 0 0 0 3.5px rgba(255,255,255,0.28)" }}>
                    <img src={h.cover} alt="" className="h-full w-full object-cover" loading="lazy" />
                  </span>
                  <span className="max-w-[68px] truncate text-[11.5px]">{h.label} {h.emoji ?? ""}</span>
                </span>
              ))}
            </div>
          </section>
        )}

        {q && posts.length > 0 && (
          <section className="mt-7">
            <h2 className="mb-3 text-[13.5px] font-bold">Posts</h2>
            <div className="space-y-2.5">
              {posts.map((post) => {
                const author = profileByHandle(post.handle, me);
                if (!author) return null;
                return (
                  <button
                    key={post.id}
                    type="button"
                    className="press glass-card flex w-full items-center gap-3 rounded-3xl p-3 text-left"
                    onClick={() => navigate({ to: "/hub/user/$handle", params: { handle: author.handle } })}
                  >
                    <img src={post.image} alt="" className="img-in h-14 w-14 shrink-0 rounded-2xl object-cover" loading="lazy" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-semibold">{author.name}</span>
                        <VerifiedTick profile={author} size={13} />
                      </span>
                      <span className="block truncate text-[13px] text-muted-foreground">{post.caption}</span>
                      <span className="block text-[11.5px] text-muted-foreground">❤️ {formatCount(post.likes)} · 💬 {formatCount(post.comments)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>
        )}
      </div>
      <BottomNav active="home" />
    </div>
  );
}

function PersonRow({
  profile,
  following,
  isMe = false,
  onToggle,
  onOpen,
}: {
  profile: (typeof BOT_PROFILES)[number];
  following: boolean;
  isMe?: boolean;
  onToggle: () => void;
  onOpen: () => void;
}) {
  return (
    <div className="glass-card flex items-center gap-3 rounded-3xl px-4 py-3">
      <button type="button" className="press rounded-full" onClick={onOpen}>
        <Avatar profile={profile} size={44} />
      </button>
      <button type="button" className="min-w-0 flex-1 text-left" onClick={onOpen}>
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[14.5px] font-semibold">{profile.name}</span>
          <VerifiedTick profile={profile} size={15} />
        </span>
        <span className="block truncate text-[12.5px] text-muted-foreground">
          @{profile.handle} · {formatCount(profile.followers)} followers
        </span>
      </button>
      {!isMe && (
        <button
          type="button"
          onClick={onToggle}
          className="press shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold text-white"
          style={
            following
              ? { background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.16)" }
              : { backgroundImage: "var(--gradient-primary)" }
          }
        >
          {following ? "Following" : "Follow"}
        </button>
      )}
    </div>
  );
}
