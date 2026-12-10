import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { buildRtcConfig } from "@/lib/callRtc";

// Multi-peer (mesh) WebRTC voice chat for Watch Together rooms.
// Signalling rides on a Supabase realtime broadcast channel; every pair of
// peers gets its own RTCPeerConnection. The peer with the smaller id always
// creates the offer, so there is never a glare/collision.
// ICE config is shared with 1:1 calls (STUN + env-configured TURN).

const RTC_CFG: RTCConfiguration = buildRtcConfig();

interface Peer {
  pc: RTCPeerConnection;
  sender?: RTCRtpSender;
  stream: MediaStream;
  analyser?: AnalyserNode;
}

export function useVoiceMesh(room: string, myId: string, active: boolean) {
  const [micOn, setMicOn] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [speakerOn, setSpeakerOn] = useState(true);
  const [speaking, setSpeaking] = useState<Record<string, boolean>>({});
  const peersRef = useRef<Map<string, Peer>>(new Map());
  const chRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const localAnalyser = useRef<AnalyserNode | null>(null);
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const acRef = useRef<AudioContext | null>(null);
  const pendingIce = useRef<Map<string, RTCIceCandidateInit[]>>(new Map());
  const micOnRef = useRef(false);
  const speakerRef = useRef(true);

  const send = useCallback(
    (event: string, payload: Record<string, unknown>) => {
      chRef.current?.send({ type: "broadcast", event, payload: { from: myId, ...payload } });
    },
    [myId],
  );

  const ctx = () => {
    acRef.current ??= new (window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    return acRef.current;
  };

  const attachAudio = useCallback((peerId: string, stream: MediaStream) => {
    let el = audioElsRef.current.get(peerId);
    if (!el) {
      el = document.createElement("audio");
      el.autoplay = true;
      (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
      audioElsRef.current.set(peerId, el);
      document.body.appendChild(el);
    }
    if (el.srcObject !== stream) el.srcObject = stream;
    el.muted = !speakerRef.current;
    void el.play().catch(() => {});
    try {
      const p = peersRef.current.get(peerId);
      if (p && !p.analyser) {
        const ac = ctx();
        void ac.resume().catch(() => {});
        const an = ac.createAnalyser();
        an.fftSize = 512;
        ac.createMediaStreamSource(stream).connect(an);
        p.analyser = an;
      }
    } catch {
      /* meter is optional */
    }
  }, []);

  const ensureLocal = useCallback(async (): Promise<MediaStream | null> => {
    // A cached stream is only usable while its mic track is still live —
    // the OS can end it (permission revoked, device unplugged), and sending
    // an ended track is silent for everyone.
    const cached = localRef.current?.getAudioTracks()[0];
    if (localRef.current && cached && cached.readyState === "live") return localRef.current;
    localRef.current = null;
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false,
      });
      localRef.current = s;
      setMicError(null);
      try {
        const ac = ctx();
        void ac.resume().catch(() => {});
        const an = ac.createAnalyser();
        an.fftSize = 512;
        ac.createMediaStreamSource(s).connect(an);
        localAnalyser.current = an;
      } catch {
        /* optional */
      }
      return s;
    } catch (err) {
      setMicError(
        err instanceof DOMException && err.name === "NotAllowedError"
          ? "Mic permission is blocked. Allow microphone access in your browser settings, then tap the mic again."
          : "Couldn't start your mic. Check that no other app is using it, then try again.",
      );
      return null;
    }
  }, []);

  const getPeer = useCallback(
    (peerId: string): Peer => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;
      const pc = new RTCPeerConnection(RTC_CFG);
      const stream = new MediaStream();
      const peer: Peer = { pc, stream };
      peersRef.current.set(peerId, peer);
      try {
        pc.addTransceiver("audio", { direction: "sendrecv" });
      } catch {
        /* older browsers */
      }
      peer.sender = pc.getSenders()[0];
      const local = localRef.current?.getAudioTracks()[0];
      if (local && peer.sender) void peer.sender.replaceTrack(local);
      pc.ontrack = (e) => {
        // Use e.track, NOT e.streams[0]: our senders are bare transceivers
        // fed via replaceTrack(), so tracks are signalled with no stream
        // association and spec-compliant browsers deliver ontrack with an
        // EMPTY e.streams array. Reading only e.streams[0] silently dropped
        // every remote track — the connection looked live but nobody could
        // hear anybody. Adding e.track to our own stream fixes playback in
        // every browser.
        if (!peer.stream.getTracks().includes(e.track)) peer.stream.addTrack(e.track);
        e.track.onunmute = () => attachAudio(peerId, peer.stream);
        attachAudio(peerId, peer.stream);
      };
      pc.onicecandidate = (e) => {
        if (e.candidate) send("v-ice", { to: peerId, candidate: e.candidate.toJSON() });
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "failed" && pc.signalingState === "stable") {
          void (async () => {
            try {
              const offer = await pc.createOffer({ iceRestart: true });
              await pc.setLocalDescription(offer);
              send("v-offer", { to: peerId, sdp: offer });
            } catch {
              /* ignore */
            }
          })();
        }
      };
      return peer;
    },
    [attachAudio, send],
  );

  // Make sure a peer's sender actually carries the live mic track before we
  // negotiate — replaceTrack is async, and an offer/answer generated before
  // it lands can leave the peer sending nothing.
  const ensureSenderTrack = useCallback(async (peer: Peer) => {
    const track = localRef.current?.getAudioTracks()[0];
    const sender = peer.sender ?? peer.pc.getSenders()[0];
    if (sender) peer.sender = sender;
    if (track && sender && sender.track !== track) {
      try {
        await sender.replaceTrack(track);
      } catch {
        /* same-kind audio replace should not need renegotiation */
      }
    }
  }, []);

  const offerTo = useCallback(
    async (peerId: string) => {
      const peer = getPeer(peerId);
      if (peer.pc.signalingState !== "stable") return;
      try {
        await ensureSenderTrack(peer);
        const offer = await peer.pc.createOffer();
        await peer.pc.setLocalDescription(offer);
        send("v-offer", { to: peerId, sdp: offer });
      } catch {
        /* a later join/restart will retry */
      }
    },
    [getPeer, ensureSenderTrack, send],
  );

  useEffect(() => {
    if (!active || !room || !myId) return;
    const ch = supabase.channel(`watchvoice:${room}`, { config: { broadcast: { self: false } } });
    chRef.current = ch;

    const flushIce = async (peerId: string) => {
      const peer = peersRef.current.get(peerId);
      const q = pendingIce.current.get(peerId) ?? [];
      if (!peer?.pc.remoteDescription) return;
      pendingIce.current.set(peerId, []);
      for (const c of q) {
        try {
          await peer.pc.addIceCandidate(new RTCIceCandidate(c));
        } catch {
          /* ignore */
        }
      }
    };

    ch.on("broadcast", { event: "v-join" }, ({ payload }) => {
      const p = payload as { from: string };
      if (!p.from || p.from === myId) return;
      send("v-hello", { to: p.from });
      if (myId < p.from) void offerTo(p.from);
    })
      .on("broadcast", { event: "v-hello" }, ({ payload }) => {
        const p = payload as { from: string; to: string };
        if (p.to !== myId || p.from === myId) return;
        if (myId < p.from) void offerTo(p.from);
      })
      .on("broadcast", { event: "v-offer" }, ({ payload }) => {
        const p = payload as { from: string; to: string; sdp: RTCSessionDescriptionInit };
        if (p.to !== myId) return;
        void (async () => {
          try {
            const peer = getPeer(p.from);
            const pc = peer.pc;
            // Glare guard (perfect negotiation, matching the "smaller id
            // offers" rule): if we also have an offer outstanding, the
            // smaller id's offer wins — they ignore ours; we (larger id)
            // roll ours back and answer theirs. Without this, simultaneous
            // ICE-restart offers made setRemoteDescription throw and the
            // pair stayed muted forever.
            if (pc.signalingState === "have-local-offer") {
              if (myId < p.from) return;
              await pc.setLocalDescription({ type: "rollback" });
            }
            if (pc.signalingState !== "stable" && pc.signalingState !== "have-remote-offer") return;
            await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
            await flushIce(p.from);
            await ensureSenderTrack(peer);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            send("v-answer", { to: p.from, sdp: answer });
          } catch {
            /* a later offer/restart will retry */
          }
        })();
      })
      .on("broadcast", { event: "v-answer" }, ({ payload }) => {
        const p = payload as { from: string; to: string; sdp: RTCSessionDescriptionInit };
        if (p.to !== myId) return;
        void (async () => {
          try {
            const peer = peersRef.current.get(p.from);
            if (!peer || peer.pc.signalingState !== "have-local-offer") return;
            await peer.pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
            await flushIce(p.from);
          } catch {
            /* ignore */
          }
        })();
      })
      .on("broadcast", { event: "v-ice" }, ({ payload }) => {
        const p = payload as { from: string; to: string; candidate: RTCIceCandidateInit };
        if (p.to !== myId) return;
        const peer = peersRef.current.get(p.from);
        if (peer?.pc.remoteDescription) {
          void peer.pc.addIceCandidate(new RTCIceCandidate(p.candidate)).catch(() => {});
        } else {
          const q = pendingIce.current.get(p.from) ?? [];
          q.push(p.candidate);
          pendingIce.current.set(p.from, q);
        }
      })
      .on("broadcast", { event: "v-bye" }, ({ payload }) => {
        const p = payload as { from: string };
        const peer = peersRef.current.get(p.from);
        if (peer) {
          peer.pc.close();
          peersRef.current.delete(p.from);
        }
        const el = audioElsRef.current.get(p.from);
        if (el) {
          el.srcObject = null;
          el.remove();
          audioElsRef.current.delete(p.from);
        }
      });

    void ch.subscribe((status) => {
      if (status === "SUBSCRIBED") send("v-join", {});
    });

    const peers = peersRef.current;
    const audioEls = audioElsRef.current;
    return () => {
      send("v-bye", {});
      peers.forEach((p) => p.pc.close());
      peers.clear();
      audioEls.forEach((el) => {
        el.srcObject = null;
        el.remove();
      });
      audioEls.clear();
      localRef.current?.getTracks().forEach((t) => t.stop());
      localRef.current = null;
      supabase.removeChannel(ch);
      chRef.current = null;
    };
  }, [active, room, myId, getPeer, offerTo, ensureSenderTrack, send]);

  useEffect(() => {
    if (!active) return;
    const buf = new Uint8Array(256);
    const level = (an?: AnalyserNode | null) => {
      if (!an) return 0;
      an.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      return Math.sqrt(sum / buf.length);
    };
    const t = setInterval(() => {
      const next: Record<string, boolean> = {};
      peersRef.current.forEach((p, id) => {
        next[id] = level(p.analyser) > 0.045;
      });
      next[myId] = micOnRef.current && level(localAnalyser.current) > 0.045;
      setSpeaking((prev) => {
        const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
        for (const k of keys) if (!!prev[k] !== !!next[k]) return next;
        return prev;
      });
    }, 250);
    return () => clearInterval(t);
  }, [active, myId]);

  const toggleMic = useCallback(async () => {
    if (micOnRef.current) {
      localRef.current?.getAudioTracks().forEach((t) => (t.enabled = false));
      micOnRef.current = false;
      setMicOn(false);
      return;
    }
    const s = await ensureLocal();
    if (!s) return; // micError is set by ensureLocal so the UI can explain
    s.getAudioTracks().forEach((t) => (t.enabled = true));
    await Promise.all([...peersRef.current.values()].map((p) => ensureSenderTrack(p)));
    void acRef.current?.resume().catch(() => {});
    micOnRef.current = true;
    setMicOn(true);
  }, [ensureLocal, ensureSenderTrack]);

  const toggleSpeaker = useCallback(() => {
    speakerRef.current = !speakerRef.current;
    audioElsRef.current.forEach((el) => (el.muted = !speakerRef.current));
    setSpeakerOn(speakerRef.current);
  }, []);

  return { micOn, toggleMic, micError, speakerOn, toggleSpeaker, speaking };
}
