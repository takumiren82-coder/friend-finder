import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { CallOverlay } from "@/components/CallOverlay";
import { isCallActive } from "@/lib/callRtc";

// Global incoming-call listener, mounted once in the hub layout so a user
// can receive a call on ANY hub screen (watch, reels, status, gallery…),
// not only while sitting on the chat screen.
//
// It subscribes to the signalling channel of every room this device knows:
// the main room (`nealth_room_code`) plus every per-contact room saved by
// the /hub/chat/$id screens (`nealth_room_<contactId>`).

const UID_KEY = "nealth_uid";
const MAIN_ROOM_KEY = "nealth_room_code";
const ROOM_PREFIX = "nealth_room_";

function genId() {
  return Math.random().toString(36).slice(2, 10);
}

function myUid(): string {
  let v = localStorage.getItem(UID_KEY);
  if (!v) {
    v = genId();
    localStorage.setItem(UID_KEY, v);
  }
  return v;
}

interface RoomInfo {
  room: string;
  label: string;
}

function scanRooms(): RoomInfo[] {
  const out: RoomInfo[] = [];
  try {
    const main = localStorage.getItem(MAIN_ROOM_KEY);
    if (main) {
      const partner = localStorage.getItem(`nealth_partner_${main}`);
      out.push({ room: main, label: partner || "Partner" });
    }
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(ROOM_PREFIX) || k === MAIN_ROOM_KEY) continue;
      const code = localStorage.getItem(k);
      if (!code) continue;
      const contactId = k.slice(ROOM_PREFIX.length);
      out.push({ room: code, label: contactId.toUpperCase() });
    }
  } catch {
    /* storage unavailable */
  }
  return out;
}

interface Incoming {
  room: string;
  peerName: string;
  offer: RTCSessionDescriptionInit;
  video: boolean;
}

export function IncomingCallHost() {
  const [incoming, setIncoming] = useState<Incoming | null>(null);
  const incomingRef = useRef<Incoming | null>(null);
  incomingRef.current = incoming;
  const channelsRef = useRef<Map<string, ReturnType<typeof supabase.channel>>>(new Map());

  useEffect(() => {
    const myId = myUid();

    const ensureChannel = ({ room, label }: RoomInfo) => {
      if (channelsRef.current.has(room)) return;
      const ch = supabase
        .channel(`call:${room}`, { config: { broadcast: { self: false } } })
        .on("broadcast", { event: "offer" }, ({ payload }) => {
          if (payload.from === myId) return;
          // Already ringing for something → let that overlay's own channel
          // handle rebroadcasts of the same offer.
          if (incomingRef.current) return;
          if (isCallActive()) {
            // Busy in another call: tell the caller to stop ringing.
            ch.send({ type: "broadcast", event: "bye", payload: { from: myId } });
            return;
          }
          setIncoming({
            room,
            peerName: payload.peerName || label,
            offer: payload.offer,
            video: !!payload.video,
          });
        })
        .on("broadcast", { event: "bye" }, ({ payload }) => {
          if (payload.from === myId) return;
          // Caller cancelled / hung up while we were still ringing.
          if (incomingRef.current?.room === room) setIncoming(null);
        })
        .subscribe();
      channelsRef.current.set(room, ch);
    };

    const scan = () => scanRooms().forEach(ensureChannel);
    scan();
    // Pick up rooms created/joined after mount (e.g. first room join).
    const t = setInterval(scan, 10000);
    const channels = channelsRef.current;
    return () => {
      clearInterval(t);
      channels.forEach((ch) => supabase.removeChannel(ch));
      channels.clear();
    };
  }, []);

  if (!incoming) return null;
  return (
    <CallOverlay
      room={incoming.room}
      myId={myUid()}
      peerName={incoming.peerName}
      mode="incoming"
      incomingOffer={incoming.offer}
      video={incoming.video}
      onClose={() => setIncoming(null)}
    />
  );
}
