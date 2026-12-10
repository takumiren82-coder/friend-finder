// Alafi's on-device fallback brain — used when the Workers AI route is
// unreachable (offline deploy / model denied). Rule-based: knows the whole
// NEALTH app guide plus greetings and a little general knowledge. Hindi-first.

interface Rule {
  keys: string[];
  hi: string;
  en: string;
}

const RULES: Rule[] = [
  {
    keys: ["reel"],
    hi: "Reels kholne ke 2 tareeqe hain 🎬 — neeche wale purple + button ko upar ki taraf drag karo, ya Watch tab se Reels kholo. Ek swipe = ek hi reel aage badhegi, snap ke saath!",
    en: "Two ways to open Reels 🎬 — drag the purple + button upward, or open Reels from the Watch tab. One swipe moves exactly one reel with a clean snap!",
  },
  {
    keys: ["watch party", "watchparty", "movie", "film", "saath dekho", "room"],
    hi: "Watch Party ke liye Watch tab kholo 🎥 — wahan room banao ya code se join karo. YouTube ya apni Private Gallery ka video poore room ke saath sync mein chalega. Host ke paas kick, ban aur co-host controls hote hain!",
    en: "For Watch Party, open the Watch tab 🎥 — create a room or join with a code. YouTube or Private Gallery videos play in sync for the whole room, and the host gets kick/ban/co-host controls!",
  },
  {
    keys: ["theme", "purple", "pink", "rang", "color", "colour"],
    hi: "Theme badalne ke liye Profile → gear icon (Settings) → Appearance → Theme 🎨 — Default Theme (black) free hai, Purple Premium aur Pink Premium premium themes hain!",
    en: "To change theme: Profile → gear icon (Settings) → Appearance → Theme 🎨 — Default Theme (black) is free; Purple Premium and Pink Premium are the premium ones!",
  },
  {
    keys: ["post", "photo daal", "upload"],
    hi: "Post karna easy hai 📸 — neeche beech wala purple + button dabao, photo/video chuno, caption likho, Post! Tumhari post Home feed aur Profile ke 'My World' mein dikhegi.",
    en: "Posting is easy 📸 — tap the purple + button, pick a photo/video, write a caption, Post! It appears in the Home feed and in 'My World' on your Profile.",
  },
  {
    keys: ["story", "stories", "highlight"],
    hi: "Story lagane ke liye + button → Create Story ✨ — free gaana bhi laga sakti ho library se, caption likh ke use upar-neeche drag karke jagah badlo, aur NEALTH ke apne stickers bhi hain! Pasandeeda stories ko Profile par Highlights mein save karo.",
    en: "For a Story: + button → Create Story ✨ — attach a free song from the library, drag your caption up/down to place it, and add NEALTH's own stickers! Save favourites as Highlights on your Profile.",
  },
  {
    keys: ["panic", "emergency", "lock", "chhupa"],
    hi: "Screen par floating round button hi Panic Button hai 🚨 — use kahin bhi drag kar sakte ho, aur ek quick tap karte hi app turant lock hoke gate screen par chala jata hai. Ye theme ke saath rang bhi badalta hai!",
    en: "The floating round button is the Panic Button 🚨 — drag it anywhere; a quick tap instantly locks the app back to the gate screen. It even changes colour with your theme!",
  },
  {
    keys: ["delete", "hatao", "mita"],
    hi: "Message delete karne ke liye us par long-press karo 💬 — 'Delete for everyone' chuno to dusri taraf bhi 'This message was deleted' dikhega. 'Delete for me' sirf tumhare liye hatata hai.",
    en: "Long-press any message 💬 — choose 'Delete for everyone' and the other side sees 'This message was deleted'. 'Delete for me' removes it only for you.",
  },
  {
    keys: ["block", "ignore", "archive", "mute"],
    hi: "Kisi chat ko Block, Ignore (mute) ya Archive karne ke liye chat kholo → upar ⋮ menu 💬 — wahan teeno options milenge. Blocked/ignored list Settings → Privacy mein bhi dikhti hai.",
    en: "To Block, Ignore (mute) or Archive a chat: open the chat → ⋮ menu on top 💬. You can also review blocked/ignored lists in Settings → Privacy.",
  },
  {
    keys: ["call", "video call", "voice call", "phone"],
    hi: "Call karne ke liye chat kholo aur upar phone 📞 ya video 📹 icon dabao — call mein mute, speaker, camera switch sab controls milenge. DP par tap karne se badi photo khulti hai!",
    en: "Open a chat and tap the phone 📞 or video 📹 icon on top — you get mute, speaker and camera-switch controls. Tap a DP to see the big photo!",
  },
  {
    keys: ["follow", "follower"],
    hi: "Kisi ko follow karne ke liye uski profile kholo aur Follow dabao 👥 — Followers count Profile par stats mein dikhta hai. 5,000+ followers ya NEALTH Plus par blue tick milta hai!",
    en: "Open someone's profile and tap Follow 👥 — counts show in the Profile stats. The blue tick comes with NEALTH Plus or 5,000+ followers!",
  },
  {
    keys: ["tick", "verified", "verify", "blue"],
    hi: "Blue tick ka rule simple hai ✅ — NEALTH Plus members aur 5,000+ followers wale accounts verified hote hain. App ke owner ka account admin-verified hai!",
    en: "The blue tick rule is simple ✅ — NEALTH Plus members and accounts with 5,000+ followers are verified. The app owner's account is admin-verified!",
  },
  {
    keys: ["gate", "code", "password", "login", "enter"],
    hi: "Gate ke codes sirf app ke owner ke paas hote hain 🔐 — mujhe codes nahi pata, aur main kisi ko codes bata bhi nahi sakti. Codes ke liye owner se seedha pucho!",
    en: "Only the app's owner has the gate codes 🔐 — I don't know them and I can't share them. Please ask the owner directly for the codes!",
  },
  {
    keys: ["ai photo", "anime", "ghibli", "convert"],
    hi: "AI Photo ke liye Gallery / Memory Vault kholo aur sparkles ✨ button dabao — photo Modern Anime, Soft Watercolor ya Manga style mein badal jayegi. Ghibli style jaanboojh kar nahi rakha!",
    en: "For AI Photo, open Gallery / Memory Vault and tap the sparkles ✨ button — your photo becomes Modern Anime, Soft Watercolor or Manga style. Ghibli style was deliberately skipped!",
  },
  {
    keys: ["gallery", "vault", "memory"],
    hi: "Gallery (Memory Vault) mein tumhari photos date ke hisaab se dikhti hain 🖼️ — Today, Yesterday... Aur Watch Party mein Private Gallery ke lambe videos bhi sync mein chalte hain!",
    en: "The Gallery (Memory Vault) groups your photos by date 🖼️ — Today, Yesterday... And Watch Party can play Private Gallery videos in sync, even long movies!",
  },
  {
    keys: ["setting"],
    hi: "Settings ke liye Profile par gear ⚙️ icon dabao — Account, Privacy, Themes, Notifications, Chat, Safety, Support, About... sab kuch wahan hai!",
    en: "Tap the gear ⚙️ on your Profile for Settings — Account, Privacy, Themes, Notifications, Chat, Safety, Support, About... everything lives there!",
  },
  {
    keys: ["sticker"],
    hi: "NEALTH ke apne stickers Story editor mein milte hain 🌟 — story banate waqt sticker button se add karo, 'NEALTH', 'Vibe', 'Mood', 'Party' jaise cute stickers hain!",
    en: "NEALTH's own stickers live in the Story editor 🌟 — tap the sticker button while creating a story: 'NEALTH', 'Vibe', 'Mood', 'Party' and more!",
  },
  {
    keys: ["gaana", "song", "music", "sangeet"],
    hi: "Story mein gaana lagana hai to Story editor mein music 🎵 button dabao — 8 free-license gaane built-in hain, tap karke preview sun sakti ho!",
    en: "To add music to a Story, tap the music 🎵 button in the Story editor — 8 free-license songs are built in, tap to preview!",
  },
  {
    keys: ["kaun ho", "tum kaun", "your name", "naam kya", "who are you"],
    hi: "Main Alafi hoon 🌸 — NEALTH ki apni chhoti si AI dost! App ke baare mein kuch bhi poochho, ya general baat-cheet karo, main yahin hoon.",
    en: "I'm Alafi 🌸 — NEALTH's own little AI friend! Ask me anything about the app, or just chat with me.",
  },
  {
    keys: ["india", "bharat", "capital", "rajdhaani"],
    hi: "Bharat ki rajdhani New Delhi hai 🇮🇳 — aur Bharat duniya ka sabse zyada aabadi wala desh hai!",
    en: "India's capital is New Delhi 🇮🇳 — and India is the most populous country in the world!",
  },
  {
    keys: ["hello", "hi", "hey", "namaste", "hii", "hlo"],
    hi: "Hellooo! 🌸 Main Alafi hoon. NEALTH ke baare mein kuch poochhna hai — Reels, Watch Party, Themes, Stories — ya bas baat karni hai? Main sun rahi hoon!",
    en: "Hellooo! 🌸 I'm Alafi. Want to ask about NEALTH — Reels, Watch Party, Themes, Stories — or just chat? I'm listening!",
  },
  {
    keys: ["thank", "shukriya", "dhanyavaad"],
    hi: "Arey, koi baat nahi! 🌸 Kuch aur chahiye to bas Alafi ko bula lena.",
    en: "You're most welcome! 🌸 Need anything else, just call Alafi.",
  },
  {
    keys: ["bye", "alvida", "good night", "shubh"],
    hi: "Bye bye! 🌙 Alafi yahin milegi jab bhi zaroorat ho. Sweet dreams!",
    en: "Bye bye! 🌙 Alafi will be right here whenever you need me. Sweet dreams!",
  },
];

