import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Phone,
  Video,
  Plus,
  Send,
  Loader2,
  RotateCcw,
  X,
  MoreVertical,
  Wallpaper as WallpaperIcon,
  Archive,
  BellOff,
  Ban,
  BarChart3,
  Clock,
  Download,
  Search,
  Star,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { CallOverlay } from "@/components/CallOverlay";
import { MediaBubble } from "@/components/MediaBubble";
import { ChatSettingsSheet } from "@/components/ChatSettingsSheet";
import { MessageActionSheet } from "@/components/MessageActionSheet";
import { DEL_MARK, extractReply, encodeReply, isDeleted } from "@/lib/msg-meta";
import {
  isArchived,
  isBlocked,
  isIgnored,
  toggleArchived,
  toggleBlocked,
  toggleIgnored,
} from "@/lib/chat-prefs";
import { decodeMedia, encodeMedia, isMedia, type MediaPayload } from "@/lib/media-msg";
import { compressImage, uploadChatMedia } from "@/lib/chat-media";
import { getWallpaper, wallpaperCss } from "@/lib/chat-theme";
import {
  awardXp,
  chatExtrasKey,
  loadChatExtras,
  useLocalState,
  type ChatExtras,
  type ChatPoll,
} from "@/lib/extras-store";
import { showToast } from "@/lib/toast";
import { Avatar } from "./hub.index";

export const Route = createFileRoute("/hub/chat/$id")({
  component: PrivateChat,
});

interface Message {
  id: string;
  room_code: string;
  sender_id: string;
  content: string;
  created_at: string;
}

interface PendingMedia {
  tempId: string;
  payload: MediaPayload;
  status: "uploading" | "failed";
  blob: Blob;
  filename: string;
  contentType: string;
}

function genCode() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}
function genId() {
  return Math.random().toString(36).slice(2, 10);
}

