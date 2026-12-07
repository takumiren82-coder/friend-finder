// Shared WebRTC configuration + a tiny "a call is on screen" bus.
//
// TURN: STUN alone cannot traverse symmetric NATs (most mobile carrier
// networks), so calls between two phones on mobile data need a TURN relay.
// Configure one via env (no code change needed):
//   VITE_TURN_URLS       comma-separated turn:/turns: URLs
//   VITE_TURN_USERNAME   TURN username
//   VITE_TURN_CREDENTIAL TURN credential/password
// Free options: Metered (metered.ca) free tier, or Cloudflare Calls/Realtime
// free tier. Without these vars the app falls back to STUN-only, which still
// works on most Wi-Fi / same-network setups.

export function buildRtcConfig(): RTCConfiguration {
  const env = import.meta.env as Record<string, string | undefined>;
  const iceServers: RTCIceServer[] = [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
  ];
  const turnUrls = (env.VITE_TURN_URLS ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean);
  if (turnUrls.length && env.VITE_TURN_USERNAME && env.VITE_TURN_CREDENTIAL) {
    iceServers.push({
      urls: turnUrls,
      username: env.VITE_TURN_USERNAME,
      credential: env.VITE_TURN_CREDENTIAL,
    });
  }
  return { iceServers, iceCandidatePoolSize: 4 };
}

// --- call-active bus -------------------------------------------------------
// Lets the global incoming-call host know a CallOverlay is already on screen
// (outgoing or ringing) so it never stacks a second call on top.

let active = false;
const listeners = new Set<(v: boolean) => void>();

export function setCallActive(v: boolean) {
  if (active === v) return;
  active = v;
  listeners.forEach((fn) => fn(v));
}

export function isCallActive() {
  return active;
}

export function onCallActiveChange(fn: (v: boolean) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
