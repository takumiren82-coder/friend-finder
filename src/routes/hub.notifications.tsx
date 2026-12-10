import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import {
  ArrowLeft,
  Bell,
  CheckCheck,
  Clapperboard,
  Heart,
  Info,
  MessageCircle,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { BottomNav } from "@/components/BottomNav";
import { Avatar } from "@/components/ProfileView";
import { getMyName } from "@/lib/identity";
import { myProfile, profileByHandle, timeAgo } from "@/lib/social";
import {
  ensureNotifications,
  useLocalState,
  type AppNotification,
} from "@/lib/extras-store";
import { showToast } from "@/lib/toast";

// Route is registered in the generated route tree on the next build; the
// cast keeps tsc green while parallel Pass 3 work is still in flight.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const Route = createFileRoute("/hub/notifications")({
  component: NotificationsPage,
});

type Filter = "all" | "like" | "follow" | "comment" | "party";

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "like", label: "Likes" },
  { id: "follow", label: "Follows" },
  { id: "comment", label: "Comments" },
  { id: "party", label: "Parties" },
];

function kindIcon(kind: AppNotification["kind"]) {
  switch (kind) {
    case "like":
      return <Heart className="h-4.5 w-4.5 fill-[#ff3b5c] text-[#ff3b5c]" />;
    case "follow":
      return <UserPlus className="h-4.5 w-4.5 text-[#5ea8ff]" />;
    case "comment":
      return <MessageCircle className="h-4.5 w-4.5 text-[#2ecc71]" />;
    case "party":
      return <Clapperboard className="h-4.5 w-4.5" style={{ color: "var(--gold-bright)" }} />;
    case "story":
      return <Sparkles className="h-4.5 w-4.5 text-[#c44dff]" />;
    default:
      return <Info className="h-4.5 w-4.5 text-muted-foreground" />;
  }
}

function NotificationsPage() {
  const navigate = useNavigate();
  const me = myProfile(getMyName());
  const [notifs, setNotifs] = useLocalState<AppNotification[]>("nealth_notifs_v1", () =>
    ensureNotifications(),
  );
  const [filter, setFilter] = useState<Filter>("all");

  const unread = notifs.filter((n) => !n.read).length;
  const visible = useMemo(
    () => (filter === "all" ? notifs : notifs.filter((n) => n.kind === filter)),
    [notifs, filter],
  );

  const markAllRead = () => {
    setNotifs((prev) => prev.map((n) => ({ ...n, read: true })));
    showToast("All notifications marked as read");
  };

  const openNotif = (n: AppNotification) => {
    setNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
    if (n.handle) {
      navigate({ to: "/hub/user/$handle", params: { handle: n.handle } });
    }
  };

  return (
    <div className="hub-screen-bg page-in min-h-screen pb-32">
      <div className="mx-auto w-full max-w-md px-5 pt-5">
        <header className="flex items-center gap-3">
          <button type="button" aria-label="Back" className="icon-btn press" onClick={() => navigate({ to: "/hub/feed" })}>
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="flex flex-1 items-center gap-2 font-heading text-[19px] font-bold">
            <Bell className="h-5 w-5" /> Notifications
            {unread > 0 && (
              <span className="rounded-full bg-[#e5484d] px-2 py-0.5 text-[11px] font-bold text-white">{unread}</span>
            )}
          </h1>
          {unread > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="press flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.05] px-3.5 py-2 text-[12.5px] font-semibold"
            >
              <CheckCheck className="h-4 w-4" /> Mark all read
            </button>
          )}
        </header>

        <section className="scrollbar-none -mx-5 mt-5 flex gap-2 overflow-x-auto px-5 pb-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              className="ember-chip press"
              data-active={filter === f.id}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </section>

        <section className="mt-5 space-y-2.5">
          {visible.length === 0 && (
            <div className="glass-card rounded-[1.75rem] px-5 py-10 text-center">
              <Bell className="mx-auto mb-2.5 h-7 w-7 text-muted-foreground" />
              <p className="text-[15px] font-semibold">All quiet here</p>
              <p className="mt-1 text-[13px] text-muted-foreground">No notifications in this category yet.</p>
            </div>
          )}
          {visible.map((n) => {
            const author = n.handle ? profileByHandle(n.handle, me) : null;
            return (
              <button
                key={n.id}
                type="button"
                onClick={() => openNotif(n)}
                className="press glass-card flex w-full items-center gap-3 rounded-3xl px-4 py-3.5 text-left"
                style={!n.read ? { borderColor: "color-mix(in oklab, var(--gold) 38%, transparent)" } : undefined}
              >
                <span className="relative shrink-0">
                  {author ? (
                    <Avatar profile={author} size={44} />
                  ) : (
                    <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white/[0.07]">
                      <Bell className="h-5 w-5 text-muted-foreground" />
                    </span>
                  )}
                  <span className="absolute -bottom-1 -right-1 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[var(--background)] bg-[#17171d]">
                    {kindIcon(n.kind)}
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-[13.5px] leading-snug ${n.read ? "text-foreground/85" : "font-semibold"}`}>
                    {n.text}
                  </span>
                  <span className="mt-0.5 block text-[12px] text-muted-foreground">{timeAgo(n.createdAt)}</span>
                </span>
                {!n.read && <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: "var(--gold)" }} />}
              </button>
            );
          })}
        </section>
      </div>
      <BottomNav active="home" />
    </div>
  );
}