function dayKey(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}
function dayLabel(iso: string) {
  const now = new Date();
  if (dayKey(iso) === dayKey(now.toISOString())) return "Today";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (dayKey(iso) === dayKey(y.toISOString())) return "Yesterday";
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

function PrivateChat() {
  const { id } = useParams({ from: "/hub/chat/$id" });
  const name = id.toUpperCase();
  const [room, setRoom] = useState<string | null>(null);
  const [myId] = useState(() => {
    const k = "nealth_uid";
    let v = localStorage.getItem(k);
    if (!v) {
      v = genId();
      localStorage.setItem(k, v);
    }
    return v;
  });
  const [messages, setMessages] = useState<Message[]>([]);
  // Pass 3 chat extras (star / pin / reactions / draft / polls / scheduled /
  // disappearing), persisted per chat and synced via the extras store.
  const [extras, setExtras] = useLocalState<ChatExtras>(chatExtrasKey(id), () =>
    loadChatExtras(id),
  );
  const extrasRef = useRef(extras);
  extrasRef.current = extras;
  const [text, setText] = useState(() => loadChatExtras(id).draft);
  const [joinCode, setJoinCode] = useState("");
  const [call, setCall] = useState<{ video: boolean } | null>(null);
  const [pendingMedia, setPendingMedia] = useState<PendingMedia[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [wpTick, setWpTick] = useState(0);
  const [actionMsg, setActionMsg] = useState<Message | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  // Pass 3 UI state: in-chat search, starred sheet, poll creator, scheduler.
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [starOpen, setStarOpen] = useState(false);
  const [pollOpen, setPollOpen] = useState(false);
  const [pollQ, setPollQ] = useState("");
  const [pollOpts, setPollOpts] = useState<string[]>(["", ""]);
  const [schedOpen, setSchedOpen] = useState(false);
  const [, setClockTick] = useState(0);
  const [prefsTick, setPrefsTick] = useState(0);
  const [hiddenIds, setHiddenIds] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(`nealth_hidden_${id}`) ?? "[]") as string[];
    } catch {
      return [];
    }
  });
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  void prefsTick;
  const endRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);

  const wpCss = useMemo(
    () => wallpaperCss(getWallpaper(room)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [room, wpTick],
  );

  useEffect(() => {
    const saved = localStorage.getItem(`nealth_room_${id}`);
    if (saved) setRoom(saved);
  }, [id]);

  useEffect(() => {
    if (!room) return;
    let active = true;
    (async () => {
      const { data } = await supabase
        .from("messages")
        .select("*")
        .eq("room_code", room)
        .order("created_at", { ascending: true });
      if (active && data) setMessages(data as Message[]);
    })();

    const channel = supabase
      .channel(`room:${room}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `room_code=eq.${room}` },
        (payload) => {
          setMessages((prev) => {
            const m = payload.new as Message;
            if (prev.some((p) => p.id === m.id)) return prev;
            // Own optimistic copy has a temp id; swap it for the stored
            // row instead of showing the message twice until reconcile.
            const oi = prev.findIndex(
              (p) =>
                typeof p.id === "string" &&
                !/^\d+$/.test(p.id) &&
                p.sender_id === m.sender_id &&
                p.content === m.content,
            );
            if (oi !== -1) {
              const copy = [...prev];
              copy[oi] = m;
              return copy;
            }
            return [...prev, m];
          });
        },
      )
      .subscribe();

    // Reconcile poll: picks up UPDATEs (e.g. delete-for-everyone tombstones
    // from the other side) that arrive as row updates, not inserts. Only
    // the latest 300 rows, merged by id — fetching the whole room history
    // every 5 s competed with the sync polls on a slow link.
    const reconcile = setInterval(async () => {
      const { data } = await supabase
        .from("messages")
        .select("*")
        .eq("room_code", room)
        .order("id", { ascending: false })
        .limit(300);
      if (active && data) {
        setMessages((prev) => {
          const fresh = (data as Message[]).slice().reverse();
          const byId = new Map(fresh.map((m) => [String(m.id), m]));
          let changed = false;
          const merged = prev.map((p) => {
            const f = byId.get(String(p.id));
            if (f && f.content !== p.content) {
              changed = true;
              return f;
            }
            return p;
          });
          for (const f of fresh) {
            if (!merged.some((p) => String(p.id) === String(f.id))) {
              merged.push(f);
              changed = true;
            }
          }
          return changed ? merged : prev;
        });
      }
    }, 5000);

    return () => {
      active = false;
      clearInterval(reconcile);
      supabase.removeChannel(channel);
    };
  }, [room]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, pendingMedia]);

  const createRoom = () => {
    const code = genCode();
    localStorage.setItem(`nealth_room_${id}`, code);
    setRoom(code);
  };
  const joinRoom = () => {
    if (joinCode.trim().length < 4) return;
    localStorage.setItem(`nealth_room_${id}`, joinCode.trim());
    setRoom(joinCode.trim());
  };

  // Core send path — accepts an explicit string so polls, scheduled
  // messages and the composer all share exactly one route to the room.
  const sendText = async (rawText: string, reply?: Message | null) => {
    const raw = rawText.trim();
    if (!raw || !room) return;
    let content = raw;
    if (reply) {
      const { body } = extractReply(reply.content);
      content = encodeReply(
        {
          id: reply.id,
          preview: body.slice(0, 120),
          authorId: reply.sender_id,
          authorName: reply.sender_id === myId ? "You" : name,
        },
        raw,
      );
    }
    const optimistic: Message = {
      id: genId(),
      room_code: room,
      sender_id: myId,
      content,
      created_at: new Date().toISOString(),
    };
    setMessages((p) => [...p, optimistic]);
    await supabase.from("messages").insert({ room_code: room, sender_id: myId, content });
  };

  const send = () => {
    const raw = text;
    setText("");
    setExtras((p) => ({ ...p, draft: "" }));
    const reply = replyTo;
    setReplyTo(null);
    void sendText(raw, reply);
  };

  const onComposerChange = (v: string) => {
    setText(v);
    setExtras((p) => (p.draft === v ? p : { ...p, draft: v }));
  };

  // Scheduled messages: tick every second while any are pending; send the
  // due ones through the normal path and drop them from the queue.
  useEffect(() => {
    if (extras.scheduled.length === 0) return;
    const t = setInterval(() => {
      setClockTick((n) => n + 1);
      const now = Date.now();
      const due = extrasRef.current.scheduled.filter((s) => s.sendAt <= now);
      if (due.length === 0) return;
      setExtras((p) => ({ ...p, scheduled: p.scheduled.filter((s) => s.sendAt > now) }));
      for (const d of due) void sendText(d.text);
    }, 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [extras.scheduled.length, room]);

  const createPoll = () => {
    const question = pollQ.trim();
    const options = pollOpts.map((o) => o.trim()).filter(Boolean);
    if (!question || options.length < 2) {
      showToast("Add a question and at least 2 options");
      return;
    }
    const poll: ChatPoll = {
      id: `poll-${Date.now()}`,
      question,
      options,
      votes: options.map(() => 0),
      myVote: null,
      createdAt: Date.now(),
    };
    setExtras((p) => ({ ...p, polls: [poll, ...p.polls] }));
    setPollOpen(false);
    setPollQ("");
    setPollOpts(["", ""]);
    void sendText(`📊 Poll: ${question}`);
    showToast("Poll created 📊");
  };

  const votePoll = (pollId: string, idx: number) => {
    setExtras((p) => ({
      ...p,
      polls: p.polls.map((pl) => {
        if (pl.id !== pollId) return pl;
        const votes = [...pl.votes];
        if (pl.myVote !== null) votes[pl.myVote] = Math.max(0, votes[pl.myVote] - 1);
        votes[idx] = (votes[idx] ?? 0) + 1;
        return { ...pl, votes, myVote: idx };
      }),
    }));
    awardXp(3, 1);
  };

  const scheduleMessage = (delayMs: number) => {
    const raw = text.trim();
    if (!raw) {
      showToast("Type a message first, then schedule it");
      return;
    }
    setExtras((p) => ({
      ...p,
      draft: "",
      scheduled: [...p.scheduled, { id: `sched-${Date.now()}`, text: raw, sendAt: Date.now() + delayMs }],
    }));
    setText("");
    setSchedOpen(false);
    showToast("Message scheduled ⏰");
  };

  const exportChat = () => {
    const lines = visibleMessages.map((m) => {
      const when = new Date(m.created_at).toLocaleString("en-IN");
      const who = m.sender_id === myId ? "You" : name;
      if (isDeleted(m.content)) return `[${when}] ${who}: This message was deleted`;
      const { body } = extractReply(m.content);
      return `[${when}] ${who}: ${isMedia(body) ? "[media]" : body}`;
    });
    const blob = new Blob([`NEALTH chat with ${name}\n\n${lines.join("\n")}`], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `nealth-chat-${id}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast("Chat exported 📄");
  };

  // ---- Long-press message actions (delete-for-everyone etc.) ----
  const armLongPress = (m: Message) => {
    if (longPressTimer.current) clearTimeout(longPressTimer.current);
    longPressTimer.current = setTimeout(() => setActionMsg(m), 480);
  };
  const clearLongPress = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };
  const deleteForEveryone = async (m: Message) => {
    setMessages((prev) => prev.map((p) => (p.id === m.id ? { ...p, content: DEL_MARK } : p)));
    await supabase.from("messages").update({ content: DEL_MARK }).eq("id", m.id);
  };
  const deleteForMe = (m: Message) => {
    setHiddenIds((prev) => {
      const next = [...prev, m.id];
      try {
        localStorage.setItem(`nealth_hidden_${id}`, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const blocked = isBlocked(id);
  const ignored = isIgnored(id);
  const archived = isArchived(id);

  // Visible list: locally hidden + (when disappearing is on) anything
  // older than 24 hours drops out of view.
  const visibleMessages = useMemo(() => {
    const cutoff = Date.now() - 24 * 3600_000;
    return messages.filter((m) => {
      if (hiddenIds.includes(m.id)) return false;
      if (extras.disappearing && new Date(m.created_at).getTime() < cutoff) return false;
      return true;
    });
  }, [messages, hiddenIds, extras.disappearing]);

  const searchNeedle = searchQ.trim().toLowerCase();
  const matchCount = useMemo(() => {
    if (!searchOpen || !searchNeedle) return 0;
    return visibleMessages.filter((m) =>
      extractReply(m.content).body.toLowerCase().includes(searchNeedle),
    ).length;
  }, [visibleMessages, searchOpen, searchNeedle]);

  const pinnedMsg = extras.pinnedId
    ? visibleMessages.find((m) => m.id === extras.pinnedId) ?? null
    : null;
  const starredMsgs = extras.starred
    .map((sid) => messages.find((m) => m.id === sid))
    .filter((m): m is Message => !!m);

  // ---- Photo sending: compress → optimistic bubble → storage upload ----
  const attemptUpload = async (item: PendingMedia) => {
    if (!room) return;
    try {
      const url = await uploadChatMedia(room, myId, item.blob, item.filename, item.contentType);
      const { error } = await supabase
        .from("messages")
        .insert({ room_code: room, sender_id: myId, content: encodeMedia({ ...item.payload, url }) });
      if (error) throw error;
      setPendingMedia((prev) => prev.filter((p) => p.tempId !== item.tempId));
      URL.revokeObjectURL(item.payload.url);
    } catch {
      setPendingMedia((prev) =>
        prev.map((p) => (p.tempId === item.tempId ? { ...p, status: "failed" } : p)),
      );
    }
  };

  const handlePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !room) return;
    const blob = await compressImage(file);
    const item: PendingMedia = {
      tempId: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      payload: { kind: "image", url: URL.createObjectURL(blob), maxViews: 0 },
      status: "uploading",
      blob,
      filename: "photo.jpg",
      contentType: "image/jpeg",
    };
    setPendingMedia((prev) => [...prev, item]);
    void attemptUpload(item);
  };

  return (
    <div className="hub-chat-bg flex min-h-screen flex-col">
      {/* Header */}
      <header className="glass-bar sticky top-0 z-30 flex items-center gap-3 border-b border-border/60 px-3 py-2.5">
        <Link to="/hub" className="text-gold" aria-label="Back">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <Avatar name={name} url={null} size={38} />
        <div className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate font-heading text-[15px] font-semibold text-foreground">{name}</span>
          <span className="text-[10px] text-muted-foreground">{room ? "Private room" : "No room yet"}</span>
        </div>
        <button
          className="text-gold disabled:opacity-40"
          aria-label="Search messages"
          disabled={!room}
          onClick={() => {
            setSearchOpen((v) => !v);
            setSearchQ("");
          }}
        >
          <Search className="h-5 w-5" />
        </button>
        <button
          className="relative text-gold disabled:opacity-40"
          aria-label="Starred messages"
          disabled={!room}
          onClick={() => setStarOpen(true)}
        >
          <Star className="h-5 w-5" />
          {extras.starred.length > 0 && (
            <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--gold)] px-1 text-[9px] font-bold text-black">
              {extras.starred.length}
            </span>
          )}
        </button>
        <button
          className="text-gold disabled:opacity-40"
          aria-label="Call"
          disabled={!room}
          onClick={() => setCall({ video: false })}
        >
          <Phone className="h-5 w-5" />
        </button>
        <button
          className="text-gold disabled:opacity-40"
          aria-label="Video"
          disabled={!room}
          onClick={() => setCall({ video: true })}
        >
          <Video className="h-5 w-5" />
        </button>
        <div className="relative shrink-0">
          <button
            className="text-gold disabled:opacity-40"
            aria-label="More options"
            disabled={!room}
            onClick={() => setMenuOpen((v) => !v)}
          >
            <MoreVertical className="h-5 w-5" />
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setMenuOpen(false)} />
              <div className="premium-sheet absolute right-0 top-8 z-50 w-52 overflow-hidden rounded-2xl border border-border py-1.5">
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    setSettingsOpen(true);
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-foreground hover:bg-white/5"
                >
                  <WallpaperIcon className="h-4 w-4 text-gold" />
                  Chat settings
                </button>
                <button
                  onClick={() => {
                    toggleArchived(id);
                    setPrefsTick((t) => t + 1);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-foreground hover:bg-white/5"
                >
                  <Archive className="h-4 w-4 text-gold" />
                  {archived ? "Unarchive chat" : "Archive chat"}
                </button>
                <button
                  onClick={() => {
                    toggleIgnored(id);
                    setPrefsTick((t) => t + 1);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-foreground hover:bg-white/5"
                >
                  <BellOff className="h-4 w-4 text-gold" />
                  {ignored ? "Un-ignore (unmute)" : "Ignore (mute)"}
                </button>
                <button
                  onClick={() => {
                    toggleBlocked(id);
                    setPrefsTick((t) => t + 1);
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-red-400 hover:bg-red-500/10"
                >
                  <Ban className="h-4 w-4" />
                  {blocked ? "Unblock" : "Block"}
                </button>
                <button
                  onClick={() => {
                    setExtras((p) => ({ ...p, disappearing: !p.disappearing }));
                    setMenuOpen(false);
                    showToast(
                      extras.disappearing
                        ? "Disappearing messages off"
                        : "Disappearing messages on — older than 24h hidden",
                    );
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-foreground hover:bg-white/5"
                >
                  <Clock className="h-4 w-4 text-gold" />
                  Disappearing messages {extras.disappearing ? "· On" : "· Off"}
                </button>
                <button
                  onClick={() => {
                    setMenuOpen(false);
                    exportChat();
                  }}
                  className="flex w-full items-center gap-2.5 px-4 py-2.5 text-left text-[13px] text-foreground hover:bg-white/5"
                >
                  <Download className="h-4 w-4 text-gold" />
                  Export chat (.txt)
                </button>
              </div>
            </>
          )}
        </div>
      </header>

      {/* In-chat search bar */}
      {searchOpen && (
        <div className="glass-bar sticky top-[57px] z-20 flex items-center gap-2 border-b border-border/40 px-3 py-2">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input
            autoFocus
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Search in this chat…"
            className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
          />
          {searchNeedle && (
            <span className="shrink-0 text-[11px] font-medium text-gold">
              {matchCount} result{matchCount === 1 ? "" : "s"}
            </span>
          )}
          <button
            onClick={() => {
              setSearchOpen(false);
              setSearchQ("");
            }}
            aria-label="Close search"
            className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-white/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Pinned message banner */}
      {pinnedMsg && (
        <div className="sticky top-[57px] z-10 flex items-center gap-2 border-b border-border/40 bg-black/50 px-3 py-2 backdrop-blur">
          <button
            onClick={() =>
              document
                .getElementById(`msg-${pinnedMsg.id}`)
                ?.scrollIntoView({ behavior: "smooth", block: "center" })
            }
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <span className="text-sm">📌</span>
            <span className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-wide text-gold">
                Pinned message
              </span>
              <span className="block truncate text-xs text-foreground/90">
                {isDeleted(pinnedMsg.content)
                  ? "This message was deleted"
                  : extractReply(pinnedMsg.content).body}
              </span>
            </span>
          </button>
          <button
            onClick={() => setExtras((p) => ({ ...p, pinnedId: null }))}
            aria-label="Unpin"
            className="shrink-0 rounded-full p-1 text-muted-foreground hover:bg-white/5"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Polls strip — horizontal cards above the message list */}
      {extras.polls.length > 0 && (
        <div className="flex gap-2.5 overflow-x-auto border-b border-border/40 px-3 py-2.5 [scrollbar-width:none]">
          {extras.polls.map((pl) => {
            const total = pl.votes.reduce((a, b) => a + b, 0);
            return (
              <div key={pl.id} className="glass-card w-60 shrink-0 rounded-2xl p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gold">📊 Poll</p>
                <p className="mt-0.5 line-clamp-2 text-[13px] font-semibold text-foreground">{pl.question}</p>
                <div className="mt-2 space-y-1.5">
                  {pl.options.map((opt, oi) => {
                    const pct = total > 0 ? Math.round(((pl.votes[oi] ?? 0) / total) * 100) : 0;
                    const mineVote = pl.myVote === oi;
                    return (
                      <button
                        key={oi}
                        onClick={() => votePoll(pl.id, oi)}
                        className={`relative w-full overflow-hidden rounded-xl border px-2.5 py-1.5 text-left text-xs ${
                          mineVote ? "border-[var(--gold)] text-white" : "border-white/10 text-foreground/85"
                        }`}
                      >
                        <span
                          className="absolute inset-y-0 left-0 bg-[var(--gold)]/25"
                          style={{ width: `${pct}%` }}
                        />
                        <span className="relative flex items-center justify-between gap-2">
                          <span className="truncate">{opt}</span>
                          <span className="shrink-0 font-semibold">{pct}%</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1.5 text-[10px] text-muted-foreground">
                  {total} vote{total === 1 ? "" : "s"}
                  {pl.myVote !== null ? " · tap to change" : " · tap to vote"}
                </p>
              </div>
            );
          })}
        </div>
      )}

      {/* Messages */}
      <div
        className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3 pb-24"
        style={wpCss ? { background: wpCss } : undefined}
      >
        {extras.disappearing && (
          <div className="flex justify-center py-1.5">
            <span className="rounded-full bg-black/45 px-3 py-1 text-[10px] font-medium tracking-wide text-white/75 backdrop-blur">
              ⏳ Disappearing messages on — messages older than 24 hours are hidden
            </span>
          </div>
        )}
        {visibleMessages.map((m, idx, arr) => {
          const mine = m.sender_id === myId;
          const deleted = isDeleted(m.content);
          const { reply, body } = extractReply(m.content);
          const mediaPayload = !deleted && isMedia(body) ? decodeMedia(body) : null;
          const prevMsg = idx > 0 ? arr[idx - 1] : null;
          const showDaySep = !prevMsg || dayKey(prevMsg.created_at) !== dayKey(m.created_at);
          const reaction = extras.reactions[m.id];
          const dimmed =
            searchOpen &&
            !!searchNeedle &&
            !deleted &&
            !body.toLowerCase().includes(searchNeedle);
          return (
            <Fragment key={m.id}>
              {showDaySep && (
                <div className="flex justify-center py-1.5">
                  <span className="rounded-full bg-black/45 px-3 py-1 text-[10px] font-medium tracking-wide text-white/75 backdrop-blur">
                    {dayLabel(m.created_at)}
                  </span>
                </div>
              )}
              <div
                id={`msg-${m.id}`}
                className={`flex ${mine ? "justify-end" : "justify-start"} ${dimmed ? "opacity-30" : ""}`}
              >
                <div className="relative max-w-[78%]">
                <div
                  onTouchStart={() => { if (!deleted) armLongPress(m); }}
                  onTouchMove={clearLongPress}
                  onTouchEnd={clearLongPress}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    if (!deleted) setActionMsg(m);
                  }}
                  className={`px-3 py-2 text-sm ${
                    deleted
                      ? "rounded-2xl border border-dashed border-border/70 text-muted-foreground"
                      : mine
                        ? "ember-msg ember-msg-unseen text-white"
                        : "hub-bubble-theirs rounded-2xl rounded-bl-md text-foreground"
                  }`}
                >
                  {deleted ? (
                    <p className="flex items-center gap-1.5 text-[13px] italic">
                      <Ban className="h-3.5 w-3.5 shrink-0" /> This message was deleted
                    </p>
                  ) : mediaPayload ? (
                    <MediaBubble messageId={m.id} media={mediaPayload} mine={mine} />
                  ) : (
                    <>
                      {reply && (
                        <div className="mb-1 rounded-lg bg-black/20 px-2 py-1 text-[11px] leading-snug opacity-90">
                          <span className="font-semibold">{reply.authorName}</span>
                          <span className="block truncate opacity-80">{reply.preview}</span>
                        </div>
                      )}
                      <p className="whitespace-pre-wrap break-words">{body}</p>
                    </>
                  )}
                  <span
                    className={`mt-0.5 block text-right text-[10px] ${
                      mine ? "text-white/75" : "text-muted-foreground"
                    }`}
                  >
                    {new Date(m.created_at).toLocaleTimeString("en-US", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                </div>
                {reaction && !deleted && (
                  <span
                    className={`absolute -bottom-2 z-10 flex h-5 min-w-5 items-center justify-center rounded-full bg-black/80 px-1 text-[11px] ring-1 ring-white/20 backdrop-blur ${
                      mine ? "left-1" : "right-1"
                    }`}
                  >
                    {reaction}
                  </span>
                )}
                </div>
              </div>
            </Fragment>
          );
        })}
        {pendingMedia.map((p) => (
          <div key={p.tempId} className="flex justify-end">
            <div className="ember-msg ember-msg-unseen relative max-w-[78%] px-3 py-2 text-white">
              <MediaBubble messageId={p.tempId} media={p.payload} mine />
              {p.status === "uploading" ? (
                <span className="mt-1 flex items-center justify-end gap-1.5 text-[10px] font-medium text-white/85">
                  <Loader2 className="h-3 w-3 animate-spin" /> Sending…
                </span>
              ) : (
                <span className="mt-1 flex items-center justify-end gap-2 text-[10px] font-medium">
                  <span className="text-white/85">Couldn't send</span>
                  <button
                    onClick={() => {
                      setPendingMedia((prev) =>
                        prev.map((x) => (x.tempId === p.tempId ? { ...x, status: "uploading" } : x)),
                      );
                      void attemptUpload({ ...p, status: "uploading" });
                    }}
                    className="flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 font-semibold text-white"
                  >
                    <RotateCcw className="h-3 w-3" /> Retry
                  </button>
                  <button
                    onClick={() => {
                      setPendingMedia((prev) => prev.filter((x) => x.tempId !== p.tempId));
                      URL.revokeObjectURL(p.payload.url);
                    }}
                    aria-label="Discard"
                    className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              )}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* Scheduled message chips */}
      {extras.scheduled.length > 0 && !blocked && (
        <div
          className="fixed inset-x-0 z-20 space-y-1.5 px-3"
          style={{ bottom: replyTo ? 108 : 62 }}
        >
          {extras.scheduled.map((s) => {
            const secs = Math.max(0, Math.ceil((s.sendAt - Date.now()) / 1000));
            return (
              <div
                key={s.id}
                className="glass-bar flex items-center gap-2 rounded-full border border-border/50 py-1.5 pl-3.5 pr-1.5"
              >
                <Clock className="h-3.5 w-3.5 shrink-0 text-gold" />
                <span className="min-w-0 flex-1 truncate text-xs text-foreground">{s.text}</span>
                <span className="shrink-0 text-[11px] font-semibold text-gold">
                  {secs >= 60 ? `${Math.floor(secs / 60)}m ${secs % 60}s` : `${secs}s`}
                </span>
                <button
                  onClick={() =>
                    setExtras((p) => ({ ...p, scheduled: p.scheduled.filter((x) => x.id !== s.id) }))
                  }
                  aria-label="Cancel scheduled message"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 text-white"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Reply bar */}
      {replyTo && !blocked && (
        <div className="glass-bar fixed inset-x-0 bottom-[57px] z-20 flex items-center gap-2 border-t border-border/40 px-4 py-2">
          <div className="min-w-0 flex-1 leading-tight">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gold">
              Replying to {replyTo.sender_id === myId ? "yourself" : name}
            </p>
            <p className="truncate text-xs text-muted-foreground">{extractReply(replyTo.content).body}</p>
          </div>
          <button onClick={() => setReplyTo(null)} aria-label="Cancel reply" className="rounded-full p-1 text-muted-foreground hover:bg-white/5">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Composer */}
      {blocked ? (
        <div className="glass-bar fixed inset-x-0 bottom-0 flex items-center justify-between gap-2 border-t border-border/60 px-4 py-3">
          <p className="text-[13px] text-muted-foreground">You blocked this contact. Messages are paused.</p>
          <button
            onClick={() => {
              toggleBlocked(id);
              setPrefsTick((t) => t + 1);
            }}
            className="gold-btn shrink-0 rounded-full px-4 py-2 text-xs font-semibold text-white"
          >
            Unblock
          </button>
        </div>
      ) : (
      <div className="glass-bar fixed inset-x-0 bottom-0 flex items-center gap-2 border-t border-border/60 px-3 py-2.5">
        <button
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gold transition-colors hover:bg-white/5 disabled:opacity-40"
          aria-label="Send photo"
          disabled={!room}
          onClick={() => photoRef.current?.click()}
        >
          <Plus className="h-5 w-5" />
        </button>
        <input ref={photoRef} type="file" accept="image/*" hidden onChange={handlePhoto} />
        <button
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gold transition-colors hover:bg-white/5 disabled:opacity-40"
          aria-label="Create poll"
          disabled={!room}
          onClick={() => setPollOpen(true)}
        >
          <BarChart3 className="h-5 w-5" />
        </button>
        <button
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-gold transition-colors hover:bg-white/5 disabled:opacity-40"
          aria-label="Schedule message"
          disabled={!room}
          onClick={() => setSchedOpen(true)}
        >
          <Clock className="h-5 w-5" />
        </button>
        <input
          value={text}
          onChange={(e) => onComposerChange(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
          placeholder="Type a message…"
          className="min-w-0 flex-1 rounded-full border border-border/60 bg-card/60 px-4 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-gold"
        />
        <button
          onClick={send}
          aria-label="Send"
          className="gold-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white"
        >
          <Send className="h-4 w-4" />
        </button>
      </div>
      )}

      {/* Long-press message actions */}
      {actionMsg && (
        <MessageActionSheet
          mine={actionMsg.sender_id === myId}
          canCopy={!isMedia(extractReply(actionMsg.content).body)}
          onReply={() => setReplyTo(actionMsg)}
          onCopy={() => {
            try {
              void navigator.clipboard?.writeText(extractReply(actionMsg.content).body);
            } catch {
              /* ignore */
            }
          }}
          onReact={(emoji) => {
            setExtras((p) => ({ ...p, reactions: { ...p.reactions, [actionMsg.id]: emoji } }));
            awardXp(2, 0, "react");
          }}
          onStar={() => {
            setExtras((p) => ({
              ...p,
              starred: p.starred.includes(actionMsg.id)
                ? p.starred.filter((s) => s !== actionMsg.id)
                : [...p.starred, actionMsg.id],
            }));
            showToast(extras.starred.includes(actionMsg.id) ? "Star removed" : "Message starred ⭐");
          }}
          starred={extras.starred.includes(actionMsg.id)}
          onPin={() => {
            setExtras((p) => ({ ...p, pinnedId: actionMsg.id }));
            showToast("Message pinned 📌");
          }}
          infoLine={`Sent ${new Date(actionMsg.created_at).toLocaleTimeString("en-US", {
            hour: "numeric",
            minute: "2-digit",
          })}${room ? ` · Room ${room}` : ""}`}
          onDeleteForMe={() => deleteForMe(actionMsg)}
          onDeleteForEveryone={() => void deleteForEveryone(actionMsg)}
          onClose={() => setActionMsg(null)}
        />
      )}

      {/* Starred messages sheet */}
      {starOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setStarOpen(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="premium-sheet animate-slide-up max-h-[70vh] w-full max-w-md overflow-y-auto rounded-t-[28px] px-4 pb-6 pt-3"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <p className="flex items-center gap-2 px-1 pb-2 font-heading text-[15px] font-semibold text-foreground">
              <Star className="h-4.5 w-4.5 text-gold" /> Starred messages
            </p>
            {starredMsgs.length === 0 ? (
              <p className="px-1 py-4 text-center text-[13px] text-muted-foreground">
                No starred messages yet — long-press a message and tap Star.
              </p>
            ) : (
              <div className="space-y-1.5">
                {starredMsgs.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setStarOpen(false)}
                    className="block w-full rounded-2xl bg-white/5 px-3.5 py-2.5 text-left ring-1 ring-white/10"
                  >
                    <span className="block truncate text-[13.5px] text-foreground">
                      {isDeleted(m.content)
                        ? "This message was deleted"
                        : isMedia(extractReply(m.content).body)
                          ? "[media]"
                          : extractReply(m.content).body}
                    </span>
                    <span className="mt-0.5 block text-[10.5px] text-muted-foreground">
                      {new Date(m.created_at).toLocaleString("en-IN", {
                        day: "numeric",
                        month: "short",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Create poll sheet */}
      {pollOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setPollOpen(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="premium-sheet animate-slide-up w-full max-w-md rounded-t-[28px] px-4 pb-6 pt-3"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <p className="flex items-center gap-2 px-1 pb-3 font-heading text-[15px] font-semibold text-foreground">
              <BarChart3 className="h-4.5 w-4.5 text-gold" /> Create poll
            </p>
            <input
              value={pollQ}
              onChange={(e) => setPollQ(e.target.value)}
              placeholder="Ask a question…"
              maxLength={120}
              className="w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-[14.5px] text-foreground outline-none placeholder:text-muted-foreground focus:border-[var(--gold)]"
            />
            <div className="mt-2.5 space-y-2">
              {pollOpts.map((opt, i) => (
                <input
                  key={i}
                  value={opt}
                  onChange={(e) =>
                    setPollOpts((p) => p.map((o, oi) => (oi === i ? e.target.value : o)))
                  }
                  placeholder={`Option ${i + 1}`}
                  maxLength={40}
                  className="w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:border-[var(--gold)]"
                />
              ))}
            </div>
            {pollOpts.length < 4 && (
              <button
                onClick={() => setPollOpts((p) => [...p, ""])}
                className="mt-2.5 text-[12.5px] font-semibold text-gold"
              >
                + Add option
              </button>
            )}
            <button onClick={createPoll} className="gold-btn press mt-4 w-full rounded-full py-3 text-sm font-semibold text-white">
              Create Poll
            </button>
          </div>
        </div>
      )}

      {/* Schedule message sheet */}
      {schedOpen && (
        <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={() => setSchedOpen(false)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="premium-sheet animate-slide-up w-full max-w-md rounded-t-[28px] px-4 pb-6 pt-3"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />
            <p className="flex items-center gap-2 px-1 pb-1 font-heading text-[15px] font-semibold text-foreground">
              <Clock className="h-4.5 w-4.5 text-gold" /> Send later
            </p>
            <p className="px-1 pb-3 text-[12px] text-muted-foreground">
              {text.trim() ? `“${text.trim().slice(0, 60)}”` : "Type a message in the composer first."}
            </p>
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "In 1 minute", ms: 60_000 },
                { label: "In 5 minutes", ms: 5 * 60_000 },
                { label: "In 15 minutes", ms: 15 * 60_000 },
                { label: "In 1 hour", ms: 3600_000 },
              ].map((o) => (
                <button
                  key={o.label}
                  onClick={() => scheduleMessage(o.ms)}
                  className="press rounded-2xl bg-white/5 px-3 py-3 text-[13.5px] font-semibold text-foreground ring-1 ring-white/10 hover:bg-white/10"
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 1:1 call (incoming calls for this room ring via the global
          <IncomingCallHost /> in the hub layout) */}
      {call && room && (
        <CallOverlay
          room={room}
          myId={myId}
          peerName={name}
          mode="outgoing"
          video={call.video}
          onClose={() => setCall(null)}
        />
      )}
      {settingsOpen && (
        <ChatSettingsSheet
          room={room}
          myId={myId}
          onClose={() => setSettingsOpen(false)}
          onChanged={() => setWpTick((t) => t + 1)}
        />
      )}

      {/* First-time room overlay */}
      {!room && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/95 px-6 backdrop-blur">
          <div className="ornate-card w-full max-w-sm px-6 py-8 text-center">
            <h3 className="font-heading text-lg font-bold tracking-widest text-gold">PRIVATE ROOM</h3>
            <p className="mt-2 text-xs text-muted-foreground">Create a room or join your partner's code.</p>
            <button onClick={createRoom} className="gold-btn mt-6 w-full rounded-md py-3 text-sm">
              CREATE ROOM
            </button>
            <div className="my-4 text-xs text-muted-foreground">— or —</div>
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Enter 6-digit code"
              inputMode="numeric"
              className="w-full rounded-md border border-border bg-card px-4 py-2 text-center text-sm tracking-widest text-foreground outline-none focus:border-gold"
            />
            <button onClick={joinRoom} className="gold-btn mt-3 w-full rounded-md py-3 text-sm">
              JOIN WITH CODE
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
