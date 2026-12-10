import { Link, useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import {
  House,
  MessageCircle,
  MonitorPlay,
  CircleUserRound,
  Plus,
  Camera,
  ImagePlus,
  CircleDashed,
  Clapperboard,
  X,
} from "lucide-react";
import { useUnreadCount } from "@/hooks/useUnreadCount";

// Bottom nav — "Premium Themes" rebuild (2026-12-08).
// Photo layout: Home · (Explore removed by the user) · big gradient + ·
// Chat · Profile, with Watch Party kept as the fifth pillar of this app.
//   tap +        → create sheet (post photo/video, add story, open reels)
//   drag + UP    → straight into Reels
// Legacy `active` values from older screens are mapped onto the new tabs
// (status → Home, gallery → Profile) so untouched screens keep a sane
// highlighted tab. Every move is logged in DESIGN-NOTES.md.
type TabKey = "home" | "watch" | "create" | "chat" | "profile";

const LEGACY_MAP: Record<string, TabKey> = {
  home: "home",
  feed: "home",
  status: "home",
  watch: "watch",
  create: "create",
  reels: "create",
  chats: "chat",
  chat: "chat",
  gallery: "profile",
  profile: "profile",
};

export function BottomNav({ active }: { active: string }) {
  const unread = useUnreadCount();
  const navigate = useNavigate();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [dragY, setDragY] = useState(0);
  const startY = useRef<number | null>(null);
  const dragged = useRef(false);

  const activeTab = LEGACY_MAP[active] ?? "home";

  const onPlusDown = (e: React.PointerEvent) => {
    startY.current = e.clientY;
    dragged.current = false;
    setDragY(0);
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const onPlusMove = (e: React.PointerEvent) => {
    if (startY.current == null) return;
    const dy = e.clientY - startY.current;
    if (dy < -14) dragged.current = true;
    setDragY(Math.max(-64, Math.min(0, dy)));
  };
  const onPlusUp = () => {
    const wasDrag = dragged.current || dragY < -40;
    startY.current = null;
    setDragY(0);
    dragged.current = false;
    if (wasDrag) {
      navigate({ to: "/hub/reels" });
    } else {
      setSheetOpen(true);
    }
  };

  const items: {
    key: TabKey;
    label: string;
    to?: string;
    Icon: typeof House;
    badge?: boolean;
  }[] = [
    { key: "home", label: "Home", to: "/hub/feed", Icon: House },
    { key: "watch", label: "Watch", to: "/hub/watch", Icon: MonitorPlay },
    { key: "create", label: "", Icon: Plus },
    { key: "chat", label: "Chat", to: "/hub", Icon: MessageCircle, badge: true },
    { key: "profile", label: "Profile", to: "/hub/profile", Icon: CircleUserRound },
  ];

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-3">
        <nav
          className="pointer-events-auto flex w-full max-w-md items-end justify-around rounded-[1.9rem] px-2 pb-2 pt-2 backdrop-blur-2xl"
          style={{
            background:
              "linear-gradient(180deg, rgba(255,255,255,0.06), rgba(255,255,255,0.015) 55%), rgba(7,7,9,0.88)",
            border: "1px solid rgba(255,255,255,0.09)",
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.07), 0 22px 44px -18px rgba(0,0,0,0.85)",
          }}
        >
          {items.map(({ key, label, to, Icon, badge }) => {
            if (key === "create") {
              return (
                <div key={key} className="flex flex-1 flex-col items-center">
                  <button
                    type="button"
                    aria-label="Create — tap to post, drag up for Reels"
                    onPointerDown={onPlusDown}
                    onPointerMove={onPlusMove}
                    onPointerUp={onPlusUp}
                    className="press -mt-7 flex h-14 w-14 touch-none items-center justify-center rounded-full text-white"
                    style={{
                      backgroundImage: "var(--gradient-primary)",
                      boxShadow:
                        "0 14px 30px -10px color-mix(in oklab, var(--gold) 75%, transparent), inset 0 1px 0 rgba(255,255,255,0.35)",
                      transform: dragY ? `translateY(${dragY}px)` : undefined,
                      transition: dragY ? "none" : "transform 0.22s cubic-bezier(0.22,1,0.36,1)",
                    }}
                  >
                    <Plus className="h-7 w-7" strokeWidth={2.4} />
                  </button>
                  <span className="mt-1 text-[10px] font-medium text-muted-foreground">
                    {dragY < -24 ? "Reels ↑" : "Post"}
                  </span>
                </div>
              );
            }
            const isActive = activeTab === key;
            return (
              <Link
                key={key}
                to={to!}
                className={`press flex flex-1 flex-col items-center gap-1 rounded-full py-1.5 ${
                  isActive ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <span className="relative">
                  <Icon className="h-[24px] w-[24px]" strokeWidth={isActive ? 2.3 : 1.8} />
                  {badge && unread > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#e5484d] px-1 text-[9px] font-bold leading-none text-white shadow-[0_4px_10px_-4px_rgba(0,0,0,0.8)]">
                      {unread > 99 ? "99+" : unread}
                    </span>
                  )}
                </span>
                <span className={`text-[10.5px] tracking-tight ${isActive ? "font-semibold" : "font-medium"}`}>
                  {label}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      {sheetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 backdrop-blur-[2px]"
          onClick={() => setSheetOpen(false)}
        >
          <div
            className="animate-slide-up premium-sheet w-full max-w-md rounded-t-[2rem] px-5 pb-8 pt-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/20" />
            <div className="mb-1 flex items-center justify-between">
              <h3 className="font-heading text-lg font-semibold">Create</h3>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setSheetOpen(false)}
                className="icon-btn press h-9 w-9"
              >
                <X className="h-4.5 w-4.5" />
              </button>
            </div>
            <p className="mb-4 text-[13px] text-muted-foreground">
              Post a photo or video — or drag the + button up anytime to jump into Reels.
            </p>
            <div className="space-y-2.5">
              <SheetRow
                Icon={Camera}
                title="📷 Camera — Photo Kheench"
                sub="Filters ke saath seedha camera se photo lo"
                onClick={() => navigate({ to: "/hub/create", search: { mode: "post", camera: "1" } })}
              />
              <SheetRow
                Icon={ImagePlus}
                title="New Post"
                sub="Photo or video with a caption"
                onClick={() => navigate({ to: "/hub/create", search: { mode: "post" } })}
              />
              <SheetRow
                Icon={CircleDashed}
                title="Add Story"
                sub="Disappears in 24 hours"
                onClick={() => navigate({ to: "/hub/create", search: { mode: "story" } })}
              />
              <SheetRow
                Icon={Clapperboard}
                title="Open Reels"
                sub="Watch short videos"
                onClick={() => navigate({ to: "/hub/reels" })}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function SheetRow({
  Icon,
  title,
  sub,
  onClick,
}: {
  Icon: typeof ImagePlus;
  title: string;
  sub: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press glass-card flex w-full items-center gap-3.5 rounded-3xl px-4 py-3.5 text-left"
    >
      <span
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white"
        style={{ backgroundImage: "var(--gradient-primary)" }}
      >
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] font-semibold leading-tight">{title}</span>
        <span className="block truncate text-[12.5px] text-muted-foreground">{sub}</span>
      </span>
    </button>
  );
}
