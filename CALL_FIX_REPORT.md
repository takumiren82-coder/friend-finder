# 1:1 Voice/Video Calling — Fix Report

Date: 2026-12-08 · Repo: `friend-finder` (local clone only — **nothing was pushed to GitHub**)

The calling system was rebuilt where it was structurally unsound: the
negotiation core of `CallOverlay` was replaced with a proper
perfect-negotiation implementation, a global incoming-call host was added,
dead UI was wired up, and the ICE configuration was centralized. The call
UI, in-call notes and the live-translation layer are unchanged in look and
behaviour. The watch-party voice mesh (`useVoiceMesh`) was kept as-is
except that it now shares the fixed ICE configuration.

## Bugs found (with evidence) and what changed

### 1. Dead TURN credentials → calls fail on mobile data
- **Evidence:** `src/components/CallOverlay.tsx` (old lines 36–51) and
  `src/hooks/useVoiceMesh.ts` (old lines 9–24) hardcoded
  `turn:openrelay.metered.ca` with username/credential
  `openrelayproject`/`openrelayproject`. That free public relay has been
  dead for a long time, so any call that needed relaying (two phones on
  mobile data / symmetric carrier NAT) could connect signalling but never
  pass media — the classic "call connects, no audio/video" failure.
- **Fix:** New `src/lib/callRtc.ts` → `buildRtcConfig()`. STUN is always
  present; TURN is read from env (`VITE_TURN_URLS`, `VITE_TURN_USERNAME`,
  `VITE_TURN_CREDENTIAL`) and only added when configured. Both
  `CallOverlay` and `useVoiceMesh` now use it. See "What you must do"
  below — this is the one remaining user action.

### 2. Incoming calls only rang on the chat screen
- **Evidence:** The only incoming-offer listener lived in
  `src/routes/hub.index.tsx` (old lines 645–665) and existed only while
  that screen was mounted *and* a room was joined in that session. On
  Watch / Reels / Status / Gallery screens there was no listener at all —
  incoming calls were silently lost.
