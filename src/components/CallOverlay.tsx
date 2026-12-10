import { useEffect, useMemo, useRef, useState } from "react";
import {
  PhoneOff,
  Phone,

  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  SwitchCamera,
  Volume2,
  VolumeX,
  NotebookPen,
  Languages,
  X,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { buildRtcConfig, setCallActive } from "@/lib/callRtc";
import { startCallTone, stopCallTone } from "@/lib/callTones";
import { useCallTranslation } from "@/hooks/useCallTranslation";
import { LANGUAGES, isLangCode, scriptSupported, type LangCode, type Script } from "@/lib/translation/languages";
import { voiceLayerStatus } from "@/lib/translation/providers";

// WebRTC 1:1 voice/video call over a Supabase realtime broadcast channel
// (`call:${room}`) for SDP/ICE exchange.
//
// Signalling is fire-and-forget, so the negotiation core is built around:
//  - "perfect negotiation" (the callee is the polite peer and rolls back on
//    glare; the caller ignores colliding offers),
//  - de-duplication of rebroadcast offers (a repeated offer whose SDP we
//    already answered just gets the stored answer re-sent, never a full
//    renegotiation),
//  - buffered ICE on both sides + a hello/heartbeat that re-flushes ICE and
//    re-sends SDP until the connection is actually up,
//  - ICE restart when the connection fails.
// Media config (STUN + optional env-configured TURN) lives in @/lib/callRtc.

type Mode = "outgoing" | "incoming";
type Phase = "ringing" | "connecting" | "in-call" | "ended";

interface Props {
  room: string;
  myId: string;
  peerName: string;
  mode: Mode;
  onClose: () => void;
  // for incoming, the offer is passed in
  incomingOffer?: RTCSessionDescriptionInit;
  // true = video call, false = audio call
  video?: boolean;
  // peer's profile photo, when the opening screen knows it
  peerDp?: string;
}

export function CallOverlay({ room, myId, peerName, mode, onClose, incomingOffer, video = false, peerDp }: Props) {
  const [phase, setPhase] = useState<Phase>("ringing");
  // UI-only: the peer's client has announced itself on the channel, so an
  // outgoing call can progress its status from "Calling…" to "Ringing…".
  const [peerHeard, setPeerHeard] = useState(false);
  // Incoming calls wait for the user to tap Accept. Requesting the mic from a
  // real user gesture is what makes our audio actually reach the other side on
  // mobile browsers (auto-answer often gets the mic silently blocked).
  const [accepted, setAccepted] = useState(mode === "outgoing");

  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [secs, setSecs] = useState(0);
  const [swapped, setSwapped] = useState(false);
  const [loud, setLoud] = useState(true);
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");
  // ---------- live translation layer (additive; call works with it off) ------
  const LANG_KEY = "ember_call_lang";
  const [trOpen, setTrOpen] = useState(false);
  const [myLang, setMyLang] = useState<LangCode | null>(null);
  const [peerLang, setPeerLang] = useState<LangCode | null>(null);
  const [script, setScript] = useState<Script>("native");
  // Explicit consent for MY voice to be processed for translated speech.
  const [myConsent, setMyConsent] = useState<boolean | null>(null);
  const [peerConsent, setPeerConsent] = useState<boolean | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const cfgRef = useRef<{ lang: LangCode | null; consent: boolean | null; script: Script }>({
    lang: null,
    consent: null,
    script: "native",
  });
  cfgRef.current = { lang: myLang, consent: myConsent, script };
  // Self-view tile starts top-right (standard messenger placement) and can
  // be dragged anywhere from there.
  const [pipPos, setPipPos] = useState<{ x: number; y: number }>(() => ({
    x: typeof window !== "undefined" ? Math.max(8, window.innerWidth - 112 - 16) : 16,
    y: 76,
  }));
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const chRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  // Buffered local ICE candidates. Supabase broadcast is fire-and-forget, so
  // anything we emit before the peer's channel actually subscribes is lost.
  // We keep a copy and re-flush whenever we hear from the peer.
  const localCandBuf = useRef<RTCIceCandidateInit[]>([]);
  // Buffered remote ICE candidates that arrived before pc.setRemoteDescription.
  const pendingRemote = useRef<RTCIceCandidateInit[]>([]);
  const peerReady = useRef(false);

  const flushLocalIce = () => {
    const ch = chRef.current;
    if (!ch) return;
    for (const c of localCandBuf.current) {
      ch.send({ type: "broadcast", event: "ice", payload: { from: myId, candidate: c } });
    }
  };
  const applyPendingRemote = async () => {
    const pc = pcRef.current;
    if (!pc || !pc.remoteDescription) return;
    const queue = pendingRemote.current;
    pendingRemote.current = [];
    for (const c of queue) {
      try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* ignore */ }
    }
  };

  // Tell the global incoming-call host a call UI is on screen so it never
  // stacks a second incoming call on top of this one.
  useEffect(() => {
    setCallActive(true);
    return () => setCallActive(false);
  }, []);

  // Restore the language this device picked last time (never the consent —
  // consent is asked again for every call, by design).
  useEffect(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { lang?: unknown; script?: unknown };
        if (isLangCode(parsed.lang)) setMyLang(parsed.lang);
        if (parsed.script === "roman" || parsed.script === "native") setScript(parsed.script);
      }
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tell the peer which language I read and whether my voice may be processed.
  const sendTrCfg = () => {
    const c = cfgRef.current;
    chRef.current?.send({
      type: "broadcast",
      event: "tcfg",
      payload: { from: myId, lang: c.lang, consent: c.consent },
    });
  };
  useEffect(() => {
    if (!accepted) return;
    sendTrCfg();
    try {
      localStorage.setItem(LANG_KEY, JSON.stringify({ lang: myLang, script }));
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myLang, myConsent, script, accepted]);

  useEffect(() => {
    if (!accepted) return;
    const channel = supabase.channel(`call:${room}`, { config: { broadcast: { self: false } } });
    chRef.current = channel;

    const pc = new RTCPeerConnection(buildRtcConfig());
    pcRef.current = pc;

    // ---- negotiation state (perfect negotiation) ----
    const polite = mode === "incoming";
    let closed = false;
    let makingOffer = false;
    // The caller may offer immediately; the callee only after it has applied
    // the caller's first offer (after that, either side may renegotiate).
    let started = mode === "outgoing";
    let connected = false;
    let myOfferDesc: RTCSessionDescriptionInit | null = null;
    let myAnswerDesc: RTCSessionDescriptionInit | null = null;

    const sendOffer = async (iceRestart = false) => {
      if (closed || makingOffer) return;
      try {
        makingOffer = true;
        const offer = await pc.createOffer(iceRestart ? { iceRestart: true } : undefined);
        if (closed) return;
        await pc.setLocalDescription(offer);
        myOfferDesc = offer;
        channel.send({ type: "broadcast", event: "offer", payload: { from: myId, offer, peerName, video } });
      } catch { /* ignore */ } finally {
        makingOffer = false;
      }
    };

    const sendAnswer = () => {
      if (myAnswerDesc) {
        channel.send({ type: "broadcast", event: "answer", payload: { from: myId, answer: myAnswerDesc } });
      }
    };

    const handleOffer = async (offer: RTCSessionDescriptionInit) => {
      if (closed) return;
      try {
        // Duplicate rebroadcast of an offer we already answered → just
        // re-send the stored answer; never renegotiate the same SDP twice.
        if (myAnswerDesc && pc.remoteDescription && pc.remoteDescription.sdp === offer.sdp) {
          sendAnswer();
          return;
        }
        const collision = makingOffer || pc.signalingState !== "stable";
        if (collision) {
          if (!polite) return; // impolite peer ignores colliding offers
          await pc.setLocalDescription({ type: "rollback" } as RTCSessionDescriptionInit);
        }
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        started = true;
        await applyPendingRemote();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        myAnswerDesc = answer;
        sendAnswer();
        setPhase("connecting");
      } catch { /* ignore */ }
    };

    // Always declare both directions up front so the SDP carries a sendrecv
    // m-line for audio (and video) even if a track is added a moment later.
    try {
      pc.addTransceiver("audio", { direction: "sendrecv" });
      if (video) pc.addTransceiver("video", { direction: "sendrecv" });
    } catch { /* older browsers */ }

    pc.onnegotiationneeded = () => {
      if (started && !makingOffer) void sendOffer();
    };
    pc.ontrack = (e) => {
      const stream = e.streams[0];
      if (!stream) return;
      remoteStreamRef.current = stream;
      // Feed exactly ONE playback element: in video calls the <video> element
      // carries the audio too. Assigning the stream to the hidden <audio>
      // element as well played every sound twice (echo).
      if (video) {
        const v = remoteVideoRef.current;
        if (v) {
          v.srcObject = stream;
          void v.play().catch(() => {});
        }
      } else {
        const a = remoteAudioRef.current;
        if (a) {
          a.srcObject = stream;
          // Mobile browsers can leave a srcObject-assigned element paused
          // despite autoPlay; an explicit play() keeps remote audio alive.
          void a.play().catch(() => {});
        }
      }
      // Exposed as state so the translation layer can tap the same stream we
      // are already playing (no second mic, no extra media request).
      setRemoteStream(stream);
      setPhase("in-call");
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") connected = true;
      if (pc.connectionState === "failed") {
        // Renegotiate with an ICE restart instead of dying one-way.
        try { pc.restartIce(); } catch { /* ignore */ }
        if (started) void sendOffer(true);
      }
    };
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        const cand = e.candidate.toJSON();
        localCandBuf.current.push(cand);
        channel.send({ type: "broadcast", event: "ice", payload: { from: myId, candidate: cand } });
      }
    };

    channel
      .on("broadcast", { event: "answer" }, async ({ payload }) => {
        if (payload.from === myId) return;
        if (pc.signalingState !== "have-local-offer") return;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(payload.answer));
          setPhase("connecting");
          await applyPendingRemote();
          if (!peerReady.current) { peerReady.current = true; flushLocalIce(); }
        } catch { /* ignore */ }
      })
      .on("broadcast", { event: "offer" }, ({ payload }) => {
        if (payload.from === myId) return;
        void handleOffer(payload.offer as RTCSessionDescriptionInit);
      })
      .on("broadcast", { event: "hello" }, ({ payload }) => {
        if (payload.from === myId) return;
        setPeerHeard(true);
        peerReady.current = true;
        // Peer just subscribed. Re-send any ICE candidates we already emitted…
        flushLocalIce();
        // …and the SDP, in case the first broadcast was sent before they
        // were listening. Without this the peer never gets our media.
        if (myOfferDesc) {
          channel.send({ type: "broadcast", event: "offer", payload: { from: myId, offer: myOfferDesc, peerName, video } });
        } else if (myAnswerDesc) {
          sendAnswer();
        }
        // Piggyback the translation config so a late-joining peer gets it.
        sendTrCfg();
      })
      .on("broadcast", { event: "tcfg" }, ({ payload }) => {
        if (payload.from === myId) return;
        const p = payload as { lang?: unknown; consent?: unknown };
        setPeerLang(isLangCode(p.lang) ? p.lang : null);
        setPeerConsent(typeof p.consent === "boolean" ? p.consent : null);
      })
      .on("broadcast", { event: "ice" }, async ({ payload }) => {
        if (payload.from === myId) return;
        if (!peerReady.current) { peerReady.current = true; flushLocalIce(); }
        if (!pc.remoteDescription) {
          pendingRemote.current.push(payload.candidate);
          return;
        }
        try {
          await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
        } catch { /* ignore */ }
      })
      .on("broadcast", { event: "bye" }, ({ payload }) => {
        if (payload.from === myId) return;
        endCall(true);
      })
      .subscribe(async (status) => {
        if (status !== "SUBSCRIBED") return;
        // Announce readiness so the peer can (re)flush its buffered ICE.
        channel.send({ type: "broadcast", event: "hello", payload: { from: myId } });
        sendTrCfg();
        try {
          let stream: MediaStream;
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
              video: video
                ? { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 } }
                : false,
            });
          } catch {
            // Camera busy/denied → still join with audio so the call works.
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          }
          if (closed) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          localStreamRef.current = stream;
          // Attach to the pre-created transceivers so our media is always
          // actually sent (addTrack alone can land on a recvonly m-line).
          for (const t of stream.getTracks()) {
            t.enabled = true;
            const tr = pc
              .getTransceivers()
              .find((x) => (x.receiver.track?.kind ?? x.sender.track?.kind) === t.kind && !x.sender.track);
            if (tr) {
              await tr.sender.replaceTrack(t);
              try { tr.direction = "sendrecv"; } catch { /* ignore */ }
            } else {
              pc.addTrack(t, stream);
            }
          }
          // Guarantee every m-line we own is actually sending.
          pc.getTransceivers().forEach((tr) => {
            if (tr.sender.track) {
              try { tr.direction = "sendrecv"; } catch { /* ignore */ }
            }
          });
          if (video && localVideoRef.current) localVideoRef.current.srcObject = stream;

          if (mode === "outgoing") {
            await sendOffer();
          } else if (incomingOffer) {
            await handleOffer(incomingOffer);
          }
        } catch (e) {
          console.error("call setup failed", e);
          endCall(true);
        }
      });

    // Keep re-announcing until the peer connection is actually up, so a slow
    // network or a late-joining peer can still complete the handshake.
    const retry = setInterval(() => {
      if (connected || pc.connectionState === "connected") return;
      channel.send({ type: "broadcast", event: "hello", payload: { from: myId } });
      if (myOfferDesc && pc.signalingState !== "stable") {
        channel.send({ type: "broadcast", event: "offer", payload: { from: myId, offer: myOfferDesc, peerName, video } });
      } else if (myAnswerDesc) {
        sendAnswer();
      }
      flushLocalIce();
    }, 2000);

    // Outgoing call nobody picks up: stop ringing after a minute.
    const ringTimeout =
      mode === "outgoing"
        ? setTimeout(() => {
            if (!connected) endCall();
          }, 60000)
        : null;

    return () => {
      closed = true;
      clearInterval(retry);
      if (ringTimeout) clearTimeout(ringTimeout);
      pc.close();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accepted]);


  useEffect(() => {
    if (phase !== "in-call") return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Ringtone (incoming, before accept) and ringback (outgoing, while the
  // peer hasn't picked up). WebAudio-generated, stops the moment the call
  // state moves on or the overlay unmounts.
  useEffect(() => {
    if (!accepted && mode === "incoming") {
      startCallTone("ringtone");
      return () => stopCallTone();
    }
    if (accepted && mode === "outgoing" && phase === "ringing") {
      startCallTone("ringback");
      return () => stopCallTone();
    }
    stopCallTone();
  }, [accepted, mode, phase]);

  const endCall = (skipBye = false) => {
    if (!skipBye) chRef.current?.send({ type: "broadcast", event: "bye", payload: { from: myId } });
    setPhase("ended");
    setTimeout(onClose, 400);
  };

  // Reject an incoming call before it is answered: tell the caller and close.
  const declineCall = () => {
    setPhase("ended");
    const ch = supabase.channel(`call:${room}`, { config: { broadcast: { self: false } } });
    ch.subscribe((status) => {
      if (status !== "SUBSCRIBED") return;
      ch.send({ type: "broadcast", event: "bye", payload: { from: myId } });
      setTimeout(() => supabase.removeChannel(ch), 300);
    });
    setTimeout(onClose, 350);
  };


  const toggleMute = () => {
    const enabled = localStreamRef.current?.getAudioTracks()[0]?.enabled;
    if (localStreamRef.current) localStreamRef.current.getAudioTracks().forEach((t) => (t.enabled = !enabled));
    setMuted(!!enabled);
  };

  // Speaker toggle. Where the browser exposes multiple audio outputs
  // (setSinkId + enumerateDevices), route to a non-default output for
  // "speaker" and back to the default for "earpiece". Where it doesn't
  // (most mobile browsers pick the route themselves), fall back to a
  // volume change so the toggle still does something audible.
  const toggleLoud = () => {
    const next = !loud;
    setLoud(next);
    const els = [remoteAudioRef.current, remoteVideoRef.current].filter(
      (e): e is HTMLMediaElement => !!e,
    );
    for (const el of els) el.volume = next ? 1 : 0.5;
    void (async () => {
      try {
        const withSink = els as Array<HTMLMediaElement & { setSinkId?: (id: string) => Promise<void> }>;
        if (!withSink[0]?.setSinkId || !navigator.mediaDevices?.enumerateDevices) return;
        const outs = (await navigator.mediaDevices.enumerateDevices()).filter(
          (d) => d.kind === "audiooutput" && d.deviceId,
        );
        if (outs.length < 2) return;
        const target = next
          ? (outs.find((d) => d.deviceId !== "default") ?? outs[0])
          : (outs.find((d) => d.deviceId === "default") ?? outs[0]);
        for (const el of withSink) await el.setSinkId?.(target.deviceId).catch(() => {});
      } catch { /* routing unsupported — volume fallback already applied */ }
    })();
  };

  // In-call notes, stored locally per room (no backend change).
  const NOTE_KEY = `ember_call_note_${room}`;
  const openNote = () => {
    try { setNote(localStorage.getItem(NOTE_KEY) ?? ""); } catch { /* ignore */ }
    setNoteOpen(true);
  };
  const saveNote = (v: string) => {
    setNote(v);
    try { localStorage.setItem(NOTE_KEY, v); } catch { /* ignore */ }
  };

  const toggleCam = () => {
    const tracks = localStreamRef.current?.getVideoTracks() ?? [];
    if (!tracks.length) return;
    const enabled = tracks[0].enabled;
    tracks.forEach((t) => (t.enabled = !enabled));
    setCamOff(enabled);
  };

  const flipCamera = async () => {
    if (!video) return;
    const next = facing === "user" ? "environment" : "user";
    const oldTracks = localStreamRef.current?.getVideoTracks() ?? [];
    // Stop existing video tracks first so the OS releases the camera before
    // we ask for the other lens — otherwise some devices hand back a dead
    // track and the preview stays black.
    oldTracks.forEach((t) => t.stop());
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: next } },
      });
      const newTrack = newStream.getVideoTracks()[0];
      const pc = pcRef.current;
      const sender = pc?.getSenders().find((s) => s.track?.kind === "video");
      await sender?.replaceTrack(newTrack);
      const old = localStreamRef.current;
      if (old) {
        old.getVideoTracks().forEach((t) => old.removeTrack(t));
        old.addTrack(newTrack);
        if (localVideoRef.current) {
          // Force the <video> to pick up the new track by re-assigning srcObject.
          localVideoRef.current.srcObject = null;
          localVideoRef.current.srcObject = old;
          try { await localVideoRef.current.play(); } catch { /* ignore */ }
        }
      }
      // sync toggle-state with the new track
      newTrack.enabled = !camOff ? true : false;
      setFacing(next);
    } catch (e) {
      console.error("flip camera failed", e);
      // Try to recover the previous facing so we don't get stuck with no camera.
      try {
        const recover = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: facing } },
        });
        const rt = recover.getVideoTracks()[0];
        const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === "video");
        await sender?.replaceTrack(rt);
        const s = localStreamRef.current;
        if (s) {
          s.getVideoTracks().forEach((t) => s.removeTrack(t));
          s.addTrack(rt);
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = null;
            localVideoRef.current.srcObject = s;
          }
        }
      } catch { /* ignore */ }
    }
  };

  // ---------- live translation ----------
  // Enabled only when: both languages are known and different, the peer has
  // explicitly consented to their voice being processed, and I picked a
  // language for myself. Anything missing → translation stays off and the call
  // behaves exactly as before.
  const trReady = !!myLang && !!peerLang && myLang !== peerLang && peerConsent === true;
  const {
    state: trState,
    captions,
    error: trError,
  } = useCallTranslation({
    stream: remoteStream,
    enabled: trReady && phase === "in-call",
    from: peerLang,
    to: myLang,
    script,
  });
  const voiceStatus = useMemo(() => voiceLayerStatus(), []);
  const trBadge =
    !myLang ? "Translation off"
    : !peerLang ? "Waiting for their language…"
    : myLang === peerLang ? "Same language — no translation"
    : peerConsent === false ? "They declined voice translation"
    : peerConsent === null ? "Waiting for their consent…"
    : trState === "unavailable" || trState === "degraded" ? "Translation reconnecting…"
    : trState === "processing" ? "Translating…"
    : trState === "listening" ? "Live translation on"
    : "Connecting translation…";

  const timerLabel = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  const label =
    phase === "ringing"
      ? mode === "outgoing"
        ? peerHeard
          ? "Ringing…"
          : "Calling…"
        : "Connecting…"
      : phase === "connecting" ? "Connecting…"
      : phase === "in-call" ? timerLabel
      : "Call ended";

  // PiP drag handlers — clamped to viewport with a small safe margin.
  const onPipPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pipPos.x,
      origY: pipPos.y,
      moved: false,
    };
  };
  const onPipPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) > 4) d.moved = true;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pipW = 112; // matches w-28
    const pipH = 160; // matches h-40
    const nx = Math.min(Math.max(8, d.origX + dx), w - pipW - 8);
    const ny = Math.min(Math.max(8, d.origY + dy), h - pipH - 8);
    setPipPos({ x: nx, y: ny });
  };
  const onPipPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    dragRef.current = null;
    try { (e.target as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    if (d && !d.moved) {
      // Treated as a tap → swap large/small views.
      setSwapped((s) => !s);
    }
  };

  const selfInitial = "Y"; // "You"
  const peerInitial = peerName.charAt(0).toUpperCase();

  // Live captions of the other person, translated into my language.
  const captionStrip =
    trReady && captions.length ? (
      <div className="pointer-events-none absolute inset-x-0 bottom-[132px] z-20 flex flex-col items-center gap-1 px-4">
        {captions.slice(-2).map((c) => (
          <div
            key={c.id}
            className={`max-w-md rounded-2xl bg-black/70 px-4 py-2 text-center text-[14px] leading-snug text-foreground backdrop-blur-sm ${
              c.partial ? "opacity-80" : ""
            }`}
          >
            {c.translated}
            <span className="mt-0.5 block text-[11px] text-muted-foreground">{c.source}</span>
          </div>
        ))}
      </div>
    ) : null;

  const trSheet = trOpen ? (
    <div className="absolute inset-0 z-40 flex items-end bg-black/70 backdrop-blur-sm" onClick={() => setTrOpen(false)}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="premium-sheet animate-slide-up max-h-[85%] w-full overflow-y-auto rounded-t-3xl border-t border-border px-5 pb-8 pt-5"
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-heading text-sm font-semibold text-foreground">Live translation</h3>
          <button onClick={() => setTrOpen(false)} aria-label="Close" className="text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-muted-foreground">I speak / read</p>
        <div className="mb-4 grid grid-cols-2 gap-2">
          {LANGUAGES.map((l) => (
            <button
              key={l.code}
              onClick={() => setMyLang(l.code)}
              className={`rounded-xl border px-3 py-2 text-left text-[13px] ${
                myLang === l.code
                  ? "border-primary/70 bg-primary/15 text-primary"
                  : "border-border bg-card text-foreground"
              }`}
            >
              {l.label}
              <span className="block text-[11px] text-muted-foreground">{l.native}</span>
            </button>
          ))}
        </div>

        {myLang && scriptSupported(myLang) && (
          <div className="mb-4 flex items-center gap-2">
            {(["native", "roman"] as Script[]).map((s) => (
              <button
                key={s}
                onClick={() => setScript(s)}
                className={`rounded-full border px-3 py-1.5 text-[12px] ${
                  script === s ? "border-primary/70 bg-primary/15 text-primary" : "border-border text-muted-foreground"
                }`}
              >
                {s === "native" ? "Native script" : "Roman (Hinglish)"}
              </button>
            ))}
          </div>
        )}

        <div className="mb-4 rounded-xl border border-border bg-card px-4 py-3 text-[12px] text-muted-foreground">
          They speak:{" "}
          <span className="text-foreground">
            {peerLang ? LANGUAGES.find((l) => l.code === peerLang)?.label : "not selected yet"}
          </span>
          <span className="mt-1 block">Status: {trBadge}</span>
        </div>

        <p className="mb-2 text-[11px] uppercase tracking-[0.2em] text-muted-foreground">Voice consent</p>
        <p className="mb-3 text-[12px] text-muted-foreground">
          Allow my voice to be used for translated speech during this call? Audio is processed only while you speak and
          is never stored.
        </p>
        <div className="mb-4 flex gap-2">
          <button
            onClick={() => setMyConsent(true)}
            className={`flex-1 rounded-xl border px-3 py-2 text-[13px] ${
              myConsent === true ? "border-primary/70 bg-primary/15 text-primary" : "border-border text-foreground"
            }`}
          >
            Allow
          </button>
          <button
            onClick={() => setMyConsent(false)}
            className={`flex-1 rounded-xl border px-3 py-2 text-[13px] ${
              myConsent === false ? "border-primary/70 bg-primary/15 text-primary" : "border-border text-foreground"
            }`}
          >
            Decline
          </button>
        </div>

        {!voiceStatus.available && (
          <p className="rounded-2xl border border-white/[0.07] bg-white/[0.04] px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
            Voice-identity preservation is currently unavailable, so translation is delivered as live text while the
            original call audio keeps playing. No generic AI voice is substituted.
          </p>
        )}
        {trError && <p className="mt-3 text-[11px] text-primary">{trError}</p>}
      </div>
    </div>
  ) : null;

  // Labelled control row (standard messenger layout): every applicable
  // control renders with a text label — voice calls get Mute / Speaker /
  // Translate / Note / End; video calls additionally get Camera + Switch.
  // (No "upgrade to video" button: the video transceiver is only negotiated
  // when the call starts as a video call, so a mid-call upgrade has no
  // handler in the existing RTC flow.)
  const ctrlBtn = (
    key: string,
    label: string,
    icon: React.ReactNode,
    onClick: () => void,
    active = false,
  ) => (
    <button key={key} onClick={onClick} aria-label={label} className="flex w-[60px] flex-col items-center gap-1.5">
      <span
        className={`ember-ctrl shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_22px_-12px_rgba(0,0,0,0.9)] backdrop-blur ${
          active ? "border-primary/70 bg-primary/20 text-primary" : ""
        }`}
      >
        {icon}
      </span>
      <span className="call-ctrl-label">{label}</span>
    </button>
  );
  const controls = (
    <>
      {ctrlBtn("mute", muted ? "Unmute" : "Mute", muted ? <MicOff className="h-[22px] w-[22px]" /> : <Mic className="h-[22px] w-[22px]" />, toggleMute, muted)}
      {video &&
        ctrlBtn("cam", camOff ? "Camera off" : "Camera", camOff ? <VideoOff className="h-[22px] w-[22px]" /> : <VideoIcon className="h-[22px] w-[22px]" />, toggleCam, camOff)}
      {video && ctrlBtn("flip", "Switch", <SwitchCamera className="h-[22px] w-[22px]" />, () => void flipCamera())}
      {ctrlBtn("speaker", "Speaker", loud ? <Volume2 className="h-[22px] w-[22px]" /> : <VolumeX className="h-[22px] w-[22px]" />, toggleLoud, loud)}
      {ctrlBtn("translate", "Translate", <Languages className="h-[22px] w-[22px]" />, () => setTrOpen(true), trReady && trState !== "idle")}
      {ctrlBtn("note", "Note", <NotebookPen className="h-[22px] w-[22px]" />, openNote)}
      <button onClick={() => endCall()} aria-label="End call" className="flex w-[64px] flex-col items-center gap-1.5">
        <span className="flex h-[60px] w-[60px] items-center justify-center rounded-full bg-[#e5303f] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_14px_30px_-8px_rgba(229,48,63,0.95)] active:scale-95">
          <PhoneOff className="h-6 w-6" />
        </span>
        <span className="call-ctrl-label">End</span>
      </button>
    </>
  );

  const noteSheet = noteOpen ? (
    <div className="absolute inset-0 z-30 flex items-end bg-black/70 backdrop-blur-sm" onClick={() => setNoteOpen(false)}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="premium-sheet animate-slide-up w-full rounded-t-3xl border-t border-border px-5 pb-8 pt-5"
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-heading text-sm font-semibold text-foreground">Call Note</h3>
          <button onClick={() => setNoteOpen(false)} aria-label="Close" className="text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>
        <textarea
          value={note}
          onChange={(e) => saveNote(e.target.value)}
          rows={5}
          placeholder="Quick note while talking…"
          className="w-full resize-none rounded-2xl border border-border bg-card px-4 py-3 text-[13px] text-foreground outline-none placeholder:text-muted-foreground"
        />
        <p className="mt-2 text-[11px] text-muted-foreground">Saved automatically on this device.</p>
      </div>
    </div>
  ) : null;

  // ---------- Incoming: accept / decline gate ----------
  if (!accepted) {
    return (
      <div className="call-stage-bg animate-fade-in fixed inset-0 z-[90] flex flex-col items-center justify-between px-6 pb-14 pt-20">
        <div className="flex flex-col items-center gap-3">
          <span className="text-[12px] uppercase tracking-[0.28em] text-muted-foreground">
            {video ? "Incoming video call" : "Incoming voice call"}
          </span>
          <span className="relative mt-6 flex h-[136px] w-[136px] items-center justify-center">
            <span className="call-pulse-ring" />
            <span className="call-pulse-ring call-pulse-ring-delay" />
            {peerDp ? (
              <img
                src={peerDp}
                alt={peerName}
                className="h-[136px] w-[136px] rounded-full border-2 border-primary/70 object-cover shadow-[0_30px_60px_-24px_rgba(0,0,0,0.9)]"
              />
            ) : (
              <span className="flex h-[136px] w-[136px] items-center justify-center rounded-full border-2 border-primary bg-secondary font-heading text-4xl font-semibold text-foreground shadow-[0_30px_60px_-24px_rgba(0,0,0,0.9)]">
                {peerInitial}
              </span>
            )}
          </span>
          <span className="mt-5 font-heading text-[22px] font-semibold text-foreground">{peerName}</span>
          <span className="text-[13px] text-muted-foreground">Ringing…</span>
        </div>

        <div className="flex w-full max-w-xs items-center justify-between">
          <button
            onClick={declineCall}
            aria-label="Decline call"
            className="flex flex-col items-center gap-2"
          >
            <span className="flex h-[68px] w-[68px] items-center justify-center rounded-full bg-[#e5303f] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_12px_30px_-8px_rgba(229,48,63,0.9)] active:scale-95">
              <PhoneOff className="h-7 w-7" />
            </span>
            <span className="text-[12px] text-muted-foreground">Decline</span>
          </button>
          <button
            onClick={() => setAccepted(true)}
            aria-label="Accept call"
            className="flex flex-col items-center gap-2"
          >
            <span className="flex h-[68px] w-[68px] animate-pulse items-center justify-center rounded-full bg-[#22a355] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.3),0_12px_30px_-8px_rgba(34,163,85,0.9)] active:scale-95">
              {video ? <VideoIcon className="h-7 w-7" /> : <Phone className="h-7 w-7" />}
            </span>
            <span className="text-[12px] text-muted-foreground">Accept</span>
          </button>
        </div>
      </div>
    );
  }

  // ---------- Voice call ----------

  if (!video) {
    return (
      <div className="call-stage-bg animate-fade-in fixed inset-0 z-[80] flex flex-col px-6 pb-10 pt-8">
        <audio ref={remoteAudioRef} autoPlay playsInline />
        <div className="flex items-center gap-3">
          {peerDp ? (
            <img src={peerDp} alt={peerName} className="h-11 w-11 rounded-full object-cover" />
          ) : (
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-secondary font-heading text-base font-semibold text-foreground">
              {peerInitial}
            </span>
          )}
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate font-heading text-[17px] font-semibold text-foreground">{peerName}</span>
            <span className="text-[12px] text-muted-foreground">{label}</span>
          </div>
        </div>

        {/* Waveform */}
        <div className="mt-10 flex h-16 items-center justify-center gap-[3px]">
          {Array.from({ length: 44 }).map((_, i) => (
            <span
              key={i}
              className="w-[3px] rounded-full bg-primary"
              style={{
                height: `${8 + Math.abs(Math.sin(i * 0.7)) * 46}px`,
                opacity: 0.55 + Math.abs(Math.cos(i * 0.5)) * 0.45,
                animation: `wave-pulse 1.1s ease-in-out ${i * 0.045}s infinite`,
              }}
            />
          ))}
        </div>

        {/* Glowing avatar — pulse rings while the call is still ringing */}
        <div className="mt-8 flex justify-center">
          <span className="relative flex h-[132px] w-[132px] items-center justify-center">
            {phase !== "in-call" && (
              <>
                <span className="call-pulse-ring" />
                <span className="call-pulse-ring call-pulse-ring-delay" />
              </>
            )}
            {peerDp ? (
              <img
                src={peerDp}
                alt={peerName}
                className="h-[132px] w-[132px] rounded-full border-2 border-primary/70 object-cover shadow-[0_30px_60px_-24px_rgba(0,0,0,0.9)]"
              />
            ) : (
              <span className="flex h-[132px] w-[132px] items-center justify-center rounded-full border-2 border-primary bg-[#07332b] shadow-[0_30px_60px_-24px_rgba(0,0,0,0.9)]">
                <span className="flex h-[112px] w-[112px] items-center justify-center rounded-full bg-secondary font-heading text-4xl font-semibold text-foreground">
                  {peerInitial}
                </span>
              </span>
            )}
          </span>
        </div>
        <p className="mt-5 text-center font-heading text-[19px] font-semibold text-foreground">{peerName}</p>
        <p className="mt-1 text-center text-[13px] tabular-nums text-muted-foreground">{label}</p>

        {/* Controls */}
        <div className="mt-auto flex flex-wrap items-start justify-center gap-x-2 gap-y-3 pb-2">{controls}</div>
        {captionStrip}
        {noteSheet}
        {trSheet}
      </div>
    );
  }

  // ---------- Video call ----------
  return (
    <div className="animate-fade-in fixed inset-0 z-[80] bg-black">
      {/* Remote audio is carried by the <video> element below; this element
          is intentionally never assigned a stream in video mode. */}
      <audio ref={remoteAudioRef} autoPlay playsInline />
      <video
        ref={remoteVideoRef}
        autoPlay
        playsInline
        className={`absolute inset-0 h-full w-full object-cover ${swapped ? "hidden" : ""}`}
      />
      <video
        ref={localVideoRef}
        autoPlay
        playsInline
        muted
        className={`absolute inset-0 h-full w-full -scale-x-100 object-cover ${swapped ? "" : "hidden"} ${camOff && swapped ? "invisible" : ""}`}
      />
      {((swapped && camOff) || (!swapped && !remoteStreamRef.current)) && (
        <div className="absolute inset-0 flex items-center justify-center bg-[#08080a]">
          <div className="flex h-36 w-36 items-center justify-center rounded-full border-2 border-primary bg-secondary font-heading text-5xl text-foreground shadow-[0_30px_60px_-24px_rgba(0,0,0,0.9)]">
            {swapped ? selfInitial : peerInitial}
          </div>
        </div>
      )}

      {/* Top bar */}
      <div className="absolute inset-x-0 top-0 z-20 flex items-center gap-3 bg-gradient-to-b from-black/80 to-transparent px-4 pb-8 pt-5">
        {peerDp ? (
          <img src={peerDp} alt={peerName} className="h-10 w-10 rounded-full object-cover" />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary font-heading text-sm font-semibold text-foreground">
            {peerInitial}
          </span>
        )}
        <div className="flex min-w-0 flex-col leading-tight">
          <span className="truncate font-heading text-[16px] font-semibold text-foreground">{peerName}</span>
          <span className="text-[12px] text-muted-foreground">{label}</span>
        </div>
      </div>

      {/* Draggable PiP */}
      <div
        onPointerDown={onPipPointerDown}
        onPointerMove={onPipPointerMove}
        onPointerUp={onPipPointerUp}
        onPointerCancel={onPipPointerUp}
        style={{ left: pipPos.x, top: pipPos.y, touchAction: "none" }}
        className="absolute z-20 h-40 w-28 overflow-hidden rounded-2xl border border-white/15 bg-black shadow-lg"
      >
        {!swapped ? (
          camOff ? (
            <div className="flex h-full w-full items-center justify-center bg-[#0c0c0f]">
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-secondary font-heading text-2xl text-foreground">
                {selfInitial}
              </div>
            </div>
          ) : (
            <video
              autoPlay
              playsInline
              muted
              className="pointer-events-none h-full w-full -scale-x-100 object-cover"
              ref={(el) => {
                if (el && localStreamRef.current && el.srcObject !== localStreamRef.current) {
                  el.srcObject = localStreamRef.current;
                }
              }}
            />
          )
        ) : (
          <video
            autoPlay
            playsInline
            className="pointer-events-none h-full w-full object-cover"
            ref={(el) => {
              if (el && remoteStreamRef.current && el.srcObject !== remoteStreamRef.current) {
                el.srcObject = remoteStreamRef.current;
              }
            }}
          />
        )}
      </div>

      {/* Controls */}
      <div className="absolute inset-x-0 bottom-0 z-20 flex flex-wrap items-start justify-center gap-x-2 gap-y-3 bg-gradient-to-t from-black/85 to-transparent px-4 pb-8 pt-10">
        {controls}
      </div>
      {captionStrip}
      {noteSheet}
      {trSheet}
    </div>
  );
}
