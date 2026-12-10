import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Crown,
  Hand,
  Heart,
  Info,
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  ListMusic,
  MonitorPlay,
  Pause,
  Pin,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Send,
  Settings,
  Share2,
  Smile,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { showToast } from "@/lib/toast";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/lib/supabase";
import { YouTubePlayer, type YtHandle } from "@/components/watch/YouTubePlayer";
import { GalleryPlayer } from "@/components/watch/GalleryPlayer";
import { DrivePlayer } from "@/components/watch/DrivePlayer";
import { searchYouTube, type YtVideo } from "@/lib/youtube.functions";
import { useVoiceMesh } from "@/hooks/useVoiceMesh";
import { getMyId, getMyName, getRoom } from "@/lib/identity";
import {
  galleryVideos,
  listGalleryItems,
  pillDate,
  titleOf,
  type GItem,
} from "@/lib/gallery";
import {
  clearHostLocal,
  DEFAULT_SETTINGS,
  driveStreamUrl,
  driveThumbUrl,
  fmtTime,
  getRecent,
  isHostLocal,
  markHost,
  parseDriveId,
  saveRecent,
  videoKind,
  type RoomSettings,
  type WatchChatMsg,
  type WatchVideo,
} from "@/lib/watch";

export const Route = createFileRoute("/hub/watch_/$code")({
  component: WatchRoom,
  head: () => ({
    meta: [
      { title: "Watch Party — EmberChat" },
      { name: "description", content: "Synced YouTube watch party with voice and live chat." },
      { property: "og:title", content: "Watch Party — EmberChat" },
      { property: "og:description", content: "Watch YouTube in perfect sync with friends." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

interface SyncState {
  video: WatchVideo | null;
  time: number;
  playing: boolean;
  at: number;
  host: string;
  settings: RoomSettings;
}

interface Member {
  id: string;
  name: string;
  host: boolean;
  mic: boolean;
  hand: boolean;
}

/** Feature I (Pass 12): one entry in the Pin Song/Video auto-play queue.
 * `text` is the song/video NAME a member pinned from chat; the host's
 * client YouTube-searches it when its turn comes. FIFO — array order IS
 * the play order, synced to everyone over broadcast events. */
interface PinQueueItem {
  id: string;
  text: string;
  by: string;
  byId: string;
}

const DRIFT = 1.1; // seconds of tolerance before we hard-seek

function initials(n: string) {
  return (n || "?").trim().slice(0, 2).toUpperCase();
}

function WatchRoom() {
  const { code } = Route.useParams();
  const navigate = useNavigate();

  const myId = useMemo(() => getMyId(), []);
  const myName = useMemo(() => getMyName() || "Guest", []);
  const recent = useMemo(() => getRecent(code), [code]);
  const [isHost, setIsHost] = useState(() => isHostLocal(code));
  const isHostRef = useRef(isHost);
  isHostRef.current = isHost;

  const [settings, setSettings] = useState<RoomSettings>(recent?.settings ?? DEFAULT_SETTINGS);
  const [video, setVideo] = useState<WatchVideo | null>(recent?.video ?? null);
  const videoRef = useRef(video);
  videoRef.current = video;
  const [fileError, setFileError] = useState(false);
  // True while the Drive player is in preview-embed fallback: the iframe
  // needs the viewer's own taps, so the control shield steps aside.
  const [driveEmbed, setDriveEmbed] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [chat, setChat] = useState<WatchChatMsg[]>([]);
  const [tab, setTab] = useState<"chat" | "members" | "info">("chat");
  const [input, setInput] = useState("");
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [hand, setHand] = useState(false);
  const [theater, setTheater] = useState(false);
  const [showCtl, setShowCtl] = useState(true);
  const [ytError, setYtError] = useState<number | null>(null);
  const [needsTap, setNeedsTap] = useState(true);
  const [invite, setInvite] = useState(false);
  const [hostPanel, setHostPanel] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [reactions, setReactions] = useState<{ id: number; emoji: string }[]>([]);
  const [copied, setCopied] = useState(false);
  const [memberQuery, setMemberQuery] = useState("");
  const [typingFrom, setTypingFrom] = useState<string>("");
  const [videoMuted, setVideoMuted] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  // Pass 12 — Feature H: pinned chat message, tombstoned deletes and the
  // long-press message menu.
  const [pinnedMsg, setPinnedMsg] = useState<WatchChatMsg | null>(null);
  const [deletedIds, setDeletedIds] = useState<ReadonlySet<string>>(new Set());
  const [msgMenu, setMsgMenu] = useState<WatchChatMsg | null>(null);
  const lpTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Pass 12 — Feature I: Pin Song/Video auto-play queue (host-driven).
  const [pinQueue, setPinQueue] = useState<PinQueueItem[]>([]);
  const [nowPinId, setNowPinId] = useState<string | null>(null);
  const [pinTick, setPinTick] = useState(0);
  const nowPinIdRef = useRef<string | null>(null);
  nowPinIdRef.current = nowPinId;
  const pinQueueRef = useRef(pinQueue);
  pinQueueRef.current = pinQueue;
  const pinBusyRef = useRef(false);
  const pinArmedRef = useRef(false);
  const searchYt = useServerFn(searchYouTube);

  const player = useRef<YtHandle>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const ctlTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const readyRef = useRef(false);
  const pendingStart = useRef(false);
  const wantUnmute = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const soundTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const applyingRef = useRef(false);
  const lastStateRef = useRef<SyncState | null>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const stickRef = useRef(true); // chat pinned to the latest message?
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showJump, setShowJump] = useState(false);
  const [ambient, setAmbient] = useState<string | null>(null);

  const voice = useVoiceMesh(code, myId, settings.voiceChat);
  // The room channel effect subscribes once, so it must reach the voice
  // controls through a ref — closing over `voice` directly froze micOn at
  // its first-render value and host "Mute All" never fired.
  const voiceRef = useRef(voice);
  voiceRef.current = voice;

  const link = typeof window !== "undefined" ? `${window.location.origin}/hub/watch/${code}` : "";

  const send = useCallback(
    (event: string, payload: Record<string, unknown>) => {
      chRef.current?.send({ type: "broadcast", event, payload: { from: myId, ...payload } });
    },
    [myId],
  );

  const broadcastState = useCallback(
    (over?: Partial<SyncState>) => {
      if (!isHostRef.current) return;
      const p = player.current;
      const state: SyncState = {
        video,
        time: p?.getTime() ?? 0,
        playing: p?.isPlaying() ?? false,
        at: Date.now(),
        host: myId,
        settings,
        ...over,
      };
      lastStateRef.current = state;
      send("state", state as unknown as Record<string, unknown>);
    },
    [video, myId, settings, send],
  );

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const applyState = useCallback((s: SyncState) => {
    // Stale-state guard: polls can deliver host states out of order when
    // round trips vary, and applying an older state after a newer one
    // yanks the guest backwards (seek/play flip-flop that reads as "sync
    // bahut slow hai"). `at` is the host's clock, so comparing states from
    // the same host is consistent even if this phone's clock differs; a
    // host transfer resets the comparison.
    const prev = lastStateRef.current;
    if (prev && s.host === prev.host && s.at < prev.at) return;
    const p = player.current;
    lastStateRef.current = s;
    setSettings(s.settings ?? DEFAULT_SETTINGS);
    if (s.video) setVideo((v) => (v?.id === s.video?.id ? v : s.video));
    if (!p || !readyRef.current) return;
    const elapsed = s.playing ? Math.max(0, (Date.now() - s.at) / 1000) : 0;
    const target = s.time + elapsed;
    // Source switch (YouTube <-> Private Gallery): the mounted player is
    // still the old component, so don't drive it with the new source. The
    // render swaps the player and the new player's onReady re-applies this
    // state — this pass only mirrors the video + play flag.
    if (s.video && videoKind(s.video) !== videoKind(videoRef.current)) {
      setPlaying(s.playing);
      return;
    }
    applyingRef.current = true;
    if (s.video && s.video.id !== currentVideoId.current) {
      currentVideoId.current = s.video.id;
      p.load(
        (s.video.kind === "gallery" || s.video.kind === "drive") && s.video.url
          ? s.video.url
          : s.video.id,
        target,
      );
      if (!s.playing) setTimeout(() => p.pause(), 400);
    } else {
      if (Math.abs(p.getTime() - target) > DRIFT) p.seek(target, true);
      if (s.playing && !p.isPlaying()) p.play();
      if (!s.playing && p.isPlaying()) p.pause();
    }
    setPlaying(s.playing);
    setTimeout(() => (applyingRef.current = false), 600);
  }, []);
  const currentVideoId = useRef<string | null>(recent?.video?.id ?? null);

  // Guest playback control (Pass 9 fix): when the room allows everyone
  // to play (hostOnlyPlay off), a guest's play / pause / seek / video
  // pick used to change only their own player — broadcastState is
  // host-only and the host ignored guest states, so the guest snapped
  // back to the host's position within ~2s and "Allow Everyone to Play"
  // never actually worked. Guests now send a lightweight "ctl" event;
  // the host (still the single sync authority) applies it to its own
  // player and rebroadcasts the authoritative state to the whole room.
  const handleControl = useCallback(
    (c: { video?: WatchVideo; playing?: boolean; time?: number }) => {
      if (!isHostRef.current) return;
      if (settingsRef.current.hostOnlyPlay) return;
      if (c.video) {
        // Host adopts the guest's pick — the swap effect / onReady path
        // loads it and broadcasts it, like a host pick.
        if (c.video.id !== currentVideoId.current) setVideo(c.video);
        return;
      }
      const p = player.current;
      if (!p || !readyRef.current) return;
      if (typeof c.time === "number" && Math.abs(p.getTime() - c.time) > DRIFT)
        p.seek(c.time, true);
      if (c.playing === true && !p.isPlaying()) p.play();
      if (c.playing === false && p.isPlaying()) p.pause();
      setPlaying(c.playing ?? p.isPlaying());
      broadcastState({
        playing: c.playing,
        time: c.time ?? p.getTime(),
        at: Date.now(),
      });
    },
    [broadcastState],
  );
  const handleControlRef = useRef(handleControl);
  handleControlRef.current = handleControl;

  // Emit a playback change: hosts broadcast authoritative state;
  // guests (when allowed to control) relay it to the host via "ctl".
  const emitState = (over: Partial<SyncState>) => {
    if (isHostRef.current) {
      broadcastState(over);
    } else if (canControl) {
      send("ctl", {
        video: over.video,
        playing: over.playing,
        time: over.time,
      } as Record<string, unknown>);
    }
  };

  // ---- realtime room channel -------------------------------------------
  useEffect(() => {
    if (!code || !myId) return;
    const ch = supabase.channel(`watch:${code}`, {
      config: { broadcast: { self: false }, presence: { key: myId } },
    });
    chRef.current = ch;

    ch.on("presence", { event: "sync" }, () => {
      const st = ch.presenceState() as Record<string, Array<Record<string, unknown>>>;
      const list: Member[] = Object.entries(st).map(([id, metas]) => {
        const m = (metas[0] ?? {}) as Partial<Member>;
        return {
          id,
          name: (m.name as string) || "Guest",
          host: !!m.host,
          mic: !!m.mic,
          hand: !!m.hand,
        };
      });
      list.sort((a, b) => Number(b.host) - Number(a.host) || a.name.localeCompare(b.name));
      setMembers(list);
      // If no host is present and I created the room locally, claim host.
      if (!list.some((m) => m.host) && isHostLocal(code)) setIsHost(true);
    })
      .on("broadcast", { event: "state" }, ({ payload }) => {
        const s = payload as unknown as SyncState;
        if (s.host === myId) return;
        if (isHostRef.current) return;
        applyState(s);
      })
      .on("broadcast", { event: "req" }, () => {
        if (isHostRef.current) broadcastState();
      })
      .on("broadcast", { event: "ctl" }, ({ payload }) => {
        handleControlRef.current(
          payload as { video?: WatchVideo; playing?: boolean; time?: number },
        );
      })
      .on("broadcast", { event: "chat" }, ({ payload }) => {
        const m = payload as unknown as WatchChatMsg;
        setChat((c) => (c.some((x) => x.id === m.id) ? c : [...c, m].slice(-200)));
      })
      // Pass 12 — Feature H: message pin / unpin / delete-for-everyone.
      // Delete is a TOMBSTONE (same pattern as the main chat): the row
      // stays, its text is replaced — nothing is silently vanished.
      .on("broadcast", { event: "chat-pin" }, ({ payload }) => {
        setPinnedMsg(payload as unknown as WatchChatMsg);
      })
      .on("broadcast", { event: "chat-unpin" }, () => {
        setPinnedMsg(null);
      })
      .on("broadcast", { event: "chat-del" }, ({ payload }) => {
        const p = payload as { id: string };
        setDeletedIds((prev) => new Set(prev).add(p.id));
        setPinnedMsg((cur) => (cur && cur.id === p.id ? null : cur));
      })
      // Pass 12 — Feature I: pin-queue sync (add / remove / clear).
      .on("broadcast", { event: "pin-add" }, ({ payload }) => {
        const item = payload as unknown as PinQueueItem;
        setPinQueue((q) => (q.some((i) => i.id === item.id) ? q : [...q, item]));
      })
      .on("broadcast", { event: "pin-remove" }, ({ payload }) => {
        const p = payload as { id: string };
        setPinQueue((q) => q.filter((i) => i.id !== p.id));
        setNowPinId((cur) => (cur === p.id ? null : cur));
      })
      .on("broadcast", { event: "pin-clear" }, () => {
        setPinQueue([]);
        setNowPinId(null);
      })
      // Pass 12 — Feature G: host transfer. Only the named member claims
      // host; everyone else sees it through the presence host-flag.
      .on("broadcast", { event: "host-transfer" }, ({ payload }) => {
        const p = payload as { to: string; name: string };
        if (p.to === myId) {
          setIsHost(true);
          markHost(code);
          showToast("Tum ab is room ke host ho 👑");
        }
      })
      .on("broadcast", { event: "react" }, ({ payload }) => {
        const p = payload as { emoji: string };
        setReactions((r) => [...r, { id: Date.now() + Math.random(), emoji: p.emoji }]);
      })
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const p = payload as { name: string };
        setTypingFrom(p.name);
        setTimeout(() => setTypingFrom(""), 2200);
      })
      .on("broadcast", { event: "muteall" }, () => {
        if (voiceRef.current.micOn) void voiceRef.current.toggleMic();
      });

    void ch.subscribe(async (status) => {
      if (status !== "SUBSCRIBED") return;
      await ch.track({ name: myName, host: isHostRef.current, mic: false, hand: false });
      if (isHostRef.current) broadcastState();
      else send("req", {});
    });

    return () => {
      supabase.removeChannel(ch);
      chRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, myId]);

  // keep presence metadata fresh
  useEffect(() => {
    void chRef.current?.track({ name: myName, host: isHost, mic: voice.micOn, hand });
  }, [myName, isHost, voice.micOn, hand]);

  // host heartbeat keeps everyone locked to the same second
  useEffect(() => {
    if (!isHost) return;
    const t = setInterval(() => broadcastState(), 1500);
    return () => clearInterval(t);
  }, [isHost, broadcastState]);

  // guests: nudge back into sync using the last known host state
  useEffect(() => {
    if (isHost) return;
    const t = setInterval(() => {
      const s = lastStateRef.current;
      const p = player.current;
      if (!s || !p || !readyRef.current || applyingRef.current || needsTap) return;
      const target = s.time + (s.playing ? (Date.now() - s.at) / 1000 : 0);
      if (Math.abs(p.getTime() - target) > DRIFT) p.seek(target, true);
      if (s.playing && !p.isPlaying()) p.play();
      if (!s.playing && p.isPlaying()) p.pause();
    }, 2000);
    return () => clearInterval(t);
  }, [isHost, needsTap]);

  // progress ticker
  useEffect(() => {
    const t = setInterval(() => {
      const p = player.current;
      if (!p) return;
      setCur(p.getTime());
      setDur(p.getDuration());
    }, 500);
    return () => clearInterval(t);
  }, []);

  // WhatsApp-style chat scrolling: follow new messages only while the user
  // is already at (or near) the bottom, or when they sent the message
  // themselves. Scrolling up to read history never yanks them back down —
  // a "new messages" pill appears instead. We scroll the chat container
  // itself, never scrollIntoView (which dragged the whole page along and
  // fought the user on every incoming message).
  useEffect(() => {
    const el = chatScrollRef.current;
    const last = chat[chat.length - 1];
    if (!el || !last) return;
    if (last.from === myId || stickRef.current) {
      el.scrollTop = el.scrollHeight;
      setShowJump(false);
    } else {
      setShowJump(true);
    }
  }, [chat, myId]);

  // The chat pane remounts when the user returns from another tab — restore
  // the pinned-to-bottom position they left.
  useEffect(() => {
    if (tab !== "chat") return;
    const el = chatScrollRef.current;
    if (el && stickRef.current) el.scrollTop = el.scrollHeight;
  }, [tab]);

  const onChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 90;
    stickRef.current = nearBottom;
    if (nearBottom) setShowJump(false);
  };

  const jumpToLatest = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    stickRef.current = true;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    setShowJump(false);
  };

  // Ambient theme: sample the playing video's thumbnail once per video to
  // tint the chat backdrop (the heavily blurred thumbnail layer behind the
  // messages does the rest). Runs on media change only — no per-frame work.
  useEffect(() => {
    setAmbient(null);
    const thumb = video?.thumb;
    if (!thumb) return;
    let dead = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        c.width = 12;
        c.height = 12;
        const g = c.getContext("2d");
        if (!g) return;
        g.drawImage(img, 0, 0, 12, 12);
        const d = g.getImageData(0, 0, 12, 12).data;
        let r = 0;
        let gn = 0;
        let b = 0;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) {
          r += d[i];
          gn += d[i + 1];
          b += d[i + 2];
          n += 1;
        }
        if (!dead && n > 0) {
          setAmbient(`rgb(${Math.round(r / n)}, ${Math.round(gn / n)}, ${Math.round(b / n)})`);
        }
      } catch {
        /* thumbnail not CORS-readable — the blurred layer still themes the chat */
      }
    };
    img.src = thumb;
    return () => {
      dead = true;
    };
  }, [video]);

  // save room in recents whenever the video changes
  useEffect(() => {
    if (!video) return;
    saveRecent({ code, name: settings.name, video, at: Date.now(), host: isHost, settings });
  }, [video, code, settings, isHost]);

  // clean up floating reactions
  useEffect(() => {
    if (reactions.length === 0) return;
    const t = setTimeout(() => setReactions((r) => r.slice(1)), 1800);
    return () => clearTimeout(t);
  }, [reactions]);

  const canControl = isHost || !settings.hostOnlyPlay;

  // Controls auto-hide like YouTube. Pass a short delay right after pressing
  // play so the button disappears almost instantly.
  const bumpCtl = useCallback((ms = 2600) => {
    setShowCtl(true);
    if (ctlTimer.current) clearTimeout(ctlTimer.current);
    ctlTimer.current = setTimeout(() => setShowCtl(false), ms);
  }, []);

  // Force real sound: browsers only allow muted autoplay, so we keep asking to
  // unmute (at full volume) until YouTube reports the player is audible.
  const forceSound = useCallback(() => {
    if (soundTimer.current) clearInterval(soundTimer.current);
    let tries = 0;
    const tick = () => {
      const p = player.current;
      tries += 1;
      if (!p) return;
      p.unMute();
      p.setVolume(100);
      const muted = p.isMuted();
      setVideoMuted(muted);
      if (!muted || tries > 16) {
        if (soundTimer.current) clearInterval(soundTimer.current);
        soundTimer.current = null;
      }
    };
    tick();
    soundTimer.current = setInterval(tick, 250);
  }, []);

  useEffect(() => {
    bumpCtl();
    return () => {
      if (ctlTimer.current) clearTimeout(ctlTimer.current);
      if (soundTimer.current) clearInterval(soundTimer.current);
    };
  }, [bumpCtl]);

  // Keep controls pinned while paused, auto-hide while playing.
  useEffect(() => {
    if (needsTap) return;
    if (!playing) {
      if (ctlTimer.current) clearTimeout(ctlTimer.current);
      setShowCtl(true);
    }
  }, [playing, needsTap]);

  // Watchdog: if the room state says "playing" but the player stalled, resume.
  useEffect(() => {
    if (needsTap) return;
    const t = setInterval(() => {
      const p = player.current;
      if (!p || !readyRef.current || applyingRef.current) return;
      if (playing && !p.isPlaying()) p.play();
    }, 2500);
    return () => clearInterval(t);
  }, [playing, needsTap]);

  useEffect(() => setYtError(null), [video?.id]);
  useEffect(() => setFileError(false), [video?.id]);
  useEffect(() => setDriveEmbed(false), [video?.id]);

  // real fullscreen + landscape rotation, like YouTube
  const enterFs = useCallback(async () => {
    const el = shellRef.current;
    setTheater(true);
    bumpCtl();
    try {
      await el?.requestFullscreen?.();
    } catch {
      /* ignore */
    }
    try {
      await (
        screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }
      ).lock?.("landscape");
    } catch {
      /* desktop / unsupported */
    }
  }, [bumpCtl]);

  const exitFs = useCallback(async () => {
    try {
      (screen.orientation as ScreenOrientation & { unlock?: () => void }).unlock?.();
    } catch {
      /* ignore */
    }
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      /* ignore */
    }
    setTheater(false);
  }, []);

  useEffect(() => {
    const h = () => setTheater(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  const togglePlay = () => {
    const p = player.current;
    if (!p || !canControl) return;
    if (p.isPlaying()) {
      p.pause();
      setPlaying(false);
      setShowCtl(true);
      emitState({ playing: false, time: p.getTime(), at: Date.now() });
    } else {
      p.play();
      forceSound();
      setPlaying(true);
      bumpCtl(700);
      emitState({ playing: true, time: p.getTime(), at: Date.now() });
    }
  };

  const skip = (delta: number) => {
    const p = player.current;
    if (!p || !canControl) return;
    const t = Math.max(0, p.getTime() + delta);
    p.seek(t, true);
    setCur(t);
    emitState({ time: t, at: Date.now(), playing: p.isPlaying() });
  };

  const scrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const p = player.current;
    if (!p || !canControl) return;
    const t = Number(e.target.value);
    p.seek(t, true);
    setCur(t);
    emitState({ time: t, at: Date.now(), playing: p.isPlaying() });
  };

  const sendChat = () => {
    const text = input.trim();
    if (!text) return;
    const msg: WatchChatMsg = {
      id: `${myId}-${Date.now()}`,
      from: myId,
      name: myName,
      text,
      at: Date.now(),
    };
    stickRef.current = true; // my own message always lands me at the bottom
    setChat((c) => [...c, msg].slice(-200));
    send("chat", msg as unknown as Record<string, unknown>);
    setInput("");
  };

  // ---- Pass 12: Feature H (message pin/delete) + Feature I (pin queue)
  const pinMessage = (m: WatchChatMsg) => {
    setPinnedMsg(m);
    send("chat-pin", m as unknown as Record<string, unknown>);
    setMsgMenu(null);
    showToast("Message pin ho gaya 📌");
  };
  const unpinMessage = () => {
    setPinnedMsg(null);
    send("chat-unpin", {});
    setMsgMenu(null);
  };
  const deleteMessage = (m: WatchChatMsg) => {
    setDeletedIds((prev) => new Set(prev).add(m.id));
    setPinnedMsg((cur) => (cur && cur.id === m.id ? null : cur));
    send("chat-del", { id: m.id });
    setMsgMenu(null);
    showToast("Message delete ho gaya");
  };
  /** Feature I: chat message ke text ko gaane/video ki request banke
   * pin-queue mein daalo. Queue sabko dikhti hai, number ke hisaab se
   * host ka player ise auto-play karega. */
  const pinSongFromMsg = (m: WatchChatMsg) => {
    const item: PinQueueItem = { id: `pin-${m.id}`, text: m.text, by: m.name, byId: m.from };
    setPinQueue((q) => (q.some((i) => i.id === item.id) ? q : [...q, item]));
    send("pin-add", item as unknown as Record<string, unknown>);
    setMsgMenu(null);
    showToast("Pin Queue mein add ho gaya 🎵");
  };
  const hostRemovePin = (id: string) => {
    setPinQueue((q) => q.filter((i) => i.id !== id));
    if (nowPinIdRef.current === id) setNowPinId(null);
    send("pin-remove", { id });
  };
  const hostClearPins = () => {
    setPinQueue([]);
    setNowPinId(null);
    send("pin-clear", {});
    showToast("Pin Queue clear ho gayi");
  };

  // ---- Pass 12: Feature G — hosting kisi aur member ko do. Ek tap:
  // naya host broadcast se claim karta hai, main apna local claim
  // chhod deta hoon; presence ka host-flag sabko realtime bata deta hai.
  const transferHost = (m: Member) => {
    send("host-transfer", { to: m.id, name: m.name });
    clearHostLocal(code);
    setIsHost(false);
    showToast(`${m.name} ab host hai 👑`);
  };

  const react = (emoji: string) => {
    setReactions((r) => [...r, { id: Date.now() + Math.random(), emoji }]);
    send("react", { emoji });
  };

  // Host: actually start playback. We mute first because mobile browsers block
  // unmuted programmatic playback (that's what left the thumbnail frozen), then
  // unmute as soon as the video reports "playing".
  const hostStart = useCallback(() => {
    const p = player.current;
    if (!p || !video) return;
    wantUnmute.current = true;
    p.mute();
    if (currentVideoId.current !== video.id) {
      currentVideoId.current = video.id;
      p.load(
        (video.kind === "gallery" || video.kind === "drive") && video.url
          ? video.url
          : video.id,
        0,
      );
    }
    p.play();
    setPlaying(true);
    broadcastState({ playing: true, time: p.getTime(), at: Date.now() });
    // retry once if the browser swallowed the first play() call
    if (retryTimer.current) clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => {
      const pp = player.current;
      if (pp && !pp.isPlaying()) {
        pp.mute();
        pp.play();
      }
    }, 1200);
  }, [video, broadcastState]);

  const startWatching = () => {
    setNeedsTap(false);
    if (!readyRef.current) {
      pendingStart.current = true;
      return;
    }
    if (isHostRef.current) {
      hostStart();
      return;
    }
    wantUnmute.current = true;
    player.current?.mute();
    const s = lastStateRef.current;
    if (s) applyState(s);
    else send("req", {});
    setTimeout(() => forceSound(), 900);
  };

  // Start a freshly picked video (either source) for the whole room. When
  // the mounted player already matches the new video's source we can load
  // it immediately; on a source switch the player component swaps and its
  // onReady (plus the host swap effect below) starts + broadcasts it.
  const startPickedVideo = (next: WatchVideo) => {
    setSearchOpen(false);
    const sameKind = videoKind(videoRef.current) === videoKind(next);
    setVideo(next);
    setNeedsTap(false);
    const p = player.current;
    if (p && readyRef.current && sameKind) {
      currentVideoId.current = next.id;
      wantUnmute.current = true;
      p.mute();
      p.load(
        (next.kind === "gallery" || next.kind === "drive") && next.url ? next.url : next.id,
        0,
      );
      p.play();
      setPlaying(true);
      emitState({ video: next, playing: true, time: 0, at: Date.now() });
    } else if (!isHostRef.current) {
      // Guest pick on a source switch / not-ready player: nothing was
      // loaded locally yet (the player component swaps first) — still
      // relay the pick so the host adopts and broadcasts it.
      emitState({ video: next, playing: true, time: 0, at: Date.now() });
    }
  };
  // The pin-queue engine (below) fires from effects, so it reaches the
  // picker through a ref — same pattern as handleControlRef.
  const startPickedRef = useRef(startPickedVideo);
  startPickedRef.current = startPickedVideo;

  const pickVideo = (v: YtVideo) => {
    startPickedVideo({
      id: v.id,
      title: v.title,
      channel: v.channel,
      duration: v.duration,
      views: v.views,
      thumb: v.thumb,
      kind: "youtube",
    });
  };

  // Host swaps the video after the party started → load + play it right away.
  useEffect(() => {
    if (!isHost || needsTap || !video || !readyRef.current) return;
    if (currentVideoId.current === video.id) return;
    hostStart();
    broadcastState({ video, playing: true, time: 0, at: Date.now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video?.id, isHost, needsTap]);

  // ---- Pass 12, Feature I: pin-queue auto-play engine (host-only) ----
  // Koi bhi video KHATAM ho (YouTube state 0 / file player ended — teeno
  // players ek hi code bhejte hain) to: agar khatam hua video pin-queue
  // ka tha, use queue se hatao aur agla number arm karo; agar queue
  // khaali nahi hai aur koi manual video khatam hua hai, tab bhi queue
  // aage badhao. Engine manual picks ko hijack NAHI karta — wo sirf
  // (a) pin khatam hone par, ya (b) jab koi video hi nahi chal raha ho,
  // tabhi head ko search karke play karta hai.
  const handleMediaEnded = useCallback(() => {
    if (!isHostRef.current) return;
    const cur = nowPinIdRef.current;
    if (cur) {
      setPinQueue((q) => q.filter((i) => i.id !== cur));
      send("pin-remove", { id: cur });
      setNowPinId(null);
      pinArmedRef.current = true;
    } else if (pinQueueRef.current.length > 0) {
      pinArmedRef.current = true;
    } else {
      return;
    }
    setPinTick((t) => t + 1);
  }, [send]);
  const handleMediaEndedRef = useRef(handleMediaEnded);
  handleMediaEndedRef.current = handleMediaEnded;

  useEffect(() => {
    if (!isHost || needsTap || nowPinId || pinBusyRef.current) return;
    const head = pinQueue[0];
    if (!head) return;
    // Manual video chal raha hai aur pin khatam hone ka signal nahi
    // aaya — engine beech mein nahi ghusega.
    if (!pinArmedRef.current && videoRef.current) return;
    pinBusyRef.current = true;
    void searchYt({ data: { q: head.text } })
      .then((res) => {
        pinBusyRef.current = false;
        const v = res.videos?.[0];
        if (v) {
          pinArmedRef.current = false;
          setNowPinId(head.id);
          startPickedRef.current({
            id: v.id,
            title: v.title,
            channel: v.channel,
            duration: v.duration,
            views: v.views,
            thumb: v.thumb,
            kind: "youtube",
          });
        } else {
          // Is naam ka koi video nahi mila — item hata ke agla try karo.
          pinArmedRef.current = true;
          setPinQueue((q) => q.filter((i) => i.id !== head.id));
          send("pin-remove", { id: head.id });
          setPinTick((t) => t + 1);
        }
      })
      .catch(() => {
        pinBusyRef.current = false;
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHost, needsTap, nowPinId, pinQueue, pinTick, searchYt, send]);

  useEffect(
    () => () => {
      if (retryTimer.current) clearTimeout(retryTimer.current);
    },
    [],
  );

  const leave = () => {
    setLeaving(true);
    setTimeout(() => void navigate({ to: "/hub/watch" }), 1400);
  };

  const onPlayerReady = () => {
    readyRef.current = true;
    const startNow = pendingStart.current || !needsTap;
    pendingStart.current = false;
    if (isHostRef.current) {
      if (startNow) hostStart();
      return;
    }
    const s = lastStateRef.current;
    if (s) applyState(s);
    else send("req", {});
  };

  const onPlayerState = (state: number) => {
    // Feature I: state 0 = ended (teeno players ka ek hi code) — pin
    // queue ko aage badhao.
    if (state === 0) handleMediaEndedRef.current();
    if (state === 1) {
      if (wantUnmute.current) {
        wantUnmute.current = false;
        forceSound();
      }
      bumpCtl(900);
    }
    if (applyingRef.current) return;
    if (isHostRef.current) {
      if (state === 1) {
        setPlaying(true);
        broadcastState({ playing: true, time: player.current?.getTime() ?? 0, at: Date.now() });
      } else if (state === 2) {
        setPlaying(false);
        setShowCtl(true);
        broadcastState({ playing: false, time: player.current?.getTime() ?? 0, at: Date.now() });
      } else if (state === 3) {
        // buffering — if we were meant to be playing, keep nudging it along
        setTimeout(() => {
          const p = player.current;
          if (p && !p.isPlaying() && playing) p.play();
        }, 1500);
      }
    } else if (settings.hostOnlyPlay) {
      // Guests can't change playback — snap straight back to host state.
      const s = lastStateRef.current;
      if (s) applyState(s);
    }
  };

  const filteredMembers = members.filter((m) =>
    m.name.toLowerCase().includes(memberQuery.toLowerCase()),
  );

  return (
    <div className="flex min-h-screen flex-col bg-[#050304] text-neutral-100">
      {/* Feature F (Pass 12): POORI screen ka ambient glass background —
          jo video chal rahi hai wahi halki blur hoke har jagah (chat ke
          peeche bhi) phaili rehti hai. SAKHT RULE: object-cover hi
          chalega — kaali patti / letterbox bilkul nahi.
          • Gallery (file) video: asal <video> ki ek muted background
            copy chalti hai — wahi action, dhundla.
          • YouTube / Drive: iframe ke frames cross-origin se nahi mil
            sakte, isliye usi video ke thumbnail ka blurred version. */}
      <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        {video && videoKind(video) === "gallery" && video.url ? (
          <video
            key={video.id}
            src={video.url}
            muted
            playsInline
            autoPlay
            loop
            className="h-full w-full scale-110 object-cover opacity-45 blur-2xl saturate-150"
          />
        ) : video?.thumb ? (
          <img
            key={video.id}
            src={video.thumb.replace("hqdefault", "mqdefault")}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full scale-125 object-cover opacity-40 blur-2xl saturate-150"
          />
        ) : null}
        <div className="absolute inset-0 bg-[#050304]/55" />
        {ambient && (
          <div
            className="absolute inset-0 transition-[background] duration-700"
            style={{
              background: `radial-gradient(110% 80% at 50% 0%, ${ambient.replace("rgb", "rgba").replace(")", ", 0.28)")} 0%, transparent 65%)`,
            }}
          />
        )}
      </div>
      {/* header */}
      {!theater && (
        <header className="relative z-10 flex items-center gap-3 px-4 pb-2 pt-4">
          <button onClick={leave} className="text-neutral-300">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate font-heading text-[15.5px] font-semibold">{settings.name} 🍿</p>
            <p className="text-[11.5px] text-neutral-500">{members.length || 1} members</p>
          </div>
          {/* Pass 11 — header wala Maximize2 fullscreen button HIDDEN
              (hide-don't-delete): player ke bottom-right wala YouTube-style
              toggle hi ekmatra fullscreen button hai — user ka order tha
              ek jaise do button nahi rahenge.
          {false && (
            <button onClick={() => void enterFs()} className="text-neutral-300">
              <Maximize2 className="h-[18px] w-[18px]" />
            </button>
          )}
          */}
          <button onClick={() => setHostPanel(true)} className="text-neutral-300">
            <Settings className="h-[18px] w-[18px]" />
          </button>
        </header>
      )}

      {/* player */}
      <div
        ref={shellRef}
        className={`relative z-10 bg-black ${theater ? "flex h-full w-full flex-1 items-center justify-center" : ""}`}
      >
        <div className={`relative w-full ${theater ? "h-full" : "aspect-video"}`}>
          {video ? (
            videoKind(video) === "gallery" ? (
              <GalleryPlayer
                ref={player}
                src={video.url ?? ""}
                onReady={onPlayerReady}
                onStateChange={onPlayerState}
                onError={() => setFileError(true)}
                className="h-full w-full bg-black object-contain"
              />
            ) : videoKind(video) === "drive" ? (
              <DrivePlayer
                ref={player}
                fileId={video.id}
                onReady={onPlayerReady}
                onStateChange={onPlayerState}
                onError={() => setFileError(true)}
                onModeChange={(m) => setDriveEmbed(m === "embed")}
                className="h-full w-full bg-black object-contain"
              />
            ) : (
              <YouTubePlayer
                ref={player}
                videoId={video.id}
                onReady={onPlayerReady}
                onStateChange={onPlayerState}
                onError={(c) => setYtError(c)}
                className="h-full w-full"
              />
            )
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-neutral-500">
              <MonitorPlay className="h-10 w-10" />
              <p className="text-[13px]">Waiting for the host to pick a video…</p>
            </div>
          )}

          {/* transparent shield: taps toggle our own controls, not YouTube's.
              In Drive preview-embed mode it steps aside (pointer-events-none)
              so viewers can press play inside the iframe themselves. */}
          <div
            className={`absolute inset-0 ${
              driveEmbed && video && videoKind(video) === "drive" ? "pointer-events-none" : ""
            }`}
            onClick={() => {
              if (videoMuted) forceSound();
              if (showCtl && playing) setShowCtl(false);
              else bumpCtl();
            }}
          />

          {/* sound rescue — only shows if the browser kept the video muted */}
          {videoMuted && !needsTap && video && (
            <button
              onClick={() => forceSound()}
              className="absolute left-3 top-3 z-10 flex items-center gap-1.5 rounded-full bg-black/70 px-3 py-1.5 text-[11.5px] font-semibold text-white backdrop-blur"
            >
              <VolumeX className="h-3.5 w-3.5" /> Tap for sound
            </button>
          )}

          {/* floating reactions */}
          <div className="pointer-events-none absolute bottom-14 right-4 flex flex-col-reverse gap-1">
            {reactions.slice(-6).map((r) => (
              <span key={r.id} className="animate-bounce text-2xl">
                {r.emoji}
              </span>
            ))}
          </div>

          {/* auto-hiding overlay: center controls + rotate + progress line */}
          {video && !needsTap && (
            <div
              className={`pointer-events-none absolute inset-0 transition-opacity duration-200 ${
                showCtl ? "opacity-100" : "opacity-0"
              }`}
            >
              <div className="absolute inset-0 flex items-center justify-center gap-8">
                <button
                  onClick={() => {
                    bumpCtl();
                    skip(-10);
                  }}
                  className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white disabled:opacity-30"
                  disabled={!canControl || !showCtl}
                >
                  <RotateCcw className="h-5 w-5" />
                </button>
                <button
                  onClick={() => {
                    bumpCtl();
                    togglePlay();
                  }}
                  className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-black/55 text-white disabled:opacity-30"
                  disabled={!canControl || !showCtl}
                >
                  {playing ? (
                    <Pause className="h-7 w-7" />
                  ) : (
                    <Play className="h-7 w-7 fill-current" />
                  )}
                </button>
                <button
                  onClick={() => {
                    bumpCtl();
                    skip(10);
                  }}
                  className="pointer-events-auto flex h-11 w-11 items-center justify-center rounded-full bg-black/45 text-white disabled:opacity-30"
                  disabled={!canControl || !showCtl}
                >
                  <RotateCw className="h-5 w-5" />
                </button>
              </div>

              {/* Pass 11 — fullscreen toggle yahan se hata ke overlay ke
                  BAHAR, hamesha-dikhne wale button ke roop mein neeche
                  rakha hai (isi block ke baad). Pehle ye auto-hide overlay
                  ke andar `disabled={!showCtl}` ke saath tha — controls
                  chhupte hi pehla tap bekaar jata tha. */}

              {/* our single play line — YouTube's own bar is disabled */}
              <div className="pointer-events-auto absolute inset-x-0 bottom-0 flex items-center gap-2 bg-gradient-to-t from-black/85 to-transparent pb-2.5 pl-3 pr-14 pt-6">
                <span className="w-11 text-right text-[10.5px] tabular-nums text-neutral-300">
                  {fmtTime(cur)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(dur, 1)}
                  value={Math.min(cur, dur || 1)}
                  onChange={(e) => {
                    bumpCtl();
                    scrub(e);
                  }}
                  disabled={!canControl || !showCtl}
                  className="h-1 flex-1 appearance-none rounded-full accent-[var(--primary)]"
                  style={{
                    background: `linear-gradient(to right, var(--primary) ${
                      (cur / (dur || 1)) * 100
                    }%, rgba(255,255,255,.25) 0%)`,
                  }}
                />
                <span className="w-14 text-[10.5px] tabular-nums text-neutral-300">
                  {fmtTime(dur)}
                </span>
              </div>
            </div>
          )}

          {/* Pass 11 — EK hi fullscreen button (YouTube-style, player ke
              bottom-right). Auto-hide overlay ke BAHAR hai: hamesha
              dikhta hai, pehle hi tap pe jawab deta hai. Tap → fullscreen
              + landscape lock; dobara tap → normal view, video chalta
              rehta hai, neeche chat scroll hoti rehti hai. */}
          {video && !needsTap && (
            <button
              onClick={() => void (theater ? exitFs() : enterFs())}
              aria-label={theater ? "Exit fullscreen" : "Fullscreen"}
              className="press absolute bottom-2 right-2 z-10 rounded-full bg-black/60 p-2 text-white"
            >
              {theater ? (
                <Minimize2 className="h-[18px] w-[18px]" />
              ) : (
                <Maximize2 className="h-[18px] w-[18px]" />
              )}
            </button>
          )}

          {ytError !== null && video && videoKind(video) === "youtube" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 px-6 text-center">
              <p className="text-[13.5px] font-semibold">This video can't be embedded</p>
              <p className="text-[11.5px] text-neutral-400">
                The owner blocked outside playback. Pick another video from search.
              </p>
              <a
                href={`https://www.youtube.com/watch?v=${video.id}`}
                target="_blank"
                rel="noreferrer"
                className="mt-1 rounded-full border border-primary/50 px-4 py-1.5 text-[12.5px] text-primary"
              >
                Open on YouTube
              </a>
            </div>
          )}

          {fileError && video && videoKind(video) === "gallery" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/85 px-6 text-center">
              <p className="text-[13.5px] font-semibold">This gallery video couldn't be played</p>
              <p className="text-[11.5px] text-neutral-400">
                The file may still be loading, or the Private Gallery storage isn't
                reachable right now. Pick another video or try again in a bit.
              </p>
            </div>
          )}

          {/* tap-to-start (browsers block autoplay with sound) */}
          {needsTap && (
            <button
              onClick={() => {
                startWatching();
                bumpCtl();
              }}
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/75 backdrop-blur-sm"
            >
              <span className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-primary shadow-[0_0_40px_-8px_var(--primary)]">
                <Play className="h-7 w-7 fill-primary text-primary" />
              </span>
              <span className="text-[14px] font-semibold">Tap to join the watch party</span>
              <span className="text-[11.5px] text-neutral-400">You'll be synced to everyone else</span>
            </button>
          )}
        </div>
      </div>

      {!theater && (
        <>
          {/* control row */}
          <div className="relative z-10 mx-4 mt-3 grid grid-cols-6 gap-2 rounded-2xl border border-primary/20 bg-[#0d0708]/80 p-2.5">
            <CtrlBtn
              active={voice.micOn}
              disabled={!settings.voiceChat}
              Icon={voice.micOn ? Mic : MicOff}
              label={voice.micOn ? "Mic On" : "Mic Off"}
              onClick={() => void voice.toggleMic()}
            />
            <CtrlBtn
              active={voice.speakerOn}
              Icon={voice.speakerOn ? Volume2 : VolumeX}
              label="Speaker"
              onClick={voice.toggleSpeaker}
            />
            <CtrlBtn Icon={Search} label="Search" onClick={() => setSearchOpen(true)} />
            <CtrlBtn Icon={MonitorPlay} label="Screen" onClick={() => void enterFs()} />
            <CtrlBtn Icon={Heart} label="React" onClick={() => react("❤️")} />
            <CtrlBtn danger Icon={X} label="Leave" onClick={leave} />
          </div>

          {voice.micError && (
            <p className="mx-4 mt-2 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-[12px] leading-snug text-red-200">
              {voice.micError}
            </p>
          )}

          {/* tabs */}
          <div className="relative z-10 mt-3 flex border-b border-white/6 px-2">
            {(["chat", "members", "info"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 pb-2.5 pt-2 text-[13.5px] font-semibold capitalize transition ${
                  tab === t
                    ? "border-b-2 border-primary text-primary"
                    : "border-b-2 border-transparent text-neutral-500"
                }`}
              >
                {t}
                {t === "members" && (
                  <span className="ml-1.5 rounded bg-white/8 px-1.5 py-0.5 text-[10px] text-neutral-300">
                    {members.length || 1}
                  </span>
                )}
              </button>
            ))}
          </div>

          {tab === "chat" && (
            <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Ambient glass backdrop, Reo-style: the currently playing
                  video's artwork, heavily blurred + darkened, tinted by its
                  sampled average colour. Swaps whenever the video changes. */}
              <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
                <div className="absolute inset-0 bg-[#050304]/55" />
                {ambient && (
                  <div
                    className="absolute inset-0 transition-[background] duration-700"
                    style={{
                      background: `radial-gradient(110% 80% at 50% 0%, ${ambient.replace("rgb", "rgba").replace(")", ", 0.28)")} 0%, transparent 65%)`,
                    }}
                  />
                )}
              </div>

              {/* Feature I (Pass 12): Pin Queue — pinned songs/videos ki
                  FIFO line. Sabko dikhti hai; pehla number auto-play
                  hota hai, khatam hote hi agla. Host ke paas har item
                  hatane aur poori queue clear karne ka control hai. */}
              {(settings.pinMediaAllowed || pinQueue.length > 0) && (
                <div className="relative z-10 border-b border-white/10 bg-black/35 px-4 py-2.5 backdrop-blur-md">
                  <div className="flex items-center justify-between gap-2">
                    <p className="flex items-center gap-1.5 text-[12px] font-bold uppercase tracking-wide text-primary">
                      <ListMusic className="h-4 w-4" /> Pin Queue
                      {pinQueue.length > 0 && (
                        <span className="rounded bg-primary/20 px-1.5 py-0.5 text-[10px]">
                          {pinQueue.length}
                        </span>
                      )}
                    </p>
                    {isHost && pinQueue.length > 0 && (
                      <button
                        onClick={hostClearPins}
                        className="press text-[11px] font-semibold text-red-300"
                      >
                        Clear sab
                      </button>
                    )}
                  </div>
                  {pinQueue.length === 0 ? (
                    <p className="mt-1 text-[11.5px] leading-snug text-neutral-400">
                      Chat mein gaane/video ka naam likho, phir us message ko long-press karke
                      “Pin Song/Video” dabao — line se apne aap play hoga. 🎵
                    </p>
                  ) : (
                    <div className="mt-1.5 space-y-1">
                      {pinQueue.map((item, i) => (
                        <div key={item.id} className="flex items-center gap-2 text-[12.5px]">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                              i === 0 ? "bg-primary text-white" : "bg-white/10 text-neutral-300"
                            }`}
                          >
                            {i + 1}
                          </span>
                          <span className="min-w-0 flex-1 truncate font-medium text-neutral-100">
                            {item.text}
                            <span className="text-neutral-500"> · {item.by}</span>
                          </span>
                          {i === 0 && (
                            <span className="shrink-0 text-[10.5px] font-semibold text-primary">
                              {nowPinId === item.id ? "▶ Chal raha hai" : "Agla number"}
                            </span>
                          )}
                          {isHost && (
                            <button
                              onClick={() => hostRemovePin(item.id)}
                              aria-label="Queue se hatao"
                              className="press shrink-0 text-neutral-500"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div
                ref={chatScrollRef}
                onScroll={onChatScroll}
                className="relative flex-1 space-y-2.5 overflow-y-auto px-4 py-3"
              >
                {chat.length === 0 && (
                  <p className="py-6 text-center text-[12.5px] text-neutral-400">
                    Say something while you watch…
                  </p>
                )}
                {chat.map((m) => (
                  <div key={m.id} className="flex gap-2.5">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/10 text-[11px] font-bold text-primary backdrop-blur-md">
                      {initials(m.name)}
                    </span>
                    <div
                      // Feature H: long-press (ya right-click) → message
                      // menu (Pin Message / Pin Song-Video / Delete).
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setMsgMenu(m);
                      }}
                      onPointerDown={() => {
                        if (lpTimer.current) clearTimeout(lpTimer.current);
                        lpTimer.current = setTimeout(() => setMsgMenu(m), 550);
                      }}
                      onPointerUp={() => {
                        if (lpTimer.current) clearTimeout(lpTimer.current);
                      }}
                      onPointerLeave={() => {
                        if (lpTimer.current) clearTimeout(lpTimer.current);
                      }}
                      className={`min-w-0 flex-1 rounded-xl border px-3 py-2 shadow-[0_4px_24px_-10px_rgba(0,0,0,0.7)] backdrop-blur-md ${
                        m.from === myId
                          ? "border-primary/25 bg-primary/[0.12]"
                          : "border-white/10 bg-white/[0.07]"
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate text-[12.5px] font-semibold text-primary/90">
                          {m.from === myId ? "You" : m.name}
                        </span>
                        <span className="shrink-0 text-[10px] text-neutral-400">
                          {new Date(m.at).toLocaleTimeString("en-GB", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      {deletedIds.has(m.id) ? (
                        <p className="text-[13px] italic leading-snug text-neutral-400">
                          🚫 Ye message delete ho gaya
                        </p>
                      ) : (
                        <p className="break-words text-[13.5px] leading-snug">{m.text}</p>
                      )}
                    </div>
                  </div>
                ))}
                {typingFrom && (
                  <p className="pl-11 text-[11px] text-neutral-400">{typingFrom} is typing…</p>
                )}
              </div>

              {showJump && (
                <button
                  onClick={jumpToLatest}
                  className="absolute bottom-20 right-4 z-10 flex items-center gap-1 rounded-full border border-primary/40 bg-[#0d0708]/85 py-1.5 pl-3 pr-2 text-[11.5px] font-semibold text-primary shadow-lg backdrop-blur-md"
                >
                  New messages <ChevronDown className="h-3.5 w-3.5" />
                </button>
              )}

              {/* Feature H (Pass 12): pinned message bar — chat ke upar
                  chipka rehta hai, sabko dikhta hai. × se unpin. */}
              {pinnedMsg && !deletedIds.has(pinnedMsg.id) && (
                <div className="relative z-10 mx-3 mb-2 flex items-center gap-2.5 rounded-xl border border-primary/35 bg-[#0d0708]/85 px-3 py-2 backdrop-blur-md">
                  <Pin className="h-4 w-4 shrink-0 text-primary" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold uppercase tracking-wide text-primary">
                      Pinned · {pinnedMsg.from === myId ? "You" : pinnedMsg.name}
                    </p>
                    <p className="truncate text-[12.5px] text-neutral-200">{pinnedMsg.text}</p>
                  </div>
                  <button
                    onClick={unpinMessage}
                    aria-label="Unpin message"
                    className="press shrink-0 text-neutral-400"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {settings.textChat && (
                <div className="relative flex items-center gap-2 border-t border-white/10 bg-white/[0.04] px-3 py-2.5 backdrop-blur-md">
                  <div className="flex flex-1 items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3.5 py-2">
                    <input
                      value={input}
                      onChange={(e) => {
                        setInput(e.target.value);
                        if (typingTimer.current) clearTimeout(typingTimer.current);
                        typingTimer.current = setTimeout(() => send("typing", { name: myName }), 300);
                      }}
                      onKeyDown={(e) => e.key === "Enter" && sendChat()}
                      placeholder="Type a message..."
                      className="flex-1 bg-transparent text-[14px] outline-none placeholder:text-neutral-600"
                    />
                    <button onClick={() => react("🔥")} className="text-neutral-500">
                      <Smile className="h-[18px] w-[18px]" />
                    </button>
                  </div>
                  <button
                    onClick={sendChat}
                    className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-white shadow-[0_0_18px_-4px_var(--primary)]"
                  >
                    <Send className="h-[18px] w-[18px]" />
                  </button>
                </div>
              )}
            </div>
          )}

          {tab === "members" && (
            <div className="relative z-10 flex-1 space-y-2 px-4 py-3">
              <div className="flex items-center gap-2 rounded-xl border border-white/8 bg-[#0d0708] px-3 py-2">
                <Search className="h-4 w-4 text-neutral-500" />
                <input
                  value={memberQuery}
                  onChange={(e) => setMemberQuery(e.target.value)}
                  placeholder="Search members"
                  className="flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-neutral-600"
                />
              </div>
              {filteredMembers.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center gap-3 rounded-xl border border-white/6 bg-[#0d0708]/80 px-3 py-2.5"
                >
                  <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-primary/15 text-[11.5px] font-bold text-primary">
                    {initials(m.name)}
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0d0708] ${
                        voice.speaking[m.id] ? "bg-primary" : "bg-emerald-500"
                      }`}
                    />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[14px] font-medium">
                        {m.id === myId ? `${m.name} (You)` : m.name}
                      </span>
                      {m.host && (
                        <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[9.5px] font-bold text-primary">
                          Host
                        </span>
                      )}
                    </span>
                    {voice.speaking[m.id] && (
                      <span className="text-[10.5px] text-primary">speaking…</span>
                    )}
                  </span>
                  {m.hand && <Hand className="h-4 w-4 text-primary" />}
                  {m.host && <Crown className="h-4 w-4 text-amber-400" />}
                  {m.mic ? (
                    <Mic className="h-4 w-4 text-neutral-300" />
                  ) : (
                    <MicOff className="h-4 w-4 text-neutral-600" />
                  )}
                  {/* Feature G (Pass 12): host ek tap mein hosting is
                      member ko de sakta hai. */}
                  {isHost && m.id !== myId && !m.host && (
                    <button
                      onClick={() => transferHost(m)}
                      className="press flex shrink-0 items-center gap-1 rounded-full border border-amber-300/40 bg-amber-300/10 px-2.5 py-1 text-[11px] font-semibold text-amber-300"
                    >
                      <Crown className="h-3 w-3" /> Host banao
                    </button>
                  )}
                </div>
              ))}
              <button
                onClick={() => setInvite(true)}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-primary/40 py-3 text-[14.5px] font-semibold text-primary"
              >
                <UserPlus className="h-4.5 w-4.5" /> Invite Members
              </button>
              <button
                onClick={() => setHand((h) => !h)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-white/10 py-3 text-[14px] text-neutral-300"
              >
                <Hand className="h-4 w-4" /> {hand ? "Lower hand" : "Raise hand"}
              </button>
            </div>
          )}

          {tab === "info" && (
            <div className="relative z-10 flex-1 space-y-3 px-4 py-3">
              <div className="rounded-2xl border border-white/6 bg-[#0d0708]/80 p-4">
                <p className="text-[14.5px] font-semibold">About Room</p>
                <p className="mt-1 text-[12.5px] text-neutral-500">
                  {video ? video.title : "Just chill and enjoy together."}
                </p>
              </div>
              <button
                onClick={() => {
                  void navigator.clipboard?.writeText(code);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }}
                className="flex w-full items-center justify-between rounded-2xl border border-white/6 bg-[#0d0708]/80 px-4 py-3.5"
              >
                <span className="text-left">
                  <span className="block text-[11.5px] text-neutral-500">Room Code</span>
                  <span className="block text-[14.5px] font-semibold tracking-wide">{code}</span>
                </span>
                {copied ? <Check className="h-4 w-4 text-primary" /> : <Copy className="h-4 w-4 text-neutral-400" />}
              </button>
              <button
                onClick={() => void navigator.clipboard?.writeText(link)}
                className="flex w-full items-center justify-between rounded-2xl border border-white/6 bg-[#0d0708]/80 px-4 py-3.5"
              >
                <span className="min-w-0 text-left">
                  <span className="block text-[11.5px] text-neutral-500">Invite Link</span>
                  <span className="block truncate text-[13px]">{link}</span>
                </span>
                <Copy className="h-4 w-4 shrink-0 text-neutral-400" />
              </button>
              <div className="flex items-center justify-between rounded-2xl border border-white/6 bg-[#0d0708]/80 px-4 py-3.5">
                <span>
                  <span className="block text-[11.5px] text-neutral-500">Privacy</span>
                  <span className="block text-[14px] capitalize">{settings.privacy}</span>
                </span>
                <Lock className="h-4 w-4 text-neutral-400" />
              </div>
              <div className="rounded-2xl border border-white/6 bg-[#0d0708]/80">
                <div className="px-4 pb-1 pt-3.5">
                  <p className="text-[14.5px] font-semibold">Host Controls</p>
                  <p className="text-[11.5px] text-neutral-500">
                    Only hosts can change playback and room settings.
                  </p>
                </div>
                <div className="flex items-center justify-between border-t border-white/5 px-4 py-3">
                  <span className="text-[13.5px] text-neutral-300">Playback Control</span>
                  <span className="text-[13px] font-semibold text-primary">
                    {settings.hostOnlyPlay ? "Host Only" : "Everyone"}
                  </span>
                </div>
                <div className="flex items-center justify-between border-t border-white/5 px-4 py-3">
                  <span className="text-[13.5px] text-neutral-300">Chat Permission</span>
                  <span className="text-[13px] font-semibold">Everyone</span>
                </div>
              </div>
              <div className="flex items-center gap-2 pb-6 text-[11.5px] text-neutral-600">
                <Info className="h-3.5 w-3.5" /> Everyone stays in perfect sync automatically.
              </div>
            </div>
          )}
        </>
      )}

      {/* video search sheet */}
      {searchOpen && (
        <SearchSheet
          onClose={() => setSearchOpen(false)}
          onPick={pickVideo}
          onPickWatch={startPickedVideo}
        />
      )}

      {/* invite sheet */}
      {invite && (
        <Sheet title="Invite to Room" onClose={() => setInvite(false)}>
          {[
            { label: "Copy Invite Link", run: () => navigator.clipboard?.writeText(link), Icon: Copy },
            {
              label: "Share Link",
              Icon: Share2,
              run: async () => {
                if (navigator.share) {
                  try {
                    await navigator.share({ title: "EmberChat Watch Party", url: link });
                  } catch {
                    /* cancelled */
                  }
                } else navigator.clipboard?.writeText(link);
              },
            },
            { label: `Room Code · ${code}`, Icon: Users, run: () => navigator.clipboard?.writeText(code) },
          ].map(({ label, Icon, run }) => (
            <button
              key={label}
              onClick={() => void run()}
              className="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3.5 text-left last:border-0"
            >
              <Icon className="h-4.5 w-4.5 text-primary" />
              <span className="flex-1 text-[14.5px]">{label}</span>
              <span className="text-neutral-600">›</span>
            </button>
          ))}
        </Sheet>
      )}

      {/* host controls */}
      {hostPanel && (
        <Sheet title={isHost ? "Host Controls" : "Room Controls"} onClose={() => setHostPanel(false)}>
          {[
            {
              label: playing ? "Pause Playback" : "Resume Playback",
              Icon: playing ? Pause : Play,
              run: togglePlay,
              hostOnly: true,
            },
            { label: "Seek Forward 10s", Icon: RotateCw, run: () => skip(10), hostOnly: true },
            { label: "Seek Backward 10s", Icon: RotateCcw, run: () => skip(-10), hostOnly: true },
            {
              label: "Mute All Members",
              Icon: MicOff,
              run: () => send("muteall", {}),
              hostOnly: true,
            },
            {
              label: settings.hostOnlyPlay ? "Allow Everyone to Play" : "Restrict Playback to Host",
              Icon: Lock,
              run: () => {
                const next = { ...settings, hostOnlyPlay: !settings.hostOnlyPlay };
                setSettings(next);
                broadcastState({ settings: next });
              },
              hostOnly: true,
            },
            {
              // Feature I (Pass 12): host hi decide karta hai ki members
              // chat se songs/videos pin karke auto-play queue bana
              // sakte hain ya nahi. Default band rehta hai.
              label: settings.pinMediaAllowed
                ? "Pin Songs/Videos: Band karo"
                : "Pin Songs/Videos: Chalu karo",
              Icon: Pin,
              run: () => {
                const next = { ...settings, pinMediaAllowed: !settings.pinMediaAllowed };
                setSettings(next);
                broadcastState({ settings: next });
                showToast(
                  next.pinMediaAllowed
                    ? "Pin Songs/Videos chalu — members chat message long-press karke pin kar sakte hain 🎵"
                    : "Pin Songs/Videos band — naye pins nahi lagenge",
                );
              },
              hostOnly: true,
            },
            { label: "Invite Members", Icon: UserPlus, run: () => setInvite(true), hostOnly: false },
          ]
            .filter((i) => !i.hostOnly || isHost)
            .map(({ label, Icon, run }) => (
              <button
                key={label}
                onClick={() => {
                  run();
                  setHostPanel(false);
                }}
                className="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3.5 text-left last:border-0"
              >
                <Icon className="h-4.5 w-4.5 text-primary" />
                <span className="flex-1 text-[14.5px]">{label}</span>
              </button>
            ))}
          {!isHost && (
            <p className="px-4 py-4 text-[12.5px] text-neutral-500">
              The host controls playback for everyone in this room.
            </p>
          )}
        </Sheet>
      )}

      {/* Pass 12 — Feature H/I: message long-press menu. "Pin Message"
          (chat ke upar chipakta hai) aur "Pin Song/Video" (auto-play
          queue) do ALAG cheezein hain — naam saaf rakhe hain taaki
          confusion na ho. */}
      {msgMenu && (
        <Sheet title="Message" onClose={() => setMsgMenu(null)}>
          {deletedIds.has(msgMenu.id) ? (
            <p className="px-4 py-4 text-[13px] text-neutral-400">
              Ye message delete ho chuka hai.
            </p>
          ) : (
            <>
              {pinnedMsg?.id === msgMenu.id ? (
                <button
                  onClick={unpinMessage}
                  className="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3.5 text-left"
                >
                  <Pin className="h-4.5 w-4.5 text-primary" />
                  <span className="flex-1 text-[14.5px]">Unpin Message</span>
                </button>
              ) : (
                <button
                  onClick={() => pinMessage(msgMenu)}
                  className="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3.5 text-left"
                >
                  <Pin className="h-4.5 w-4.5 text-primary" />
                  <span className="flex-1 text-[14.5px]">Pin Message</span>
                </button>
              )}
              {settings.pinMediaAllowed &&
                (pinQueue.some((i) => i.id === `pin-${msgMenu.id}`) ? (
                  <p className="flex items-center gap-3 border-b border-white/5 px-4 py-3.5 text-[14.5px] text-neutral-400">
                    <ListMusic className="h-4.5 w-4.5 text-primary" /> Pin Queue mein hai ✓
                  </p>
                ) : (
                  <button
                    onClick={() => pinSongFromMsg(msgMenu)}
                    className="flex w-full items-center gap-3 border-b border-white/5 px-4 py-3.5 text-left"
                  >
                    <ListMusic className="h-4.5 w-4.5 text-primary" />
                    <span className="flex-1 text-[14.5px]">Pin Song/Video 🎵</span>
                  </button>
                ))}
              {(msgMenu.from === myId || isHost) && (
                <button
                  onClick={() => deleteMessage(msgMenu)}
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left"
                >
                  <Trash2 className="h-4.5 w-4.5 text-red-400" />
                  <span className="flex-1 text-[14.5px] text-red-300">
                    Delete Message{msgMenu.from !== myId ? " (Host)" : ""}
                  </span>
                </button>
              )}
            </>
          )}
        </Sheet>
      )}

      {/* leaving overlay */}
      {leaving && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#050304]/95 backdrop-blur">
          <div className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-primary shadow-[0_0_45px_-10px_var(--primary)]">
            <X className="h-10 w-10 text-primary" />
          </div>
          <p className="text-[15px] font-semibold">Leaving Watch Room…</p>
          <div className="space-y-1.5 text-[12.5px] text-neutral-400">
            {["Saving chat…", "Disconnecting voice…", "Syncing playback…", "See you soon!"].map((s) => (
              <p key={s} className="flex items-center gap-2">
                <Check className="h-3.5 w-3.5 text-primary" /> {s}
              </p>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function CtrlBtn({
  Icon,
  label,
  onClick,
  active,
  danger,
  disabled,
}: {
  Icon: React.ComponentType<{ className?: string }>;
  label: string;
  onClick: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex flex-col items-center gap-1 rounded-xl py-2 transition disabled:opacity-35 ${
        active ? "bg-primary/15" : ""
      }`}
    >
      <span
        className={`flex h-9 w-9 items-center justify-center rounded-full border ${
          danger
            ? "border-primary/50 text-primary"
            : active
              ? "border-primary bg-primary text-white"
              : "border-white/12 text-neutral-300"
        }`}
      >
        <Icon className="h-[17px] w-[17px]" />
      </span>
      <span className={`text-[10.5px] ${danger ? "text-primary" : "text-neutral-400"}`}>{label}</span>
    </button>
  );
}

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        className="w-full rounded-t-3xl border-t border-primary/25 bg-[#0b0607] pb-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3.5">
          <p className="font-heading text-[15.5px] font-semibold">{title}</p>
          <button onClick={onClose} className="text-neutral-400">
            <X className="h-4.5 w-4.5" />
          </button>
        </div>
        <div className="border-t border-white/5">{children}</div>
      </div>
    </div>
  );
}

const searchCache = new Map<string, YtVideo[]>();

function SearchSheet({
  onClose,
  onPick,
  onPickWatch,
}: {
  onClose: () => void;
  onPick: (v: YtVideo) => void;
  onPickWatch: (v: WatchVideo) => void;
}) {
  const run = useServerFn(searchYouTube);
  const [q, setQ] = useState("");
  const [list, setList] = useState<YtVideo[]>([]);
  const [busy, setBusy] = useState(false);
  const reqId = useRef(0);
  const [source, setSource] = useState<"youtube" | "gallery" | "drive">("youtube");
  const [gVideos, setGVideos] = useState<GItem[] | null>(null);
  const [gError, setGError] = useState<string | null>(null);
  const [driveLink, setDriveLink] = useState("");
  const [driveErr, setDriveErr] = useState("");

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

  const myId = getMyId();
  const galleryUploader = (it: GItem) => {
    if (it.owner === myId) return getMyName() || "You";
    try {
      return localStorage.getItem(`nealth_partner_${getRoom()}`) || "Partner";
    } catch {
      return "Partner";
    }
  };

  const pickGallery = (it: GItem) => {
    onPickWatch({
      id: it.path,
      kind: "gallery",
      url: it.url,
      title: titleOf(it),
      channel: galleryUploader(it),
      thumb: "",
    });
  };

  const pickDrive = () => {
    const fid = parseDriveId(driveLink);
    if (!fid) {
      setDriveErr("Ye Drive link sahi nahi lag raha — file ka share link paste karo.");
      return;
    }
    setDriveErr("");
    onPickWatch({
      id: fid,
      kind: "drive",
      url: driveStreamUrl(fid),
      title: "Google Drive video",
      channel: "Google Drive",
      thumb: driveThumbUrl(fid),
    });
  };

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setList([]);
      setBusy(false);
      return;
    }
    const cached = searchCache.get(term.toLowerCase());
    if (cached) {
      setList(cached);
      setBusy(false);
      return;
    }
    setBusy(true);
    const id = ++reqId.current;
    const t = setTimeout(() => {
      void run({ data: { q: term } })
        .then((res) => {
          if (id !== reqId.current) return;
          searchCache.set(term.toLowerCase(), res.videos);
          setList(res.videos);
        })
        .catch(() => {
          if (id === reqId.current) setList([]);
        })
        .finally(() => {
          if (id === reqId.current) setBusy(false);
        });
    }, 200);
    return () => clearTimeout(t);
  }, [q, run]);

  return (
    <Sheet title="Pick a video" onClose={onClose}>
      {/* source tabs: YouTube search vs the room's Private Gallery.
          Pass 12 (Update A): Drive link-paste tab UI se hidden hai
          (hide-don't-delete — drive branch neeche code mein maujood hai,
          sirf tab hata hai), lobby picker ke saath consistency ke liye. */}
      <div className="px-4 pt-3">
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
      </div>

      {source === "youtube" ? (
        <>
          <div className="px-4 pb-2 pt-3">
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0d0708] px-3 py-2.5">
              <Search className="h-4 w-4 text-neutral-500" />
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search YouTube…"
                className="flex-1 bg-transparent text-[14px] outline-none placeholder:text-neutral-600"
              />
              {q && (
                <button onClick={() => setQ("")} className="text-neutral-500">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
          <div className="max-h-[52vh] space-y-2 overflow-y-auto px-4 pb-2">
            {busy && list.length === 0 && (
              <p className="py-6 text-center text-[12.5px] text-neutral-500">Searching…</p>
            )}
            {!busy && q.trim().length >= 2 && list.length === 0 && (
              <p className="py-6 text-center text-[12.5px] text-neutral-500">No results</p>
            )}
            {list.map((v) => (
              <button
                key={v.id}
                onClick={() => onPick(v)}
                className="flex w-full items-center gap-3 rounded-xl border border-white/6 bg-[#0d0708]/80 p-2 text-left"
              >
                <img src={v.thumb} alt="" loading="lazy" className="h-12 w-20 rounded-lg object-cover" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 block text-[13px] leading-snug">{v.title}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-neutral-500">
                    {v.channel} {v.duration ? `· ${v.duration}` : ""}
                  </span>
                </span>
                <Play className="h-4 w-4 shrink-0 fill-primary text-primary" />
              </button>
            ))}
          </div>
        </>
      ) : source === "gallery" ? (
        <div className="max-h-[58vh] space-y-2 overflow-y-auto px-4 pb-2 pt-3">
          <p className="pb-1 text-[11.5px] leading-snug text-neutral-500">
            From your shared Memory Vault — plays for everyone in the room, in sync.
            Long movies stream, they don't download first.
          </p>
          {gVideos === null && !gError && (
            <p className="py-6 text-center text-[12.5px] text-neutral-500">
              Loading your Private Gallery…
            </p>
          )}
          {gError && (
            <p className="py-6 text-center text-[12.5px] leading-relaxed text-neutral-400">
              Couldn't reach your Private Gallery right now — the vault storage
              isn't answering. Your videos are safe; they'll appear here once
              it's back.
            </p>
          )}
          {gVideos !== null && gVideos.length === 0 && (
            <p className="py-6 text-center text-[12.5px] leading-relaxed text-neutral-500">
              No videos in your Private Gallery yet — add one from the Gallery
              tab and it will show up here.
            </p>
          )}
          {(gVideos ?? []).map((it) => (
            <button
              key={it.path}
              onClick={() => pickGallery(it)}
              className="press flex w-full items-center gap-3 rounded-xl border border-white/6 bg-[#0d0708]/80 p-2 text-left"
            >
              <video
                src={it.url}
                muted
                playsInline
                preload="metadata"
                className="h-12 w-20 shrink-0 rounded-lg bg-neutral-900 object-cover"
              />
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 block text-[13px] leading-snug">{titleOf(it)}</span>
                <span className="mt-0.5 block truncate text-[11px] text-neutral-500">
                  {galleryUploader(it)} · {pillDate(it.createdAt)}
                </span>
              </span>
              <Play className="h-4 w-4 shrink-0 fill-primary text-primary" />
            </button>
          ))}
        </div>
      ) : (
        <div className="px-4 pb-2 pt-3">
          <p className="pb-2 text-[11.5px] leading-snug text-neutral-500">
            Drive pe rakhi badi movie ka link paste karo — file Drive pe hi
            rehti hai, isliye Private Gallery wali size limit yahan nahi
            lagti. Poora room sync mein saath dekhega.
          </p>
          <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0d0708] px-3 py-2">
            <input
              autoFocus
              value={driveLink}
              onChange={(e) => setDriveLink(e.target.value)}
              placeholder="Drive file link paste karo"
              className="flex-1 bg-transparent text-[14px] outline-none placeholder:text-neutral-600"
            />
            <button
              onClick={pickDrive}
              className="shrink-0 rounded-lg bg-primary/15 px-3 py-1.5 text-[13px] font-semibold text-primary"
            >
              Use
            </button>
          </div>
          {driveErr && <p className="mt-2 text-[12px] text-primary">{driveErr}</p>}
          <p className="mt-2.5 text-[11.5px] leading-snug text-neutral-500">
            Dhyan do: file ki sharing “Anyone with the link” honi chahiye,
            warna video nahi chalega.
          </p>
        </div>
      )}
    </Sheet>
  );
}