- **Fix:** New `src/components/IncomingCallHost.tsx`, mounted once in the
  hub layout (`src/routes/hub.tsx`). It subscribes to the signalling
  channel of every room this device knows — the main room
  (`nealth_room_code`) plus every per-contact room (`nealth_room_<id>`
  saved by the chat screens) — rescans for new rooms every 10 s, and opens
  the incoming-call UI from anywhere in the hub. It also:
  - closes the ringing UI if the caller cancels/hangs up first
    (`bye` listener — previously the callee's phone rang forever, bug 5);
  - replies `bye` (busy) instead of stacking a second call when a call is
    already on screen, via the call-active bus in `src/lib/callRtc.ts`
    (`setCallActive` is called by `CallOverlay` on mount/unmount).
  - The old per-screen listener in `hub.index.tsx` was removed to avoid
    double handling.

### 3. Dead Call / Video buttons in per-contact chats
- **Evidence:** `src/routes/hub.chat.$id.tsx` header buttons (old lines
  121–122) rendered Phone/Video icons with **no `onClick`** — tapping them
  did nothing, and that screen had no call UI or listener at all.
- **Fix:** Buttons now start an outgoing voice/video `CallOverlay` for
  that chat's room (disabled until a room exists); incoming calls for
  those rooms ring via the global host (bug 2).

### 4. Double remote audio (echo) in video calls
- **Evidence:** Old `CallOverlay` `pc.ontrack` assigned the remote stream
  to **both** `remoteAudioRef` (an `<audio>` element rendered in video
  mode) and `remoteVideoRef` — every remote sound played twice.
- **Fix:** `ontrack` now feeds exactly one element: the `<video>` element
  in video mode (it carries the audio), the `<audio>` element in voice
  mode.

### 5. Caller cancelling while ringing never reached the callee
- **Evidence:** Before Accept, the callee's `CallOverlay` runs no channel
  subscription (its signalling effect waits for `accepted`), and the old
  hub.index listener only handled `offer` — a caller's `bye` was never
  observed, so the incoming screen stayed up indefinitely.
- **Fix:** `IncomingCallHost` listens for `bye` on every room channel and
  dismisses a ringing incoming call for that room.

### 6. Signalling races / renegotiation churn
- **Evidence (old CallOverlay):**
  - The callee ran a full `setRemoteDescription` + `createAnswer` for
    *every* rebroadcast duplicate offer (the caller re-sent its offer
    every 1.5 s), churning the connection during setup.
  - The `offer` handler blanket-ignored offers on the outgoing side
    (`mode === "outgoing"` return), so a callee-initiated ICE restart
    could never recover a failed connection.
  - The ICE-restart path fired from both peers on `failed` with no glare
    resolution.
- **Fix (negotiation core rewritten):** Perfect negotiation — the callee
  is the polite peer (rolls back on glare), the caller is impolite
  (ignores colliding offers). Duplicate offers whose SDP is already
  answered are de-duplicated: the stored answer is simply re-sent.
  `onnegotiationneeded` drives offers; either side may renegotiate once
  the call is established; `connectionState === "failed"` triggers
  `pc.restartIce()` + a restart offer. ICE candidates remain buffered on
  both sides until a remote description exists, and the hello/heartbeat
  (now 2 s) re-flushes ICE and re-sends SDP until the connection is up —
  this compensates for Supabase broadcast being fire-and-forget.
  Outgoing calls that nobody answers now end automatically after 60 s.

### 7. Remote media could stay paused on mobile browsers
- **Evidence:** Old `ontrack` only set `srcObject`; several mobile
  browsers leave such elements paused despite `autoPlay`.
- **Fix:** Explicit `.play()` (with catch) on the remote audio/video
  element in `ontrack`. Local-preview and camera-flip `play()` behaviour
  was already present and is unchanged.

### 8. Smaller media/cleanup fixes in the rewrite
- Video `getUserMedia` now requests `width/height` ideals (1280×720)
  instead of an unconstrained stream; the audio-only fallback when the
  camera is busy/denied is preserved.
- If the overlay unmounts while `getUserMedia` is still pending, the
  acquired tracks are stopped instead of leaking a live mic/camera.
- Cleanup on end/reject/unmount (peer connection close, track stop,
  channel removal, heartbeat/ring-timeout clear) is centralised in the
  effect teardown.

## Files changed

| File | Change |
| --- | --- |
| `src/lib/callRtc.ts` | **New.** Shared ICE config (STUN + env TURN) and call-active bus. |
| `src/components/IncomingCallHost.tsx` | **New.** Global incoming-call listener for all hub screens/rooms. |
| `src/components/CallOverlay.tsx` | Negotiation core rewritten (perfect negotiation, offer dedupe, ICE restart, ring timeout); double-audio fix; `play()` fix; env RTC config. UI/translation/notes code preserved. |
| `src/routes/hub.tsx` | Mounts `<IncomingCallHost />` in the hub layout. |
| `src/routes/hub.index.tsx` | Removed the old screen-local incoming listener (replaced by the host). Outgoing call flow unchanged. |
| `src/routes/hub.chat.$id.tsx` | Call/Video buttons wired to `CallOverlay`. |
| `src/hooks/useVoiceMesh.ts` | Uses shared `buildRtcConfig()` (dead openrelay TURN removed). Mesh signalling untouched — watch-party voice keeps working as before. |
| `.env.example` | **New.** Documents the TURN env vars. |

Notes: `npm install` created `package-lock.json` (the repo previously only
had `bun.lock`). The build regenerated `src/routeTree.gen.ts` — the diff
there is solely the pre-existing untracked `hub.ai-photo` route being
picked up by the router generator; no routes were added by this fix.
`.env` was not read or modified.

## Verification

- `npx tsc --noEmit` → **exit 0, no errors.**
- `npm run build` → **succeeded** (vite + nitro output generated; one
  pre-existing rolldown "directive may not be preserved" warning unrelated
  to these files).
- `npx eslint` on the touched files reports only prettier formatting
  nits, most of them pre-existing in files that were never
  prettier-formatted; no functional lint errors were introduced.
- A live two-phone call could not be tested from here — please test with
  two devices/accounts after deploying (see below).

## What you must do (one action, free)

For calls to work reliably **between two phones on mobile data**, add a
free TURN service — without it, calls still work on most Wi-Fi /
same-network setups via STUN, but carrier-NAT-to-carrier-NAT calls can
fail to pass audio/video:

1. Sign up for a free TURN account — e.g. **Metered**
   (https://www.metered.ca, free tier) or **Cloudflare Calls/Realtime**
   (free tier). Create a TURN app/credential there.
2. Put its values in the app environment (`.env` locally, and the same
   variables wherever the app is deployed — Lovable/hosting env settings):
   - `VITE_TURN_URLS` — comma-separated `turn:`/`turns:` URLs from the provider
   - `VITE_TURN_USERNAME`
   - `VITE_TURN_CREDENTIAL`
3. Rebuild/redeploy the app (env vars are baked in at build time).

No other setup is needed: signalling uses the existing Supabase project,
and no code change is required when the TURN values are added.
