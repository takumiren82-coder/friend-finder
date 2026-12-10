import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ArrowLeft, LogOut, Bookmark, BookOpen, Flame, FileText } from "lucide-react";
import { PublicNav } from "@/components/PublicNav";
import { AvatarViewer } from "@/components/AvatarViewer";
import { useAuth, displayName, avatarUrl } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { computeStats, getBookmarks } from "@/lib/progress";
import { books } from "@/data/books";

export const Route = createFileRoute("/profile")({
  head: () => ({
    meta: [
      { title: "Profile — NEALTH" },
      { name: "description", content: "Your NEALTH reading profile, stats and bookmarks." },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [dpView, setDpView] = useState(false);
  const uid = user?.id ?? "guest";
  const stats = computeStats(uid);
  const bookmarks = getBookmarks(uid);
  const bookmarked = books.filter((b) => bookmarks.includes(b.id));

  const logout = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/auth" });
  };

  return (
    <div className="hub-screen-bg screen-in min-h-screen pb-28 font-body text-neutral-100">
      <header className="mx-auto flex w-full max-w-2xl items-center gap-3 px-5 pt-5">
        <Link
          to="/"
          aria-label="Back"
          className="icon-btn press"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <h1 className="font-heading text-[19px] font-bold tracking-tight">Profile</h1>
      </header>

      {/* Hero — centered avatar with gradient ring, name, account action */}
      <section className="mx-auto mt-5 w-full max-w-2xl px-5">
        <div className="glass-card flex flex-col items-center rounded-[28px] px-6 py-7 text-center">
          <button
            type="button"
            aria-label="View profile photo"
            onClick={() => avatarUrl(user) && setDpView(true)}
            className="press"
          >
            <span className="ember-ring block">
              {avatarUrl(user) ? (
                <img
                  src={avatarUrl(user)}
                  alt=""
                  className="h-24 w-24 rounded-full border-[3px] border-background object-cover"
                />
              ) : (
                <span className="flex h-24 w-24 items-center justify-center rounded-full border-[3px] border-background bg-secondary font-heading text-3xl font-semibold text-primary">
                  {displayName(user).charAt(0).toUpperCase()}
                </span>
              )}
            </span>
          </button>
          <p className="mt-4 truncate font-heading text-[20px] font-bold leading-tight">
            {displayName(user)}
          </p>
          <p className="mt-1 truncate text-[13px] text-muted-foreground">
            {user?.email ?? "Guest reader"}
          </p>
          {user ? (
            <button
              onClick={logout}
              className="press mt-5 flex items-center gap-2 rounded-full border border-primary/40 px-5 py-2.5 text-[13px] font-semibold text-primary"
            >
              <LogOut className="h-4 w-4" /> Log out
            </button>
          ) : (
            <Link
              to="/auth"
              className="press mt-5 rounded-full px-6 py-2.5 text-[13px] font-semibold text-primary-foreground"
              style={{ background: "var(--gradient-primary)" }}
            >
              Sign in
            </Link>
          )}
        </div>
      </section>

      {/* Stats — one glass card, three divided columns */}
      <section className="mx-auto mt-4 w-full max-w-2xl px-5">
        <div className="glass-card flex rounded-[24px] py-2">
          <Stat Icon={BookOpen} label="Books" value={stats.booksRead} />
          <span className="my-3 w-px bg-white/[0.07]" />
          <Stat Icon={FileText} label="Pages" value={stats.pagesRead} />
          <span className="my-3 w-px bg-white/[0.07]" />
          <Stat Icon={Flame} label="Days" value={stats.streak} />
        </div>
      </section>

      {/* My List */}
      <section className="mx-auto mt-7 w-full max-w-2xl px-5">
        <div className="mb-3 flex items-center gap-2">
          <Bookmark className="h-4 w-4 text-primary" />
          <h2 className="font-heading text-[16px] font-semibold">My List</h2>
        </div>
        {bookmarked.length === 0 ? (
          <p className="glass-card rounded-[24px] px-5 py-7 text-center text-[13px] text-muted-foreground">
            You haven't bookmarked any books yet.
          </p>
        ) : (
          <div className="grid grid-cols-3 gap-3">
            {bookmarked.map((b) => (
              <Link
                key={b.id}
                to="/reader/$id"
                params={{ id: b.id }}
                className="press overflow-hidden rounded-[20px] border border-white/[0.06] bg-white/[0.03]"
              >
                <img src={b.cover_url} alt={b.title} loading="lazy" className="aspect-[2/3] w-full object-cover" />
                <p className="line-clamp-2 px-2.5 py-2 text-[11px] font-medium leading-snug">{b.title}</p>
              </Link>
            ))}
          </div>
        )}
      </section>

      <PublicNav active="profile" />
      {dpView && avatarUrl(user) && (
        <AvatarViewer url={avatarUrl(user)!} name={displayName(user)} onClose={() => setDpView(false)} />
      )}
    </div>
  );
}

function Stat({ Icon, label, value }: { Icon: typeof BookOpen; label: string; value: number }) {
  return (
    <div className="flex-1 px-2 py-3 text-center">
      <Icon className="mx-auto h-5 w-5 text-primary" strokeWidth={1.9} />
      <p className="mt-1.5 font-heading text-[20px] font-bold leading-none text-neutral-50">{value}</p>
      <p className="mt-1.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">{label}</p>
    </div>
  );
}