export function alafiLocalReply(input: string, lang: "hi" | "en"): string {
  const q = input.toLowerCase();
  for (const r of RULES) {
    if (r.keys.some((k) => q.includes(k))) return lang === "en" ? r.en : r.hi;
  }
  return lang === "en"
    ? "Hmm, that one I don't know fully yet 🌸 — but I know NEALTH inside out! Ask me about Reels, Watch Party, Stories, Themes, the Panic Button, or how posting and following work."
    : "Hmm, ye wala mujhe poora nahi pata 🌸 — lekin NEALTH ke baare mein main sab jaanti hoon! Reels, Watch Party, Stories, Themes, Panic Button, ya post/follow kaise hota hai — kuch bhi poochho!";
}

// ------------------------------------------------------------ quick actions
// Pass 3: instant on-device "tools" Alafi can do without any API — a safe
// arithmetic parser (no eval), clock/date, coin/dice/random, rotating jokes
// and motivational quotes, squares/cubes/roots and counting. Returns null
// when the input isn't an action, so the caller falls through to the brain.

const JOKES = [
  "Teacher: Homework kyun nahi kiya? Student: Sir, homework to ghar ka kaam hai, main school mein hoon! 😂",
  "Programmer ki biwi boli: 'Doodh le aana, aur agar ande hon to 6 le aana.' Programmer 6 doodh le aaya! 🥛😂",
  "Ek machhli ne dusri se poochha: 'Paani kaisa hai?' Dusri boli: 'Glass aadha bhara hai — optimist hoon main!' 🐟",
  "Doctor: Aapko aaram ki sakht zaroorat hai. Patient: To phir ye bill dekh kar mera aaram kahan gaya, doctor sahab? 💸",
  "Mummy: Beta, phone kam chalaya karo. Beta: Theek hai mummy… ye message bhej kar band karta hoon! 📱😄",
  "Cycle ne motorcycle se kaha: 'Tum bahut shor karte ho.' Motorcycle boli: 'Aur tum bahut slow ho — isiliye hum dost hain!' 🚲🏍️",
];

