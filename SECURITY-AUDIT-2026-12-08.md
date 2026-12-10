# NEALTH (friend-finder) — Security & Privacy Audit #2

Date: 2026-12-08 · Scope: full client + Worker backend (D1/KV compat layer,
/api/* routes, TanStack server functions). Builds on
`~/workspace/security-hardening-report.md` (audit #1) — its fixes were
re-verified as still present before going deeper. No secret VALUES appear
anywhere in this report — names/locations only.

Status: COMPLETE (code + build verified; deploy blocked by temp-account
rotation — see "Deploy status").

## Prior fixes re-verified (audit #1)
- anime-ai image cap + MIME allowlist: PRESENT (to re-confirm in this pass)
- translate audio cap: PRESENT (to re-confirm)
- youtube id validation: PRESENT (to re-confirm)
- crypto device ids / 6-digit crypto room codes: PRESENT
- server.ts security headers: PRESENT
- SUPABASE_SERVICE_ROLE_KEY referenced only in server-only module: re-checking

## Findings (this pass)

### F1 — CRITICAL — /api/db/query access guards existed but were NEVER CALLED
`src/lib/backend.server.ts` defines `validateSpec()` (room_code scope
required for messages/statuses, scope required for kv_state, mutations need
filters, insert caps) — but `runQuery()` never invoked it. Result: anyone on
the internet could POST an unfiltered `select` on `messages` and dump every
room's chat history, or run unscoped mutations, via the public endpoint.
Also: select `limit` was passed through unbounded.
FIXED: `runQuery()` now calls `validateSpec()` before executing; select
limit hard-capped at 1000 (and applied when the client asked for none);
raw D1 error text no longer returned to clients (generic "Query failed",
detail in server log). One correction vs the dead-code version: its
mutation rule required room_code on ALL messages/statuses updates and
deletes, but the real client tombstones by `id` alone — wiring it as-is
would have broken delete-for-everyone. Rule now: selects need room_code
eq; update/delete need room_code eq OR id eq. Verified against every real
call site (hub.chat, hub.index, hub.status, compat postgres_changes
poller — all scope by room_code or id; kv_state currently has no client
callers, and its new insert-scope rule matches its documented shape).

### F2 — HIGH — Gate codes in plaintext in the client bundle + AI prompt
The hub's only entry gate codes appear in plaintext in
`src/lib/alafi-local.ts` (on-device Alafi brain literally recites them —
client code, ships to every browser) and in the system prompt of
`src/routes/api/alafi.ts`. Worse, /api/alafi is unauthenticated, so anyone
could ask the AI for the codes without ever passing the gate. The gate
itself verifies against SHA-256 hashes (`passport-local.ts`), so removing
the plaintext does not break entry.
FIXED: plaintext codes removed from `alafi-local.ts` (the canned answer
now says only the owner has the codes) and from the `/api/alafi` system
prompt (replaced with an explicit never-reveal instruction — she no
longer knows them). Gate verification itself uses SHA-256 hashes and is
unaffected. RESIDUAL: the gate is still client-side — the hashes ship in
the bundle and short codes are dictionary-brute-forceable offline. The
gate is a privacy screen, not a security boundary; see residual risks.

### F3 — HIGH — Rate limiter existed but was wired NOWHERE
`src/lib/ratelimit.ts` (in-isolate per-IP limiter) is imported by zero
routes/functions. Every /api route and AI server function was open to
unbounded flooding (Workers-AI / Lovable-credit burn, D1 write floods).
FIXED: limiter now wired into every /api route (db/query 900/min,
rt/poll 900, rt/send 600, rt/track 600, rt/untrack 300, files/upload 60,
files/remove 60, files/list 300, alafi 40, alafi-tts 60 — all per IP) and
into all four AI/YouTube server functions via a new
`serverFnRateLimitOk()` helper (anime-ai 20, ai-photo 20, translate 90,
youtube 60 per minute per IP; fails open if the request accessor is
unavailable, so a limiter bug can't kill the features). Limits sit well
above measured legit use (realtime poll ≈67/min/channel, translate
≈27/min/call). NOTE: in-isolate limiter — per-PoP, blunts floods, is not
a global quota (documented in the module itself).

### F4 — HIGH — File upload: no size cap, no content-type allowlist; files served inline from app origin
`src/routes/api/files/upload.ts` accepted any bytes with any client-chosen
Content-Type; `src/routes/api/files/get.ts` serves them back with that
exact type, inline, from the app's own origin → stored-XSS via an uploaded
HTML/SVG "file", plus unbounded storage abuse (KV 25 MB throw was the only
limit, after full buffering).
FIXED, two layers. Upload: 25 MB cap enforced (Content-Length pre-check
+ post-buffer check); active-content types refused with 415 (text/html,
xhtml, SVG, JavaScript). Serve (`files/get.ts`): the stored type is no
longer trusted — only a fixed set of inert media types (jpeg/png/webp/
gif/avif/heic, mp4/webm/quicktime, common audio) is served inline with
its real type; everything else (documents included) is forced to
application/octet-stream + attachment disposition; every file response
now carries `Content-Security-Policy: sandbox` and
`X-Content-Type-Options: nosniff`, so a stored file can never execute
script in the app origin even on direct navigation. Gallery/status/chat
media (all in the inline set) plays exactly as before.

### F5 — MEDIUM — /api/files/list enumerates the whole bucket when prefix is empty
`listFileRows` returns every file row in the bucket; paths embed room +
user id + timestamps, so an unauthenticated caller could enumerate all
users' gallery/status file paths (and then fetch them via the public get
route).
FIXED: empty prefix now rejected (400) — the only caller (gallery.ts)
always passes a room or room/uid prefix. List output also hard-capped at
1000 entries.

### F6 — MEDIUM — Realtime routes accept unbounded payloads
`/api/rt/send` and `/api/rt/track` JSON-stringify arbitrary-size payloads
into D1 rows (storage flood / poll-response bloat).
FIXED: `/api/rt/send` payload capped at 64 KB JSON (channel ≤200 chars,
event ≤100); `/api/rt/track` state capped at 4 KB JSON. Over-limit → 413.

### F7 — LOW — alafi-tts debug mode + 502 body leak upstream error text
`src/routes/api/alafi-tts.ts` returns upstream error messages and stage
diagnostics to any caller (and a client-supplied `debug: true` flag
enables a richer dump). No secrets in them, but they fingerprint the
backend stack for an attacker.
FIXED: 502 body and debug JSON now carry stage names only; raw upstream
messages go to the server log. The client only checks `res.ok`, so
nothing breaks. Same treatment applied to the AI server functions
(anime-ai, ghibli, translate): upstream response bodies are logged
server-side, clients get status-only errors (the
`TRANSLATION_CONNECTION_ERROR:` prefix the client parses is preserved).

### F8 — LOW — `.env` is tracked in git and not in .gitignore
`.env` contains only Supabase publishable (public-by-design) keys, project
id and URLs — verified by variable NAME, values not printed. No service
key, no LOVABLE_API_KEY, no TURN credentials in it. Still: tracking `.env`
is how real secrets eventually leak; one future edit could add one.
FIXED (locally): `.env` + `.env.*` added to .gitignore (with
`!.env.example`), and `.env` removed from the git index
(`git rm --cached`; the file stays on disk). NOT pushed — the remote
history still contains the old `.env` until the owner pushes; its
contents are public-by-design publishable keys for the DEAD Supabase
project, so no rotation is needed for it. If a real secret ever lands in
a tracked file, rotate it first, then scrub.

## Checked and found OK (this pass)
- CORS: no `Access-Control-Allow-Origin` on any /api route — the API is
  same-origin only. Sole exception: `/api/public/book/$id` sets `*` on a
  proxy of public-domain Gutenberg texts (public data, no credentials) —
  acceptable.
- book.$id: id stripped to digits, fixed gutenberg.org URL templates —
  no SSRF. Re-verified.
- Server-function validators (audit #1): anime-ai cap+MIME allowlist,
  ghibli zod enum + 11M cap, translate 5.5M cap, youtube id regex — all
  still present.
- SQL injection: compat layer builds SQL only from the column allowlist;
  every value is a bound `?` parameter (whereClause/insert/update). No
  string interpolation of user values anywhere in backend.server.ts.
- Secrets sweep of src/: LOVABLE_API_KEY is read only inside server
  function handlers (process.env, server-side). SUPABASE_SERVICE_ROLE_KEY
  is referenced only in `src/integrations/supabase/client.server.ts`
  (server-only). No ElevenLabs key anywhere in the app (Alafi's
  ElevenLabs voice lives outside this repo). The only client-shipped
  credentials remain the Supabase PUBLISHABLE key (public by design; the
  project behind it is dead) and the static TURN credential (see
  residual risks).

## Verification
- `npx tsc --noEmit` — clean.
- `npm run build` — succeeded (production Worker + client bundle).
- Built client bundle (`.output/public`) swept for secret patterns:
  gate code `NEALTH2026` — GONE (was present before this pass via
  alafi-local.ts). `LOVABLE_API_KEY` — absent. ElevenLabs — absent.
  Actual secret keys — none; the only `sb_secret_` string in the bundle
  is supabase-js's own key-format prefix check inside the library code,
  not a key. No TURN credential values (the VITE_TURN_* vars are unset in
  this environment, so calls fall back to STUN).
- Dependencies: `npm audit` and `bun audit` both attempted; the sandbox
  egress policy blocks the npm audit endpoints (403 policy_denied), so
  NO vulnerability counts could be obtained — same limitation as audit
  #1. No dependency versions were changed blind.

## Deploy status — NOT deployed (account boundary, read carefully)
- The currently live NEALTH URL (chip-fighter workers.dev) still
  answers HTTP 200 but serves the PRE-audit build.
- Redeploy from this session is not possible onto that URL: wrangler's
  cached temporary account is now a DIFFERENT project's temp account
  (the BULGARI one — the chip-fighter temp credentials have rotated
  away, the recurring temp-account problem). Deploying NEALTH there
  would mix two projects the owner ordered kept separate, so the deploy
  was deliberately stopped. Side effect of the attempts: an empty KV
  namespace named `takumiren82-coder-friend-finder-files` was created on
  that temp account before the stop; it is unused by any live worker.
  That account also reports its D1 free-plan limit reached.
- The hardened build is verified and ready in `.output/`. Deploy path
  (same as DESIGN-NOTES documented): from a session holding NEALTH's
  account, `bun run build` + `npx wrangler --cwd .output deploy
  --temporary` — or permanently, under the owner's own Cloudflare
  account via one-time `wrangler login`.

## Residual risks (honest — not fixable by code alone in this model)
1. **No real authentication.** Hub identity is a self-chosen localStorage
   device id (~41-bit random). Anyone who learns a room code can join
   that room and post under any name/id, read that room's messages via
   the (now scope-enforced) API, tombstone any single message by id,
   delete any file whose path they know, and forge realtime broadcasts
   into any channel. The room code IS the security boundary. Real fix:
   user accounts with server-verified sessions (product decision), or
   at minimum per-room signed member tokens issued at gate entry.
2. **Gate is a privacy screen, not a boundary.** Codes are verified
   client-side against SHA-256 hashes that ship in the bundle; short
   codes are offline-brute-forceable. Plaintext disclosure is fixed
   (F2), but anyone technical can extract/bypass the gate. Real fix:
   server-side code verification issuing a short-lived session cookie —
   needs the gate flow redesigned around the Worker.
3. **File URLs are public-by-path.** `/api/files/get` is unauthenticated
   (the app shares these URLs as "public URLs" by design). Paths embed
   room + user id + timestamp — hard to guess, but a leaked/shared URL
   opens the file forever. Real fix: private files + short-lived signed
   URLs from the Worker (needs a signing secret in Worker env and
   client changes everywhere media URLs are stored in messages —
   stored messages contain baked-in URLs, so this needs a migration
   plan, not a flag flip).
4. **Watch Party host powers are client-side.** `isHostLocal()` trusts a
   localStorage flag; kick/ban/mute-all are enforced only in each
   client's UI, and the voice-mesh channel accepts broadcasts from
   anyone with the room code. Real fix: server-issued host token +
   server-checked control events (the rt layer would need sender
   authentication, which circles back to risk 1).
5. **Plaintext local message cache.** Up to 400 messages per room sit in
   localStorage (`msg-cache.ts`) — anyone with the unlocked phone reads
   them. Mitigation options (shorten retention, encrypt at rest with a
   device key) trade away the instant-paint UX; owner's call.
6. **Static TURN credential** ships in the client bundle when configured
   (unavoidable for browser WebRTC with static creds). Prefer a provider
   with short-lived/rotating credentials (e.g. Cloudflare Calls) — the
   credential then expires before it can be abused.
7. **Rate limiting is per-isolate, per-PoP** — it blunts floods from one
   IP but is not a global quota; a distributed flood can still spend AI
   credits. Durable fix: authenticated quotas (risk 1) or Cloudflare
   WAF rate-limit rules on the owner's account.
8. **Old `.env` remains in remote git history** until the owner pushes
   the untracking commit (this pass did not push, per instructions).
   Contents are public publishable keys for a dead project — low risk.

## Files changed (this pass)
| File | Change |
| --- | --- |
| `src/lib/backend.server.ts` | validateSpec WIRED into runQuery (+ mutation rule corrected to room_code-or-id), select limit hard-capped at 1000, kv_state insert scope rule, generic client-facing DB errors |
| `src/lib/ratelimit.ts` | Added `serverFnRateLimitOk()` helper for server functions |
| `src/routes/api/db/query.ts` | Per-IP rate limit (900/min) |
| `src/routes/api/rt/send.ts` | Rate limit (600/min) + payload cap 64 KB + channel/event length caps |
| `src/routes/api/rt/track.ts` | Rate limit (600/min) + presence state cap 4 KB |
| `src/routes/api/rt/poll.ts` | Rate limit (900/min) |
| `src/routes/api/rt/untrack.ts` | Rate limit (300/min) |
| `src/routes/api/files/upload.ts` | Rate limit (60/min), 25 MB cap, active-content types refused (415), generic errors |
| `src/routes/api/files/get.ts` | Safe-type forcing (inline media allowlist; everything else octet-stream + attachment), CSP sandbox + nosniff on file responses |
| `src/routes/api/files/list.ts` | Rate limit (300/min), empty prefix refused (bucket enumeration), output capped at 1000 |
| `src/routes/api/files/remove.ts` | Rate limit (60/min), paths capped at 100, generic errors |
| `src/routes/api/alafi.ts` | Rate limit (40/min); gate codes removed from system prompt, replaced with never-reveal instruction |
| `src/routes/api/alafi-tts.ts` | Rate limit (60/min); debug/502 responses carry stage only, raw errors to server log |
| `src/lib/alafi-local.ts` | Gate-code answer replaced — on-device brain no longer recites the codes |
| `src/lib/anime-ai.functions.ts` | Rate limit (20/min/IP); upstream error bodies logged, not returned |
| `src/lib/ghibli.functions.ts` | Rate limit (20/min/IP); upstream error bodies logged, not returned |
| `src/lib/translate.functions.ts` | Rate limit (90/min/IP); upstream error bodies logged, not returned (client-parsed prefix preserved) |
| `src/lib/youtube.functions.ts` | Rate limit (60/min/IP) on search + meta; generic search error |
| `.gitignore` + git index | `.env`/`.env.*` ignored; `.env` untracked locally (not pushed) |

Nothing pushed to GitHub. No feature removed or hidden. BULGARI files
untouched.
