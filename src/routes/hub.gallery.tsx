import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Download, X, Trash2, SlidersHorizontal, Lock, Check, ShieldCheck, UserPlus, Sparkles, ChevronLeft, Play, Heart, Pause } from "lucide-react";
import { supabase, GALLERY_BUCKET } from "@/lib/supabase";
import { BottomNav } from "@/components/BottomNav";
import { getMyId, getMyName, getRoom } from "@/lib/identity";
import {
  isVideoName,
  listGalleryItems,
  pillDate,
  titleOf,
  type GItem,
} from "@/lib/gallery";
import { useLocalState } from "@/lib/extras-store";
import { showToast } from "@/lib/toast";

export const Route = createFileRoute("/hub/gallery")({
  component: PrivateGallery,
});

/** Who is allowed to open this room's Memory Vault (max 5 people). */
interface VaultMember {
  id: string;
  name: string;
  allowed: boolean;
}

const MAX_MEMBERS = 5;
const membersKey = (room: string) => `ember_vault_members_${room}`;

function loadMembers(room: string): VaultMember[] {
  try {
    const raw = localStorage.getItem(membersKey(room));
    if (raw) {
      const parsed = JSON.parse(raw) as VaultMember[];
      if (Array.isArray(parsed)) return parsed.slice(0, MAX_MEMBERS);
    }
  } catch {
    /* ignore */
  }
  return [{ id: "partner", name: "Partner", allowed: true }];
}

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** Section label: Today / Yesterday / weekday within the last week / date. */
function groupLabel(iso: string) {
  const now = new Date();
  if (dayKey(iso) === dayKey(now.toISOString())) return "Today";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (dayKey(iso) === dayKey(y.toISOString())) return "Yesterday";
  const diffDays = Math.floor(
    (new Date(dayKey(now.toISOString())).getTime() - new Date(dayKey(iso)).getTime()) / 86400000,
  );
  const d = new Date(iso);
  if (diffDays < 7) return d.toLocaleDateString("en-IN", { weekday: "long" });
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
}

