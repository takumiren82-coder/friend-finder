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
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { CallOverlay } from "@/components/CallOverlay";
import { MediaBubble } from "@/components/MediaBubble";
import { ChatSettingsSheet } from "@/components/ChatSettingsSheet";
import { decodeMedia, encodeMedia, isMedia, type MediaPayload } from "@/lib/media-msg";
import { compressImage, uploadChatMedia } from "@/lib/chat-media";
import { getWallpaper, wallpaperCss } from "@/lib/chat-theme";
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
  const [text, setText] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [call, setCall] = useState<{ video: boolean } | null>(null);
  const [pendingMedia, setPendingMedia] = useState<PendingMedia[]>([]);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [wpTick, setWpTick] = useState(0);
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
            return [...prev, m];
          });
        },
      )
      .subscribe();

    return () => {
      active = false;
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

  const send = async () => {
    const content = text.trim();
    if (!content || !room) return;
    setText("");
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
              </div>
            </>
          )}
        </div>
      </header>

      {/* Messages */}
      <div
        className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3 pb-24"
        style={wpCss ? { background: wpCss } : undefined}
      >
        {messages.map((m, idx) => {
          const mine = m.sender_id === myId;
          const mediaPayload = isMedia(m.content) ? decodeMedia(m.content) : null;
          const prevMsg = idx > 0 ? messages[idx - 1] : null;
          const showDaySep = !prevMsg || dayKey(prevMsg.created_at) !== dayKey(m.created_at);
          return (
            <Fragment key={m.id}>
              {showDaySep && (
                <div className="flex justify-center py-1.5">
                  <span className="rounded-full bg-black/45 px-3 py-1 text-[10px] font-medium tracking-wide text-white/75 backdrop-blur">
                    {dayLabel(m.created_at)}
                  </span>
                </div>
              )}
              <div className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[78%] px-3 py-2 text-sm ${
                    mine
                      ? "ember-msg ember-msg-unseen text-white"
                      : "hub-bubble-theirs rounded-2xl rounded-bl-md text-foreground"
                  }`}
                >
                  {mediaPayload ? (
                    <MediaBubble messageId={m.id} media={mediaPayload} mine={mine} />
                  ) : (
                    <p className="whitespace-pre-wrap break-words">{m.content}</p>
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

      {/* Composer */}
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
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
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
