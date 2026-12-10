import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Link2,
  Loader2,
  MonitorPlay,
  Play,
  Search,
  Send,
  Share2,
  Star,
  Upload,
  Users,
} from "lucide-react";
import { supabase, GALLERY_BUCKET } from "@/lib/supabase";
import { BottomNav } from "@/components/BottomNav";
import { searchYouTube, youtubeMeta } from "@/lib/youtube.functions";
import {
  DEFAULT_SETTINGS,
  driveStreamUrl,
  driveThumbUrl,
  genRoomCode,
  markHost,
  parseDriveId,
  parseYouTubeId,
  readRecent,
  saveRecent,
  type RecentRoom,
  type RoomSettings,
  type WatchVideo,
} from "@/lib/watch";
import { getMyId, getMyName, getRoom } from "@/lib/identity";
import { useLocalState } from "@/lib/extras-store";
import { showToast } from "@/lib/toast";
import {
  galleryVideos,
  listGalleryItems,
  pillDate,
  titleOf,
  type GItem,
} from "@/lib/gallery";

export const Route = createFileRoute("/hub/watch")({
  component: WatchTogether,
  head: () => ({
    meta: [
      { title: "Watch Together — EmberChat" },
      {
        name: "description",
        content:
          "Create a private room and watch YouTube videos in perfect sync with friends, with voice and live chat.",
      },
      { property: "og:title", content: "Watch Together — EmberChat" },
      {
        property: "og:description",
        content: "Synced YouTube watch parties with voice and live chat.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

type Step = "hub" | "create" | "created" | "invite" | "select" | "ready";

const card = "rounded-2xl border border-primary/20 bg-[#0d0708]/80";
const btnPrimary =
  "w-full rounded-xl bg-primary py-3.5 text-[15px] font-semibold text-white shadow-[0_0_24px_-6px_var(--primary)] active:scale-[.99] transition";
const btnGhost =
  "w-full rounded-xl border border-primary/40 bg-transparent py-3.5 text-[15px] font-semibold text-primary/90 active:scale-[.99] transition";

function WatchTogether() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>("hub");
  const [settings, setSettings] = useState<RoomSettings>(DEFAULT_SETTINGS);
  const [code, setCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinHint, setJoinHint] = useState("");
  const [video, setVideo] = useState<WatchVideo | null>(null);
  const [recent, setRecent] = useState<RecentRoom[]>([]);
  // Pass 3: room-name search + favourite rooms on the hub step.
  const [roomQuery, setRoomQuery] = useState("");
  const [favRooms, setFavRooms] = useLocalState<string[]>("nealth_fav_rooms", []);
  const [favOnly, setFavOnly] = useState(false);

  useEffect(() => setRecent(readRecent()), []);

  const toggleFavRoom = (code: string) => {
    setFavRooms((p) =>
      p.includes(code) ? p.filter((c) => c !== code) : [...p, code],
    );
  };

  const roomNeedle = roomQuery.trim().toLowerCase();
  const shownRecent = recent.filter((r) => {
    if (favOnly && !favRooms.includes(r.code)) return false;
    if (!roomNeedle) return true;
    return (
      r.name.toLowerCase().includes(roomNeedle) ||
      r.code.toLowerCase().includes(roomNeedle) ||
      (r.video?.title ?? "").toLowerCase().includes(roomNeedle)
    );
  });
  const favRecent = shownRecent.filter((r) => favRooms.includes(r.code));

  const enterRoom = useCallback(
    (roomCode: string, host: boolean, vid?: WatchVideo | null, s?: RoomSettings) => {
      saveRecent({
        code: roomCode,
        name: s?.name ?? settings.name,
        video: vid ?? undefined,
        at: Date.now(),
        host,
        settings: s ?? settings,
      });
      if (host) markHost(roomCode);
      void navigate({ to: "/hub/watch/$code", params: { code: roomCode } });
    },
    [navigate, settings],
  );

  const roomCard = (r: RecentRoom) => {
    const fav = favRooms.includes(r.code);
    return (
      <div
        key={r.code}
        onClick={() => enterRoom(r.code, r.host, r.video, r.settings)}
        className={`${card} flex w-full cursor-pointer items-center gap-3 p-3 text-left`}
      >
        <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-neutral-900">
          {r.video?.thumb ? (
            <img src={r.video.thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : r.video?.kind === "gallery" && r.video.url ? (
            <video
              src={r.video.url}
              muted
              playsInline
              preload="metadata"
              className="h-full w-full object-cover"
            />
          ) : null}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold">{r.name}</p>
          <p className="truncate text-[11.5px] text-neutral-500">
            {r.code} · {r.video?.title ?? "No video yet"}
          </p>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            toggleFavRoom(r.code);
          }}
          aria-label={fav ? "Remove from favourites" : "Add to favourites"}
          className="press flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/5"
        >
          <Star className={`h-4 w-4 ${fav ? "fill-[var(--gold)] text-[var(--gold)]" : "text-neutral-400"}`} />
        </button>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
          <Play className="h-4 w-4 fill-current" />
        </span>
      </div>
    );
  };

  if (step === "create")
    return <CreateRoom settings={settings} setSettings={setSettings} onBack={() => setStep("hub")} onCreate={() => { setCode(genRoomCode(settings.name)); setStep("created"); }} />;

  if (step === "created")
    return (
      <RoomCreated
        code={code}
        settings={settings}
        onBack={() => setStep("create")}
        onNext={() => setStep("invite")}
      />
    );

  if (step === "invite")
    return <InviteFriends code={code} onBack={() => setStep("created")} onNext={() => setStep("select")} />;

  if (step === "select")
    return (
      <SelectVideo
        onBack={() => setStep("invite")}
        onPicked={(v) => {
          setVideo(v);
          setStep("ready");
        }}
      />
    );

  if (step === "ready")
    return (
      <RoomReady
        code={code}
        settings={settings}
        video={video}
        onBack={() => setStep("select")}
        onStart={() => enterRoom(code, true, video, settings)}
      />
    );

  return (
    <div className="min-h-screen bg-[#050304] pb-24 text-neutral-100">
      <header className="px-5 pt-8">
        <h1 className="font-heading text-2xl font-bold">Watch Together</h1>
        <p className="mt-1 text-[13px] text-neutral-400">
          Watch videos, movies and more together with your friends.
        </p>
      </header>

      <div className="mt-8 flex justify-center">
        <div className="relative flex h-40 w-40 items-center justify-center rounded-full border border-primary/40 bg-primary/5 shadow-[0_0_60px_-12px_var(--primary)]">
          <div className="absolute inset-3 rounded-full border border-primary/20" />
          <MonitorPlay className="h-16 w-16 text-primary" strokeWidth={1.4} />
        </div>
      </div>

      <div className="mt-9 space-y-3 px-5">
        <button className={btnPrimary} onClick={() => setStep("create")}>
          Create Room
        </button>
        <button className={btnGhost} onClick={() => setJoinOpen((v) => !v)}>
          Join with Room Code
        </button>
        {joinOpen && (
          <div>
            <div className={`${card} flex items-center gap-2 p-2`}>
              <input
                autoFocus
                value={joinCode}
                onChange={(e) => {
                  setJoinCode(e.target.value.toUpperCase());
                  setJoinHint("");
                }}
                placeholder="ROOM-1234"
                className="flex-1 bg-transparent px-3 py-2.5 text-[15px] tracking-widest outline-none placeholder:text-neutral-600"
              />
              <button
                onClick={() => {
                  const code = joinCode.trim();
                  if (code.length < 4) {
                    setJoinHint("Room code kam se kam 4 characters ka hota hai — poora code likho, phir Join dabao.");
                    showToast("Room code chhota hai — kam se kam 4 characters chahiye");
                    return;
                  }
                  setJoinHint("");
                  enterRoom(code, false, null, { ...settings, name: code });
                }}
                className={`rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white ${
                  joinCode.trim().length < 4 ? "opacity-60" : ""
                }`}
              >
                Join
              </button>
            </div>
            {joinHint && <p className="mt-2 px-1 text-[12px] leading-snug text-primary">{joinHint}</p>}
          </div>
        )}
      </div>

      {recent.length > 0 && (
        <section className="mt-8 px-5">
          {/* Room search + favourites filter */}
          <div className={`${card} flex items-center gap-2 px-3.5 py-2.5`}>
            <Search className="h-4 w-4 shrink-0 text-neutral-500" />
            <input
              value={roomQuery}
              onChange={(e) => setRoomQuery(e.target.value)}
              placeholder="Search rooms by name…"
              className="min-w-0 flex-1 bg-transparent text-[14px] outline-none placeholder:text-neutral-600"
            />
            {favRooms.length > 0 && (
              <button
                onClick={() => setFavOnly((v) => !v)}
                className={`press flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  favOnly ? "bg-[var(--gold)] text-black" : "bg-white/5 text-neutral-300"
                }`}
              >
                <Star className={`h-3 w-3 ${favOnly ? "fill-black" : ""}`} /> Favourites
              </button>
            )}
          </div>

          {favRecent.length > 0 && !favOnly && (
            <>
              <h2 className="mb-3 mt-6 text-[13px] font-semibold text-neutral-400">
                ⭐ Favourite Rooms
              </h2>
              <div className="space-y-2.5">{favRecent.map(roomCard)}</div>
            </>
          )}

          <h2 className="mb-3 mt-6 text-[13px] font-semibold text-neutral-400">Your Recent Rooms</h2>
          {shownRecent.length === 0 ? (
            <p className="py-4 text-center text-[13px] text-neutral-500">
              No rooms match “{roomQuery}”.
            </p>
          ) : (
            <div className="space-y-2.5">{shownRecent.map(roomCard)}</div>
          )}
        </section>
      )}

      <BottomNav active="watch" />
    </div>
  );
}

function StepHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-white/5 bg-[#050304]/95 px-4 py-3.5 backdrop-blur">
      <button onClick={onBack} className="text-neutral-300">
        <ArrowLeft className="h-5 w-5" />
      </button>
      <h1 className="font-heading text-[17px] font-semibold">{title}</h1>
    </header>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 rounded-full transition ${on ? "bg-primary" : "bg-neutral-700"}`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${on ? "left-[22px]" : "left-0.5"}`}
      />
    </button>
  );
}

function CreateRoom({
  settings,
  setSettings,
  onBack,
  onCreate,
}: {
  settings: RoomSettings;
  setSettings: (s: RoomSettings) => void;
  onBack: () => void;
  onCreate: () => void;
}) {
  const set = <K extends keyof RoomSettings>(k: K, v: RoomSettings[K]) =>
    setSettings({ ...settings, [k]: v });

  // One-tap templates prefill the room name + sensible defaults.
  const TEMPLATES: { label: string; patch: Partial<RoomSettings> }[] = [
    { label: "Movie Night 🎬", patch: { name: "Movie Night 🍿", privacy: "private", maxMembers: 12, voiceChat: true, textChat: true, hostOnlyPlay: true } },
    { label: "Music Jam 🎵", patch: { name: "Music Jam 🎵", privacy: "public", maxMembers: 20, voiceChat: true, textChat: true, hostOnlyPlay: false } },
    { label: "Sports Live ⚽", patch: { name: "Sports Live ⚽", privacy: "public", maxMembers: 20, voiceChat: true, textChat: true, hostOnlyPlay: true } },
    { label: "Anime Club 🌸", patch: { name: "Anime Club 🌸", privacy: "private", maxMembers: 8, voiceChat: true, textChat: true, hostOnlyPlay: false } },
    { label: "Study Together 📚", patch: { name: "Study Together 📚", privacy: "private", maxMembers: 6, voiceChat: false, textChat: true, hostOnlyPlay: true } },
  ];
  return (
    <div className="min-h-screen bg-[#050304] pb-28 text-neutral-100">
      <StepHeader title="Create Room" onBack={onBack} />
      <div className="space-y-6 px-5 pt-5">
        <div>
          <p className="mb-2 text-[13px] font-semibold text-neutral-300">Quick Templates</p>
          <div className="flex flex-wrap gap-2">
            {TEMPLATES.map((t) => (
              <button
                key={t.label}
                onClick={() => {
                  setSettings({ ...settings, ...t.patch });
                  showToast(`Template applied · ${t.label}`);
                }}
                className="press rounded-full border border-primary/30 bg-primary/10 px-3.5 py-2 text-[12.5px] font-semibold text-neutral-100"
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-semibold text-neutral-300">Room Name</p>
          <input
            value={settings.name}
            onChange={(e) => set("name", e.target.value)}
            className={`${card} w-full px-4 py-3 text-[15px] outline-none focus:border-primary/50`}
          />
        </div>

        <div>
          <p className="mb-2 text-[13px] font-semibold text-neutral-300">Room Type</p>
          <div className="space-y-2.5">
            {(["public", "private"] as const).map((p) => (
              <button
                key={p}
                onClick={() => set("privacy", p)}
                className={`flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                  settings.privacy === p
                    ? "border-primary bg-primary/10"
                    : "border-white/8 bg-[#0d0708]/80"
                }`}
              >
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                    settings.privacy === p ? "border-primary bg-primary" : "border-neutral-600"
                  }`}
                >
                  {settings.privacy === p && <Check className="h-3.5 w-3.5 text-white" />}
                </span>
                <span>
                  <span className="block text-[14.5px] font-semibold capitalize">{p}</span>
                  <span className="block text-[11.5px] text-neutral-500">
                    {p === "public" ? "Anyone can join" : "Only invited users"}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-semibold text-neutral-300">Max Members</p>
          <div className={`${card} flex items-center justify-between px-4 py-3`}>
            <select
              value={settings.maxMembers}
              onChange={(e) => set("maxMembers", Number(e.target.value))}
              className="w-full appearance-none bg-transparent text-[15px] outline-none"
            >
              {[2, 4, 6, 8, 12, 20].map((n) => (
                <option key={n} value={n} className="bg-[#0d0708]">
                  {n} Members
                </option>
              ))}
            </select>
            <ChevronDown className="h-4 w-4 shrink-0 text-neutral-500" />
          </div>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-semibold text-neutral-300">Room Settings</p>
          <div className={`${card} divide-y divide-white/5`}>
            {([
              ["voiceChat", "Voice Chat"],
              ["textChat", "Text Chat"],
              ["hostOnlyPlay", "Only Host Can Play"],
            ] as const).map(([key, label]) => (
              <div key={key} className="flex items-center justify-between px-4 py-3.5">
                <span className="text-[14.5px]">{label}</span>
                <Toggle on={settings[key]} onChange={(v) => set(key, v)} />
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 border-t border-white/5 bg-[#050304]/95 p-4 backdrop-blur">
        <button className={btnPrimary} onClick={onCreate}>
          Create Room
        </button>
      </div>
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={() => {
        void navigator.clipboard?.writeText(value);
        setDone(true);
        showToast(
          label.toLowerCase().includes("link")
            ? "Invite link copied 🔗"
            : `${label} copied 📋`,
        );
        setTimeout(() => setDone(false), 1600);
      }}
      className={`${card} flex w-full items-center justify-between px-4 py-3.5 text-left`}
    >
      <span className="min-w-0">
        <span className="block text-[11.5px] text-neutral-500">{label}</span>
        <span className="block truncate text-[14.5px] font-semibold tracking-wide">{value}</span>
      </span>
      {done ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4 text-neutral-400" />}
    </button>
  );
}

function RoomCreated({
  code,
  settings,
  onBack,
  onNext,
}: {
  code: string;
  settings: RoomSettings;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <div className="min-h-screen bg-[#050304] pb-28 text-neutral-100">
      <StepHeader title="Room Created" onBack={onBack} />
      <div className="flex flex-col items-center px-5 pt-8">
        <div className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-primary shadow-[0_0_50px_-10px_var(--primary)]">
          <Check className="h-12 w-12 text-primary" strokeWidth={2.4} />
        </div>
        <p className="mt-5 text-[17px] font-semibold">You are the host!</p>
      </div>
      <div className="mt-7 space-y-3 px-5">
        <CopyRow label="Room Code" value={code} />
        <div className={`${card} divide-y divide-white/5`}>
          {[
            ["Room Name", settings.name],
            ["Room Type", settings.privacy === "private" ? "Private" : "Public"],
            ["Max Members", `${settings.maxMembers} Members`],
            ["Voice Chat", settings.voiceChat ? "Enabled" : "Off"],
            ["Text Chat", settings.textChat ? "Enabled" : "Off"],
            ["Only Host Can Play", settings.hostOnlyPlay ? "Enabled" : "Off"],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between px-4 py-3">
              <span className="text-[13.5px] text-neutral-400">{k}</span>
              <span className="text-[13.5px] font-medium">{v}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 border-t border-white/5 bg-[#050304]/95 p-4 backdrop-blur">
        <button className={btnPrimary} onClick={onNext}>
          Invite Friends
        </button>
      </div>
    </div>
  );
}

function InviteFriends({ code, onBack, onNext }: { code: string; onBack: () => void; onNext: () => void }) {
  const link = typeof window !== "undefined" ? `${window.location.origin}/hub/watch/${code}` : "";
  const share = async () => {
    const text = `Join my EmberChat watch party — room code ${code}\n${link}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "EmberChat Watch Party", text, url: link });
        return;
      } catch {
        /* cancelled */
      }
    }
    void navigator.clipboard?.writeText(text);
  };
  return (
    <div className="min-h-screen bg-[#050304] pb-28 text-neutral-100">
      <StepHeader title="Invite Friends" onBack={onBack} />
      <div className="space-y-3 px-5 pt-5">
        <CopyRow label="Room Code" value={code} />
        <CopyRow label="Share Link" value={link} />
        <p className="pt-3 text-[13px] font-semibold text-neutral-300">Invite Options</p>
        <div className={`${card} divide-y divide-white/5`}>
          {[
            { label: "Share Link", Icon: Share2, run: share },
            {
              label: "WhatsApp",
              Icon: Send,
              run: () =>
                window.open(
                  `https://wa.me/?text=${encodeURIComponent(`Join my EmberChat watch party — code ${code} ${link}`)}`,
                  "_blank",
                ),
            },
            { label: "Copy Room Code", Icon: Copy, run: () => navigator.clipboard?.writeText(code) },
            { label: "Copy Invite Link", Icon: Link2, run: () => navigator.clipboard?.writeText(link) },
          ].map(({ label, Icon, run }) => (
            <button
              key={label}
              onClick={() => void run()}
              className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
            >
              <Icon className="h-4.5 w-4.5 text-primary" />
              <span className="flex-1 text-[14.5px]">{label}</span>
              <span className="text-neutral-600">›</span>
            </button>
          ))}
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-[#050304]/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
        <button className={btnPrimary} onClick={onNext}>
          Select Video
        </button>
      </div>
    </div>
  );
}

function SelectVideo({ onBack, onPicked }: { onBack: () => void; onPicked: (v: WatchVideo) => void }) {
  const search = useServerFn(searchYouTube);
  const meta = useServerFn(youtubeMeta);
  const [q, setQ] = useState("");
  const [link, setLink] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [results, setResults] = useState<WatchVideo[]>([]);
  const [selected, setSelected] = useState<WatchVideo | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cache = useRef(new Map<string, WatchVideo[]>());
  const reqId = useRef(0);
  const [source, setSource] = useState<"youtube" | "gallery" | "drive">("youtube");
  const [gVideos, setGVideos] = useState<GItem[] | null>(null);
  const [gError, setGError] = useState<string | null>(null);
  const [driveLink, setDriveLink] = useState("");
  const [driveErr, setDriveErr] = useState("");
  const [queueHint, setQueueHint] = useState("");

  // Jaise hi koi video select ho, purana "pehle video chuno" hint hata do
  // aur Selected Video card ko screen pe lao — tap ka feedback turant
  // dikhe, user ko lage nahi ki tap bekaar gaya.
  const selectedRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selected) return;
    setQueueHint("");
    const t = setTimeout(
      () => selectedRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }),
      60,
    );
    return () => clearTimeout(t);
  }, [selected]);

  // Load the room's Private Gallery videos the first time the tab opens.
  useEffect(() => {
    if (source !== "gallery" || gVideos !== null || gError) return;
    let dead = false;
    void listGalleryItems(getRoom()).then(({ items, error }) => {
      if (dead) return;
      if (error) setGError(error);
      else setGVideos(galleryVideos(items));
    });
    return () => {
      dead = true;
    };
  }, [source, gVideos, gError]);

  const galleryUploader = (it: GItem) => {
    if (it.owner === getMyId()) return getMyName() || "You";
    try {
      return localStorage.getItem(`nealth_partner_${getRoom()}`) || "Partner";
    } catch {
      return "Partner";
    }
  };

  const pickGallery = (it: GItem) =>
    setSelected({
      id: it.path,
      kind: "gallery",
      url: it.url,
      title: titleOf(it),
      channel: galleryUploader(it),
      thumb: "",
    });

  // Pass 12 (Update A): pick a video straight from the phone's gallery.
  // It uploads into the room's Private Gallery (same bucket + path scheme
  // as the Gallery tab), refreshes the list and auto-selects the new
  // video — so Add to Queue lights up without any extra hunting.
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const onDevicePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    const room = getRoom();
    if (!room) {
      showToast("Pehle Chat mein room join karo — video wahi gallery mein jayega");
      return;
    }
    setUploading(true);
    try {
      const path = `${room}/${getMyId()}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
      const { error: upErr } = await supabase.storage
        .from(GALLERY_BUCKET)
        .upload(path, file, { upsert: true, contentType: file.type || "video/mp4" });
      if (upErr) throw upErr;
      const { items, error } = await listGalleryItems(room);
      if (!error) {
        const vids = galleryVideos(items);
        setGVideos(vids);
        const mine = vids.find((v) => v.path === path);
        if (mine) {
          pickGallery(mine);
          showToast("Video add ho gaya aur select bhi — ab Add to Queue dabao");
        }
      }
    } catch {
      showToast("Upload nahi ho paya — net check karke phir try karo");
    } finally {
      setUploading(false);
    }
  };

  const useDrive = () => {
    const fid = parseDriveId(driveLink);
    if (!fid) {
      setDriveErr("Ye Drive link sahi nahi lag raha — file ka share link paste karo.");
      return;
    }
    setDriveErr("");
    setSelected({
      id: fid,
      kind: "drive",
      url: driveStreamUrl(fid),
      title: "Google Drive video",
      channel: "Google Drive",
      thumb: driveThumbUrl(fid),
    });
    showToast("Drive video select ho gaya — neeche Add to Queue dabao");
  };

  const run = useCallback(
    async (query: string) => {
      const key = query.trim().toLowerCase();
      if (!key) {
        setResults([]);
        setLoading(false);
        return;
      }
      const hit = cache.current.get(key);
      if (hit) {
        setErr("");
        setResults(hit);
        setLoading(false);
        return;
      }
      const id = ++reqId.current;
      setLoading(true);
      setErr("");
      const res = await search({ data: { q: query.trim() } });
      if (id !== reqId.current) return; // a newer keystroke already won
      setLoading(false);
      if (res.error) setErr(res.error);
      else cache.current.set(key, res.videos);
      setResults(res.videos);
    },
    [search],
  );

  useEffect(() => {
    void run("trending movies trailer");
  }, [run]);

  const onQ = (v: string) => {
    setQ(v);
    if (timer.current) clearTimeout(timer.current);
    const hit = cache.current.get(v.trim().toLowerCase());
    if (hit) {
      setResults(hit);
      setLoading(false);
      return;
    }
    timer.current = setTimeout(() => void run(v), 200);
  };

  const useLink = async () => {
    const id = parseYouTubeId(link);
    if (!id) {
      setErr("That doesn't look like a YouTube link.");
      return;
    }
    setLoading(true);
    const r = await meta({ data: { id } });
    setLoading(false);
    setSelected(
      r.video ?? {
        id,
        title: "YouTube video",
        channel: "",
        thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg`,
      },
    );
    showToast("Video select ho gaya — neeche Add to Queue dabao");
  };

  return (
    <div
      className={`min-h-screen bg-[#050304] text-neutral-100 ${queueHint ? "pb-48" : "pb-28"}`}
    >
      <StepHeader title="Select Video" onBack={onBack} />
      <div className="px-5 pt-4">
        {/* source tabs: YouTube search vs the room's Private Gallery.
            Pass 12 (Update A): the Drive link-paste tab is HIDDEN from
            the UI on the user's order (hide-don't-delete) — its render
            branch + useDrive() below stay in the code, only the tab is
            gone, so the picker always shows real selectable videos. */}
        <div className="flex rounded-full border border-white/10 bg-[#0d0708] p-1">
          {(
            [
              { id: "youtube", label: "YouTube" },
              { id: "gallery", label: "Private Gallery" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setSource(t.id)}
              className={`press flex-1 rounded-full py-2 text-[13px] font-semibold transition ${
                source === t.id
                  ? "bg-gradient-to-r from-teal-500 to-cyan-500 text-white"
                  : "text-neutral-400"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {source === "youtube" ? (
          <>
            <div className={`${card} mt-4 flex items-center gap-2 px-3.5 py-2.5`}>
              <Search className="h-4 w-4 text-neutral-500" />
              <input
                value={q}
                onChange={(e) => onQ(e.target.value)}
                placeholder="Search YouTube"
                className="flex-1 bg-transparent text-[14.5px] outline-none placeholder:text-neutral-600"
              />
              {loading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
            </div>
            {err && <p className="mt-2 text-[12px] text-primary">{err}</p>}

            <p className="mb-2 mt-5 text-[13px] font-semibold text-neutral-300">
              {q ? "Results" : "Recommended for you"}
            </p>
            <div className="space-y-2.5">
              {results.map((v) => (
                <button
                  key={v.id}
                  onClick={() => setSelected({ ...v, kind: "youtube" })}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition ${
                    selected?.id === v.id ? "border-primary bg-primary/10" : "border-white/8 bg-[#0d0708]/80"
                  }`}
                >
                  <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-neutral-900">
                    <img src={v.thumb} alt="" className="h-full w-full object-cover" loading="lazy" />
                    {v.duration && (
                      <span className="absolute bottom-1 right-1 rounded bg-black/80 px-1 text-[9.5px] font-medium">
                        {v.duration}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[13.5px] font-medium leading-snug">{v.title}</p>
                    <p className="mt-0.5 truncate text-[11px] text-neutral-500">
                      {v.channel}
                      {v.views ? ` · ${v.views}` : ""}
                    </p>
                  </div>
                </button>
              ))}
              {!loading && results.length === 0 && (
                <p className="py-6 text-center text-[13px] text-neutral-600">No results yet.</p>
              )}
            </div>

            <p className="mb-2 mt-6 text-[13px] font-semibold text-neutral-300">Enter YouTube Link</p>
            <div className={`${card} flex items-center gap-2 p-2`}>
              <input
                value={link}
                onChange={(e) => setLink(e.target.value)}
                placeholder="Paste YouTube link here"
                className="flex-1 bg-transparent px-2 py-2 text-[14px] outline-none placeholder:text-neutral-600"
              />
              <button
                onClick={() => void useLink()}
                className="rounded-lg bg-primary/15 px-3 py-2 text-[13px] font-semibold text-primary"
              >
                Use
              </button>
            </div>
          </>
        ) : source === "gallery" ? (
          <>
            <p className="mb-2 mt-5 text-[13px] font-semibold text-neutral-300">
              Your Private Gallery
            </p>
            <p className="mb-3 text-[11.5px] leading-snug text-neutral-500">
              Videos from your shared Memory Vault — everyone in the room watches
              in sync. Long movies stream, they don't download first.
            </p>
            {/* Pass 12 (Update A): device-gallery picker — choose a video
                from the phone itself; it lands in the Private Gallery and
                is auto-selected for the queue. */}
            <input
              ref={fileRef}
              type="file"
              accept="video/*"
              className="hidden"
              onChange={(e) => void onDevicePick(e)}
            />
            <button
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="press mb-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3 text-[13.5px] font-semibold text-primary disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Upload className="h-4 w-4" />
              )}
              {uploading ? "Upload ho raha hai…" : "Device se video add karo"}
            </button>
            <div className="space-y-2.5">
              {gVideos === null && !gError && (
                <p className="py-6 text-center text-[13px] text-neutral-500">
                  Loading your Private Gallery…
                </p>
              )}
              {gError && (
                <p className="py-6 text-center text-[13px] leading-relaxed text-neutral-400">
                  Couldn't reach your Private Gallery right now — the vault
                  storage isn't answering. Your videos are safe; they'll appear
                  here once it's back.
                </p>
              )}
              {gVideos !== null && gVideos.length === 0 && (
                <p className="py-6 text-center text-[13px] leading-relaxed text-neutral-500">
                  No videos in your Private Gallery yet — add one from the
                  Gallery tab and it will show up here.
                </p>
              )}
              {(gVideos ?? []).map((it) => {
                const title = titleOf(it);
                const isSel = selected?.kind === "gallery" && selected?.id === it.path;
                return (
                  <button
                    key={it.path}
                    onClick={() => pickGallery(it)}
                    className={`flex w-full items-center gap-3 rounded-2xl border p-2.5 text-left transition ${
                      isSel ? "border-primary bg-primary/10" : "border-white/8 bg-[#0d0708]/80"
                    }`}
                  >
                    <div className="relative h-14 w-24 shrink-0 overflow-hidden rounded-lg bg-neutral-900">
                      <video
                        src={it.url}
                        muted
                        playsInline
                        preload="metadata"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute bottom-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/70">
                        <Play className="h-2.5 w-2.5 fill-white text-white" />
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-[13.5px] font-medium leading-snug">{title}</p>
                      <p className="mt-0.5 truncate text-[11px] text-neutral-500">
                        {galleryUploader(it)} · {pillDate(it.createdAt)}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <p className="mb-2 mt-5 text-[13px] font-semibold text-neutral-300">
              Google Drive Link
            </p>
            <p className="mb-3 text-[11.5px] leading-snug text-neutral-500">
              Drive pe rakhi badi movie ka link paste karo — file Drive pe hi
              rehti hai, isliye Private Gallery wali size limit yahan nahi
              lagti. Poora room sync mein saath dekhega.
            </p>
            <div className={`${card} flex items-center gap-2 p-2`}>
              <input
                value={driveLink}
                onChange={(e) => setDriveLink(e.target.value)}
                placeholder="Drive file link paste karo"
                className="flex-1 bg-transparent px-2 py-2 text-[14px] outline-none placeholder:text-neutral-600"
              />
              <button
                onClick={useDrive}
                className="rounded-lg bg-primary/15 px-3 py-2 text-[13px] font-semibold text-primary"
              >
                Use
              </button>
            </div>
            {driveErr && <p className="mt-2 text-[12px] text-primary">{driveErr}</p>}
            <p className="mt-3 text-[11.5px] leading-snug text-neutral-500">
              Dhyan do: file ki sharing “Anyone with the link” honi chahiye,
              warna video nahi chalega.
            </p>
          </>
        )}

        {selected && (
          <div className="mt-6" ref={selectedRef}>
            <p className="mb-2 text-[13px] font-semibold text-neutral-300">Selected Video</p>
            <div className={`${card} flex items-center gap-3 p-2.5`}>
              {selected.kind === "gallery" && selected.url ? (
                <video
                  src={selected.url}
                  muted
                  playsInline
                  preload="metadata"
                  className="h-14 w-24 shrink-0 rounded-lg bg-neutral-900 object-cover"
                />
              ) : (
                <img src={selected.thumb} alt="" className="h-14 w-24 shrink-0 rounded-lg object-cover" />
              )}
              <div className="min-w-0">
                <p className="line-clamp-2 text-[13.5px] font-medium">{selected.title}</p>
                <p className="truncate text-[11px] text-neutral-500">
                  {selected.kind === "gallery"
                    ? "Private Gallery · "
                    : selected.kind === "drive"
                      ? "Google Drive · "
                      : ""}
                  {selected.channel}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-[#050304]/95 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur">
        {queueHint && (
          <p className="mb-2.5 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-[12.5px] leading-snug text-neutral-100">
            {queueHint}
          </p>
        )}
        <button
          className={`${btnPrimary} ${selected ? "" : "opacity-60"}`}
          onClick={() => {
            if (selected) {
              setQueueHint("");
              onPicked(selected);
              return;
            }
            // Pass 12 (Update A): sirf message dikhakar mat roko — dabate
            // hi Private Gallery khol do taaki user ko select karne ke
            // liye asal videos ki list saamne aa jaye.
            setSource("gallery");
            setQueueHint(
              "Gallery khul gayi hai — neeche list se ek video chuno, ya 'Device se video add karo' dabakar phone se video lagao. Video select hote hi ye button chamkega.",
            );
            showToast("Pehle ek video select karo");
          }}
        >
          Add to Queue
        </button>
      </div>
    </div>
  );
}

function RoomReady({
  code,
  settings,
  video,
  onBack,
  onStart,
}: {
  code: string;
  settings: RoomSettings;
  video: WatchVideo | null;
  onBack: () => void;
  onStart: () => void;
}) {
  const name = useMemo(() => getMyName() || "You", []);
  return (
    <div className="min-h-screen bg-[#050304] pb-28 text-neutral-100">
      <StepHeader title="Room Ready" onBack={onBack} />
      <div className="flex flex-col items-center px-5 pt-8">
        <div className="flex h-28 w-28 items-center justify-center rounded-full border-2 border-primary shadow-[0_0_50px_-10px_var(--primary)]">
          <Users className="h-12 w-12 text-primary" strokeWidth={1.6} />
        </div>
        <p className="mt-5 text-[17px] font-semibold">Your room is ready, {name}!</p>
        <p className="mt-1 text-center text-[12.5px] text-neutral-500">
          Share the link and wait for friends to join.
        </p>
      </div>
      <div className="mt-7 space-y-3 px-5">
        <CopyRow label="Room Code" value={code} />
        <div className={`${card} divide-y divide-white/5`}>
          <div className="px-4 py-3 text-[13px] font-semibold text-neutral-300">Room Settings</div>
          {[
            ["Members", `${settings.maxMembers} Members`],
            ["Privacy", settings.privacy === "private" ? "Private Room" : "Public Room"],
            ["Voice Chat", settings.voiceChat ? "On" : "Off"],
            ["Text Chat", settings.textChat ? "On" : "Off"],
            ["Only Host Can Play", settings.hostOnlyPlay ? "On" : "Off"],
            ["Video", video?.title ?? "Not selected"],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="shrink-0 text-[13.5px] text-neutral-400">{k}</span>
              <span className="truncate text-[13.5px] font-medium">{v}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="fixed inset-x-0 bottom-0 border-t border-white/5 bg-[#050304]/95 p-4 backdrop-blur">
        <button className={btnPrimary} onClick={onStart}>
          Start Watch Party
        </button>
      </div>
    </div>
  );
}