function PrivateGallery() {
  const navigate = useNavigate();
  const [ready, setReady] = useState(false);
  const [room, setRoom] = useState("");
  const [myId, setMyId] = useState("");
  const [items, setItems] = useState<GItem[]>([]);
  const [active, setActive] = useState<GItem | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState("All");
  // Pass 3: sort order, favourites and slideshow.
  const [sort, setSort] = useState<"newest" | "oldest" | "name">("newest");
  const [favs, setFavs] = useLocalState<string[]>("nealth_gallery_favs", []);
  const [slideshow, setSlideshow] = useState(false);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  const filmstripRef = useRef<HTMLDivElement>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [members, setMembers] = useState<VaultMember[]>([]);

  useEffect(() => {
    setRoom(getRoom());
    setMyId(getMyId());
    setReady(true);
  }, []);

  useEffect(() => {
    if (!room) return;
    setMembers(loadMembers(room));
  }, [room]);

  const saveMembers = (next: VaultMember[]) => {
    setMembers(next);
    if (room) localStorage.setItem(membersKey(room), JSON.stringify(next));
  };
  const allowedCount = members.filter((m) => m.allowed).length;

  const load = useCallback(async () => {
    if (!room) return;
    const { items: all, error: err } = await listGalleryItems(room);
    if (err) {
      setError(err);
      return;
    }
    setItems(all);
  }, [room]);

  useEffect(() => {
    load();
  }, [load]);

  const onDelete = async (item: GItem) => {
    if (!window.confirm("Delete this item? This cannot be undone.")) return;
    setError(null);
    const { error: delErr } = await supabase.storage.from(GALLERY_BUCKET).remove([item.path]);
    if (delErr) {
      setError(delErr.message);
      return;
    }
    if (active?.path === item.path) setActive(null);
    await load();
  };

  const onUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !room) return;
    setError(null);
    setUploading(true);
    try {
      const path = `${room}/${myId}/${Date.now()}-${file.name.replace(/[^\w.\-]/g, "_")}`;
      const { error: upErr } = await supabase.storage
        .from(GALLERY_BUCKET)
        .upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  // Flat, tab-filtered list in the chosen sort order — the filmstrip and
  // slideshow follow this order too.
  const flat = useMemo(() => {
    let list: GItem[];
    if (tab === "Videos") list = items.filter((i) => isVideoName(i.name));
    else if (tab === "Screenshots") list = [];
    else if (tab === "Photos") list = items.filter((i) => !isVideoName(i.name));
    else if (tab === "Favourites") list = items.filter((i) => favs.includes(i.path));
    else list = [...items];
    const byDate = (a: GItem, b: GItem) =>
      new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    if (sort === "newest") list.sort((a, b) => byDate(b, a));
    else if (sort === "oldest") list.sort(byDate);
    else list.sort((a, b) => titleOf(a).localeCompare(titleOf(b)));
    return list;
  }, [items, tab, favs, sort]);

  // Group by real calendar day. Date sorts keep chronological groups;
  // Name sort orders items inside each day group instead.
  const groups = useMemo(() => {
    const byDay = new Map<string, { label: string; items: GItem[]; t: number }>();
    for (const it of items) {
      const label = groupLabel(it.createdAt);
      const g = byDay.get(label);
      if (g) g.items.push(it);
      else
        byDay.set(label, {
          label,
          items: [it],
          t: new Date(it.createdAt).getTime(),
        });
    }
    let out = [...byDay.values()].sort((a, b) => b.t - a.t);
    if (sort === "oldest") out = [...out].reverse();
    for (const g of out) {
      const inTab = g.items.filter((it) => flat.includes(it));
      g.items =
        sort === "name"
          ? inTab.sort((a, b) => titleOf(a).localeCompare(titleOf(b)))
          : inTab.sort((a, b) =>
              sort === "oldest"
                ? new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
                : new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
            );
    }
    return out.filter((g) => g.items.length > 0).map(({ label, items: gi }) => ({ label, items: gi }));
  }, [items, flat, sort]);

  const toggleFav = (path: string) => {
    const has = favs.includes(path);
    setFavs((p) => (has ? p.filter((x) => x !== path) : [...p, path]));
    showToast(has ? "Removed from favourites" : "Added to favourites ❤️");
  };

  // Slideshow: auto-advance the viewer through the flat list every 3s.
  useEffect(() => {
    if (!slideshow || !active) return;
    const t = setInterval(() => {
      const idx = flat.findIndex((i) => i.path === active.path);
      const next = flat[(idx + 1) % flat.length];
      if (next) setActive(next);
    }, 3000);
    return () => clearInterval(t);
  }, [slideshow, active, flat]);

  const startSlideshow = () => {
    if (flat.length === 0) {
      showToast("Nothing to play yet");
      return;
    }
    setActive(flat[0]);
    setSlideshow(true);
  };

  // Keep the filmstrip's active thumb in view when switching photos.
  useEffect(() => {
    if (!active || !filmstripRef.current) return;
    const el = filmstripRef.current.querySelector<HTMLElement>("[data-active-thumb='true']");
    el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [active]);

  if (!ready) return null;

  if (!room) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center hub-screen-bg px-6 text-center">
        <div className="ornate-card w-full max-w-sm px-6 py-8">
          <h3 className="font-heading text-lg font-bold tracking-widest text-gold">GALLERY</h3>
          <p className="mt-3 text-xs text-muted-foreground">
            Connect with your partner in Chats first. Your shared gallery is private to your room.
          </p>
          <Link to="/hub" className="gold-btn mt-6 inline-block rounded-full px-5 py-2.5 text-sm">
            GO TO CHATS
          </Link>
        </div>
        <BottomNav active="gallery" />
      </div>
    );
  }

  const tabs = ["All", "Photos", "Videos", "Screenshots", "Favourites"];
  const myName = getMyName() || "You";
  const partnerName = (() => {
    try {
      return localStorage.getItem(`nealth_partner_${room}`) || "Partner";
    } catch {
      return "Partner";
    }
  })();
  const creatorOf = (it: GItem) => (it.owner === myId ? myName : partnerName);

  return (
    <div className="hub-screen-bg screen-in min-h-screen pb-28">
      <div className="mx-auto max-w-2xl px-4 pt-5">
        {/* Header — big title + two round glass buttons (reference layout).
            Left button: AI Photo entry. Right button: vault access/manage. */}
        <header className="mb-5 flex items-center gap-3">
          <h1 className="min-w-0 flex-1 truncate font-heading text-[26px] font-bold tracking-tight text-foreground">
            Gallery
          </h1>
          <button
            onClick={startSlideshow}
            aria-label="Start slideshow"
            className="icon-btn press"
          >
            <Play className="h-5 w-5 text-primary" strokeWidth={1.9} />
          </button>
          <Link
            to="/hub/ai-photo"
            aria-label="AI Photo"
            className="icon-btn press"
          >
            <Sparkles className="h-5 w-5 text-primary" strokeWidth={1.9} />
          </Link>
          <button
            onClick={() => setManageOpen(true)}
            aria-label="Manage vault access"
            className="icon-btn press"
          >
            <SlidersHorizontal className="h-5 w-5" strokeWidth={1.9} />
          </button>
        </header>

        <p className="-mt-3 mb-4 text-[11px] font-medium tracking-wide text-muted-foreground">
          Memory Vault · shared with {allowedCount}/{members.length || MAX_MEMBERS} people
        </p>

        {/* Filter chips + add (existing actions, kept slim under the header) */}
        <div className="mb-6 flex gap-2 overflow-x-auto [scrollbar-width:none]">
          {tabs.map((t) => (
            <button key={t} onClick={() => setTab(t)} data-active={tab === t} className="ember-chip">
              {t}
            </button>
          ))}
          <button
            onClick={() => fileRef.current?.click()}
            disabled={uploading}
            className="ember-chip ml-auto flex items-center gap-1 disabled:opacity-60"
          >
            <Plus className="h-3.5 w-3.5" /> {uploading ? "UPLOADING…" : "ADD"}
          </button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onUpload} />
        </div>

        {/* Sort control */}
        <div className="mb-5 flex items-center gap-2">
          <span className="text-[11px] font-medium tracking-wide text-muted-foreground">Sort</span>
          {(
            [
              { id: "newest", label: "Newest" },
              { id: "oldest", label: "Oldest" },
              { id: "name", label: "Name A–Z" },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              onClick={() => setSort(s.id)}
              data-active={sort === s.id}
              className="ember-chip"
            >
              {s.label}
            </button>
          ))}
        </div>
        {error && <p className="mb-3 text-center text-xs text-primary">{error}</p>}

        {/* Date-grouped grid (reference: 4 columns, ~8px gaps, 20px tiles) */}
        {groups.length === 0 ? (
          <p className="ember-panel px-4 py-8 text-center text-xs text-muted-foreground">
            No uploads yet — tap ADD to put your first photo here.
          </p>
        ) : (
          groups.map((g, gi) => (
            <section
              key={g.label}
              className="rise-in mb-6"
              style={{ animationDelay: `${Math.min(gi, 5) * 60}ms` }}
            >
              <h2 className="mb-2.5 text-[13px] font-medium tracking-wide text-muted-foreground">
                {g.label}
              </h2>
              <div className="grid grid-cols-4 gap-2">
                {g.items.map((it, idx) => {
                  const locked = idx < 4 && !revealed.has(it.path);
                  const video = isVideoName(it.name);
                  return (
                    <div key={it.path} className="relative">
                      <button
                        onClick={() =>
                          locked
                            ? setRevealed((s) => new Set(s).add(it.path))
                            : setActive(it)
                        }
                        className={`relative aspect-square w-full overflow-hidden rounded-[20px] transition-transform duration-200 ease-out active:scale-[0.97] ${
                          locked
                            ? "border border-primary/50"
                            : "border border-white/[0.06]"
                        }`}
                      >
                        {video ? (
                          <video
                            src={it.url}
                            muted
                            playsInline
                            preload="metadata"
                            className={`h-full w-full object-cover ${locked ? "scale-110 blur-[14px] brightness-[0.55]" : ""}`}
                          />
                        ) : (
                          <img
                            src={it.url}
                            alt={it.name}
                            loading="lazy"
                            className={`h-full w-full object-cover ${locked ? "scale-110 blur-[14px] brightness-[0.55]" : ""}`}
                          />
                        )}
                        {locked ? (
                          <span className="absolute inset-0 flex items-center justify-center">
                            <Lock className="h-5 w-5 text-primary" />
                          </span>
                        ) : (
                          video && (
                            <span className="absolute bottom-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur">
                              <Play className="h-2.5 w-2.5 fill-white" />
                            </span>
                          )
                        )}
                      </button>
                      {it.owner === myId && !locked && (
                        <button
                          onClick={() => onDelete(it)}
                          aria-label="Delete"
                          className="press absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/70 text-white backdrop-blur"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ))
        )}
      </div>

      {/* Photo view — in-screen viewer cloned from the reference */}
      {active && (
        <div className="screen-in fixed inset-0 z-[60] overflow-y-auto bg-black">
          <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col px-4 pb-6 pt-5">
            {/* Top row: back + centered date pill + actions */}
            <div className="relative mb-4 flex items-center">
              <button
                onClick={() => {
                  setSlideshow(false);
                  setActive(null);
                }}
                className="press flex items-center gap-0.5 text-[15px] font-medium text-white/90"
              >
                <ChevronLeft className="h-5 w-5" /> Gallery
              </button>
              <span className="absolute left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-white/[0.08] px-4 py-1.5 text-[12px] font-medium text-white/85 backdrop-blur-xl">
                {pillDate(active.createdAt)}
              </span>
              <span className="ml-auto flex items-center gap-2">
                <button
                  onClick={() => toggleFav(active.path)}
                  aria-label="Toggle favourite"
                  className="icon-btn press"
                >
                  <Heart
                    className={`h-[18px] w-[18px] ${favs.includes(active.path) ? "fill-rose-500 text-rose-500" : ""}`}
                  />
                </button>
                {slideshow && (
                  <button
                    onClick={() => setSlideshow(false)}
                    aria-label="Stop slideshow"
                    className="icon-btn press"
                  >
                    <Pause className="h-[18px] w-[18px]" />
                  </button>
                )}
                <a
                  href={active.url}
                  download={active.name}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="Download"
                  className="icon-btn press"
                >
                  <Download className="h-[18px] w-[18px]" />
                </a>
                {active.owner === myId && (
                  <button
                    onClick={() => onDelete(active)}
                    aria-label="Delete"
                    className="icon-btn press"
                  >
                    <Trash2 className="h-[18px] w-[18px]" />
                  </button>
                )}
              </span>
            </div>

            {/* The photo — one huge rounded rectangle. Tapping it stops a
                running slideshow. */}
            {isVideoName(active.name) ? (
              <video
                src={active.url}
                controls
                autoPlay
                playsInline
                onClick={() => slideshow && setSlideshow(false)}
                className="aspect-[4/5] max-h-[62vh] w-full rounded-[32px] bg-white/[0.03] object-cover"
              />
            ) : (
              <img
                src={active.url}
                alt={active.name}
                onClick={() => slideshow && setSlideshow(false)}
                className="aspect-[4/5] max-h-[62vh] w-full rounded-[32px] bg-white/[0.03] object-cover"
              />
            )}
            {slideshow && (
              <p className="mt-3 text-center text-[11px] font-medium tracking-wide text-white/60">
                ▶ Slideshow playing — tap the photo or ❚❚ to stop
              </p>
            )}

            {/* Title + Created by */}
            <h2 className="mt-5 text-center font-heading text-[26px] font-semibold italic leading-tight text-white">
              {titleOf(active)}
            </h2>
            <div className="mt-2.5 flex items-center justify-center gap-2">
              <span className="text-[12px] text-white/50">Created by</span>
              <span className="flex items-center gap-1.5 rounded-full bg-white/[0.08] py-1 pl-1 pr-3 backdrop-blur">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-primary font-heading text-[10px] font-bold text-primary-foreground">
                  {creatorOf(active).charAt(0).toUpperCase()}
                </span>
                <span className="text-[12px] font-medium text-white/90">{creatorOf(active)}</span>
              </span>
            </div>

            {/* Filmstrip */}
            <div
              ref={filmstripRef}
              className="mt-auto flex gap-2 overflow-x-auto pb-1 pt-6 [scrollbar-width:none]"
            >
              {flat.map((it) => {
                const isActive = it.path === active.path;
                return (
                  <button
                    key={it.path}
                    data-active-thumb={isActive}
                    onClick={() => setActive(it)}
                    aria-label={titleOf(it)}
                    className={`press relative h-16 w-[52px] shrink-0 overflow-hidden rounded-[14px] transition-all duration-200 ${
                      isActive
                        ? "ring-2 ring-white/90 ring-offset-2 ring-offset-black"
                        : "opacity-55 hover:opacity-85"
                    }`}
                  >
                    {isVideoName(it.name) ? (
                      <video src={it.url} muted playsInline preload="metadata" className="h-full w-full object-cover" />
                    ) : (
                      <img src={it.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {manageOpen && (
        <ManageAccessSheet
          members={members}
          onSave={saveMembers}
          onClose={() => setManageOpen(false)}
        />
      )}
      <BottomNav active="gallery" />
    </div>
  );
}

/** Bottom sheet: pick which of your (max 5) people can open the vault. */
function ManageAccessSheet({
  members,
  onSave,
  onClose,
}: {
  members: VaultMember[];
  onSave: (m: VaultMember[]) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<VaultMember[]>(members);
  const [newName, setNewName] = useState("");

  const toggle = (id: string) =>
    setDraft((d) => d.map((m) => (m.id === id ? { ...m, allowed: !m.allowed } : m)));
  const remove = (id: string) => setDraft((d) => d.filter((m) => m.id !== id));
  const add = () => {
    const name = newName.trim();
    if (!name || draft.length >= MAX_MEMBERS) return;
    setDraft((d) => [...d, { id: `${Date.now()}`, name, allowed: true }]);
    setNewName("");
  };
  const allowed = draft.filter((m) => m.allowed).length;

  return (
    <div className="fixed inset-0 z-[70] flex items-end bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="premium-sheet animate-slide-up w-full rounded-t-[28px] border-t border-border px-5 pb-8 pt-4"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border" />
        <div className="mb-1 flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-gold" />
          <h3 className="flex-1 font-heading text-[16px] font-semibold text-foreground">Vault Access</h3>
          <button onClick={onClose} aria-label="Close" className="press flex h-9 w-9 items-center justify-center rounded-full bg-white/5 text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mb-4 text-[12px] leading-snug text-muted-foreground">
          Tick the people who can open your Memory Vault. Anyone unticked will not see it.
          <span className="ml-1 text-gold">{allowed}/{draft.length || MAX_MEMBERS} allowed</span>
        </p>

        <div className="max-h-[42vh] space-y-2 overflow-y-auto">
          {draft.map((m) => (
            <div
              key={m.id}
              className={`flex items-center gap-3 rounded-2xl border px-3 py-3 transition-colors ${
                m.allowed ? "border-gold/50 bg-gold/10" : "border-border bg-card"
              }`}
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary font-heading text-sm font-semibold text-foreground">
                {m.name.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-foreground">{m.name}</p>
                <p className="text-[11px] text-muted-foreground">
                  {m.allowed ? "Can view your vault" : "No access"}
                </p>
              </div>
              <button
                onClick={() => remove(m.id)}
                aria-label={`Remove ${m.name}`}
                className="press text-muted-foreground/70"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                onClick={() => toggle(m.id)}
                role="switch"
                aria-checked={m.allowed}
                aria-label={`Allow ${m.name}`}
                className={`flex h-7 w-7 items-center justify-center rounded-full border transition-colors ${
                  m.allowed ? "border-gold bg-gold text-primary-foreground" : "border-border text-transparent"
                }`}
              >
                <Check className="h-4 w-4" strokeWidth={3} />
              </button>
            </div>
          ))}
          {draft.length === 0 && (
            <p className="rounded-2xl border border-border bg-card px-4 py-5 text-center text-xs text-muted-foreground">
              No people added yet.
            </p>
          )}
        </div>

        {draft.length < MAX_MEMBERS && (
          <div className="mt-3 flex items-center gap-2">
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && add()}
              placeholder="Add a person…"
              className="flex-1 rounded-full border border-border bg-card px-4 py-2.5 text-[13px] text-foreground outline-none placeholder:text-muted-foreground focus:border-gold"
            />
            <button
              onClick={add}
              aria-label="Add person"
              className="gold-btn flex h-10 w-10 items-center justify-center rounded-full"
            >
              <UserPlus className="h-4 w-4" />
            </button>
          </div>
        )}

        <button
          onClick={() => {
            onSave(draft);
            onClose();
          }}
          className="gold-btn mt-4 w-full rounded-full py-3 text-sm font-semibold"
        >
          SAVE ACCESS
        </button>
      </div>
    </div>
  );
}