const QUOTES = [
  "✨ 'Chhota kadam bhi sahi disha mein, bade sapne se zyada keemti hai.' — aaj ek chhota kadam lo!",
  "✨ 'Mehnat itni khamoshi se karo, ki safalta shor macha de.'",
  "✨ 'Girna haar nahi hai, gir kar na uthna haar hai.' Uth jao, Alafi saath hai! 🌸",
  "✨ 'Waqt sabka aata hai — bas rukna mat, chalte raho.'",
  "✨ 'Khud par bharosa hi sabse badi taaqat hai.'",
  "✨ 'Kal se behtar aaj bano, kal apne aap behtar ho jayega.'",
];

let jokeIdx = 0;
let quoteIdx = 0;

/** Tiny recursive-descent arithmetic parser — numbers, + - * / % ( ) and
 *  unary minus only. Anything else throws. No eval, ever. */
function evalExpr(src: string): number {
  const tokens: (number | string)[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === " " || c === "\t") { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const n = Number(src.slice(i, j));
      if (Number.isNaN(n)) throw new Error("bad number");
      tokens.push(n);
      i = j;
      continue;
    }
    if ("+-*/%()".includes(c)) { tokens.push(c); i++; continue; }
    throw new Error("bad char");
  }
  let pos = 0;
  const peek = () => tokens[pos];
  function parseExpr(): number {
    let v = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const op = tokens[pos++];
      const rhs = parseTerm();
      v = op === "+" ? v + rhs : v - rhs;
    }
    return v;
  }
  function parseTerm(): number {
    let v = parseFactor();
    while (peek() === "*" || peek() === "/" || peek() === "%") {
      const op = tokens[pos++];
      const rhs = parseFactor();
      if (op === "*") v = v * rhs;
      else if (op === "/") { if (rhs === 0) throw new Error("div0"); v = v / rhs; }
      else v = v % rhs;
    }
    return v;
  }
  function parseFactor(): number {
    const t = tokens[pos];
    if (t === "-") { pos++; return -parseFactor(); }
    if (t === "+") { pos++; return parseFactor(); }
    if (t === "(") {
      pos++;
      const v = parseExpr();
      if (tokens[pos] !== ")") throw new Error("paren");
      pos++;
      return v;
    }
    if (typeof t === "number") { pos++; return t; }
    throw new Error("factor");
  }
  const out = parseExpr();
  if (pos !== tokens.length) throw new Error("trailing");
  return out;
}

