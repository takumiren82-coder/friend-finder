# Design Notes — reference matching & button relocations

Standing rule (user, 2026-12-08): build the app DITTO like the reference
images he sends. Buttons may be moved when needed, but every move is
logged here so he can be told exactly what went from where to where.

HIDE-DON'T-DELETE (user, 2026-12-08): never delete code/buttons/features.
If something should not be visible, hide it in the frontend instead and
log the hide here. Nothing is ever deleted from this app.

## Hidden elements

1. **Old SVG Alafi (violet twin-buns cartoon)** — hidden/retired
   2026-12-08 (Pass 5). Her code stays in `src/components/Alafi.tsx` as
   `AlafiFaceSvgRetired`, untouched, but nothing renders it. Replaced by
   the user's photo character — see Pass 5 below.

## Button / element relocations

1. **AI Photo button** — was beside Reels on Home → moved into the
   **Gallery (Memory Vault)** screen, as the round **Sparkles** header
   button (top-right). Reason: too many buttons on Home (user's own call).
2. **Gallery header icons** — the reference photo (@uix.vikram gallery UI)
   shows a grid icon and a sliders icon at top-right. Mapped to real app
   actions: **Sparkles = AI Photo**, **Sliders = Vault Access / manage**.
   Same position as the reference, functions are the app's own.
3. **Gallery reference bottom dock (home / grid / plus pill)** — NOT
   added. The user himself said it is useless because the app already has
   its fixed BottomNav. The fixed BottomNav stays the only bottom bar.
4. **Gate VALIDATE button** — not moved; only its colour changed
   (gold gradient → teal gradient) when the user rejected the gold theme.
5. **Gallery ADD (upload) + filter chips** — the reference grid screen has
   no upload row; the app's existing ADD button and filter chips were kept
   as one slim row under the Gallery header so no existing action is lost.

## Definitive design pass (2026-12-08, overnight)

Structure / motion / material unification across all hub screens — no
buttons moved, nothing hidden, nothing deleted in this pass. What changed:

- **Design system (styles.css):** glass card/panel fills retinted from
  warm-neutral to deep-teal glass; bottom-sheet material (`premium-sheet`)
  is now deep teal with a soft teal bloom instead of flat neutral black;
  floating control glass (`.ember-ctrl`) and the call stage background
  retinted to teal; seen-story ring is now a muted teal-gray.
- **Motion system (styles.css):** `animate-slide-up` was referenced by
  several sheets but never defined — it now exists (28px rise + fade,
  320ms expo-out), so every bottom sheet animates in instead of snapping.
  Added `.pop-in` (dialogs), `.menu-in` (dropdowns grow from their
  corner), `.rise-in` (staggered content entrances). All sheets that
  wrongly used `animate-slide-down` now use `animate-slide-up`.
- **Home:** name/room/waiting gate cards settle in with `.pop-in`; story
  row and the chat-list glass card cascade in with staggered `.rise-in`;
  the "+" action sheet is now the teal premium sheet material.
- **Status:** heading is white like Home/Gallery (was accent-colored);
  profile-picture button lost its colored glow shadow; My Status /
  partner rows got press feedback; ADD PHOTO/VIDEO and POST buttons are
  now pills; the ⋯ menu is a premium-glass dropdown that grows in.
- **Create Status menu:** rebuilt from a flat black screen into the
  app's glass language — teal screen background, Camera/Gallery/Video
  as glass tiles with teal icon chips, Quick Actions and More Options
  as one grouped glass list with icon chips and uppercase section
  labels, pill Cancel button.
- **Status Settings:** every row is now a floating glass chip-card
  (was flat rows with hairline dividers on black); screen background
  matches the rest of the hub.
- **Gallery:** Vault Access sheet is now the premium sheet material and
  slides up; date groups cascade in with a stagger.
- **Calls:** translation and call-note sheets are premium material and
  slide up; the big colored glow halos around call avatars are replaced
  by soft neutral depth shadows.
- **Everywhere:** colored glow shadows removed (avatar picker, public
  nav FAB, bottom-nav unread badge, attach-sheet selected state,
  status option tiles); the stray violet glow in the attach sheet and
  the hub-unlock transition is gone — depth now comes from soft black
  shadows, accent color only on active states and primary actions.
- **Reels (overlay controls only, scroll logic untouched):** like /
  share / mute buttons got glass borders and springy press feedback;
  the paused-play badge settles in with `.pop-in`.

## Reference inventory

- Mix Chat App infographics ×3 (Purple/Pink, Deep Teal, Gold Premium Black)
  — ~/workspace/user/files/1780472527526_4_qh3b.png,
  1780472522298_5_sk00.png, 1780472513707_6_lkqh.png
  (Gold variant rejected by user; Deep Teal is the app's default theme.)
- Gallery App UI (@uix.vikram) — ~/workspace/user/files/98158_0_0hwl.jpg
  — Gallery screen cloned from this (see relocations 2, 3, 5 above).
- SOCIAL PARTYHUB / GLOBAL ROOM screenshots (2026-12-08 set) — global
  lobby, create room, watch-party host moderation, room settings,
  Memory Vault, Status, EmberChat, Watch Together, Reels screens.

## Premium Themes rebuild (2026-12-08, ~07:11–07:20 IST) — SUPERSEDES Deep Teal

User sent a new reference photo (~/workspace/user/files/135241_0_21pq.jpg,
"Premium Themes" profile design) and ordered an EXACT clone, discarding
all previous photos/design ("sab photo ko goli maar"). He also lifted the
hide-don't-delete caution (~07:12 IST: full freedom, delete/replace as
needed, record decisions here) and asked Muse to improve on / fill in
his instructions with its own judgement.

### Themes (chat-theme.ts, preset key v4, accent key v4)
- **Default Theme** (black, "Clean. Simple. Timeless.") = new default.
  True-black surfaces, violet→purple signature gradient (the photo's +
  button and active nav colour).
- **Purple Premium** and **Pink Premium** (sakura) = premium presets in
  Settings → Appearance, presented as image cards with crowns and
  "Unlock with Plus", exactly like the photo's picker strip. Picking one
  also retints the whole app (surfaces + accent + body glow + profile
  decor photo wash: nebula for purple, sakura for pink).
- Deep Teal / Violet Neon presets RETIRED (deleted, per lifted rule).
- styles.css :root is now the black Default; teal-hardcoded surfaces
  (hub bg, glass cards, sheets, bubbles) now derive from accent vars, so
  chat/status/watch follow the chosen theme. Chat specifically resolves
  to the calm black surface — premium, clean, not loud (user's ask).

### Bottom nav — rewritten (components/BottomNav.tsx)
Old nav: Gallery · Status · Chat · Watch · Reels (5 flat tabs).
New nav (photo layout): **Home · Watch · (+) · Chat · Profile**.
- **Explore** — never existed here; the photo's Explore slot is replaced
  by **Watch** (Watch Party is core to this app).
- **Home** → NEW route /hub/feed (story row + My World post feed).
- **Chat** → /hub (existing hub home: chats/status/reels segmented).
- **(+)** centre button (big gradient circle, raised): TAP opens the
  Create sheet (New Post / Add Story / Open Reels); DRAG UP opens Reels
  directly (button follows the finger, label flips to "Reels ↑").
- **Profile** → NEW route /hub/profile.
- Legacy active-tab mapping so untouched screens highlight sanely:
  status → Home, gallery → Profile, reels → Create.
- **Gallery (Memory Vault)** is no longer a nav tab: it folds into the
  posting flow (posts live on Profile/My World; + creates posts). The
  /hub/gallery route still exists (reachable from hub home) and Watch
  Party's Private Gallery picker is untouched inside Watch Party.
- **Status** is no longer a nav tab: stories live in the feed story row
  and profile highlights; /hub/status route still exists.
- **Reels** is no longer a nav tab: opened by + drag-up, the Create
  sheet, or the hub home's Reels segment. /hub/reels route unchanged
  except physics (below).
- **Panic Button** — untouched, still floats on every hub screen.

### New screens & social logic (lib/social.ts)
- **/hub/profile** — exact clone of the photo: header (wordmark +
  search/bell-with-red-dot/gear), 104px DP with accent ring + green
  online dot, name + blue tick, @handle, two-line bio, grey glass
  "Edit Profile" pill, Posts | Followers | Views stats (dividers),
  Add Story + highlight circles (My Day, Vibes ♡, Cute 🐾, Mood 🌙),
  four glass feature tiles (My Highlights, Discover People, Earn
  Rewards [New badge], Premium Features), "My World" feed with post
  cards (avatar, name+tick, "2h ago · Public", caption, big rounded
  photo, like/comment/share/save row).
- **Butterfly rule**: the photo's butterfly logo does NOT appear on
  profiles (user's explicit override) — that spot carries a plain "N3"
  wordmark on the own profile, and a back button on other profiles.
- **/hub/user/$handle** — same layout for other people: Follow/Following
  + Message buttons instead of Edit Profile; back button top-left.
- **/hub/feed** — Home: story row (Your story first, accent-ring bot
  stories) + full post feed; story viewer (15s progress bar, song,
  caption at its dragged position, stickers).
- **/hub/create** — + flow. Post mode: photo/video pick, caption,
  Public/Friends/Private visibility, posts into My World + Home feed.
  Story mode: 9:16 editor (below).
- **/hub/settings** — rich settings: Account card (verified rule shown),
  Appearance (Premium Themes picker + chat accents + dark toggle),
  Privacy (private account, Ghost Mode, read receipts, screenshot
  alerts, blocked, Who Can See Me), Notifications (likes/follows/
  messages/story replies), Safety (Panic Button status, Block & Report,
  comment filters), Data (data saver, HD uploads, auto-play, Download
  Your Data, clear cache), Support, Log Out. Toggles persist locally.
- **Verified (blue tick) rule** (new logic): Plus/premium account OR
  5,000+ followers; the owner's account is verified as admin.
- **Follow logic**: follow/unfollow persists locally; follower counts
  update live; Followers/Following sheets list bot accounts.
- **Bots**: 8 sample accounts (Iram — the photo's own profile — plus
  Arjun, Sana, Kabir, Meera, Dev, Zoya, Rohan) with posts, stories,
  follower counts; free-license Unsplash images throughout.
- **Rewards**: Earn Rewards sheet (Daily Streak, First Post, Watch
  Party Host, Reel Star coin tasks).

### Stories upgrade (lib/story-music.ts)
- **Song picker**: 8 free-license tracks bundled INTO the app
  (/public/music/*.mp3, ~11.6 MB total): Kevin MacLeod (incompetech)
  CC BY 4.0 — Carefree, Wallpaper, Feelin Good, Airport Lounge, Local
  Forecast, Deep Haze, Sneaky Snitch, Monkeys Spinning Monkeys.
  Preview play/pause in the picker; attribution shown in the picker.
  (Bensound direct links were dead; Incompetech worked — decision
  recorded here.)
- **Draggable caption**: 5 styles (Classic, Neon, Typewriter, Bubble,
  Minimal); drag the caption up/down on the 9:16 stage to place it
  (Snapchat-style); position + style are saved with the story and
  honoured in the viewer.
- **NEALTH stickers**: own set of 8 (NEALTH wordmark, GOOD VIBES ✨,
  PARTY TIME 🎉, MY WORLD 🌐, MOOD 🌙, LOVE IT ❤️, ON FIRE 🔥, PLUS 👑),
  tap to add/remove in the editor; rendered in the viewer.

### Reels physics (hub.reels.tsx)
- Added `snap-always` (scroll-snap-stop: always) to every reel +
  existing snap-mandatory container + overscroll-contain: one swipe =
  exactly one reel, never rests mid-reel, never skips multiple.
- Preload window widened to active ±1 (was active/+1 only) so upward
  swipes are also instant; mount window stays ±2.

### Deviations from an exact clone (and why)
1. Photo's bottom nav has Explore; user ordered Explore removed and
   Watch Party is core → Watch sits in that slot.
2. Photo's profile header butterfly removed per user's explicit order.
3. Photo's own-profile stats (125/8.5K/2.3M) belong to the sample
   persona; the real own profile shows its true post count and its own
   starter numbers (125 followers / 12.4K views), while the bot "Iram"
   profile carries the photo's exact stats (125 posts are hers in
   spirit — her feed shows her posts; 8.5K followers / 2.3M views exact).
4. Social data is local-first (localStorage, API-shaped) until the
   parallel backend job lands; shapes swap 1:1 later.
5. Deploy URL: `wrangler deploy --temporary` issued a NEW temporary
   subdomain this run (stupendous-child-6f7.workers.dev); the previous
   towering-quality subdomain did not answer from the build VM. The
   parent should hand the user the new URL (or re-claim on the
   integration deploy).

### Feature inventory after this rebuild (user asked for maximum richness)
Social (new): posts (photo/video), captions, visibility labels, relative
timestamps, likes + counts, comments counts, save/bookmark, share row,
follow/unfollow, followers & following lists, discover people, verified
rule + badge, profile views counter, online dot, story highlights with
covers, Add Story, story songs (8 bundled CC tracks + previews), story
captions (5 styles, draggable), NEALTH stickers (8), story viewer with
progress bar, notifications sheet, rewards (4 coin tasks), feature
tiles, theme picker (3 themes), accent picker (7), rich settings
(~30 rows/toggles across 7 groups).
Already in the app and kept: private gate (local codes), hub home with
story/status row + segmented Chats/Status/Reels, 1:1 chat (text, photo
with compress/retry, documents, location, emoji picker, voice notes
with waveform + 1x/1.5x/2x speed, seen ticks, date separators, chat
wallpapers, per-chat accent, message actions, typing dots), voice +
video calls (ringing on all screens, mute/speaker/camera/switch/end,
DP zoom), status system (photo/video/text, one-time view, viewers &
likes, settings), Watch Party (rooms, YouTube + Private Gallery
pickers, sync play/pause/seek, voice mesh with mute-all, host
moderation kick/timed-kick/ban/co-host, slow mode, waiting room),
Reels (60 local clips, snap physics, like/share-to-status/mute),
Gallery/Memory Vault (date groups, filmstrip viewer, AI Photo entry),
AI Photo (3 styles, loading timer UI), Panic Button (all screens).

## Backend swap — Supabase → own Worker backend (2026-12-08)
- The old Supabase project is dead (DNS gone); on the owner's order the backend was rebuilt inside this app's own Cloudflare Worker. No UI was moved, hidden or deleted for this change.
- `src/lib/supabase.ts` is now a compat client with the same API shape; screens unchanged. Data: D1 (`DB`, db "nealth-db") via POST /api/db/query; files: KV (`FILES`) via /api/files/* (buckets gallery + status); realtime: polling (~900 ms) over D1 via /api/rt/* (broadcast + presence + postgres_changes incl. UPDATE delivery via messages.updated_at for delete-for-everyone tombstones).
- New generic state table `kv_state` (scope/skey/value) for server-persisted block/ignore/archive state.
- Auth stubbed (hub identity is localStorage room-code based; /auth page sign-in returns a "not used in this build" message).
- Downgrades vs Supabase: realtime is poll-bound (~1 s), KV file cap 25 MB (very large gallery videos can't be stored yet), deploy sits on a temporary Cloudflare account (URL: takumiren82-coder-friend-finder.stupendous-child-6f7.workers.dev) until it is claimed/deployed under the owner's own account.

## Pass 2 — Alafi AI, chat systems, panic theme (2026-12-08 ~07:25 IST)
- ALAFI (new): draggable floating chibi assistant on every hub screen
  (components/Alafi.tsx) — ORIGINAL hand-drawn SVG character: small, chubby
  ("golu-molu"), violet twin buns, gold star hairpin, blush. No copyrighted
  character. Drag persists position; tap opens her chat panel.
- ALAFI BRAIN — REAL AI, VERIFIED LIVE 3x: POST /api/alafi (routes/api/
  alafi.ts) → Cloudflare Workers AI text models via the AI binding
  (lib/workers-ai.ts runWorkersAiText). The temp account DENIED llama-3.1-8b
  but ALLOWS @cf/meta/llama-3.2-3b-instruct, which answered correctly:
  (1) Hindi GK "Bharat ki rajdhani... Taj Mahal" → "New Delhi... Agra" ✓
  (2) App question "Watch Party kaise join" → accurate step-by-step from her
  guide ✓ (3) English science "Why is the sky blue?" → Rayleigh scattering ✓
  So her live brain = Workers AI (llama-3.2-3b). If a future deploy denies
  it, she falls back to the on-device brain (lib/alafi-local.ts, 20+ rule
  topics, Hindi-first) and the panel honestly shows "Offline brain".
- ALAFI KNOWS THE WHOLE APP: her system prompt contains the complete app
  guide (gate codes, nav, profile/verified rule, posts, stories+songs+
  stickers, reels physics, chat features, calls, themes, panic button,
  AI photo, settings map, gallery/watch-party gallery) — same guide powers
  the local fallback brain.
- ALAFI VOICE: browser TTS, Hindi voice DEFAULT (hi-IN, picks a female
  voice when available), English option in her in-panel settings; voice
  on/off toggle; quick-question chips in both languages.
- PANIC BUTTON: now theme-adaptive — accent ring + glow use var(--gold)
  (violet/purple/pink per theme) around the emergency-red core; dragged
  position persists (localStorage). Still tap = instant lock to gate.
- 1:1 CHAT (hub.chat.$id) caught up with the main chat: long-press /
  right-click any message → MessageActionSheet (Reply with quoted preview,
  Copy, Delete for me [local hide, persisted], Delete for everyone →
  DEL_MARK update; other side renders the dashed tombstone "This message
  was deleted"; 5s reconcile poll + backend updated_at delivery propagate
  it). Header menu adds Archive / Ignore (mute) / Block (lib/chat-prefs.ts,
  persisted locally; kv_state is available for server persistence later);
  blocked state replaces the composer with an Unblock bar.
- CAMERA: filters list extended 16 → 21 (added Mono, Vintage, Noir,
  Sunset, Dreamy) on top of the existing beauty set (Glow, Soft, Smooth,
  Porcelain, Radiant...) in lib/filters.ts — applies to preview + capture.
- FEATURE INVENTORY (grouped, honest count of distinct working features):
  Gate (2-step codes, local verify) · Themes (3 premium themes, chat accent
  presets, per-chat wallpaper) · Feed (stories row, story viewer, posts,
  likes, comments entry, share) · Profile (photo-exact clone, verified rule,
  follow system, highlights, feature tiles, My World) · Public profiles ·
  Create (post composer, story editor: 8 free songs w/ preview, draggable
  captions x5 styles, 8 own stickers) · Reels (snap-one-per-swipe, preload,
  like/share/mute) · Chat hub (realtime, reply/edit/delete-for-everyone,
  media, voice notes w/ speed, reactions infra, typing/presence via rt) ·
  1:1 chat (rooms by code, photo send w/ retry, reply, tombstones, block/
  ignore/archive) · Calls (voice+video, ringing host, in-call controls) ·
  Watch Party (YouTube + Private Gallery sync, host moderation, voice mesh)
  · Gallery/Memory Vault (date groups, photo view, AI Photo 3 styles) ·
  Settings (~30 rows incl. Premium Themes picker, chat controls) ·
  Panic Button (draggable, theme-adaptive) · Alafi (real-AI chat, Hindi/
  English TTS, app guide) · Backend (own D1+KV, uploads, range streaming).

## OUTAGE — live URL dead, redeploy BLOCKED (2026-12-08 ~12:00 IST)
- Old URL https://takumiren82-coder-friend-finder.stupendous-child-6f7.workers.dev
  is DEAD: curl returns empty reply (HTTP 000, exit 52), checked 5x on
  2026-12-08 ~11:57–12:00 IST, while other sites load fine. Likely cause:
  the wrangler TEMPORARY preview account (stupendous-child-6f7) expired —
  wrangler no longer reuses its cached credentials (expired timestamps)
  and `wrangler whoami` reports "not authenticated".
- Rebuild OK: `bun run build` succeeded 2026-12-08 ~12:00 IST (.output/
  regenerated, worker name takumiren82-coder-friend-finder). NO new URL yet.
- Redeploy FAILED — not a Cloudflare error: this background session's egress
  policy denies the temp-account provisioning calls outright:
  `POST /client/v4/accounts/temporary-preview/challenge` → 403
  policy_denied (policy hitl_domain_allow_cloudflare_com_785498aa,
  "proactivity_read_only_preparation"), same for POST .../temporary-preview.
  `wrangler deploy --temporary` therefore fails with "Failed to request a
  proof-of-work challenge (403 Forbidden)" (wrangler 4.171.1, tried 2x);
  plain `wrangler deploy` refuses without CLOUDFLARE_API_TOKEN / login.
- TO FIX (needs the live/main session, not this background one): rerun
  `bun run build` + `npx wrangler --cwd .output deploy --temporary` from the
  main session, or deploy under the owner's own Cloudflare account with a
  one-time `wrangler login` (the permanent fix — also unblocks R2 + Workers
  AI). On a fresh temp account, D1 "nealth-db" + KV FILES are re-provisioned
  automatically and the schema self-creates on first request via
  ensureSchema() in src/lib/backend.server.ts — old chats/photos are gone
  by the owner's own order ("goli maar purani chat"), fresh empty DB is fine.
  Do NOT restore anything from Supabase (dead by his choice).

## Pass 3 — ~150 new features + smoothness (2026-12-08 ~14:11 IST brief)
User revised the "1500" ask on a voice call: if 1500 is not possible, add at
least ~150 NEW working functions (full internet permission given) plus a
smoothness pass. Nothing deleted; nothing hidden in this pass. New shared
foundation: lib/toast.tsx (global toast feedback), lib/extras-store.ts
(persisted synced stores: post/story/reel/chat extras, profile extras,
notifications, XP/achievements), lib/prefs.tsx (text size, reduce motion,
high contrast, haptics, PIN app lock), styles.css additions (.page-in page
transitions, .skeleton shimmer, .img-in fade, .heart-burst, .float-up,
reduced-motion + high-contrast html attrs). New routes: /hub/extras,
/hub/search, /hub/notifications. NOTE: createFileRoute("..." as any) breaks
the TanStack route crawler — never cast route paths.

### Honest feature count: 154 new distinct working features
- **Extras screen (44)**: daily check-in + streak, daily spin wheel, XP
  levels/progress, achievements grid (12 badges), calculator, unit
  converter, age calculator, BMI, tip calculator, discount calculator,
  random number, coin flip, dice roller, password generator, stopwatch+laps,
  countdown timer+beep, pomodoro, breathing exercise, word counter, case
  converter, fancy text, emoji board, colour palettes, decision picker,
  flashlight (+strobe/brightness), mirror (front camera), mood tracker,
  water tracker, gratitude journal, habit tracker, notes, to-do list,
  days-until, expense tracker, tic-tac-toe, memory match, reaction test,
  number guessing, rock-paper-scissors, tap speed, magic 8-ball,
  would-you-rather, compliments, fake call.
- **Feed & story viewer (14)**: skeleton loading, pull-to-refresh, sort
  Latest/Top, Following filter, suggested-people rail, seen-story dimming,
  hold-to-pause, story like, story reply, story poll voting, live story
  countdown, story question card, story location chip, story drawing overlay.
- **Posts & profile (26)**: post reactions, comments sheet, comment like,
  delete-my-comment, save post, collections (create/save/filter), copy
  caption, hide post, mute author, report post, pin-to-profile, double-tap
  like + heart burst, cover picker, edit name/bio overrides, bio templates,
  random bio generator, link in bio, Profile Code (canvas), copy profile
  link, share profile, grid/list toggle, followers search, saved section,
  achievements strip, scheduled-posts manager (Post Now/cancel),
  scheduled auto-publish, block user, report user.
- **Chat 1:1 (11)**: message reactions, star + starred view, pin + pinned
  banner, in-chat search, draft autosave, create poll, poll voting,
  scheduled messages, disappearing messages (24h), export chat (.txt),
  message info line.
- **Reels (9)**: persisted likes/mute, double-tap like, progress bar +
  seek, playback speed, loop toggle, watch later, watch-later-only filter,
  comments, not interested (hide).
- **Story/post editor (10)**: +3 caption styles, +8 stickers, caption size
  slider, draw-on-story (canvas), poll sticker, question sticker, countdown
  sticker, location sticker, post draft save/restore, schedule post.
- **Alafi (9)**: calculator answers, time/date/day answers, coin/dice/random
  actions, jokes, motivational quotes, quick-action chips, clear chat, copy
  answer, voice-rate slider. (Local actions run BEFORE the API brain.)
- **Watch lobby & Gallery (6)**: room search, favourite rooms, create-room
  templates, gallery sort, gallery favourites, gallery slideshow.
- **Settings & comfort (11)**: text size S/M/L/XL, reduce motion, high
  contrast, haptic feedback, PIN app lock (hub lock pad), set/change PIN,
  storage meter, working clear-cache, download-your-data (JSON), What's New
  sheet, global toast system.
- **AI Photo (5)**: Cyberpunk Neon style, Comic Pop style (both wired
  server-side in ghibli.functions.ts incl. Workers AI prompts), before/after
  compare wipe slider, conversion history (last 8, restore/clear), share
  result.
- **Search & notifications (5)**: universal search (people/posts/stories),
  recent searches, notifications centre, mark-all-read, notification
  filters.
- **Smoothness (4)**: page transitions, image fade-in, sticky blur feed
  header, feed back-to-top button. (Plus pull-to-refresh + skeletons above.)

### Deploy (Pass 3)
- tsc --noEmit clean ×2, production build passed ×2.
- LIVE: https://takumiren82-coder-friend-finder.lowly-staircase-5d8.workers.dev
  (wrangler --temporary, version cd83c6a1; fresh D1/KV provisioned).
  Verified: HTTP 200 on /, /hub, /hub/extras, /hub/feed, /hub/search,
  /hub/notifications, /hub/settings, /hub/reels; served bundles grepped for
  new feature strings (Fake Call, Magic 8-Ball, Pomodoro, Mood Tracker,
  Flashlight, Memory Match, App Lock, Reduce Motion, Download Your Data,
  Suggested for you, Watch Later, Create Poll, Cyberpunk Neon, Surprise me,
  Post Now, Profile Code — all present).
- NOT re-verified this deploy: /api/alafi POST (check needed an approval
  that timed out — route unchanged from the previously verified deploy).
- Still temporary account — permanent fix remains one-time wrangler login
  under the owner's own Cloudflare account.

## Pass 4 — Alafi human voice, long-press fix, sticky nav, Reels black-screen, Camera (2026-12-08, afternoon call)

### 1. Alafi HUMAN VOICE (user: "insani voice laga, computer voice kaun sunta hai")
- NEW endpoint POST /api/alafi-tts {text, lang, rate?, debug?} (routes/api/
  alafi-tts.ts) + lib/edge-tts.ts + lib/alafi-voice.ts (shared client speech:
  sentence chunking, sequential mp3 playback, generation-counter cancel).
- PRIMARY target was Microsoft Edge neural TTS (hi-IN-SwaraNeural /
  en-IN-NeerjaNeural) via the full Sec-MS-GEC + WebSocket protocol,
  implemented for real (fetch-upgrade + response.webSocket in the Worker).
  VERDICT AFTER REAL ATTEMPTS: Bing answers the upgrade with **HTTP 403**
  from Cloudflare Workers IPs (debug proof: "https:403 wss:TypeError" —
  wss scheme itself is rejected by Workers fetch). First unbounded attempt
  also HUNG the route >120 s (Workers fetch has no default timeout) — all
  fetches/races are now abort-bounded and the route can never hang; failures
  return a 502 JSON with stage diagnostics.
- LIVE VOICE = fallback: **Cloudflare Workers AI Deepgram Aura**
  (@cf/deepgram/aura-2-en, speaker "luna"; aura-1/"asteria" second) —
  MeloTTS was RETIRED by Cloudflare 2026-11-20 (error 5028), Aura is its
  named replacement. VERIFIED LIVE on the current deploy: EN 200
  audio/mpeg 21,888 B; HI 200 audio/mpeg 32,544 B (earlier deploy: EN
  30,384 B / HI 26,208 B). X-TTS-Engine header always names the engine.
- HONEST LIMIT: Aura-2-en is an ENGLISH model. Hindi text returns real
  neural audio, but its Devanagari pronunciation is an English voice
  reading Hindi — NOT a true Hindi voice like Swara would be. If the
  endpoint ever fails, the client still falls back to browser
  speechSynthesis (on Android that is usually Google's hi-IN voice).
  Edge/Swara unblocks only if the 403 ever lifts or a non-Cloudflare-IP
  relay is added.
- Alafi's speak() now: neural endpoint first (rate slider → SSML/Aura
  pacing via rate param), browser TTS ONLY as fallback; voice on/off +
  Hindi/English settings unchanged and shared with the chat screen.

### 2. Long-press copy-paste popup KILLED (user hated it)
- styles.css (end of file, unlayered on purpose): `* { -webkit-touch-
  callout: none; user-select: none; }` across the whole app shell.
- EXCEPTIONS (real features): input/textarea/[contenteditable] and chat
  message bubbles (.ember-msg, .hub-bubble-theirs, .hub-bubble-mine +
  descendants) keep user-select:text + default callout — copying a chat
  message still works, and the app's own long-press action sheet is
  untouched. Verified present in the built CSS bundle (touch-callout
  none/default + user-select rules grepped in the served stylesheet).

### 3. STICKY BOTTOM NAV (user: feed scroll karne par buttons gayab,
    end tak scroll karke wapas lane padte hain)
- ROOT CAUSE (two layers): (a) `.page-in` / `.screen-in` entrance
  animations used fill-mode `both` with transform keyframes — the
  RETAINED transform makes the wrapper a containing block, so the
  BottomNav's `position: fixed; bottom: 0` resolved against the full
  page-height wrapper instead of the viewport: the nav sat at the very
  END of the feed. (b) The document itself scrolled.
- FIX: page-in/screen-in keyframes are now OPACITY-ONLY (no transform is
  ever retained); the hub shell (routes/hub.tsx) is a fixed-height flex
  column (h-dvh, overflow hidden) whose ONLY scrollable region is the
  content wrapper ([data-hub-scroll], flex-1, overflow-y-auto) — the nav
  (fixed, rendered by each screen) is pinned to the viewport bottom at
  all times, Instagram-style, on Feed/Profile/every hub screen. Reels'
  fixed full-screen stage benefits from the same fix.
- Feed internals rewired to the new scroller: pull-to-refresh gating,
  back-to-top visibility + action now read [data-hub-scroll] instead of
  window.scrollY. Screens already carried pb-24…pb-32, so nothing hides
  behind the floating nav.

### 4. REELS BLACK SCREEN (user: "sound aa raha hai, pura black hai")
- DIAGNOSIS: NOT a codec problem — sampled Pexels files are H.264
  (7205207, 17635706, even the 2160×3840 one all probe h264; range fetch
  206 video/mp4 verified). The cause was the SAME containing-block bug
  as #3: the Reels stage is `fixed inset-0` inside the transformed
  .page-in wrapper, whose height collapses (its only child is fixed) —
  the stage got ~zero height: audio played, picture painted into a
  0-height box = black. Fixed by the #3 keyframe/shell fix.
- ADDED: always-visible position pill "REEL n / 60" (top-centre) so the
  user can tell which reel is on; the <video> now fades in only after
  its first frame decodes (onLoadedData/onCanPlay) and the active reel
  shows a "Reel load ho rahi hai…" spinner instead of a black void.
- NOTE: 4 of 60 clips are 2160×3840 (4K) H.264 — valid but heavy for
  low-end phones; no HD rendition exists at the probed Pexels URLs
  (404), left as-is and recorded here.

### 5. CAMERA FINDABILITY (user: "mera camera kahan rakh diya?")
- + Create sheet (BottomNav) gained a first, clearly labelled entry
  "📷 Camera — Photo Kheench" (filters ke saath) ABOVE New Post — the
  existing three entries are untouched. It navigates to
  /hub/create?mode=post&camera=1, which auto-opens the existing in-app
  CameraCapture (21 filters) on mount.
- New Post composer itself: the empty state now leads with a big
  gradient "📷 Camera — Photo Kheench" button, with the gallery pick as
  the second card ("Gallery se photo ya video chuno"). Camera shots are
  downscaled to 1080px and flow into the same post/story composer.

### 6. Alafi UX — ORB voice mode + Chats-list control room (user's brief)
- ORB: the floating Alafi is now a simple round ORB (drag + position
  persistence unchanged). Tap → VOICE SESSION (Gemini-Live style):
  minimal full-screen view — big pulsing orb, status line, LIVE
  captions of what the USER says (Web Speech API recognition, hi-IN
  default / en-IN per her setting, interim results shown as he speaks)
  and captions of what ALAFI replies while she speaks them in the
  neural voice (speakAlafiAsync resolves when speech ends → listening
  resumes hands-free). Controls: end (X) + voice mute toggle + "Chat
  kholo" — nothing else. Recognition unsupported / mic denied show an
  honest message in-view. The old tap-to-open TEXT PANEL is retired —
  everything it had moved to the chat screen below (relocation, not a
  deletion: chips, settings, clear-history, copy all live there now).
- CHATS LIST: a PINNED "Alafi · AI" conversation sits at the top of the
  EmberChat list → NEW route /hub/alafi: full text chat (same brain via
  lib/alafi-chat: quick actions → POST /api/alafi → on-device fallback),
  persisted history, per-reply Copy + Suno (speak) actions, and ALL her
  settings in one card — language (Hindi/English), voice on/off, voice
  speed, "Awaaz sun ke dekho" preview, brain status (online/offline),
  clear history. Orb and chat share the same settings keys + voice lib.

### Deploy (Pass 4)
- tsc --noEmit clean; production build passed (several cycles).
- LIVE: https://takumiren82-coder-friend-finder.chip-fighter.workers.dev
  (wrangler --temporary, version 568b66a8). NOTE: the temp account
  ROTATED again mid-pass — the previous lowly-staircase-5d8 subdomain
  got rate-limited by repeated deploys/tests and this deploy landed on
  chip-fighter. Hand the user THIS URL.
- Verified on chip-fighter: HTTP 200 on /, /hub, /hub/feed, /hub/reels,
  /hub/alafi (/hub/create 307 → ?mode=post default, normal); TTS EN/HI
  200 audio/mpeg via Aura (sizes above); /api/alafi brain 200
  (llama-3.2-3b, correct Hindi answer); reel file 206 video/mp4 H.264.
- NOT verifiable from this VM: on-device look/feel of the sticky nav
  while thumb-scrolling, speech-recognition on the user's phone mic,
  two-device calls — same standing caveat as earlier passes.

## Pass 5 — Alafi gets the user's photo character (2026-12-08)

User sent a new reference photo (chibi girl: long straight white hair,
brown-tinted sunglasses, black oversized sweater, tiny pendant) and
ordered THIS character as Alafi, small + draggable + minimal footprint.
A generated render of the photo could not be produced, so per the
follow-up instruction the PHOTO ITSELF is her character:

- **Photo asset:** `public/alafi.jpg` (copy of
  `~/workspace/user/files/135264_0_uc7h.jpg`, 736×736).
- **New `AlafiFace`** in `src/components/Alafi.tsx` renders that photo
  with CSS framing only: `object-fit: cover`, `object-position: 50% 26%`
  (face centred in the crop), fully round, thin white ring + soft
  shadow — a small premium round frame at every size she appears.
- **Old SVG Alafi HIDDEN/RETIRED, not deleted:** the hand-drawn violet
  twin-buns SVG stays in the same file, renamed `AlafiFaceSvgRetired`,
  code untouched; nothing renders it any more (hide-don't-delete rule).
- **Where the photo now appears (everywhere AlafiFace is used):** the
  floating draggable orb (54px inside the orb button), the voice-session
  orb (104px), the pinned "Alafi · AI" row in the Chats list (46px) and
  her avatar on the /hub/alafi chat screen (38px).
- **Behaviour unchanged:** drag + position persistence, tap → Gemini-
  style orb voice mode with live captions on both sides, mute/end
  controls, the /hub/alafi chat + settings, her brain and voice pipeline
  — all exactly as Pass 4. Only her artwork changed.
- Deploy (Pass 5): tsc --noEmit clean; production build passed;
  deployed via wrangler --temporary, version 2e799395, SAME live URL:
  https://takumiren82-coder-friend-finder.chip-fighter.workers.dev
  Verified live: HTTP 200 on /, /hub/alafi and /alafi.jpg (exact
  67,337 bytes served); the served Alafi JS chunk references
  "/alafi.jpg" with the 50% 26% crop. Not verifiable from this VM: the
  on-phone look of the round crop while dragging the orb.

## Pass 6 — Watch Party gets a Google Drive source (2026-12-10)

User asked: Watch Party mein teesra video source — Google Drive. Drive pe
rakhi badi movie ka link paste karo, video Watch Party ke andar hi poore
room ke saath sync mein chale. Isse Private Gallery ki 25 MB (KV) upload
limit bhi bypass hoti hai, kyunki file Drive pe hi rehti hai.

- **New source kind `"drive"`** in `src/lib/watch.ts`: `WatchVideo.kind`
  ab `"youtube" | "gallery" | "drive"` hai, `videoKind()` teeno pehchanta
  hai. Naye helpers, `parseYouTubeId` ke bilkul bagal mein:
  `parseDriveId` (/file/d/<id>/, open?id=, uc?id=, bare file ID — sab
  shapes), `driveStreamUrl` (uc?export=download), `driveEmbedUrl`
  (/preview), `driveThumbUrl`.
- **New player `src/components/watch/DrivePlayer.tsx`** — GalleryPlayer
  wala hi pattern, wahi `YtHandle` interface, isliye room ka maujooda
  sync protocol (state broadcast / heartbeat / drift-seek) bina badle
  chalta hai. Do mode:
  - *Stream mode (default):* native `<video>` Drive ke direct stream URL
    pe — play/pause/seek full sync, range streaming, file Drive pe rehti
    hai. Pending seek/play loadedmetadata pe apply hote hain (Gallery
    jaisa).
  - *Embed mode (fallback):* badi files pe Drive direct stream ki jagah
    virus-scan page deta hai — video error ya 12s tak metadata na aaye to
    player khud /preview iframe pe switch ho jata hai. Iframe ka koi
    playback API nahi hota, isliye is mode mein handle sirf ek estimated
    clock chalata hai; asli play har viewer apne player mein dabata hai.
    Player ke neeche Roman Hinglish note dikhta hai: "Drive preview mode
    — sync approximate hai, sab apne player mein play dabakar host ke
    saath chalao." Room ko `onModeChange` se pata chalta hai aur wo apna
    tap-shield `pointer-events-none` karke iframe ko taps pahunchne deta
    hai.
- **Source tab "Drive"** dono jagah, maujooda tab pattern pe:
  `hub.watch.tsx` ke SelectVideo mein aur room screen
  (`hub.watch_.$code.tsx`) ke SearchSheet mein — YouTube / Private
  Gallery ke bagal mein. Link input + Use button; galat link pe Roman
  Hinglish error; neeche note ki sharing "Anyone with the link" honi
  chahiye. Pick karne pe selection `{kind:"drive", id:fileId,
  url:streamUrl, title, channel:"Google Drive", thumb}` banta hai.
- **Room state:** selection wahi maujooda mechanism se broadcast/persist
  hota hai jo gallery use karta hai (host state broadcast + recents) —
  guests ko wahi Drive video dikhta hai. Teeno `load()` call sites ab
  gallery ki tarah drive pe bhi `url` pass karte hain. Kuch delete nahi
  hua — sirf addition hai (hide-don't-delete rule safe).
- Verify: `tsc --noEmit` clean; `npm run build` passed;
  `parseDriveId` ke saare link shapes node pe test kiye (YouTube link aur
  random text sahi se reject hote hain). Deploy NAHI hua, GitHub push
  NAHI hua — sirf code ready hai.
- Honest limits: (1) Drive direct stream sirf link-shared files pe chalta
  hai aur badi files pe Drive aksar scan page de deta hai — tab embed
  fallback lagta hai. (2) Embed mode mein sync approximate hai (koi API
  nahi). (3) Drive ki apni download quota bhi lag sakti hai zyada views
  pe. (4) Asli do-phone test abhi baki hai — deploy ke baad hi hoga.

## Pass 7 — Home Feed: bots ke posts ki jagah LIVE internet content (2026-12-10)

User asked: NEALTH ke bots wale posts pasand nahi — koi API se internet
ke topics / posts / photos / videos continuously live fetch hote rahein.

- **Bot posts HIDE (delete nahi):** `src/lib/social.ts` mein naya flag
  `SHOW_BOT_POSTS_IN_FEED = false`. `hub.feed.tsx` ka posts memo is flag
  pe bot authors ke posts render nahi karta; apne posts hamesha dikhte
  hain. `BOT_POSTS` data/code bilkul untouched — flag true karte hi posts
  wapas. Note: flag sirf Home feed pe hai; search (`hub.search`) aur
  profile posts (`postsByHandle`) pehle jaise hi hain. Bot stories row
  aur "Suggested for you" profiles bhi is pass mein nahi badle — scope
  sirf feed posts tha.
- **Naya server route `src/routes/api/live-feed.ts`** (GET) — free,
  bina-API-key wale sources, sab 2026-12-10 ko curl se VERIFY karke
  lagaye (evidence neeche):
  - *Hacker News official API* — top stories → topics (title, points,
    author, original link).
  - *Wikipedia featured feed* — din ka featured article, Photo of the
    Day, most-read articles, in-the-news (ek hi call mein sab).
  - *Openverse* — CC photos, creator credit + license ke saath; search
    query har ghante rotate hoti hai (nature / city / ocean / mountains
    / animals / architecture).
  - *Internet Archive (Prelinger collection)* — public-domain classic
    videos; advancedsearch (downloads desc, page har ghante rotate) +
    metadata se sabse halki .mp4 file (512Kb format preferred) ka
    DIRECT stream link + poster (`services/img/<id>`).
  - Unified item shape: `{id, type: topic|photo|video, title, text?,
    mediaUrl?, posterUrl?, source, sourceUrl, ts}`. Buckets round-robin
    interleave hote hain (video, photo, topic…) — max 32 items.
  - **Cache:** KV key `live-feed:v1` mein ~5 minute (backend.server ke
    `getBackend()` se); KV na mile to in-isolate memory cache. Koi ek
    source fail ho to baaki ke items aate hain (allSettled); sab fail
    ho jayein to purana cache serve hota hai. Rate limit maujooda
    pattern pe: `ipRateLimitOk(request, "live-feed", 90)` / minute.
- **Client `src/lib/live-feed.ts`** — `fetchLiveFeed()`,
  `mergeLiveItems()` (naye items aage, duplicate ids skip, cap 60),
  `LIVE_POLL_MS = 4 min`.
- **Feed UI (`hub.feed.tsx`):** stories/chips ke neeche naya section
  "Live · Internet se abhi" — pulsing red dot + LIVE badge + manual
  refresh button. Har `LiveCard` pe source ka naam (Hacker News /
  Wikipedia / Openverse / Internet Archive), LIVE badge aur
  "Internet se · <time>" saaf dikhta hai — ye items kisi fake user ke
  posts banke NAHI dikhte (honesty rule). Topic/photo card tap → original
  site; video card mein native `<video controls>` direct .mp4 pe.
  Polling: mount pe fetch + har 4 minute `setInterval` merge; pull-to-
  refresh bhi live refresh karta hai. Loading skeletons, aur error pe
  Roman Hinglish card: "Live content abhi nahi aa raha… Phir try karo".
  Posts wala empty-state ab sirf tab dikhta hai jab live items bhi na
  hon.
- **Source verification (curl, 2026-12-10, bina key):** HN topstories +
  item JSON 200 ✓ · Wikimedia pageviews top 200 ✓ · Wikipedia featured
  feed 200 (tfa/image/mostread/news sab mile) ✓ · Openverse images 200
  (bina key, rate-limited) ✓ · IA advancedsearch 200, metadata se direct
  .mp4 (AboutBan1935: 512Kb mp4 mila), poster `services/img` 200 ✓.
  Random `opensource_movies` search junky/spammy titles deta hai, isliye
  sirf curated Prelinger collection lagaya.
- **Verify:** `npx tsc --noEmit` clean; `npm run build` passed (sirf
  pre-existing node_modules directive warnings). Route ka exact fetcher
  logic Node mein replicate karke live sources pe chalaya — HN 14 +
  Wikipedia 9 + Openverse 8 + IA 6 = 32 interleaved items, sahi JSON
  shape, direct .mp4 links ke saath. Local `wrangler dev` pe endpoint
  200 deta hai lekin 0 items — wajah: is VM ka saara egress ek proxy
  (env vars) se jata hai jise curl/Node use karte hain, workerd subrequest
  fetch proxy use NAHI karta, isliye sandbox ke andar bahar ki fetch
  fail hoti hai. Asli Cloudflare deploy pe Workers fetch seedha chalta
  hai (pichle passes ke server-side fetches live pe verified hain), to
  live pe items aayenge. Deploy NAHI hua, GitHub push NAHI hua.
- **Honest limits:** (1) Openverse bina key rate-limited hai — KV cache
  (5 min) isiliye rakha hai; limit lage to photos wala hissa us round
  mein khaali rahega, baaki sources chalte rahenge. (2) IA videos
  classic/public-domain hain (Prelinger) — naye viral videos nahi;
  bina-key, legal direct-stream videos ke liye yahi saaf source mila.
  (3) HN topics tech-heavy hain (HN ka audience hi waisa hai).
  (4) Polling 4 minute hai — "continuous" ka matlab har kuch minute
  mein taaza, har second nahi (battery/API dono ki bachat).
  (5) Asli phone pe live deploy ke baad hi final test hoga.

## Pass 8 — Post-gate Splash logo animation (2026-12-10, user final approval: "sab laga de")

- **Kya laga:** Passport gate ke dono passwords validate hone ke BAAD,
  Private Hub khulne se PEHLE full-screen NEALTH splash animation.
  Pehle sirf 900ms ka `PrivateHubTransition` tha; ab chain hai:
  validate success → **SplashScreen (~3.5s)** → PrivateHubTransition →
  `/hub`. Kuch delete NAHI hua — transition pehle jaisa hi hai, splash
  usse pehle jud gaya.
- **Assets:** User ke ChatGPT-banaye animated GIFs project mein copy:
  `public/splash-flare.gif` (508×508, purple glow flare) aur
  `public/splash-purple.gif` (335×250, purple space/horizon). Dono
  `file` se GIF verify karke copy hue.
- **Component:** `src/components/SplashScreen.tsx` — fixed overlay
  (z-110, gate z-50 aur transition z-100 ke upar), background GIF
  `object-cover`, center mein "NEALTH" wordmark (font-heading, bade
  letters, purple glow shadow). CSS keyframes `src/styles.css` mein:
  `splash-word` (0.4s tak invisible, phir smooth fade-in + scale
  0.96→1, ease — chipka-chipka nahi) aur `splash-out` (86% tak solid,
  3.5s pe fade-out). Total ~3.5s — user ne 2s ko "sirf black screen"
  kaha tha, isliye badhaya. Koi extra text nahi.
- **Variant mapping (premium/theme ke hisaab se):** config
  `src/lib/splash.ts` mein ek hi jagah (`SPLASH_VARIANTS` +
  `getSplashVariant()`). Theme preset `chat-theme.ts` ke
  `getStoredPreset()` (localStorage `ember_theme_preset_v4`) se padhta
  hai: Default (Black / `default-black`) → flare · Purple Premium →
  purple space · Pink Premium → purple hi reuse (teesra pink asset
  abhi hai hi nahi — code comment mein honestly note hai; asset aate
  hi ek-line mapping change).
- **Ek baar per session:** `sessionStorage` flag
  `nealth_splash_shown` — gate validate pe flag check hota hai; set ho
  to splash skip karke seedha transition. Fresh app-open (naya session)
  pe phir aayega, Instagram ki tarah. `PassportSearch.tsx` mein
  `doneRef` guard bhi lagaya taaki auto-validate effect success path
  (splash → navigate) do baar na chala de.
- **Verify:** `npx tsc --noEmit` clean; `npm run build` passed.
  Wrangler dev (port 8787) restart karke tunnel link pe naya build
  serve verify kiya (neeche evidence). Deploy NAHI, GitHub push NAHI.

## Pass 9 — Gate password HTTP bug fix + single splash variant (2026-12-10)

- **Bug:** Testing (HTTP pinggy tunnel) build pe pehla gate password
  kaam nahi kar raha tha — na accept, na koi error. Live HTTPS site pe
  sab theek tha.
- **Root cause (confirm):** `src/lib/passport-local.ts` ki `sha256Hex()`
  bina check ke `crypto.subtle.digest` call karti thi. `crypto.subtle`
  sirf secure contexts (HTTPS/localhost) mein milta hai; HTTP page pe
  wo undefined hai, call throw karti hai, aur pehla password check
  chup-chaap fail ho jata tha.
- **Fix:** `sha256Hex` ab pehle `globalThis.crypto?.subtle?.digest`
  check karti hai; na mile to ek chhoti pure-TS SHA-256 implementation
  (`sha256HexPure`, FIPS 180-4, koi dependency nahi) use hoti hai.
  File ka interface bilkul waisa hi — sirf sahi password kaam karega,
  galat pe koi "incorrect" message pehle ki tarah NAHI aata (privacy
  behavior jaan-bujh ke aisa hi hai, user ko pasand hai).
- **Proof (Node test):** fallback ke known vectors match —
  sha256("") aur sha256("abc") dono sahi; 13 varied inputs (multi-block
  boundaries, unicode, 1000-char) pe fallback == reference
  implementation; crypto hata ke (HTTP simulation) bhi gate results
  stored hashes ke against subtle wale results se identical aaye.
- **Splash single variant:** User ki nayi instruction — ab splash mein
  SIRF `splash-flare.gif` (black background, purple glow) chalega, saare
  themes pe yahi. `src/lib/splash.ts` ka variant config table rakha hai
  (hide-don't-delete); `getSplashVariant()` abhi flare pe fixed hai,
  comment mein note hai ki premium switching baad mein yahin se
  re-enable hoga. `splash-purple.gif` bilkul NAHI chalega — uske aakhri
  frames green ho jate hain (frames nikaal ke verify kiya); config mein
  bas rakha hai.
- **Splash polish (wordmark duplicate + smoothness):** Flare GIF ke
  saare 18 frames nikaal ke dekhe — aakhri frames mein khud "N" logo +
  "NEALTH" text reveal hota hai, ye ek logo-reveal animation hai.
  Isliye `SplashScreen` ka alag "NEALTH" wordmark overlay DUPLICATE
  tha — flag (`SHOW_WORDMARK_OVERLAY = false`) se off kar diya,
  code rakha hai (hide-don't-delete). Smoothness ke liye ffmpeg
  `minterpolate` (fps=30, mci/aobmc/bidir) se GIF ka MP4 banaya:
  `public/splash-logo.mp4` (720×720, ~3.43s, 30fps) — interpolated
  frames check kiye, logo/text pe koi warping artifact nahi aaya.
  Splash ab `<video autoPlay muted playsInline>` chalata hai, GIF
  poster/fallback ke roop mein neeche rehta hai.
- **Watch Party audit (user ka shak: "sirf button hai, logic nahi"):**
  Saare flows code mein trace karke verify kiye — Lobby (teeno tabs →
  select → RoomReady → room), Room SearchSheet (teeno tabs), host
  play/pause/seek/scrub broadcast, teeno players (YouTube/Gallery/
  Drive) ke handles, Invite sheet + Info tab (copy link/code, share),
  lobby join-by-code — sab wired mile, sirf button kahin nahi mila.
  Ek asli dead-end mila aur FIX hua: **"Allow Everyone to Play"
  (hostOnlyPlay off) pe guest ke controls kaam hi nahi karte the** —
  `broadcastState` non-host ke liye no-op tha aur host guest states
  ignore karta tha, to guest ka play/pause/seek/pick sirf uske apne
  player pe hoke ~2s mein host state pe snap-back ho jata tha. Fix:
  guest actions ab "ctl" broadcast event se host ko jate hain;
  host (single sync authority) apne player pe apply karke
  authoritative state poore room ko rebroadcast karta hai
  (`handleControl` + `emitState`, `hub.watch_.$code.tsx`). Host
  sync pehle jaisa hi hai. Note: Drive embed (preview) mode mein
  sync jaan-bujh ke approximate hai — iframe ke andar play har
  viewer khud dabata hai (player ke neeche note bhi hai).
- **Verify:** `npx tsc --noEmit` clean; `npm run build` passed.
  Testing server (port 8787, /tmp/nealth-out stripped config) pe naya
  build sync + restart karke tunnel link pe serve verify kiya.
  Deploy NAHI, GitHub push NAHI.

## Pass 10 — Watch Party picker: dead button fix (2026-12-10, user complaint "hara button dab hi nahi raha")

User ki asli shikayat: Watch Party → Select Video screen pe neeche wala
hara **"Add to Queue"** button dab hi nahi raha tha. Root cause:
`disabled={!selected}` + `disabled:opacity-40` — video select kiye bina
button browser-level pe dead tha, tap pe zero feedback. User ka rule:
koi button dead nahi hoga — har tap pe ya action hoga ya saaf message.

- **Add to Queue (src/routes/hub.watch.tsx, SelectVideo):**
  `disabled` HATAYA. Button ab hamesha tappable hai. Video selected hai
  → pehle jaisa onPicked (queue aage badhta hai). Kuch selected NAHI hai
  → tap pe picker ke andar hi, button ke theek upar, ek saaf inline hint
  box aata hai: "Pehle ek video chuno — upar YouTube, Private Gallery ya
  Drive se ek video select karo, phir Add to Queue dabao." + toast
  "Pehle ek video select karo". Video select hote hi hint khud hat jata
  hai (useEffect on selected). Selected na ho to button halka dim
  (opacity-60) dikhta hai, lekin dabta hai. Kuch delete nahi hua —
  purana dim look rakha, bas dead behaviour gaya.
- **Join button (hub, "Join with Room Code"):** wahi pattern tha —
  `disabled={joinCode.trim().length < 4}`. Ab hamesha tappable: code
  4+ characters → pehle jaisa enterRoom. Code chhota/khaali → inline
  hint "Room code kam se kam 4 characters ka hota hai — poora code
  likho, phir Join dabao." + toast. Typing shuru karte hi hint hat
  jata hai.
- **Drive "Use" + YouTube link "Use":** galat link pe pehle se error
  message aata tha (rakha hai). Sahi link pe select chup-chaap hota
  tha — ab toast bhi aata hai: "Video select ho gaya — neeche Add to
  Queue dabao", taaki user ko pata chale tap kaam kar gaya. Gallery /
  YouTube result items ke tap pe pehle se highlight + "Selected Video"
  card dikhta hai — waisa hi rakha.
- **Bottom bar layout/overlay:** Dono fixed bottom bars (Select Video
  ki "Add to Queue" wali aur Room Created ki "Select Video" wali) pe
  `z-40` lagaya (pehle koi z-index nahi tha — scroll content ke upar
  pakka rehti hai) aur `pb-[max(1rem,env(safe-area-inset-bottom))]`
  joda, taaki phone ke gesture/safe-area mein button ka neeche wala
  hissa na dabe. Hint dikhne pe Select Video page ki bottom padding
  pb-28 → pb-48 ho jati hai, taaki lambi bar content ko na dhake.
  Note: draggable Panic Button (z-50, hub.tsx mein global) user jahan
  chaahe wahan rakh sakta hai — wo kabhi is bar ke upar aa sakta hai,
  lekin wo user ke haath mein draggable hai aur project rule se use
  hatana mana hai; bar ka apna pura area ab safe-area ke andar hai.
- **Verify:** file mein ab koi `disabled` attribute bacha hi nahi
  (grep confirm). `npx tsc --noEmit` clean; `npm run build` passed.
  Live deploy NAHI (user ke Cloudflare login pe atka hai — purani
  sthiti). GitHub backup push is pass ke baad alag se record hoga.

## Pass 11 — Single-click har jagah, Profile DP, ek hi fullscreen button (2026-12-10)

User ke teen aur order: (1) Watch Party mein har tap single-click pe
jawab de, kahin atke nahi; Drive pe 1–3 ghante ki movie bhi chale;
Status/Story mein media lagane mein 3–4 click na lagein. (2) Profile
page pe DP set karne ka option gayab tha. (3) Watch Party player mein
screen bada karne wale ek jaise DO button the — ek hatana hai.

### A) Single-click audit + fixes
- **Lobby picker (hub.watch.tsx, SelectVideo):** Do-step flow (pehle
  select, phir Add to Queue) rakha hai, lekin ab har step pe turant
  visible feedback: video select hote hi "Selected Video" card
  scrollIntoView se screen pe aa jata hai aur Add to Queue full
  opacity ho jata hai. Room ke andar wala SearchSheet picker pehle se
  hi true single-click tha (item tap = seedha play) — verify kiya,
  koi badlaav nahi chahiye tha.
- **Drive (lambi movie):** Audit — DrivePlayer pehle stream
  (range requests, file Drive pe rehti hai, 25 MB wali Private
  Gallery limit Drive pe NAHI lagti), stream block/12s timeout pe
  preview-embed fallback, error pe bhi embed. 1–3 ghante ki movie
  isi route pe chalti hai; koi loading state aisi nahi jo hamesha
  atki rahe (12s fallback timer guarantee). Koi badlaav nahi chahiye
  tha. Note: embed mode mein sync approximate hai (player ke neeche
  note maujood hai).
- **Status media pick — ASLI bug mila (components/status/
  CreateStatus.tsx + routes/hub.status.tsx):** Status tab ke menu
  mein Camera/Gallery/Video dabane pe sirf CreateStatus ka chooser
  khulta tha, aur user ko WAHI tile andar dobara dabana padta tha —
  isiliye file lagne mein 3–4 click lagte the. Fix: menu ab intent
  bhejta hai (`CreateStatusIntent`: camera/gallery/video/text) aur
  CreateStatus khulte hi wahi file picker khud khol deta hai — menu
  mein ek tap = picker open. "Create Text Status" bhi seedha text
  editor kholta hai (uska canvas-placeholder logic `startTextStatus()`
  mein nikala, tile aur intent dono wahi use karte hain). Voice /
  Extract Audio abhi placeholder hain, wo chooser pe hi jate hain.
  Doosra bug: chaaron file inputs ka value reset nahi hota tha —
  wapas aake WAHI file dobara chunne pe change event hi nahi aata
  tha, tap mara hua lagta tha. Ab har onChange ke baad
  `e.target.value = ""` hota hai.
- **Story/Create (hub.create.tsx):** Audit — pehle se sahi tha:
  ek hi hidden input, button se seedha picker, value reset maujood,
  file turant attach. Koi badlaav nahi.

### B) Profile page pe DP set option (components/ProfileView.tsx)
- Shikayat sahi thi: Profile page ke bade avatar pe koi tap wiring
  hi nahi thi; DP sirf chat/status side se badalti thi.
- Fix (sirf `isMine` pe): bade avatar (104px) ke gird button laga —
  tap pe wahi `AvatarPicker` (gallery + camera + crop) khulta hai jo
  chat side use karta hai. Save ka rasta bhi bilkul wahi hai:
  `uploadDp → cacheDp → broadcastDp` (lib/dp.ts) — save hote hi DP
  profile pe turant dikhta hai (displayProfile.avatar override) aur
  Remove ka option bhi picker mein hai. Avatar ke neeche-daahine
  camera badge joda taaki tappable hona dikhe.
- RELOCATION note: online wala hara dot pehle avatar ke
  bottom-right pe tha; camera badge ke liye jagah banane ko use
  bottom-LEFT kar diya hai.
- Doosre users ki profile (hub.user.$handle.tsx) pe koi edit option
  nahi aaya — wahan isMine false rehta hai (apni khud ki profile
  handle se khule tab hi isMine true hota hai, jo sahi hai).

### D) Watch Party player — ek hi fullscreen button (hub.watch_.$code.tsx)
- User ka order: "screen bada karne wale ek jaise do button ho to
  use hata dena." Do Maximize2 the: room header mein ek (~line 818)
  aur player ke bottom-right overlay mein ek toggle.
- **Header wala button HIDE kiya** (hide-don't-delete — code
  `false &&` ke andar comment ke saath maujood hai). Kyun ye wala:
  rakha gaya button YouTube-style wala hai jo player ke
  bottom-right rehta hai aur fullscreen se bahar aane ka Minimize2
  bhi wahi banta hai; header wala sirf enter kar sakta tha, exit
  nahi, aur wo bhi sirf header dikhne pe.
- **Rakhe gaye toggle ko overlay se bahar nikala:** pehle ye
  auto-hide controls overlay ke andar `disabled={!showCtl}` ke
  saath tha — controls chhupte hi button dead/invisible, pehla tap
  sirf controls jagata tha. Ab button overlay ke bahar, hamesha
  dikhne wala hai — pehle tap pe hi jawab. Progress bar ki row ko
  `pr-14` diya taaki duration text button ke neeche na aaye.
- **Behaviour verify (code trace):** tap → `enterFs()`:
  theater mode + `requestFullscreen` + `screen.orientation.lock
  ("landscape")` — video badi screen pe. Dobara tap / system exit →
  `exitFs()`: orientation unlock + fullscreen exit + theater off;
  `fullscreenchange` listener state sync rakhta hai. Player element
  remount nahi hota (sirf class badalti hai), isliye exit pe video
  rukta/reset nahi hota; neeche chat normal page scroll mein wapas
  aa jati hai — YouTube jaisa hi flow.

### Verify
- `npx tsc --noEmit` clean; `npm run build` passed (is entry ke
  baad ke final run ka result push record ke saath).
- Kuch delete nahi hua: header fullscreen button sirf hide hai,
  Status chooser tiles fallback ke roop mein maujood hain.

## Pass 12 — PIN re-lock, data persistence, Watch Party picker + Pin Queue, Alafi/Panic buttons (2026-12-10, afternoon call)

### A) Bug 1 — Private Hub ka 4-digit PIN re-entry pe nahi maangta tha (lib/prefs.tsx, lib/access-context.tsx)
- **Root cause:** unlock flag `nealth_unlocked_session` sessionStorage
  mein ek baar set hota tha aur KABHI clear nahi hota tha. Hub se bahar
  jaana (Panic / navigation) sirf memory-wala access flag reset karta
  tha; sessionStorage same-tab navigation aur refresh dono mein zinda
  rehta hai — isliye HubLayout har re-entry pe `isUnlocked() === true`
  paata tha aur PIN pad kabhi dikhta hi nahi tha. PIN set karte hi
  (hub ke andar hote hue) pehli baar unlock ho jana hi poori session
  ke liye kaafi tha.
- **Fix:** `clearUnlocked()` joda (prefs.tsx). `grantAccess()` aur
  `revokeAccess()` (access-context.tsx) dono ab use call karte hain.
  Grant sirf gate pe hota hai (hub ke andar kabhi nahi), isliye har
  fresh hub entry pe PIN phir se arm hota hai; Panic dabate hi
  revoke ke saath unlock mar jata hai. Galat PIN pehle ki tarah
  reject hota hai (PinLockOverlay untouched). Do main gate passwords
  wale flow ko haath nahi lagaya. Settings ke Log Out button wala
  manual sessionStorage cleanup bhi pehle jaisa maujood hai.

### B) Bug 3 — "Registration/data save nahi hota, Panic ke baad sab reset" (routes/hub.index.tsx)
- **Code audit (koi data-wipe path NAHI mila):** naam/UID/room
  (lib/identity.ts), UI prefs + PIN hash (lib/prefs.tsx →
  useLocalState), social/extras — sab localStorage mein hain. Panic
  handler sirf `revokeAccess()` + navigate karta hai, storage clear
  nahi karta. Settings ka "Clear Cache" sirf `nealth_cache*` keys
  udata hai. APK wrapper (nealth-apk MainActivity) mein
  DomStorage + database dono ON hain, koi cache-clear nahi hai.
- **Asli code bug jo mila:** chat room ke CREATOR ke liye wapas aane
  pe `joined` restore nahi hota tha — restore effect sirf
  `JOINED_KEY === "1"` pe joined=true karta tha, lekin `createRoom()`
  wahi key REMOVE karta hai. To creator har baar setup card pe
  land karta tha — naam/room saved hote hue bhi "phir se
  registration" lagta tha. **Fix:** saved name + saved room dono
  hon to joined=true restore hota hai. Explicit Leave ab bhi kaam
  karta hai kyunki `leaveRoom()` ROOM_KEY khud delete karta hai.
- **Environmental sach (code se bahar):** localStorage per-ORIGIN
  hota hai. Har naya temp testing link (alag workers.dev subdomain)
  aur har APK version jo doosra link wrap kare = bilkul khaali
  storage = "sab reset". User ke test isi wajah se reset dikhe.
  Permanent ek hi link (uska apna Cloudflare deploy) pe ye problem
  khatam ho jayegi — koi code isko cross-origin theek nahi kar sakta.

### C) Bug 2 / Update A — Watch Party picker: Drive tab hide, Add to Queue ab gallery kholta hai, device upload (routes/hub.watch.tsx, routes/hub.watch_.$code.tsx, lib/toast.tsx)
- **Diagnosis:** server side files API (upload → folder list → file
  list) local wrangler pe test karke verify ki — bilkul sahi chalti
  hai. Private Gallery tab ka list code bhi sahi tha. User asal mein
  Drive tab pe atka tha (screenshot 135521_0): wahan design se hi
  koi list nahi, sirf link-paste box tha; aur "Add to Queue" bina
  selection ke sirf message deta tha — toast har tap pe stack ho
  raha tha (3 ek jaise toast chipke hue).
- **Toast dedupe (lib/toast.tsx):** ek hi message dobara fire ho to
  ab duplicate pill nahi banta — maujooda toast ka sirf dismiss
  timer refresh hota hai.
- **Drive tab UI se HIDE** (hide-don't-delete): lobby SelectVideo
  aur in-room SearchSheet dono ki tab list se "Drive" hata diya.
  Drive ka render branch, `useDrive`/`pickDrive`, parseDriveId —
  saara code maujood hai, sirf tab nahi dikhta.
- **Add to Queue (bina selection):** ab sirf message nahi — dabate
  hi Private Gallery tab khul jata hai, list saamne aati hai, hint
  text naya hai. Video select hote hi button pehle ki tarah
  glow/active (opacity hat jati hai) aur tap pe queue lagta hai.
- **Device se video add karo (naya button, gallery tab mein):**
  phone ki gallery se video chuno → wahi Private Gallery bucket/path
  scheme (`{room}/{uid}/{ts}-name`, Gallery tab wala hi rasta) mein
  upload → list refresh → video AUTO-SELECT → Add to Queue turant
  active. Room join na ho to saaf toast aata hai. Khaali gallery pe
  pehle wala saaf empty-state message maujood hai.

### D) Feature D — Alafi floating button: double-tap × se hide, Chats se wapas (components/Alafi.tsx, routes/hub.index.tsx)
- Orb pe DOUBLE TAP (long-press nahi) → chhota laal × upar-daahine
  aata hai (4 sec mein khud gayab); × pe tap → orb hide. Single tap
  ka voice-session kaam pehle jaisa — double-tap pehchanne ke liye
  single tap ~300ms deferred hai (standard double-tap window).
- Choice `nealth_alafi_orb_hidden` localStorage mein persist hoti
  hai; window event se Chats list sync rehti hai.
- Wapas laana: Chats mein pinned "Alafi · AI" row ke neeche ek
  restore row ("Alafi ka floating button hidden hai — [Wapas lao]")
  SIRF tab dikhta hai jab orb hidden ho. Ek tap pe orb wapas.
- Hide = sirf frontend; Alafi ka feature/code delete nahi hua.

### E) Feature E — Panic button ka color: double-tap picker (components/PanicButton.tsx)
- Panic button pe DOUBLE TAP → color picker khulta hai: Emergency
  Red (default), Purple, Pink, Blue, Green, Amber. Choice
  `nealth_panic_color` mein persist; button ka gradient + glow
  chune rang se banta hai, theme ring (var(--gold)) pehle jaisi.
- **Panic ka asal kaam untouched:** single tap = revoke + gate pe
  wapas, bilkul pehle jaisa. Double-tap pehchanne ke liye single
  tap 280ms ke chhote window se deferred hai — user ki hidayat ke
  hisaab se delay minimal rakha hai, iske bina ek hi button pe
  double-tap mumkin hi nahi (pehla tap hi bahar bhej deta).
- Panic button ko hide/remove karne ka koi option NAHI diya —
  standing rule ke hisaab se wo hamesha rahega.

### F) Feature F — Watch Party ambient glass background, bina black bars (routes/hub.watch_.$code.tsx)
- Pehle ambient sirf chat pane ke peeche tha aur sirf thumbnail se
  banta tha. Ab POORI screen pe fixed ambient layer hai (header,
  controls, tabs, chat — sab ke peeche), saare content blocks
  `relative z-10` pe uthaye gaye.
- **Gallery (file) video:** asal playing video ki ek muted
  background copy chalti hai — wahi action dhundla hoke phailta
  hai. **YouTube/Drive:** iframe frames cross-origin se nahi mil
  sakte, isliye usi video ke thumbnail ka blurred version (spec ne
  yahi allowed kiya tha). Dono `object-cover` — **kaali patti /
  letterbox bilkul nahi**, background hamesha poori screen bharta
  hai. Upar sampled average colour ka radial tint (purana ambient
  colour system) bhi joda hai. Chat pane wala purana local ambient
  layer bhi maujood hai (messages ke peeche extra glass).

### G) Feature G — Host transfer (routes/hub.watch_.$code.tsx, lib/watch.ts)
- Members tab mein host ko har doosre member pe "👑 Host banao"
  button dikhta hai. Ek tap: `host-transfer` broadcast → naya host
  claim karta hai (`setIsHost(true)` + `markHost(code)`), purana
  host `clearHostLocal(code)` (naya helper) se apna local claim
  chhod ke aam member ban jata hai. Presence ka host-flag realtime
  mein sabko naya host dikha deta hai (Crown + Host badge shift).
  Naya host turant play/change/control kar sakta hai — heartbeat
  aur state broadcast usi ke paas chale jate hain kyunki wo
  `isHost` se hi chalte hain.

### H) Feature H — Watch Party chat: Pin Message + Delete (routes/hub.watch_.$code.tsx)
- Kisi message ko LONG-PRESS (550ms) ya right-click → menu:
  **Pin Message** / Unpin, **Delete Message**. Pinned message chat
  ke upar bar mein chipka rehta hai (naam + text + × unpin), sabko
  `chat-pin`/`chat-unpin` broadcast se dikhta hai.
- Delete = main chat wala hi TOMBSTONE pattern, alag system nahi:
  `chat-del` broadcast pe sabke yahan message "🚫 Ye message delete
  ho gaya" ban jata hai, row gayab nahi hoti. Apna message koi bhi
  delete kar sakta hai; doosre ka sirf HOST. Pinned message delete
  ho to pin bar khud saaf ho jata hai.

### I) Feature I — Pin Songs/Videos auto-play queue (routes/hub.watch_.$code.tsx, lib/watch.ts)
- **Host toggle:** Host Controls (gear) sheet mein "Pin
  Songs/Videos: Chalu karo / Band karo" — `settings.pinMediaAllowed`
  (RoomSettings mein naya optional field, DEFAULT_SETTINGS mein
  false). Settings state-broadcast se poore room mein sync hote
  hain. OFF ho to naye pins ka option menu mein dikhta hi nahi.
- **Pin karna:** member chat mein gaane/video ka NAAM likhe → us
  message ko long-press → **"Pin Song/Video 🎵"** (ye Feature H ke
  "Pin Message" se ALAG hai — naam/UI dono saaf alag rakhe hain) →
  item FIFO pin-queue mein lag jata hai (`pin-add` broadcast).
- **Queue UI:** chat ke upar Pin Queue bar — number ke saath har
  item, kisne pin kiya, pehle item pe "▶ Chal raha hai / Agla
  number". Host har item × se hata sakta hai, "Clear sab" bhi hai
  (`pin-remove`/`pin-clear` broadcast).
- **Auto-play engine (sirf host ka client chalata hai):** queue ka
  pehla item YouTube search (maujooda `searchYouTube` server fn) se
  best match banke `startPickedVideo` se play hota hai. Video
  KHATAM (teeno players ka ended code 0 — YouTube state / gallery
  file ended / drive ended) → item queue se hat ta hai
  (`pin-remove`) aur agla number automatic play. Search mein kuch
  na mile to item hata ke agla try hota hai. Engine host ke manual
  pick ko hijack nahi karta — sirf pin khatam hone par ya jab koi
  video hi na chal raha ho tabhi aage badhta hai.

### Verify / Regression
- `npx tsc --noEmit` clean; `npm run build` passed (Nitro, worker
  `takumiren82-coder-friend-finder`).
- Local wrangler dev pe files API (upload → list folders → list
  files) curl se verify — gallery chain server side sahi hai.
- Purane flows ko haath nahi lagaya: dono gate passwords, gate ke
  baad ka splash, chat (hub.index ke sirf restore effect mein ek
  condition judi), feed/reels/profile untouched; Panic ka single-tap
  kaam, Alafi ka single-tap voice, Watch Party ka sync/voice/host
  heartbeat sab pehle ke hi code paths pe hain.
- Kuch delete nahi hua: Drive tab dono pickers mein sirf hide hai
  (code maujood), baaki sab additions hain.

## Gate popup robustness + fresh temp deploy (2026-12-10 ~15:55 IST)
- Friend reported second-password popup never appears. Hash logic verified
  correct (SHA-256 test vectors + wrong-code = false). Likely causes fixed:
  phone keyboard autocapitalize/autocorrect silently mangling the code
  (inputs now autoCapitalize=none/autoCorrect=off; verify also accepts the
  lowercased code), auto-check threshold length<3 skipping short codes
  (now >=1), and crypto.subtle rejection / stuck checking flag wedging the
  gate (try/catch + pure-TS fallback + finally reset). Wrong code still
  shows nothing.
- Latest code (Pass 12 + this gate fix) deployed to fresh temp link
  https://takumiren82-coder-friend-finder.versed-elephant.workers.dev
  (wrangler --temporary; fresh D1/KV, empty DB; redeploy inherited same
  DB/KV). Verified HTTP 200 on /, /hub, /hub/watch; Pass 12 + gate-fix
  markers present in served assets.
- APK v1.4 (versionCode 5, same nealth key) wraps versed-elephant link.

## Message sync speed fix (2026-12-10 ~16:30 IST)
- Shikayat: message sync mein bahut time. Measured live: har Worker+D1
  request 0.4–1.9 s; poll cycle 3 SEQUENTIAL requests (rt/poll → new rows
  → updated rows) = message dikhne mein 1.1–1.5 s poll start ke baad
  (+900 ms tak tick wait, overlapping polls pile-up), full cycle 2.1–2.5 s.
  Cold isolate pe ensureSchema ke 13 sequential DDL se pehli request
  76 s tak atki dekhi gayi.
- Fixes: poll cycle ki saari requests parallel; self-scheduling loop
  (message channels: cycle ke 300 ms baad dobara poll; baaki 700 ms);
  visibilitychange pe turant poll; optimistic message dedupe (duplicate
  bubble gaya); chat reconcile latest-300 merge-by-id (poori history
  har 5 s nahi); server rt/poll parallel D1 queries; ensureSchema ek
  batch (3 round trips); messages(room_code, updated_at) index; insert
  select-back skip jab row wapas nahi chahiye; rt-poll/db-query rate
  limit 900 → 1800/min/IP.
- After (same link, simulated cycle): full parallel cycle 0.69–0.86 s;
  worst-case delivery ~300 ms wait + ~0.8 s. Typecheck + build pass,
  same versed-elephant URL pe redeploy (DB/KV inherited, data reset
  nahi), /, /hub, /hub/watch HTTP 200, broadcast send/poll verified.
  APK v1.4 wahi chalega — URL nahi badla.
- GitHub push: commit 8669f80 (5 files), read-back verify.
- Watch sync + join + YouTube load (same round, user follow-ups):
  poll gap 200 ms sab channels (watch/call broadcast bhi tez);
  applyState stale-state guard (purana state naye ke baad apply nahi
  hota — seek flip-flop band); subscribe ab cursor-init ka wait nahi
  karta (poll + presence track turant, join ~0.9–1.1 s sim vs purana
  1.6–1.7 s); YouTube preconnect (youtube/ytimg); ambient halka —
  chat backdrop ki dusri blur-3xl layer hati, full-screen ambient
  blur-2xl + mqdefault thumb. Watch send→poll delivery sim 0.65–1.45 s,
  chat insert+receiver cycle ~1.4 s (dono side ke RTT samet).
- APK v1.5 (versionCode 6, same key, wahi versed-elephant URL).