function fmtNum(n: number): string {
  if (!Number.isFinite(n)) return "∞";
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 1e6) / 1e6);
}

export function alafiAction(input: string): string | null {
  const raw = input.trim();
  const q = raw.toLowerCase();
  if (!q) return null;

  // --- squares / cubes / roots -------------------------------------------
  const sq = q.match(/(?:square of|varg)\s*(-?\d+(?:\.\d+)?)|(-?\d+(?:\.\d+)?)\s*(?:ka\s+)?(?:square|varg)\b/);
  if (sq) {
    const n = Number(sq[1] ?? sq[2]);
    return `🧮 ${fmtNum(n)} ka square = ${fmtNum(n * n)}`;
  }
  const cu = q.match(/(?:cube of)\s*(-?\d+(?:\.\d+)?)|(-?\d+(?:\.\d+)?)\s*(?:ka\s+)?cube\b/);
  if (cu) {
    const n = Number(cu[1] ?? cu[2]);
    return `🧮 ${fmtNum(n)} ka cube = ${fmtNum(n * n * n)}`;
  }
  const rt = q.match(/(?:sqrt|square root of|root)\s*(\d+(?:\.\d+)?)/);
  if (rt) {
    const n = Number(rt[1]);
    return `🧮 √${fmtNum(n)} = ${fmtNum(Math.sqrt(n))}`;
  }

  // --- calculator ----------------------------------------------------------
  const exprSrc = q
    .replace(/^(calculate|calc|compute|hisab karo|solve)\s+/, "")
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/,/g, "");
  const looksArith = /^\s*-?[\d(][\d\s+\-*/%().]*$/.test(exprSrc) && /\d/.test(exprSrc) && /[+\-*/%]/.test(exprSrc);
  if (looksArith) {
    try {
      const v = evalExpr(exprSrc);
      return `🧮 ${exprSrc.trim()} = ${fmtNum(v)}`;
    } catch {
      return "🧮 Ye wala hisaab thoda tedha hai — sirf numbers aur + − × ÷ ( ) use karke phir bhejo!";
    }
  }

  // --- coin flip -----------------------------------------------------------
  if (/\b(coin|sikka|toss)\b/.test(q) || q.includes("heads or tails")) {
    return Math.random() < 0.5
      ? "🪙 Sikka uchhala… HEADS aaya! (chitt)"
      : "🪙 Sikka uchhala… TAILS aaya! (patt)";
  }

  // --- dice ----------------------------------------------------------------
  if (/\b(dice|pansa|roll)\b/.test(q)) {
    const n = 1 + Math.floor(Math.random() * 6);
    return `🎲 Pansa phenka… ${n} aaya! ${n === 6 ? "Chhakka! 🎉" : ""}`.trim();
  }

  // --- random number ---------------------------------------------------------
  if (q.includes("random number") || q.includes("random no")) {
    const range = q.match(/between\s+(-?\d+)\s+(?:and|aur|-)\s+(-?\d+)/);
    const lo = range ? Number(range[1]) : 1;
    const hi = range ? Number(range[2]) : 100;
    const a = Math.min(lo, hi);
    const b = Math.max(lo, hi);
    return `🎰 Tumhara random number (${a}–${b}): ${a + Math.floor(Math.random() * (b - a + 1))}`;
  }

  // --- counting / countdown --------------------------------------------------
  const count = q.match(/(?:count(?:down)? (?:from|se)?|gin(?:ti)?)\s*(\d{1,3})/);
  if (count) {
    const n = Math.min(Number(count[1]), 30);
    if (q.includes("down")) {
      return `🔢 Countdown: ${Array.from({ length: n }, (_, i) => n - i).join(", ")}… blast off! 🚀`;
    }
    return `🔢 Ginti: ${Array.from({ length: n }, (_, i) => i + 1).join(", ")}`;
  }

  // --- clock / date / day ----------------------------------------------------
  const now = new Date();
  if (/\b(time|samay)\b/.test(q) || q.includes("kya baja") || q.includes("kitne baje")) {
    return `🕐 Abhi samay hai ${now.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true })}`;
  }
  if (/\b(day)\b/.test(q) || q.includes("kaun sa din") || q.includes("kaunsa din")) {
    return `📅 Aaj ${now.toLocaleDateString("en-IN", { weekday: "long" })} hai!`;
  }
  if (/\b(date|tarikh|tareekh)\b/.test(q) || q.includes("aaj ki date")) {
    return `📅 Aaj ki tarikh: ${now.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", weekday: "long" })}`;
  }

  // --- joke ------------------------------------------------------------------
  if (/\b(joke|mazak)\b/.test(q) || q.includes("hasao") || q.includes("funny")) {
    const j = JOKES[jokeIdx % JOKES.length];
    jokeIdx++;
    return j;
  }

  // --- motivational quote ------------------------------------------------------
  if (/\b(quote|motivat\w*|inspir\w*)\b/.test(q) || q.includes("prerna")) {
    const t = QUOTES[quoteIdx % QUOTES.length];
    quoteIdx++;
    return t;
  }

  return null;
}
