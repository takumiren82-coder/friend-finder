import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ArrowLeft,
  BookOpen,
  Brain,
  Calculator,
  CalendarClock,
  CalendarDays,
  Camera,
  Check,
  Coffee,
  Coins,
  Copy,
  Dices,
  Droplets,
  FileText,
  Flame,
  Flashlight,
  Gamepad2,
  Gift,
  Hash,
  Heart,
  Hourglass,
  KeyRound,
  ListChecks,
  Palette,
  Pause,
  Percent,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Play,
  Plus,
  RotateCcw,
  Ruler,
  Scissors,
  Shuffle,
  Smile,
  Sparkles,
  Star,
  StickyNote,
  Tag,
  Target,
  Timer,
  Trash2,
  Trophy,
  Type,
  Wallet,
  Wand2,
  Wind,
  X,
  Zap,
} from "lucide-react";
import { BottomNav } from "@/components/BottomNav";
import { Avatar } from "@/components/ProfileView";
import { getMyName } from "@/lib/identity";
import { loadSocial, myProfile } from "@/lib/social";
import {
  ACHIEVEMENTS,
  EMPTY_XP,
  awardXp,
  levelForXp,
  todayKey,
  useLocalState,
  type XpState,
} from "@/lib/extras-store";
import { showToast } from "@/lib/toast";

export const Route = createFileRoute("/hub/extras")({
  component: ExtrasPage,
});

// ---------------------------------------------------------------- helpers
type IconType = typeof Calculator;

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

const inputCls =
  "w-full rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-[14px] text-white placeholder:text-white/35 outline-none focus:border-[var(--gold)]";
const labelCls = "mb-1.5 block text-[12px] font-semibold uppercase tracking-wider text-muted-foreground";

async function copyText(text: string, msg = "Copied to clipboard") {
  try {
    await navigator.clipboard.writeText(text);
    showToast(msg);
  } catch {
    showToast("Copy failed on this device");
  }
}

function beep(freq = 880, ms = 450) {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + ms / 1000);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + ms / 1000);
    osc.onended = () => void ctx.close();
  } catch {
    /* ignore */
  }
}

function fmtMs(ms: number) {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const cs = Math.floor((ms % 1000) / 10);
  return `${String(m).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

function fmtClock(totalSec: number) {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Last n day-keys (today first) in extras-store todayKey() format. */
function lastDays(n: number): { key: string; label: string; date: Date }[] {
  const out: { key: string; label: string; date: Date }[] = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.now() - i * 86_400_000);
    out.push({ key: todayKey(d), label: "SMTWTFS"[d.getDay()], date: d });
  }
  return out;
}

// ------------------------------------------------------------- shared UI
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="mb-2.5 px-1.5 text-[12.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Sheet({
  title,
  Icon,
  onClose,
  children,
}: {
  title: string;
  Icon: IconType;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center">
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 bg-black/65 backdrop-blur-[2px]" />
      <div className="premium-sheet animate-slide-up relative max-h-[88vh] w-full max-w-md overflow-y-auto rounded-t-[1.75rem] px-5 pb-10 pt-4">
        <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-white/20" />
        <div className="mb-4 flex items-center gap-3">
          <span
            className="flex h-10 w-10 items-center justify-center rounded-2xl"
            style={{ background: "color-mix(in oklab, var(--gold) 15%, transparent)", color: "var(--gold-bright)" }}
          >
            <Icon className="h-5 w-5" />
          </span>
          <h3 className="flex-1 font-heading text-[18px] font-bold">{title}</h3>
          <button type="button" aria-label="Close panel" onClick={onClose} className="icon-btn press">
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function ResultBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-4 rounded-3xl border border-white/10 bg-white/[0.04] px-4 py-3.5 text-center">
      {children}
    </div>
  );
}

function MiniBtn({
  children,
  onClick,
  primary,
}: {
  children: React.ReactNode;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`press rounded-full px-4 py-2.5 text-[13.5px] font-semibold ${
        primary ? "gold-btn" : "border border-white/15 bg-white/5 text-white"
      }`}
    >
      {children}
    </button>
  );
}

// ---------------------------------------------------------- tool registry
interface ToolDef {
  id: string;
  label: string;
  sub: string;
  Icon: IconType;
}

const TOOLS: ToolDef[] = [
  { id: "calc", label: "Calculator", sub: "Quick maths", Icon: Calculator },
  { id: "unit", label: "Unit Converter", sub: "Length · weight · temp", Icon: Ruler },
  { id: "age", label: "Age Calculator", sub: "Years, months, days", Icon: CalendarDays },
  { id: "bmi", label: "BMI Calculator", sub: "Body mass index", Icon: Activity },
  { id: "tip", label: "Tip Calculator", sub: "Bill, tip & split", Icon: Percent },
  { id: "discount", label: "Discount", sub: "Price after % off", Icon: Tag },
  { id: "random", label: "Random Number", sub: "Pick in a range", Icon: Shuffle },
  { id: "coinflip", label: "Coin Flip", sub: "Heads or tails", Icon: Coins },
  { id: "dice", label: "Dice Roller", sub: "1–3 dice", Icon: Dices },
  { id: "password", label: "Password Maker", sub: "Strong & random", Icon: KeyRound },
  { id: "stopwatch", label: "Stopwatch", sub: "With laps", Icon: Timer },
  { id: "countdown", label: "Countdown", sub: "Timer with beep", Icon: Hourglass },
  { id: "pomodoro", label: "Pomodoro", sub: "Focus 25 / rest 5", Icon: Coffee },
  { id: "breathing", label: "Breathing", sub: "Box breathing 4-4-4-4", Icon: Wind },
  { id: "wordcount", label: "Word Counter", sub: "Words & reading time", Icon: FileText },
  { id: "caseconv", label: "Case Converter", sub: "UPPER · lower · Title", Icon: Type },
  { id: "fancy", label: "Fancy Text", sub: "Unicode styles", Icon: Wand2 },
  { id: "emoji", label: "Emoji Board", sub: "Tap to copy", Icon: Smile },
  { id: "palette", label: "Colour Palettes", sub: "Tap hex to copy", Icon: Palette },
  { id: "decision", label: "Decision Picker", sub: "Can't decide? Spin it", Icon: Shuffle },
  { id: "flashlight", label: "Flashlight", sub: "Bright screen light", Icon: Flashlight },
  { id: "mirror", label: "Mirror", sub: "Front camera mirror", Icon: Camera },
];

const WELLNESS: ToolDef[] = [
  { id: "mood", label: "Mood Tracker", sub: "How was today?", Icon: Smile },
  { id: "water", label: "Water Tracker", sub: "Glasses vs goal 8", Icon: Droplets },
  { id: "gratitude", label: "Gratitude Journal", sub: "Count your blessings", Icon: BookOpen },
  { id: "habits", label: "Habit Tracker", sub: "Daily check-offs", Icon: ListChecks },
];

const PRODUCTIVITY: ToolDef[] = [
  { id: "notes", label: "Notes", sub: "Quick notes, saved", Icon: StickyNote },
  { id: "todo", label: "To-Do List", sub: "Tasks & priorities", Icon: ListChecks },
  { id: "daysuntil", label: "Days Until", sub: "Countdowns to dates", Icon: CalendarClock },
  { id: "expenses", label: "Expenses", sub: "Track your spending", Icon: Wallet },
];

const GAMES: ToolDef[] = [
  { id: "tictactoe", label: "Tic-Tac-Toe", sub: "You vs the bot", Icon: Hash },
  { id: "memory", label: "Memory Match", sub: "6 pairs, fewest moves", Icon: Brain },
  { id: "reaction", label: "Reaction Test", sub: "How fast are you?", Icon: Zap },
  { id: "guess", label: "Guess the Number", sub: "1 to 100", Icon: Target },
  { id: "rps", label: "Rock Paper Scissors", sub: "Vs the bot", Icon: Scissors },
  { id: "tapspeed", label: "Tap Speed", sub: "10-second frenzy", Icon: Zap },
  { id: "eightball", label: "Magic 8-Ball", sub: "Ask anything", Icon: Sparkles },
  { id: "wyr", label: "Would You Rather", sub: "Vote & reveal", Icon: Shuffle },
  { id: "compliment", label: "Compliments", sub: "A kind word for you", Icon: Heart },
  { id: "fakecall", label: "Fake Call", sub: "A rescue call, on cue", Icon: PhoneIncoming },
];

const ALL_TOOLS = [...TOOLS, ...WELLNESS, ...PRODUCTIVITY, ...GAMES];

// ------------------------------------------------------------------ page
function ExtrasPage() {
  const navigate = useNavigate();
  const me = myProfile(getMyName());
  const [xp, setXp] = useLocalState<XpState>("nealth_xp_v1", EMPTY_XP);
  const [openId, setOpenId] = useState<string | null>(null);
  const openedRef = useRef<Set<string>>(new Set());

  const openTool = (id: string) => {
    setOpenId(id);
    if (!openedRef.current.has(id)) {
      openedRef.current.add(id);
      awardXp(5, 2, "tool");
    }
  };

  const active = ALL_TOOLS.find((t) => t.id === openId) ?? null;

  const grid = (defs: ToolDef[]) => (
    <div className="grid grid-cols-2 gap-2.5">
      {defs.map((t) => (
        <button
          key={t.id}
          type="button"
          onClick={() => openTool(t.id)}
          className="glass-card press rounded-[1.4rem] p-3.5 text-left"
        >
          <span
            className="mb-2.5 flex h-9 w-9 items-center justify-center rounded-xl"
            style={{ background: "color-mix(in oklab, var(--gold) 14%, transparent)", color: "var(--gold-bright)" }}
          >
            <t.Icon className="h-[18px] w-[18px]" />
          </span>
          <span className="block text-[14px] font-semibold leading-tight">{t.label}</span>
          <span className="mt-0.5 block text-[11.5px] leading-tight text-muted-foreground">{t.sub}</span>
        </button>
      ))}
    </div>
  );

  return (
    <div className="hub-screen-bg min-h-screen pb-32">
      <div className="mx-auto w-full max-w-md px-5 pt-5">
        <header className="flex items-center gap-3">
          <button type="button" aria-label="Back" onClick={() => navigate({ to: "/hub/feed" })} className="icon-btn press">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex-1">
            <h1 className="font-heading text-[20px] font-bold">Extras</h1>
            <p className="text-[12px] text-muted-foreground">Tools, wellness, games & rewards</p>
          </div>
          <Avatar profile={me} size={40} ring />
        </header>

        <XpCard xp={xp} setXp={setXp} />

        <Section title="Tools">{grid(TOOLS)}</Section>
        <Section title="Wellness">{grid(WELLNESS)}</Section>
        <Section title="Productivity">{grid(PRODUCTIVITY)}</Section>
        <Section title="Games & Fun">{grid(GAMES)}</Section>

        <Achievements xp={xp} />
      </div>
      <BottomNav active="home" />

      {active && (
        <Sheet title={active.label} Icon={active.Icon} onClose={() => setOpenId(null)}>
          <ToolBody id={active.id} />
        </Sheet>
      )}
    </div>
  );
}

// --------------------------------------------------------------- XP card
function XpCard({ xp, setXp }: { xp: XpState; setXp: (v: XpState | ((p: XpState) => XpState)) => void }) {
  const { level, into, span } = levelForXp(xp.xp);
  const today = todayKey();
  const checkedIn = xp.lastCheckin === today;
  const spun = xp.spinLast === today;
  const [spinning, setSpinning] = useState(false);
  const [spinFace, setSpinFace] = useState("🎡");
  const [spinPrize, setSpinPrize] = useState<number | null>(null);

  const checkin = () => {
    if (checkedIn) return;
    const yesterday = todayKey(new Date(Date.now() - 86_400_000));
    const streak = xp.lastCheckin === yesterday ? xp.streak + 1 : 1;
    setXp((p) => ({
      ...p,
      xp: p.xp + 25,
      coins: p.coins + 20,
      streak,
      lastCheckin: today,
      checkins: p.checkins.includes(today) ? p.checkins : [...p.checkins, today],
    }));
    showToast(`Checked in! +25 XP · +20 coins · ${streak}-day streak 🔥`);
  };

  const spin = () => {
    if (spun || spinning) return;
    setSpinning(true);
    setSpinPrize(null);
    const faces = ["🎡", "🪙", "💎", "🍀", "⭐", "🎁", "👑", "🔮"];
    let ticks = 0;
    const iv = window.setInterval(() => {
      setSpinFace(faces[Math.floor(Math.random() * faces.length)]);
      ticks += 1;
      if (ticks > 14) {
        window.clearInterval(iv);
        const prize = 10 + Math.floor(Math.random() * 91);
        setSpinPrize(prize);
        setSpinning(false);
        setXp((p) => ({ ...p, coins: p.coins + prize, spinLast: today }));
        showToast(`Daily Spin won you ${prize} coins! 🪙`);
      }
    }, 80);
  };

  return (
    <section className="glass-card mt-5 rounded-[1.75rem] p-4">
      <div className="flex items-center gap-3.5">
        <span
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-heading text-[18px] font-bold text-white"
          style={{ backgroundImage: "var(--gradient-primary)" }}
        >
          {level}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1.5 text-[14.5px] font-bold">
            Level {level}
            <span className="text-[12px] font-medium text-muted-foreground">· {xp.xp} XP total</span>
          </p>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, (into / span) * 100)}%`, backgroundImage: "var(--gradient-primary)" }}
            />
          </div>
          <p className="mt-1 text-[11.5px] text-muted-foreground">
            {into}/{span} XP to Level {level + 1}
          </p>
        </div>
      </div>
      <div className="mt-3.5 flex items-center gap-2">
        <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-semibold">
          <Coins className="h-4 w-4" style={{ color: "var(--gold-bright)" }} /> {xp.coins}
        </span>
        <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-semibold">
          <Flame className="h-4 w-4 text-orange-400" /> {xp.streak} day streak
        </span>
        <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-[12.5px] font-semibold">
          <Gift className="h-4 w-4" style={{ color: "var(--gold-bright)" }} /> {xp.checkins.length} check-ins
        </span>
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={checkin}
          disabled={checkedIn}
          className={`press rounded-full py-3 text-[14px] font-semibold ${checkedIn ? "cursor-default border border-white/10 bg-white/5 text-muted-foreground" : "gold-btn"}`}
        >
          {checkedIn ? "✓ Checked in today" : "Daily Check-in +25 XP"}
        </button>
        <button
          type="button"
          onClick={spin}
          disabled={spun || spinning}
          className={`press flex items-center justify-center gap-2 rounded-full py-3 text-[14px] font-semibold ${
            spun ? "cursor-default border border-white/10 bg-white/5 text-muted-foreground" : "border border-[var(--gold)] bg-white/5"
          }`}
          style={spun ? undefined : { color: "var(--gold-bright)" }}
        >
          <span className={spinning ? "inline-block animate-spin" : ""}>{spinFace}</span>
          {spinning ? "Spinning…" : spun ? "Spin done today" : spinPrize ? `Won ${spinPrize} coins!` : "Daily Spin"}
        </button>
      </div>
    </section>
  );
}

// ------------------------------------------------------------ achievements
function Achievements({ xp }: { xp: XpState }) {
  const social = useMemo(
    () => {
      const s = loadSocial();
      return { posts: s.myPosts.length, following: s.following.length, liked: s.likedPosts.length };
    },
    // refresh when XP changes (proxy for activity)
    [xp.xp, xp.coins],
  );
  const unlocked = ACHIEVEMENTS.filter((a) => a.test(xp, social)).length;
  return (
    <Section title={`Achievements · ${unlocked}/${ACHIEVEMENTS.length} unlocked`}>
      <div className="grid grid-cols-3 gap-2.5">
        {ACHIEVEMENTS.map((a) => {
          const got = a.test(xp, social);
          return (
            <div
              key={a.id}
              className="glass-card rounded-[1.4rem] p-3 text-center"
              style={got ? undefined : { opacity: 0.45, filter: "grayscale(0.7)" }}
            >
              <div className="text-[26px] leading-none">{a.emoji}</div>
              <p className="mt-1.5 text-[12px] font-bold leading-tight">{a.label}</p>
              <p className="mt-0.5 text-[10.5px] leading-tight text-muted-foreground">{a.desc}</p>
              {got && (
                <p className="mt-1.5 flex items-center justify-center gap-1 text-[10px] font-bold uppercase tracking-wider" style={{ color: "var(--gold-bright)" }}>
                  <Trophy className="h-3 w-3" /> Unlocked
                </p>
              )}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

// ------------------------------------------------------------- tool router
function ToolBody({ id }: { id: string }) {
  switch (id) {
    case "calc": return <CalculatorTool />;
    case "unit": return <UnitTool />;
    case "age": return <AgeTool />;
    case "bmi": return <BmiTool />;
    case "tip": return <TipTool />;
    case "discount": return <DiscountTool />;
    case "random": return <RandomTool />;
    case "coinflip": return <CoinFlipTool />;
    case "dice": return <DiceTool />;
    case "password": return <PasswordTool />;
    case "stopwatch": return <StopwatchTool />;
    case "countdown": return <CountdownTool />;
    case "pomodoro": return <PomodoroTool />;
    case "breathing": return <BreathingTool />;
    case "wordcount": return <WordCountTool />;
    case "caseconv": return <CaseTool />;
    case "fancy": return <FancyTool />;
    case "emoji": return <EmojiTool />;
    case "palette": return <PaletteTool />;
    case "decision": return <DecisionTool />;
    case "mood": return <MoodTool />;
    case "water": return <WaterTool />;
    case "gratitude": return <GratitudeTool />;
    case "habits": return <HabitsTool />;
    case "notes": return <NotesTool />;
    case "todo": return <TodoTool />;
    case "daysuntil": return <DaysUntilTool />;
    case "expenses": return <ExpensesTool />;
    case "tictactoe": return <TicTacToeTool />;
    case "memory": return <MemoryTool />;
    case "reaction": return <ReactionTool />;
    case "guess": return <GuessTool />;
    case "rps": return <RpsTool />;
    case "tapspeed": return <TapSpeedTool />;
    case "eightball": return <EightBallTool />;
    case "wyr": return <WyrTool />;
    case "compliment": return <ComplimentTool />;
    case "flashlight": return <FlashlightTool />;
    case "mirror": return <MirrorTool />;
    case "fakecall": return <FakeCallTool />;
    default: return null;
  }
}

// ------------------------------------------------- Pass 3 top-up tools
function FlashlightTool() {
  const [on, setOn] = useState(false);
  const [level, setLevel] = useState(100); // brightness %
  const [strobe, setStrobe] = useState(false);
  const [blink, setBlink] = useState(true);
  useEffect(() => {
    if (!on || !strobe) return;
    const t = setInterval(() => setBlink((b) => !b), 160);
    return () => clearInterval(t);
  }, [on, strobe]);
  const lit = on && (!strobe || blink);
  return (
    <div>
      <div
        className="flex h-56 items-center justify-center rounded-3xl transition-colors duration-150"
        style={{ background: lit ? `rgba(255,244,200,${0.35 + (level / 100) * 0.65})` : "rgba(255,255,255,0.05)" }}
      >
        <Flashlight className="h-16 w-16" style={{ color: lit ? "#7a5b00" : "var(--muted-foreground)" }} />
      </div>
      <div className="mt-4 flex items-center gap-2">
        <button type="button" className="ember-chip press flex-1" data-active={on} onClick={() => setOn((v) => !v)}>
          {on ? "Turn off" : "Turn on"}
        </button>
        <button type="button" className="ember-chip press flex-1" data-active={strobe} onClick={() => setStrobe((v) => !v)}>
          Strobe
        </button>
      </div>
      <label className="mt-4 block text-[12px] text-muted-foreground">
        Brightness — {level}%
        <input type="range" min={30} max={100} value={level} onChange={(e) => setLevel(Number(e.target.value))} className="mt-1.5 w-full accent-[var(--gold)]" />
      </label>
      <p className="mt-2 text-[11.5px] text-muted-foreground">Tip: turn your phone's screen brightness up too for maximum light.</p>
    </div>
  );
}

function MirrorTool() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [live, setLive] = useState(false);
  const [frozen, setFrozen] = useState<string | null>(null);
  const [err, setErr] = useState("");

  const stop = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLive(false);
  };
  useEffect(() => stop, []);

  const start = async () => {
    setErr("");
    setFrozen(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setLive(true);
    } catch {
      setErr("Camera permission was denied — allow camera access to use the mirror.");
    }
  };

  const freeze = () => {
    const v = videoRef.current;
    if (!v) return;
    const c = document.createElement("canvas");
    c.width = v.videoWidth || 480;
    c.height = v.videoHeight || 640;
    c.getContext("2d")?.drawImage(v, 0, 0);
    setFrozen(c.toDataURL("image/jpeg", 0.85));
  };

  return (
    <div>
      <div className="relative overflow-hidden rounded-3xl bg-black" style={{ aspectRatio: "3/4" }}>
        {frozen ? (
          <img src={frozen} alt="Frozen frame" className="h-full w-full object-cover" style={{ transform: "scaleX(-1)" }} />
        ) : (
          <video ref={videoRef} playsInline muted className="h-full w-full object-cover" style={{ transform: "scaleX(-1)" }} />
        )}
        {!live && !frozen && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center">
            <Camera className="h-10 w-10 text-muted-foreground" />
            <p className="text-[13px] text-muted-foreground">Your front camera becomes a pocket mirror. Nothing is recorded or uploaded.</p>
          </div>
        )}
      </div>
      {err && <p className="mt-3 text-[12.5px] text-[#ff6b70]">{err}</p>}
      <div className="mt-4 flex gap-2">
        {!live ? (
          <button type="button" className="gold-btn press flex-1 rounded-full py-2.5 text-[13.5px]" onClick={() => void start()}>
            Open mirror
          </button>
        ) : (
          <>
            <button type="button" className="ember-chip press flex-1" onClick={frozen ? () => setFrozen(null) : freeze}>
              {frozen ? "Unfreeze" : "Freeze frame"}
            </button>
            <button type="button" className="ember-chip press flex-1" onClick={stop}>
              Close
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function FakeCallTool() {
  const [name, setName] = useState("Bestie");
  const [delay, setDelay] = useState(10); // seconds
  const [phase, setPhase] = useState<"idle" | "waiting" | "ringing" | "incall">("idle");
  const [callSecs, setCallSecs] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    if (phase !== "incall") return;
    const t = setInterval(() => setCallSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  const schedule = () => {
    setPhase("waiting");
    timers.current.push(
      setTimeout(() => {
        setPhase("ringing");
        try { navigator.vibrate?.([400, 200, 400, 200, 400]); } catch { /* ignore */ }
      }, delay * 1000),
    );
  };
  const cancel = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setPhase("idle");
    setCallSecs(0);
  };
  const mmss = `${Math.floor(callSecs / 60)}:${String(callSecs % 60).padStart(2, "0")}`;

  if (phase === "ringing" || phase === "incall") {
    return (
      <div className="flex flex-col items-center py-4 text-center">
        <span
          className="flex h-24 w-24 items-center justify-center rounded-full font-heading text-[30px] font-bold text-white"
          style={{ backgroundImage: "var(--gradient-primary)" }}
        >
          {(name || "B").slice(0, 1).toUpperCase()}
        </span>
        <p className="mt-4 font-heading text-[20px] font-bold">{name || "Bestie"}</p>
        <p className="text-[13px] text-muted-foreground">
          {phase === "ringing" ? "NEALTH Audio Call · ringing…" : `On call · ${mmss}`}
        </p>
        {phase === "ringing" ? (
          <div className="mt-8 flex items-center gap-10">
            <button type="button" aria-label="Decline" onClick={cancel} className="press flex h-16 w-16 items-center justify-center rounded-full bg-[#e5484d] text-white">
              <PhoneOff className="h-7 w-7" />
            </button>
            <button
              type="button"
              aria-label="Accept"
              onClick={() => setPhase("incall")}
              className="press flex h-16 w-16 animate-pulse items-center justify-center rounded-full bg-[#2ecc71] text-white"
            >
              <Phone className="h-7 w-7" />
            </button>
          </div>
        ) : (
          <button type="button" onClick={cancel} className="gold-btn press mt-8 rounded-full px-6 py-3 text-[14px]">
            End call
          </button>
        )}
      </div>
    );
  }

  return (
    <div>
      <p className="text-[13px] text-muted-foreground">
        Stuck in an awkward moment? Schedule a fake incoming call to rescue you — it rings right inside this sheet.
      </p>
      <label className="mt-4 block text-[12px] font-medium text-muted-foreground">
        Caller name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={24}
          className="mt-1.5 w-full rounded-2xl border border-white/10 bg-black/30 px-4 py-3 text-[14.5px] text-foreground outline-none focus:border-[var(--gold)]"
        />
      </label>
      <div className="mt-4 flex gap-2">
        {[10, 30, 60].map((s) => (
          <button key={s} type="button" className="ember-chip press flex-1" data-active={delay === s} onClick={() => setDelay(s)}>
            {s === 60 ? "1 min" : `${s} sec`}
          </button>
        ))}
      </div>
      {phase === "waiting" ? (
        <button type="button" className="gold-btn press mt-5 w-full rounded-full py-3 text-[14px]" onClick={cancel}>
          Waiting… tap to cancel
        </button>
      ) : (
        <button type="button" className="gold-btn press mt-5 w-full rounded-full py-3 text-[14px]" onClick={schedule}>
          Schedule the call
        </button>
      )}
    </div>
  );
}

// ============================================================== TOOLS 1–10
// ---------------------------------------------------------- 1. Calculator
/** Safe expression evaluator: tokenise, then apply × ÷ before + −. No eval(). */
function evalExpr(expr: string): number | null {
  const tokens: (number | string)[] = [];
  let i = 0;
  let expectNum = true;
  while (i < expr.length) {
    const c = expr[i];
    if (c === " ") { i++; continue; }
    if (/[0-9.]/.test(c)) {
      let num = "";
      while (i < expr.length && /[0-9.]/.test(expr[i])) num += expr[i++];
      const v = parseFloat(num);
      if (Number.isNaN(v)) return null;
      tokens.push(v);
      expectNum = false;
      continue;
    }
    if ("+-×÷%".includes(c)) {
      if (expectNum && (c === "-" || c === "+")) {
        // unary sign: fold into next number by scanning ahead
        let j = i + 1;
        let num = "";
        while (j < expr.length && /[0-9.]/.test(expr[j])) num += expr[j++];
        if (!num) return null;
        const v = parseFloat(num) * (c === "-" ? -1 : 1);
        if (Number.isNaN(v)) return null;
        tokens.push(v);
        i = j;
        expectNum = false;
        continue;
      }
      tokens.push(c);
      i++;
      expectNum = true;
      continue;
    }
    return null;
  }
  if (tokens.length === 0 || typeof tokens[tokens.length - 1] === "string") return null;
  // pass 1: × ÷ %
  const pass1: (number | string)[] = [];
  for (let k = 0; k < tokens.length; k++) {
    const t = tokens[k];
    if (t === "×" || t === "÷" || t === "%") {
      const a = pass1.pop() as number;
      const b = tokens[++k] as number;
      if (typeof a !== "number" || typeof b !== "number") return null;
      pass1.push(t === "×" ? a * b : t === "÷" ? a / b : a % b);
    } else pass1.push(t);
  }
  // pass 2: + −
  let result = pass1[0] as number;
  for (let k = 1; k < pass1.length; k += 2) {
    const op = pass1[k];
    const b = pass1[k + 1] as number;
    if (typeof b !== "number") return null;
    result = op === "+" ? result + b : result - b;
  }
  return Number.isFinite(result) ? result : null;
}

function CalculatorTool() {
  const [expr, setExpr] = useState("");
  const [justEvaled, setJustEvaled] = useState(false);
  const result = expr ? evalExpr(expr.replace(/=.*$/, "")) : null;

  const press = (k: string) => {
    if (k === "C") { setExpr(""); setJustEvaled(false); return; }
    if (k === "⌫") { setExpr((e) => e.slice(0, -1)); setJustEvaled(false); return; }
    if (k === "=") {
      if (result !== null) {
        setExpr(String(Math.round(result * 1e10) / 1e10));
        setJustEvaled(true);
      } else showToast("Invalid expression");
      return;
    }
    setExpr((e) => {
      if (justEvaled && /[0-9.]/.test(k)) return k;
      return e + k;
    });
    setJustEvaled(false);
  };

  const keys = ["C", "⌫", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "-", "1", "2", "3", "+", "0", ".", "=", ""];
  return (
    <div>
      <div className="rounded-3xl border border-white/10 bg-black/40 px-4 py-4 text-right">
        <p className="min-h-[22px] break-all text-[15px] text-muted-foreground">{expr || "0"}</p>
        <p className="min-h-[36px] break-all font-heading text-[30px] font-bold leading-tight">
          {result !== null && !justEvaled ? `= ${Math.round(result * 1e10) / 1e10}` : justEvaled && expr ? expr : ""}
        </p>
      </div>
      <div className="mt-3 grid grid-cols-4 gap-2">
        {keys.map((k, idx) =>
          k === "" ? (
            <span key={idx} />
          ) : (
            <button
              key={idx}
              type="button"
              onClick={() => press(k)}
              className={`press rounded-2xl py-3.5 font-heading text-[17px] font-semibold ${
                k === "="
                  ? "gold-btn"
                  : k === "C" || k === "⌫"
                    ? "border border-[#e5484d]/40 bg-[#e5484d]/10 text-[#ff6b70]"
                    : "+-×÷%".includes(k)
                      ? "border border-white/10 bg-white/10"
                      : "border border-white/[0.07] bg-white/5"
              }`}
            >
              {k}
            </button>
          ),
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------- 2. Unit converter
const LENGTH: Record<string, number> = { m: 1, km: 1000, mi: 1609.344, ft: 0.3048, cm: 0.01, in: 0.0254 };
const WEIGHT: Record<string, number> = { kg: 1, lb: 0.453592, g: 0.001, oz: 0.0283495 };

function UnitTool() {
  const [cat, setCat] = useState<"length" | "weight" | "temp">("length");
  const [val, setVal] = useState("1");
  const [from, setFrom] = useState("km");
  const [to, setTo] = useState("mi");

  const units = cat === "length" ? Object.keys(LENGTH) : cat === "weight" ? Object.keys(WEIGHT) : ["C", "F", "K"];
  const pickCat = (c: typeof cat) => {
    setCat(c);
    if (c === "length") { setFrom("km"); setTo("mi"); }
    if (c === "weight") { setFrom("kg"); setTo("lb"); }
    if (c === "temp") { setFrom("C"); setTo("F"); }
  };

  const num = parseFloat(val);
  let out: string = "—";
  if (!Number.isNaN(num)) {
    if (cat === "temp") {
      let c = num;
      if (from === "F") c = ((num - 32) * 5) / 9;
      if (from === "K") c = num - 273.15;
      let r = c;
      if (to === "F") r = (c * 9) / 5 + 32;
      if (to === "K") r = c + 273.15;
      out = `${Math.round(r * 1000) / 1000}°${to === "K" ? "" : ""}${to}`;
    } else {
      const table = cat === "length" ? LENGTH : WEIGHT;
      const r = (num * table[from]) / table[to];
      out = `${Math.round(r * 1e6) / 1e6} ${to}`;
    }
  }

  const sel = (v: string, set: (s: string) => void) => (
    <select value={v} onChange={(e) => set(e.target.value)} className={inputCls}>
      {units.map((u) => (
        <option key={u} value={u} className="bg-[#14141a]">{u}</option>
      ))}
    </select>
  );

  return (
    <div>
      <div className="mb-4 flex gap-2">
        {(["length", "weight", "temp"] as const).map((c) => (
          <button key={c} type="button" className="ember-chip press capitalize" data-active={cat === c} onClick={() => pickCat(c)}>
            {c === "temp" ? "Temperature" : c}
          </button>
        ))}
      </div>
      <label className={labelCls}>Value</label>
      <input inputMode="decimal" value={val} onChange={(e) => setVal(e.target.value)} className={inputCls} placeholder="Enter value" />
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <div><label className={labelCls}>From</label>{sel(from, setFrom)}</div>
        <div><label className={labelCls}>To</label>{sel(to, setTo)}</div>
      </div>
      <ResultBox>
        <p className="font-heading text-[22px] font-bold">{out}</p>
        <p className="text-[12px] text-muted-foreground">{val || "0"} {from} converted</p>
      </ResultBox>
    </div>
  );
}

// -------------------------------------------------------- 3. Age calculator
function AgeTool() {
  const [dob, setDob] = useState("");
  const calc = useMemo(() => {
    if (!dob) return null;
    const birth = new Date(`${dob}T00:00:00`);
    const now = new Date();
    if (Number.isNaN(birth.getTime()) || birth > now) return null;
    let y = now.getFullYear() - birth.getFullYear();
    let m = now.getMonth() - birth.getMonth();
    let d = now.getDate() - birth.getDate();
    if (d < 0) { m -= 1; d += new Date(now.getFullYear(), now.getMonth(), 0).getDate(); }
    if (m < 0) { y -= 1; m += 12; }
    const totalDays = Math.floor((now.getTime() - birth.getTime()) / 86_400_000);
    return { y, m, d, totalDays };
  }, [dob]);
  return (
    <div>
      <label className={labelCls}>Date of birth</label>
      <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={inputCls} />
      {calc ? (
        <ResultBox>
          <p className="font-heading text-[24px] font-bold">{calc.y} years · {calc.m} months · {calc.d} days</p>
          <p className="mt-1 text-[12.5px] text-muted-foreground">That's {calc.totalDays.toLocaleString()} days of awesome 🎂</p>
        </ResultBox>
      ) : (
        <p className="mt-4 text-center text-[13px] text-muted-foreground">Pick a date to see the exact age.</p>
      )}
    </div>
  );
}

// -------------------------------------------------------- 4. BMI calculator
function BmiTool() {
  const [h, setH] = useState("");
  const [w, setW] = useState("");
  const hn = parseFloat(h);
  const wn = parseFloat(w);
  const bmi = hn > 0 && wn > 0 ? wn / Math.pow(hn / 100, 2) : null;
  const cat = bmi === null ? "" : bmi < 18.5 ? "Underweight" : bmi < 25 ? "Healthy" : bmi < 30 ? "Overweight" : "Obese";
  const color = cat === "Healthy" ? "#4ade80" : cat === "Underweight" ? "#60a5fa" : cat === "Overweight" ? "#facc15" : "#f87171";
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5">
        <div><label className={labelCls}>Height (cm)</label><input inputMode="decimal" value={h} onChange={(e) => setH(e.target.value)} className={inputCls} placeholder="170" /></div>
        <div><label className={labelCls}>Weight (kg)</label><input inputMode="decimal" value={w} onChange={(e) => setW(e.target.value)} className={inputCls} placeholder="65" /></div>
      </div>
      {bmi !== null ? (
        <ResultBox>
          <p className="font-heading text-[30px] font-bold">{bmi.toFixed(1)}</p>
          <p className="text-[14px] font-semibold" style={{ color }}>{cat}</p>
          <div className="mx-auto mt-3 h-2.5 max-w-[260px] overflow-hidden rounded-full bg-gradient-to-r from-[#60a5fa] via-[#4ade80] to-[#f87171]">
            <div className="h-full w-1 bg-white shadow" style={{ marginLeft: `${Math.min(97, Math.max(1, ((bmi - 12) / 28) * 100))}%` }} />
          </div>
          <p className="mt-2 text-[11.5px] text-muted-foreground">Healthy range: 18.5 – 24.9</p>
        </ResultBox>
      ) : (
        <p className="mt-4 text-center text-[13px] text-muted-foreground">Enter height and weight.</p>
      )}
    </div>
  );
}

// -------------------------------------------------------- 5. Tip calculator
function TipTool() {
  const [bill, setBill] = useState("");
  const [tipPct, setTipPct] = useState(10);
  const [people, setPeople] = useState(2);
  const b = parseFloat(bill) || 0;
  const tip = (b * tipPct) / 100;
  const total = b + tip;
  return (
    <div>
      <label className={labelCls}>Bill amount (₹)</label>
      <input inputMode="decimal" value={bill} onChange={(e) => setBill(e.target.value)} className={inputCls} placeholder="1000" />
      <label className={`${labelCls} mt-4`}>Tip · {tipPct}%</label>
      <div className="flex gap-2">
        {[0, 5, 10, 15, 20, 25].map((p) => (
          <button key={p} type="button" className="ember-chip press flex-1" data-active={tipPct === p} onClick={() => setTipPct(p)}>{p}%</button>
        ))}
      </div>
      <label className={`${labelCls} mt-4`}>Split between · {people} people</label>
      <input type="range" min={1} max={12} value={people} onChange={(e) => setPeople(Number(e.target.value))} className="w-full accent-[var(--gold)]" />
      <ResultBox>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Tip</p><p className="font-heading text-[17px] font-bold">₹{tip.toFixed(0)}</p></div>
          <div><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Total</p><p className="font-heading text-[17px] font-bold">₹{total.toFixed(0)}</p></div>
          <div><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Per person</p><p className="font-heading text-[17px] font-bold" style={{ color: "var(--gold-bright)" }}>₹{(total / Math.max(1, people)).toFixed(0)}</p></div>
        </div>
      </ResultBox>
    </div>
  );
}

// --------------------------------------------------- 6. Discount calculator
function DiscountTool() {
  const [price, setPrice] = useState("");
  const [off, setOff] = useState("20");
  const p = parseFloat(price) || 0;
  const o = Math.min(100, Math.max(0, parseFloat(off) || 0));
  const saved = (p * o) / 100;
  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5">
        <div><label className={labelCls}>Price (₹)</label><input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} className={inputCls} placeholder="1999" /></div>
        <div><label className={labelCls}>% Off</label><input inputMode="decimal" value={off} onChange={(e) => setOff(e.target.value)} className={inputCls} placeholder="20" /></div>
      </div>
      <ResultBox>
        <p className="text-[12px] uppercase tracking-wider text-muted-foreground">You pay</p>
        <p className="font-heading text-[30px] font-bold" style={{ color: "var(--gold-bright)" }}>₹{(p - saved).toFixed(0)}</p>
        <p className="text-[13px] text-muted-foreground">You save ₹{saved.toFixed(0)} ({o}% off)</p>
      </ResultBox>
    </div>
  );
}

// ---------------------------------------------------- 7. Random number gen
function RandomTool() {
  const [min, setMin] = useState("1");
  const [max, setMax] = useState("100");
  const [count, setCount] = useState(1);
  const [nums, setNums] = useState<number[]>([]);
  const gen = () => {
    const lo = Math.min(parseInt(min) || 0, parseInt(max) || 0);
    const hi = Math.max(parseInt(min) || 0, parseInt(max) || 0);
    setNums(Array.from({ length: count }, () => lo + Math.floor(Math.random() * (hi - lo + 1))));
  };
  return (
    <div>
      <div className="grid grid-cols-3 gap-2.5">
        <div><label className={labelCls}>Min</label><input inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} className={inputCls} /></div>
        <div><label className={labelCls}>Max</label><input inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} className={inputCls} /></div>
        <div>
          <label className={labelCls}>Count</label>
          <select value={count} onChange={(e) => setCount(Number(e.target.value))} className={inputCls}>
            {[1, 3, 5, 10].map((n) => (<option key={n} value={n} className="bg-[#14141a]">{n}</option>))}
          </select>
        </div>
      </div>
      <button type="button" onClick={gen} className="gold-btn press mt-4 w-full rounded-full py-3 text-[14.5px]">Generate</button>
      {nums.length > 0 && (
        <ResultBox>
          <div className="flex flex-wrap justify-center gap-2">
            {nums.map((n, i) => (
              <span key={i} className="pop-in rounded-full px-3.5 py-1.5 font-heading text-[16px] font-bold" style={{ background: "color-mix(in oklab, var(--gold) 18%, transparent)", color: "var(--gold-bright)" }}>{n}</span>
            ))}
          </div>
        </ResultBox>
      )}
    </div>
  );
}

// ---------------------------------------------------------- 8. Coin flip
function CoinFlipTool() {
  const [face, setFace] = useState<"H" | "T">("H");
  const [flipping, setFlipping] = useState(false);
  const [tally, setTally] = useState({ H: 0, T: 0 });
  const flip = () => {
    if (flipping) return;
    setFlipping(true);
    let ticks = 0;
    const iv = window.setInterval(() => {
      setFace((f) => (f === "H" ? "T" : "H"));
      ticks += 1;
      if (ticks > 11) {
        window.clearInterval(iv);
        const final = Math.random() < 0.5 ? "H" : "T";
        setFace(final);
        setTally((t) => ({ ...t, [final]: t[final] + 1 }));
        setFlipping(false);
      }
    }, 70);
  };
  return (
    <div className="text-center">
      <div
        className={`mx-auto flex h-28 w-28 items-center justify-center rounded-full border-4 font-heading text-[26px] font-bold ${flipping ? "animate-spin" : "pop-in"}`}
        style={{ borderColor: "var(--gold)", background: "color-mix(in oklab, var(--gold) 14%, transparent)", color: "var(--gold-bright)" }}
      >
        {face === "H" ? "👑" : "🪙"}
      </div>
      <p className="mt-3 font-heading text-[18px] font-bold">{flipping ? "Flipping…" : face === "H" ? "Heads!" : "Tails!"}</p>
      <p className="mt-1 text-[13px] text-muted-foreground">Heads {tally.H} · Tails {tally.T} · Total {tally.H + tally.T}</p>
      <button type="button" onClick={flip} disabled={flipping} className="gold-btn press mt-4 w-full rounded-full py-3 text-[14.5px]">Flip Coin</button>
    </div>
  );
}

// ---------------------------------------------------------- 9. Dice roller
function DiceTool() {
  const [count, setCount] = useState(2);
  const [faces, setFaces] = useState<number[]>([3, 5]);
  const [rolling, setRolling] = useState(false);
  const [history, setHistory] = useState<number[]>([]);
  const PIPS = ["⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];
  const roll = () => {
    if (rolling) return;
    setRolling(true);
    let ticks = 0;
    const iv = window.setInterval(() => {
      setFaces(Array.from({ length: count }, () => 1 + Math.floor(Math.random() * 6)));
      ticks += 1;
      if (ticks > 8) {
        window.clearInterval(iv);
        setRolling(false);
        setFaces((f) => {
          const totalRolled = f.reduce((a, b) => a + b, 0);
          window.setTimeout(() => setHistory((h) => [totalRolled, ...h].slice(0, 12)), 0);
          return f;
        });
      }
    }, 70);
  };
  const total = faces.reduce((a, b) => a + b, 0);
  return (
    <div className="text-center">
      <div className="mb-4 flex justify-center gap-2">
        {[1, 2, 3].map((n) => (
          <button key={n} type="button" className="ember-chip press" data-active={count === n} onClick={() => { setCount(n); setFaces(Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 6))); }}>
            {n} {n === 1 ? "die" : "dice"}
          </button>
        ))}
      </div>
      <div className="flex justify-center gap-3">
        {faces.map((f, i) => (
          <span key={i} className={`text-[64px] leading-none ${rolling ? "animate-pulse" : "pop-in"}`} style={{ color: "var(--gold-bright)" }}>{PIPS[f - 1]}</span>
        ))}
      </div>
      <p className="mt-2 font-heading text-[20px] font-bold">Total: {total}</p>
      <button type="button" onClick={roll} disabled={rolling} className="gold-btn press mt-3 w-full rounded-full py-3 text-[14.5px]">Roll</button>
      {history.length > 0 && <p className="mt-3 text-[12.5px] text-muted-foreground">Recent totals: {history.join(" · ")}</p>}
    </div>
  );
}

// ----------------------------------------------------- 10. Password maker
function PasswordTool() {
  const [len, setLen] = useState(14);
  const [nums, setNums] = useState(true);
  const [syms, setSyms] = useState(true);
  const [upper, setUpper] = useState(true);
  const [pw, setPw] = useState("");
  const gen = () => {
    let pool = "abcdefghijklmnopqrstuvwxyz";
    if (upper) pool += "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    if (nums) pool += "0123456789";
    if (syms) pool += "!@#$%^&*()-_=+[]{}?";
    const arr = new Uint32Array(len);
    crypto.getRandomValues(arr);
    setPw(Array.from(arr, (n) => pool[n % pool.length]).join(""));
  };
  useEffect(() => { gen(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const toggle = (label: string, on: boolean, set: (b: boolean) => void) => (
    <button type="button" className="ember-chip press" data-active={on} onClick={() => set(!on)}>{label}</button>
  );
  return (
    <div>
      <div className="flex items-center gap-2 rounded-3xl border border-white/10 bg-black/40 px-4 py-3.5">
        <p className="min-w-0 flex-1 break-all font-mono text-[15px]">{pw}</p>
        <button type="button" aria-label="Copy password" onClick={() => copyText(pw, "Password copied")} className="icon-btn press shrink-0"><Copy className="h-4.5 w-4.5" /></button>
      </div>
      <label className={`${labelCls} mt-4`}>Length · {len}</label>
      <input type="range" min={6} max={32} value={len} onChange={(e) => setLen(Number(e.target.value))} className="w-full accent-[var(--gold)]" />
      <div className="mt-3 flex flex-wrap gap-2">
        {toggle("ABC upper", upper, setUpper)}
        {toggle("123 numbers", nums, setNums)}
        {toggle("#$% symbols", syms, setSyms)}
      </div>
      <button type="button" onClick={gen} className="gold-btn press mt-4 w-full rounded-full py-3 text-[14.5px]">Generate New</button>
      <p className="mt-2.5 text-center text-[11.5px] text-muted-foreground">Generated on-device with crypto randomness. Never shared.</p>
    </div>
  );
}

// ============================================================= TOOLS 11–20
// --------------------------------------------------------- 11. Stopwatch
function StopwatchTool() {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  const startRef = useRef(0);
  const baseRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    startRef.current = Date.now();
    const iv = window.setInterval(() => setElapsed(baseRef.current + (Date.now() - startRef.current)), 47);
    return () => window.clearInterval(iv);
  }, [running]);

  const toggleRun = () => {
    if (running) baseRef.current = elapsed;
    setRunning((r) => !r);
  };
  const reset = () => { setRunning(false); baseRef.current = 0; setElapsed(0); setLaps([]); };

  return (
    <div className="text-center">
      <p className="font-heading text-[44px] font-bold tabular-nums">{fmtMs(elapsed)}</p>
      <div className="mt-3 flex justify-center gap-2.5">
        <MiniBtn primary onClick={toggleRun}>{running ? "Pause" : elapsed > 0 ? "Resume" : "Start"}</MiniBtn>
        <MiniBtn onClick={() => running && setLaps((l) => [elapsed, ...l])}>Lap</MiniBtn>
        <MiniBtn onClick={reset}>Reset</MiniBtn>
      </div>
      {laps.length > 0 && (
        <div className="mt-4 space-y-1.5 text-left">
          {laps.map((l, i) => (
            <div key={i} className="flex justify-between rounded-2xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2 text-[13.5px]">
              <span className="text-muted-foreground">Lap {laps.length - i}</span>
              <span className="font-semibold tabular-nums">{fmtMs(l)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------- 12. Countdown
function CountdownTool() {
  const [mins, setMins] = useState("5");
  const [total, setTotal] = useState(0);
  const [left, setLeft] = useState(0);
  const [running, setRunning] = useState(false);
  const doneRef = useRef(false);

  useEffect(() => {
    if (!running) return;
    const iv = window.setInterval(() => {
      setLeft((l) => {
        if (l <= 1) {
          window.clearInterval(iv);
          setRunning(false);
          if (!doneRef.current) {
            doneRef.current = true;
            beep(880, 500);
            window.setTimeout(() => beep(880, 500), 600);
            showToast("⏰ Time's up!");
          }
          return 0;
        }
        return l - 1;
      });
    }, 1000);
    return () => window.clearInterval(iv);
  }, [running]);

  const start = () => {
    const t = Math.max(1, Math.round(parseFloat(mins) || 0)) * 60;
    setTotal(t); setLeft(t); doneRef.current = false; setRunning(true);
  };

  return (
    <div className="text-center">
      <p className="font-heading text-[44px] font-bold tabular-nums">{fmtClock(left)}</p>
      <div className="mx-auto mt-2 h-2.5 max-w-[280px] overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-all duration-1000" style={{ width: `${total ? (left / total) * 100 : 0}%`, backgroundImage: "var(--gradient-primary)" }} />
      </div>
      <div className="mx-auto mt-4 flex max-w-[280px] items-center gap-2">
        <input inputMode="decimal" value={mins} onChange={(e) => setMins(e.target.value)} className={inputCls} placeholder="Minutes" />
        <MiniBtn primary onClick={start}>Set</MiniBtn>
      </div>
      <div className="mt-3 flex justify-center gap-2.5">
        <MiniBtn onClick={() => left > 0 && setRunning((r) => !r)}>{running ? "Pause" : "Resume"}</MiniBtn>
        <MiniBtn onClick={() => { setRunning(false); setLeft(0); setTotal(0); }}>Reset</MiniBtn>
      </div>
    </div>
  );
}

// ----------------------------------------------------------- 13. Pomodoro
function PomodoroTool() {
  const [mode, setMode] = useState<"work" | "break">("work");
  const [left, setLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessions, setSessions] = useState(0);
  const total = mode === "work" ? 25 * 60 : 5 * 60;

  useEffect(() => {
    if (!running) return;
    const iv = window.setInterval(() => {
      setLeft((l) => {
        if (l <= 1) {
          window.clearInterval(iv);
          setRunning(false);
          beep(660, 600);
          if (mode === "work") {
            setSessions((s) => s + 1);
            showToast("Focus session done! Take a 5-min break ☕");
            awardXp(10, 4, "focus");
          } else showToast("Break over — back to it! 💪");
          return 0;
        }
        return l - 1;
      });
    }, 1000);
    return () => window.clearInterval(iv);
  }, [running, mode]);

  const pick = (m: "work" | "break") => { setMode(m); setRunning(false); setLeft(m === "work" ? 25 * 60 : 5 * 60); };

  return (
    <div className="text-center">
      <div className="mb-3 flex justify-center gap-2">
        <button type="button" className="ember-chip press" data-active={mode === "work"} onClick={() => pick("work")}>Focus 25m</button>
        <button type="button" className="ember-chip press" data-active={mode === "break"} onClick={() => pick("break")}>Break 5m</button>
      </div>
      <p className="font-heading text-[48px] font-bold tabular-nums">{fmtClock(left)}</p>
      <div className="mx-auto mt-1 h-2.5 max-w-[280px] overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-all duration-1000" style={{ width: `${(left / total) * 100}%`, backgroundImage: "var(--gradient-primary)" }} />
      </div>
      <p className="mt-2.5 text-[13px] text-muted-foreground">Sessions completed: <b className="text-white">{sessions}</b></p>
      <div className="mt-3 flex justify-center gap-2.5">
        <button type="button" onClick={() => setRunning((r) => !r)} className="gold-btn press flex items-center gap-2 rounded-full px-5 py-2.5 text-[14px]">
          {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />} {running ? "Pause" : "Start"}
        </button>
        <MiniBtn onClick={() => pick(mode)}><RotateCcw className="mr-1 inline h-4 w-4" />Reset</MiniBtn>
      </div>
    </div>
  );
}

// ---------------------------------------------------------- 14. Breathing
const BREATH_PHASES = [
  { label: "Breathe in…", scale: 1.25 },
  { label: "Hold", scale: 1.25 },
  { label: "Breathe out…", scale: 0.9 },
  { label: "Hold", scale: 0.9 },
];

function BreathingTool() {
  const [phase, setPhase] = useState(0);
  const [running, setRunning] = useState(false);
  const [cycles, setCycles] = useState(0);

  useEffect(() => {
    if (!running) return;
    const iv = window.setInterval(() => {
      setPhase((p) => {
        if (p === 3) setCycles((c) => c + 1);
        return (p + 1) % 4;
      });
    }, 4000);
    return () => window.clearInterval(iv);
  }, [running]);

  const cur = BREATH_PHASES[phase];
  return (
    <div className="text-center">
      <div className="flex h-[190px] items-center justify-center">
        <div
          className="flex h-36 w-36 items-center justify-center rounded-full font-heading text-[15px] font-bold text-white transition-transform ease-in-out"
          style={{
            backgroundImage: "var(--gradient-primary)",
            transform: `scale(${running ? cur.scale : 1})`,
            transitionDuration: "3800ms",
            opacity: 0.92,
          }}
        >
          {running ? cur.label : "Ready?"}
        </div>
      </div>
      <p className="text-[13px] text-muted-foreground">Box breathing · 4s each phase · Cycles: <b className="text-white">{cycles}</b></p>
      <button type="button" onClick={() => setRunning((r) => !r)} className="gold-btn press mt-4 w-full rounded-full py-3 text-[14.5px]">
        {running ? "Stop" : "Start Breathing"}
      </button>
    </div>
  );
}

// --------------------------------------------------------- 15. Word counter
function WordCountTool() {
  const [text, setText] = useState("");
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 0).length;
  const readMin = words / 200;
  return (
    <div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className={inputCls} placeholder="Paste or type your text here…" />
      <ResultBox>
        <div className="grid grid-cols-4 gap-2">
          {[
            ["Chars", text.length],
            ["Words", words],
            ["Sentences", sentences],
            ["Read", readMin < 1 ? `${Math.max(1, Math.round(readMin * 60))}s` : `${readMin.toFixed(1)}m`],
          ].map(([k, v]) => (
            <div key={k as string}><p className="font-heading text-[18px] font-bold">{v}</p><p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{k}</p></div>
          ))}
        </div>
      </ResultBox>
    </div>
  );
}

// ------------------------------------------------------- 16. Case converter
function CaseTool() {
  const [text, setText] = useState("");
  const [out, setOut] = useState("");
  const apply = (kind: string) => {
    let r = text;
    if (kind === "upper") r = text.toUpperCase();
    if (kind === "lower") r = text.toLowerCase();
    if (kind === "title") r = text.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
    if (kind === "sentence") r = text.toLowerCase().replace(/(^\s*\w|[.!?]\s*\w)/g, (c) => c.toUpperCase());
    if (kind === "camel") r = text.toLowerCase().replace(/[^a-zA-Z0-9]+(.)/g, (_, c: string) => c.toUpperCase());
    setOut(r);
  };
  return (
    <div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={3} className={inputCls} placeholder="Type something…" />
      <div className="mt-3 flex flex-wrap gap-2">
        {[["upper", "UPPERCASE"], ["lower", "lowercase"], ["title", "Title Case"], ["sentence", "Sentence case"], ["camel", "camelCase"]].map(([k, l]) => (
          <button key={k} type="button" className="ember-chip press" onClick={() => apply(k)}>{l}</button>
        ))}
      </div>
      {out && (
        <button type="button" onClick={() => copyText(out)} className="press mt-4 block w-full rounded-3xl border border-white/10 bg-black/40 px-4 py-3.5 text-left">
          <span className="break-words text-[14.5px]">{out}</span>
          <span className="mt-1 block text-[11px] text-muted-foreground">Tap to copy</span>
        </button>
      )}
    </div>
  );
}

// --------------------------------------------------------- 17. Fancy text
const FANCY_MAPS: { name: string; map: Record<string, string> }[] = (() => {
  const build = (alpha: string) => {
    const m: Record<string, string> = {};
    const letters = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const chars = [...alpha];
    letters.split("").forEach((ch, i) => { if (chars[i]) m[ch] = chars[i]; });
    return m;
  };
  return [
    { name: "Bold", map: build("𝐚𝐛𝐜𝐝𝐞𝐟𝐠𝐡𝐢𝐣𝐤𝐥𝐦𝐧𝐨𝐩𝐪𝐫𝐬𝐭𝐮𝐯𝐰𝐱𝐲𝐳𝐀𝐁𝐂𝐃𝐄𝐅𝐆𝐇𝐈𝐉𝐊𝐋𝐌𝐍𝐎𝐏𝐐𝐑𝐒𝐓𝐔𝐕𝐖𝐗𝐘𝐙") },
    { name: "Italic", map: build("𝑎𝑏𝑐𝑑𝑒𝑓𝑔ℎ𝑖𝑗𝑘𝑙𝑚𝑛𝑜𝑝𝑞𝑟𝑠𝑡𝑢𝑣𝑤𝑥𝑦𝑧𝐴𝐵𝐶𝐷𝐸𝐹𝐺𝐻𝐼𝐽𝐾𝐿𝑀𝑁𝑂𝑃𝑄𝑅𝑆𝑇𝑈𝑉𝑊𝑋𝑌𝑍") },
    { name: "Script", map: build("𝒶𝒷𝒸𝒹𝑒𝒻𝑔𝒽𝒾𝒿𝓀𝓁𝓂𝓃𝑜𝓅𝓆𝓇𝓈𝓉𝓊𝓋𝓌𝓍𝓎𝓏𝒜𝐵𝒞𝒟𝐸𝐹𝒢𝐻𝐼𝒥𝒦𝐿𝑀𝒩𝒪𝒫𝒬𝑅𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵") },
    { name: "Mono", map: build("𝚊𝚋𝚌𝚍𝚎𝚏𝚐𝚑𝚒𝚓𝚔𝚕𝚖𝚗𝚘𝚙𝚚𝚛𝚜𝚝𝚞𝚟𝚠𝚡𝚢𝚣𝙰𝙱𝙲𝙳𝙴𝙵𝙶𝙷𝙸𝙹𝙺𝙻𝙼𝙽𝙾𝙿𝚀𝚁𝚂𝚃𝚄𝚅𝚆𝚇𝚈𝚉") },
    { name: "Circled", map: build("ⓐⓑⓒⓓⓔⓕⓖⓗⓘⓙⓚⓛⓜⓝⓞⓟⓠⓡⓢⓣⓤⓥⓦⓧⓨⓩⒶⒷⒸⒹⒺⒻⒼⒽⒾⒿⓀⓁⓂⓃⓄⓅⓆⓇⓈⓉⓊⓋⓌⓍⓎⓏ") },
  ];
})();

function FancyTool() {
  const [text, setText] = useState("Nealth");
  const convert = (map: Record<string, string>) => text.split("").map((c) => map[c] ?? c).join("");
  return (
    <div>
      <input value={text} onChange={(e) => setText(e.target.value)} className={inputCls} placeholder="Your text" maxLength={40} />
      <div className="mt-3 space-y-2">
        {FANCY_MAPS.map((s) => {
          const styled = convert(s.map);
          return (
            <button key={s.name} type="button" onClick={() => text && copyText(styled, `${s.name} style copied`)} className="press flex w-full items-center gap-3 rounded-3xl border border-white/[0.07] bg-white/[0.03] px-4 py-3 text-left">
              <span className="w-14 shrink-0 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{s.name}</span>
              <span className="min-w-0 flex-1 truncate text-[16px]">{styled || "…"}</span>
              <Copy className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ----------------------------------------------------------- 18. Emoji board
const EMOJIS = ["😀","😂","🥰","😎","🤩","😭","😡","🥳","🤯","😴","🤔","🙄","😜","🤗","😇","🥺","🔥","✨","💯","❤️","💔","👍","👎","🙏","👏","🙌","💪","👀","🎉","🎂","🍕","🍔","☕","🍺","⚽","🏏","🎮","🎧","🚀","🌈","⭐","🌙","☀️","💎","👑","🐶","🦋"];

function EmojiTool() {
  return (
    <div>
      <div className="grid grid-cols-6 gap-1.5">
        {EMOJIS.map((e) => (
          <button key={e} type="button" onClick={() => copyText(e, `${e} copied`)} className="press rounded-2xl bg-white/[0.04] py-2.5 text-[24px] hover:bg-white/10">
            {e}
          </button>
        ))}
      </div>
      <p className="mt-3 text-center text-[12px] text-muted-foreground">Tap any emoji to copy it.</p>
    </div>
  );
}

// ----------------------------------------------------- 19. Colour palettes
function hslHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)));
    return Math.round(255 * c).toString(16).padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`.toUpperCase();
}

function PaletteTool() {
  const [colors, setColors] = useState<string[]>(() => genPalette());
  function genPalette(): string[] {
    const base = Math.floor(Math.random() * 360);
    const schemes = [
      [0, 30, 60, 90, 120],
      [0, 180, 20, 200, 340],
      [0, 120, 240, 60, 300],
      [0, 40, 80, 160, 200],
    ];
    const offs = schemes[Math.floor(Math.random() * schemes.length)];
    return offs.map((o, i) => hslHex((base + o) % 360, 0.55 + Math.random() * 0.3, [0.32, 0.45, 0.58, 0.7, 0.82][i]));
  }
  return (
    <div>
      <div className="flex overflow-hidden rounded-3xl border border-white/10">
        {colors.map((c) => (
          <button key={c} type="button" onClick={() => copyText(c, `${c} copied`)} className="press h-28 flex-1" style={{ background: c }} aria-label={`Copy ${c}`} />
        ))}
      </div>
      <div className="mt-2.5 flex justify-between gap-1">
        {colors.map((c) => (
          <button key={c} type="button" onClick={() => copyText(c, `${c} copied`)} className="press flex-1 text-center font-mono text-[11px] text-muted-foreground">{c}</button>
        ))}
      </div>
      <button type="button" onClick={() => setColors(genPalette())} className="gold-btn press mt-4 w-full rounded-full py-3 text-[14.5px]">New Palette</button>
    </div>
  );
}

// ------------------------------------------------------ 20. Decision picker
function DecisionTool() {
  const [options, setOptions] = useState<string[]>(["Pizza", "Biryani", "Burger"]);
  const [draft, setDraft] = useState("");
  const [highlight, setHighlight] = useState(-1);
  const [winner, setWinner] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);

  const add = () => {
    const t = draft.trim();
    if (!t) return;
    setOptions((o) => [...o, t].slice(0, 10));
    setDraft("");
    setWinner(null);
  };

  const pick = () => {
    if (options.length < 2 || picking) return;
    setPicking(true);
    setWinner(null);
    let ticks = 0;
    const iv = window.setInterval(() => {
      setHighlight(Math.floor(Math.random() * options.length));
      ticks += 1;
      if (ticks > 16) {
        window.clearInterval(iv);
        const w = Math.floor(Math.random() * options.length);
        setHighlight(w);
        setWinner(options[w]);
        setPicking(false);
        showToast(`Decision made: ${options[w]} 🎉`);
      }
    }, 90);
  };

  return (
    <div>
      <div className="flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} className={inputCls} placeholder="Add an option…" />
        <button type="button" onClick={add} className="gold-btn press shrink-0 rounded-2xl px-4" aria-label="Add option"><Plus className="h-5 w-5" /></button>
      </div>
      <div className="mt-3 space-y-2">
        {options.map((o, i) => (
          <div
            key={`${o}-${i}`}
            className="flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-[14px] transition-all"
            style={{
              borderColor: highlight === i ? "var(--gold)" : "rgba(255,255,255,0.08)",
              background: highlight === i ? "color-mix(in oklab, var(--gold) 18%, transparent)" : "rgba(255,255,255,0.03)",
            }}
          >
            <span className="flex-1">{o}</span>
            {winner === o && highlight === i && <span className="text-[12px] font-bold" style={{ color: "var(--gold-bright)" }}>WINNER ✓</span>}
            <button type="button" aria-label={`Remove ${o}`} onClick={() => setOptions((list) => list.filter((_, j) => j !== i))} className="press text-muted-foreground"><X className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      <button type="button" onClick={pick} disabled={picking || options.length < 2} className="gold-btn press mt-4 w-full rounded-full py-3 text-[14.5px]">
        {picking ? "Picking…" : "Pick For Me"}
      </button>
    </div>
  );
}

// ================================================================ WELLNESS
// --------------------------------------------------------- 21. Mood tracker
interface MoodEntry { mood: number; note: string }
const MOODS = [
  { face: "😖", label: "Awful" },
  { face: "😕", label: "Low" },
  { face: "😐", label: "Okay" },
  { face: "🙂", label: "Good" },
  { face: "😄", label: "Great" },
];

function MoodTool() {
  const [store, setStore] = useLocalState<Record<string, MoodEntry>>("nealth_mood_v1", {});
  const today = todayKey();
  const entry = store[today];
  const [note, setNote] = useState(entry?.note ?? "");
  const days = lastDays(7).reverse();

  const pick = (mood: number) => {
    setStore((s) => ({ ...s, [today]: { mood, note: s[today]?.note ?? note } }));
    showToast("Mood saved for today 💜");
  };
  const saveNote = () => {
    setStore((s) => ({ ...s, [today]: { mood: s[today]?.mood ?? 2, note } }));
    showToast("Note saved");
  };

  return (
    <div>
      <p className="text-center text-[13.5px] text-muted-foreground">How are you feeling today?</p>
      <div className="mt-3 flex justify-between">
        {MOODS.map((m, i) => (
          <button
            key={m.label}
            type="button"
            onClick={() => pick(i)}
            className="press flex flex-col items-center gap-1 rounded-3xl border px-2.5 py-2.5"
            style={{
              borderColor: entry?.mood === i ? "var(--gold)" : "rgba(255,255,255,0.08)",
              background: entry?.mood === i ? "color-mix(in oklab, var(--gold) 16%, transparent)" : "rgba(255,255,255,0.03)",
            }}
          >
            <span className="text-[26px]">{m.face}</span>
            <span className="text-[10.5px] font-semibold">{m.label}</span>
          </button>
        ))}
      </div>
      <div className="mt-3.5 flex gap-2">
        <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="A line about today (optional)" />
        <MiniBtn primary onClick={saveNote}>Save</MiniBtn>
      </div>
      <p className={`${labelCls} mt-5`}>Last 7 days</p>
      <div className="flex justify-between rounded-3xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
        {days.map((d) => {
          const e = store[d.key];
          return (
            <div key={d.key} className="flex flex-col items-center gap-1.5">
              <span className="text-[20px]">{e ? MOODS[e.mood].face : "·"}</span>
              <span className={`h-1.5 w-1.5 rounded-full ${d.key === today ? "" : "bg-white/25"}`} style={d.key === today ? { background: "var(--gold-bright)" } : undefined} />
              <span className="text-[10px] text-muted-foreground">{d.label}</span>
            </div>
          );
        })}
      </div>
      {entry?.note && <p className="mt-3 text-center text-[13px] text-muted-foreground">“{entry.note}”</p>}
    </div>
  );
}

// -------------------------------------------------------- 22. Water tracker
function WaterTool() {
  const [store, setStore] = useLocalState<Record<string, number>>("nealth_water_v1", {});
  const today = todayKey();
  const glasses = store[today] ?? 0;
  const GOAL = 8;
  const days = lastDays(7).reverse();
  const set = (n: number) => setStore((s) => ({ ...s, [today]: Math.max(0, Math.min(20, n)) }));
  return (
    <div className="text-center">
      <p className="text-[52px] leading-none">💧</p>
      <p className="mt-2 font-heading text-[30px] font-bold">{glasses} <span className="text-[16px] text-muted-foreground">/ {GOAL} glasses</span></p>
      <div className="mx-auto mt-2.5 h-3 max-w-[280px] overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-blue-500 transition-all duration-500" style={{ width: `${Math.min(100, (glasses / GOAL) * 100)}%` }} />
      </div>
      <p className="mt-2 text-[13px] text-muted-foreground">{glasses >= GOAL ? "Goal smashed! Hydration hero 🏆" : `${GOAL - glasses} more to hit today's goal`}</p>
      <div className="mt-4 flex justify-center gap-2.5">
        <MiniBtn onClick={() => set(glasses - 1)}>− Glass</MiniBtn>
        <MiniBtn primary onClick={() => { set(glasses + 1); if (glasses + 1 === GOAL) showToast("Water goal reached! 💧🏆"); }}>+ Glass</MiniBtn>
      </div>
      <p className={`${labelCls} mt-6 text-left`}>This week</p>
      <div className="flex justify-between rounded-3xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
        {days.map((d) => {
          const n = store[d.key] ?? 0;
          return (
            <div key={d.key} className="flex flex-col items-center gap-1.5">
              <div className="flex h-14 w-4 items-end overflow-hidden rounded-full bg-white/10">
                <div className="w-full bg-gradient-to-t from-sky-400 to-blue-500" style={{ height: `${Math.min(100, (n / GOAL) * 100)}%` }} />
              </div>
              <span className="text-[10px] text-muted-foreground">{d.label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------- 23. Gratitude journal
interface GratitudeEntry { id: string; text: string; createdAt: number }

function GratitudeTool() {
  const [entries, setEntries] = useLocalState<GratitudeEntry[]>("nealth_gratitude_v1", []);
  const [draft, setDraft] = useState("");
  const add = () => {
    const t = draft.trim();
    if (!t) return;
    setEntries((e) => [{ id: uid(), text: t, createdAt: Date.now() }, ...e]);
    setDraft("");
    showToast("Added to your journal 🌸");
  };
  return (
    <div>
      <div className="flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} className={inputCls} placeholder="Today I'm grateful for…" />
        <button type="button" onClick={add} className="gold-btn press shrink-0 rounded-2xl px-4" aria-label="Add gratitude"><Plus className="h-5 w-5" /></button>
      </div>
      <div className="mt-4 space-y-2">
        {entries.length === 0 && <p className="py-4 text-center text-[13px] text-muted-foreground">Nothing yet — one small good thing counts.</p>}
        {entries.map((e) => (
          <div key={e.id} className="flex items-start gap-2.5 rounded-3xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
            <span className="text-[16px]">🌸</span>
            <div className="min-w-0 flex-1">
              <p className="text-[14px] leading-snug">{e.text}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">{new Date(e.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {new Date(e.createdAt).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</p>
            </div>
            <button type="button" aria-label="Delete entry" onClick={() => setEntries((list) => list.filter((x) => x.id !== e.id))} className="press shrink-0 text-muted-foreground"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

// -------------------------------------------------------- 24. Habit tracker
interface Habit { id: string; name: string; days: Record<string, boolean> }

function habitStreak(h: Habit): number {
  let streak = 0;
  let offset = h.days[todayKey()] ? 0 : 1; // allow "not yet today"
  for (let i = offset; i < 60; i++) {
    const key = todayKey(new Date(Date.now() - i * 86_400_000));
    if (h.days[key]) streak += 1;
    else break;
  }
  return streak;
}

function HabitsTool() {
  const [habits, setHabits] = useLocalState<Habit[]>("nealth_habits_v1", [
    { id: "h-water", name: "Drink water", days: {} },
    { id: "h-read", name: "Read 10 minutes", days: {} },
  ]);
  const [draft, setDraft] = useState("");
  const days = lastDays(7).reverse();

  const add = () => {
    const t = draft.trim();
    if (!t) return;
    setHabits((h) => [...h, { id: uid(), name: t, days: {} }]);
    setDraft("");
  };
  const toggle = (habitId: string, key: string) =>
    setHabits((list) => list.map((h) => (h.id === habitId ? { ...h, days: { ...h.days, [key]: !h.days[key] } } : h)));

  return (
    <div>
      <div className="flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} className={inputCls} placeholder="New habit, e.g. Morning walk" />
        <button type="button" onClick={add} className="gold-btn press shrink-0 rounded-2xl px-4" aria-label="Add habit"><Plus className="h-5 w-5" /></button>
      </div>
      <div className="mt-4 space-y-2.5">
        {habits.map((h) => (
          <div key={h.id} className="rounded-3xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
            <div className="flex items-center gap-2">
              <p className="flex-1 truncate text-[14px] font-semibold">{h.name}</p>
              <span className="flex items-center gap-1 text-[12px] font-bold text-orange-400"><Flame className="h-3.5 w-3.5" />{habitStreak(h)}</span>
              <button type="button" aria-label={`Delete ${h.name}`} onClick={() => setHabits((list) => list.filter((x) => x.id !== h.id))} className="press text-muted-foreground"><Trash2 className="h-4 w-4" /></button>
            </div>
            <div className="mt-2.5 flex justify-between">
              {days.map((d) => {
                const on = !!h.days[d.key];
                return (
                  <button key={d.key} type="button" onClick={() => toggle(h.id, d.key)} className="press flex flex-col items-center gap-1">
                    <span
                      className="flex h-8 w-8 items-center justify-center rounded-full border"
                      style={{
                        borderColor: on ? "transparent" : "rgba(255,255,255,0.15)",
                        background: on ? "var(--gradient-primary)" : "transparent",
                        color: "#fff",
                      }}
                    >
                      {on && <Check className="h-4 w-4" />}
                    </span>
                    <span className="text-[10px] text-muted-foreground">{d.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {habits.length === 0 && <p className="py-3 text-center text-[13px] text-muted-foreground">Add your first habit above.</p>}
      </div>
    </div>
  );
}

// ============================================================= PRODUCTIVITY
// ---------------------------------------------------------------- 25. Notes
interface Note { id: string; title: string; body: string; updatedAt: number }

function NotesTool() {
  const [notes, setNotes] = useLocalState<Note[]>("nealth_notes_v1", []);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Note | null>(null);

  const filtered = notes.filter((n) => `${n.title} ${n.body}`.toLowerCase().includes(query.toLowerCase()));
  const save = () => {
    if (!editing || (!editing.title.trim() && !editing.body.trim())) { setEditing(null); return; }
    setNotes((list) => {
      const exists = list.some((n) => n.id === editing.id);
      const item = { ...editing, updatedAt: Date.now() };
      return exists ? list.map((n) => (n.id === item.id ? item : n)) : [item, ...list];
    });
    setEditing(null);
    showToast("Note saved");
  };

  if (editing) {
    return (
      <div>
        <input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className={inputCls} placeholder="Title" />
        <textarea value={editing.body} onChange={(e) => setEditing({ ...editing, body: e.target.value })} rows={7} className={`${inputCls} mt-2.5`} placeholder="Write it down…" />
        <div className="mt-3 flex gap-2.5">
          <button type="button" onClick={save} className="gold-btn press flex-1 rounded-full py-3 text-[14px]">Save Note</button>
          <MiniBtn onClick={() => setEditing(null)}>Cancel</MiniBtn>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex gap-2">
        <input value={query} onChange={(e) => setQuery(e.target.value)} className={inputCls} placeholder="Search notes…" />
        <button type="button" onClick={() => setEditing({ id: uid(), title: "", body: "", updatedAt: Date.now() })} className="gold-btn press shrink-0 rounded-2xl px-4" aria-label="New note"><Plus className="h-5 w-5" /></button>
      </div>
      <div className="mt-3.5 space-y-2">
        {filtered.length === 0 && <p className="py-4 text-center text-[13px] text-muted-foreground">{notes.length ? "No notes match your search." : "No notes yet — tap + to write one."}</p>}
        {filtered.map((n) => (
          <div key={n.id} className="flex items-start gap-2 rounded-3xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
            <button type="button" onClick={() => setEditing(n)} className="press min-w-0 flex-1 text-left">
              <p className="truncate text-[14.5px] font-semibold">{n.title || "Untitled"}</p>
              <p className="mt-0.5 line-clamp-2 text-[12.5px] text-muted-foreground">{n.body}</p>
              <p className="mt-1 text-[10.5px] text-muted-foreground">{new Date(n.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</p>
            </button>
            <button type="button" aria-label="Delete note" onClick={() => { setNotes((list) => list.filter((x) => x.id !== n.id)); showToast("Note deleted"); }} className="press shrink-0 text-muted-foreground"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ----------------------------------------------------------------- 26. To-do
interface Todo { id: string; text: string; done: boolean; priority: "Low" | "Med" | "High" }
const PRIO_COLOR: Record<Todo["priority"], string> = { Low: "#9ca3af", Med: "#facc15", High: "#f87171" };

function TodoTool() {
  const [todos, setTodos] = useLocalState<Todo[]>("nealth_todos_v1", []);
  const [draft, setDraft] = useState("");
  const [prio, setPrio] = useState<Todo["priority"]>("Med");
  const [filter, setFilter] = useState<"All" | "Active" | "Done">("All");

  const add = () => {
    const t = draft.trim();
    if (!t) return;
    setTodos((list) => [{ id: uid(), text: t, done: false, priority: prio }, ...list]);
    setDraft("");
  };
  const shown = todos.filter((t) => (filter === "All" ? true : filter === "Active" ? !t.done : t.done));

  return (
    <div>
      <div className="flex gap-2">
        <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} className={inputCls} placeholder="Add a task…" />
        <select value={prio} onChange={(e) => setPrio(e.target.value as Todo["priority"])} className="w-[92px] shrink-0 rounded-2xl border border-white/10 bg-white/5 px-2.5 text-[13px] outline-none">
          {(["Low", "Med", "High"] as const).map((p) => (<option key={p} value={p} className="bg-[#14141a]">{p}</option>))}
        </select>
        <button type="button" onClick={add} className="gold-btn press shrink-0 rounded-2xl px-3.5" aria-label="Add task"><Plus className="h-5 w-5" /></button>
      </div>
      <div className="mt-3.5 flex items-center gap-2">
        {(["All", "Active", "Done"] as const).map((f) => (
          <button key={f} type="button" className="ember-chip press" data-active={filter === f} onClick={() => setFilter(f)}>{f}</button>
        ))}
        <span className="flex-1" />
        <button type="button" onClick={() => { setTodos((list) => list.filter((t) => !t.done)); showToast("Completed tasks cleared"); }} className="press text-[12px] font-semibold text-muted-foreground">Clear done</button>
      </div>
      <div className="mt-3 space-y-2">
        {shown.length === 0 && <p className="py-4 text-center text-[13px] text-muted-foreground">Nothing here. Enjoy the calm ✨</p>}
        {shown.map((t) => (
          <div key={t.id} className="flex items-center gap-2.5 rounded-3xl border border-white/[0.07] bg-white/[0.03] px-3.5 py-2.5">
            <button
              type="button"
              aria-label={t.done ? "Mark active" : "Mark done"}
              onClick={() => setTodos((list) => list.map((x) => (x.id === t.id ? { ...x, done: !x.done } : x)))}
              className="press flex h-6 w-6 shrink-0 items-center justify-center rounded-full border"
              style={{ borderColor: t.done ? "transparent" : "rgba(255,255,255,0.25)", background: t.done ? "var(--gradient-primary)" : "transparent" }}
            >
              {t.done && <Check className="h-3.5 w-3.5 text-white" />}
            </button>
            <span className={`min-w-0 flex-1 text-[14px] ${t.done ? "text-muted-foreground line-through" : ""}`}>{t.text}</span>
            <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide" style={{ background: `${PRIO_COLOR[t.priority]}22`, color: PRIO_COLOR[t.priority] }}>{t.priority}</span>
            <button type="button" aria-label="Delete task" onClick={() => setTodos((list) => list.filter((x) => x.id !== t.id))} className="press shrink-0 text-muted-foreground"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------ 27. Days until
interface CountdownItem { id: string; name: string; date: string }

function DaysUntilTool() {
  const [items, setItems] = useLocalState<CountdownItem[]>("nealth_countdowns_v1", []);
  const [name, setName] = useState("");
  const [date, setDate] = useState("");
  const [, setTick] = useState(0);
  useEffect(() => {
    const iv = window.setInterval(() => setTick((t) => t + 1), 30_000);
    return () => window.clearInterval(iv);
  }, []);

  const add = () => {
    if (!name.trim() || !date) { showToast("Add a name and a date"); return; }
    setItems((list) => [...list, { id: uid(), name: name.trim(), date }].sort((a, b) => a.date.localeCompare(b.date)));
    setName(""); setDate("");
  };

  return (
    <div>
      <div className="flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Event name, e.g. Birthday" />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-[150px] shrink-0 rounded-2xl border border-white/10 bg-white/5 px-3 py-2.5 text-[13px] outline-none" />
        <button type="button" onClick={add} className="gold-btn press shrink-0 rounded-2xl px-3.5" aria-label="Add countdown"><Plus className="h-5 w-5" /></button>
      </div>
      <div className="mt-4 space-y-2">
        {items.length === 0 && <p className="py-4 text-center text-[13px] text-muted-foreground">No countdowns yet — add something to look forward to 🎉</p>}
        {items.map((it) => {
          const target = new Date(`${it.date}T00:00:00`).getTime();
          const diff = target - Date.now();
          const days = Math.floor(diff / 86_400_000);
          const hours = Math.floor((diff % 86_400_000) / 3_600_000);
          return (
            <div key={it.id} className="flex items-center gap-3 rounded-3xl border border-white/[0.07] bg-white/[0.03] px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14.5px] font-semibold">{it.name}</p>
                <p className="text-[11.5px] text-muted-foreground">{new Date(`${it.date}T00:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</p>
              </div>
              <p className="shrink-0 text-right font-heading text-[15px] font-bold" style={{ color: "var(--gold-bright)" }}>
                {diff < 0 ? "Passed 🎉" : days > 0 ? `${days}d ${hours}h` : `${hours}h left`}
              </p>
              <button type="button" aria-label="Delete countdown" onClick={() => setItems((list) => list.filter((x) => x.id !== it.id))} className="press shrink-0 text-muted-foreground"><Trash2 className="h-4 w-4" /></button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// --------------------------------------------------------------- 28. Expenses
interface Expense { id: string; amount: number; category: string; note: string; createdAt: number }
const EXP_CATS = ["Food", "Travel", "Shopping", "Bills", "Fun", "Other"];
const CAT_COLORS: Record<string, string> = { Food: "#fb923c", Travel: "#38bdf8", Shopping: "#e879f9", Bills: "#facc15", Fun: "#4ade80", Other: "#a78bfa" };

function ExpensesTool() {
  const [expenses, setExpenses] = useLocalState<Expense[]>("nealth_expenses_v1", []);
  const [amount, setAmount] = useState("");
  const [cat, setCat] = useState("Food");
  const [note, setNote] = useState("");

  const now = new Date();
  const todayTotal = expenses.filter((e) => todayKey(new Date(e.createdAt)) === todayKey()).reduce((a, e) => a + e.amount, 0);
  const monthTotal = expenses.filter((e) => { const d = new Date(e.createdAt); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear(); }).reduce((a, e) => a + e.amount, 0);
  const byCat = EXP_CATS.map((c) => ({ c, total: expenses.filter((e) => e.category === c).reduce((a, e) => a + e.amount, 0) })).filter((x) => x.total > 0);
  const maxCat = Math.max(1, ...byCat.map((x) => x.total));

  const add = () => {
    const amt = parseFloat(amount);
    if (!amt || amt <= 0) { showToast("Enter an amount"); return; }
    setExpenses((list) => [{ id: uid(), amount: amt, category: cat, note: note.trim(), createdAt: Date.now() }, ...list]);
    setAmount(""); setNote("");
    showToast("Expense added");
  };

  return (
    <div>
      <div className="grid grid-cols-2 gap-2.5">
        <ResultBox><p className="text-[11px] uppercase tracking-wider text-muted-foreground">Today</p><p className="font-heading text-[20px] font-bold">₹{todayTotal.toLocaleString()}</p></ResultBox>
        <ResultBox><p className="text-[11px] uppercase tracking-wider text-muted-foreground">This month</p><p className="font-heading text-[20px] font-bold">₹{monthTotal.toLocaleString()}</p></ResultBox>
      </div>
      <div className="mt-3.5 flex gap-2">
        <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="w-[110px] shrink-0 rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-[14px] outline-none focus:border-[var(--gold)]" placeholder="₹ Amount" />
        <select value={cat} onChange={(e) => setCat(e.target.value)} className="shrink-0 rounded-2xl border border-white/10 bg-white/5 px-2.5 text-[13px] outline-none">
          {EXP_CATS.map((c) => (<option key={c} value={c} className="bg-[#14141a]">{c}</option>))}
        </select>
        <input value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} className={inputCls} placeholder="Note (optional)" />
        <button type="button" onClick={add} className="gold-btn press shrink-0 rounded-2xl px-3.5" aria-label="Add expense"><Plus className="h-5 w-5" /></button>
      </div>
      {byCat.length > 0 && (
        <div className="mt-4 space-y-2">
          {byCat.map(({ c, total }) => (
            <div key={c} className="flex items-center gap-2.5">
              <span className="w-16 shrink-0 text-[12px] font-semibold">{c}</span>
              <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full transition-all" style={{ width: `${(total / maxCat) * 100}%`, background: CAT_COLORS[c] }} />
              </div>
              <span className="w-16 shrink-0 text-right text-[12px] text-muted-foreground">₹{total.toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 space-y-2">
        {expenses.slice(0, 10).map((e) => (
          <div key={e.id} className="flex items-center gap-2.5 rounded-3xl border border-white/[0.07] bg-white/[0.03] px-4 py-2.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: CAT_COLORS[e.category] }} />
            <span className="min-w-0 flex-1 truncate text-[13.5px]">{e.note || e.category}<span className="text-muted-foreground"> · {new Date(e.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span></span>
            <span className="shrink-0 font-heading text-[14px] font-bold">₹{e.amount.toLocaleString()}</span>
            <button type="button" aria-label="Delete expense" onClick={() => setExpenses((list) => list.filter((x) => x.id !== e.id))} className="press shrink-0 text-muted-foreground"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        {expenses.length === 0 && <p className="py-3 text-center text-[13px] text-muted-foreground">No expenses logged yet.</p>}
      </div>
    </div>
  );
}

// ==================================================================== GAMES
// ----------------------------------------------------------- 29. Tic-tac-toe
const TTT_LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function tttWinner(b: (string | null)[]): string | null {
  for (const [a, c, d] of TTT_LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
  return b.every(Boolean) ? "draw" : null;
}
function botMove(b: (string | null)[]): number {
  const empty = b.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  if (!empty.length) return -1;
  // win if possible
  for (const i of empty) { const t = [...b]; t[i] = "O"; if (tttWinner(t) === "O") return i; }
  // block player
  for (const i of empty) { const t = [...b]; t[i] = "X"; if (tttWinner(t) === "X") return i; }
  if (b[4] === null) return 4;
  return empty[Math.floor(Math.random() * empty.length)];
}

function TicTacToeTool() {
  const [board, setBoard] = useState<(string | null)[]>(Array(9).fill(null));
  const [score, setScore] = useState({ you: 0, bot: 0, draws: 0 });
  const winner = tttWinner(board);
  const awardedRef = useRef<string>("");

  const finish = (w: string, id: string) => {
    if (awardedRef.current === id) return;
    awardedRef.current = id;
    setScore((s) => (w === "X" ? { ...s, you: s.you + 1 } : w === "O" ? { ...s, bot: s.bot + 1 } : { ...s, draws: s.draws + 1 }));
    awardXp(w === "X" ? 15 : 10, 5, "game");
    showToast(w === "X" ? "You win! 🏆 +XP" : w === "O" ? "Bot wins this round 🤖" : "It's a draw!");
  };

  const tap = (i: number) => {
    if (board[i] || winner) return;
    const next = [...board];
    next[i] = "X";
    let w = tttWinner(next);
    if (!w) {
      const bi = botMove(next);
      if (bi >= 0) next[bi] = "O";
      w = tttWinner(next);
    }
    setBoard(next);
    if (w) finish(w, `${next.join("")}-${Date.now()}`);
  };

  const reset = () => { setBoard(Array(9).fill(null)); awardedRef.current = ""; };

  return (
    <div className="text-center">
      <div className="mx-auto grid max-w-[270px] grid-cols-3 gap-2">
        {board.map((v, i) => (
          <button
            key={i}
            type="button"
            onClick={() => tap(i)}
            className="press flex h-[84px] items-center justify-center rounded-3xl border border-white/10 bg-white/[0.04] font-heading text-[34px] font-bold"
            style={{ color: v === "X" ? "var(--gold-bright)" : v === "O" ? "#c4b5fd" : undefined }}
          >
            {v}
          </button>
        ))}
      </div>
      <p className="mt-3.5 text-[14px] font-semibold">
        {winner === "X" ? "🏆 You won!" : winner === "O" ? "🤖 Bot won" : winner === "draw" ? "🤝 Draw" : "Your move — you are X"}
      </p>
      <p className="mt-1 text-[12.5px] text-muted-foreground">You {score.you} · Bot {score.bot} · Draws {score.draws}</p>
      <button type="button" onClick={reset} className="gold-btn press mt-3.5 w-full rounded-full py-3 text-[14.5px]">New Round</button>
    </div>
  );
}

// ----------------------------------------------------------- 30. Memory match
const MEM_EMOJIS = ["🍕", "🚀", "🎧", "🌈", "🐙", "⚽"];
function shuffledDeck(): { id: number; emoji: string }[] {
  const cards = [...MEM_EMOJIS, ...MEM_EMOJIS].map((emoji, i) => ({ id: i, emoji }));
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

function MemoryTool() {
  const [deck, setDeck] = useState(shuffledDeck);
  const [open, setOpen] = useState<number[]>([]);
  const [matched, setMatched] = useState<Set<number>>(new Set());
  const [moves, setMoves] = useState(0);
  const lockRef = useRef(false);
  const won = matched.size === 12;
  const wonRef = useRef(false);

  useEffect(() => {
    if (won && !wonRef.current) {
      wonRef.current = true;
      awardXp(20, 10, "game");
      showToast(`Memory cleared in ${moves} moves! 🧠 +XP`);
    }
  }, [won, moves]);

  const flip = (idx: number) => {
    if (lockRef.current || open.includes(idx) || matched.has(idx)) return;
    const next = [...open, idx];
    setOpen(next);
    if (next.length === 2) {
      setMoves((m) => m + 1);
      const [a, b] = next;
      if (deck[a].emoji === deck[b].emoji) {
        setMatched((s) => new Set([...s, a, b]));
        setOpen([]);
      } else {
        lockRef.current = true;
        window.setTimeout(() => { setOpen([]); lockRef.current = false; }, 750);
      }
    }
  };

  const restart = () => { setDeck(shuffledDeck()); setOpen([]); setMatched(new Set()); setMoves(0); wonRef.current = false; };

  return (
    <div className="text-center">
      <div className="mx-auto grid max-w-[300px] grid-cols-4 gap-2">
        {deck.map((card, i) => {
          const shown = open.includes(i) || matched.has(i);
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => flip(i)}
              className="press flex h-[68px] items-center justify-center rounded-2xl border text-[28px]"
              style={{
                borderColor: matched.has(i) ? "var(--gold)" : "rgba(255,255,255,0.1)",
                background: shown ? "color-mix(in oklab, var(--gold) 12%, transparent)" : "rgba(255,255,255,0.05)",
              }}
            >
              {shown ? card.emoji : "❓"}
            </button>
          );
        })}
      </div>
      <p className="mt-3.5 text-[13.5px] text-muted-foreground">Moves: <b className="text-white">{moves}</b> · Pairs: <b className="text-white">{matched.size / 2}/6</b></p>
      {won && <p className="pop-in mt-1.5 font-heading text-[16px] font-bold" style={{ color: "var(--gold-bright)" }}>🎉 You matched them all!</p>}
      <button type="button" onClick={restart} className="gold-btn press mt-3 w-full rounded-full py-3 text-[14.5px]">Shuffle & Restart</button>
    </div>
  );
}

// ---------------------------------------------------------- 31. Reaction test
function ReactionTool() {
  const [phase, setPhase] = useState<"idle" | "wait" | "go" | "early" | "done">("idle");
  const [ms, setMs] = useState(0);
  const [best, setBest] = useState<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const goAtRef = useRef(0);

  const start = () => {
    setPhase("wait");
    timerRef.current = window.setTimeout(() => {
      goAtRef.current = Date.now();
      setPhase("go");
    }, 1200 + Math.random() * 2800);
  };

  const tap = () => {
    if (phase === "wait") {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      setPhase("early");
    } else if (phase === "go") {
      const t = Date.now() - goAtRef.current;
      setMs(t);
      setBest((b) => (b === null || t < b ? t : b));
      setPhase("done");
      awardXp(10, 5, "game");
    } else if (phase === "idle" || phase === "done" || phase === "early") {
      start();
    }
  };

  const bg = phase === "go" ? "#22c55e" : phase === "wait" ? "#e5484d" : phase === "early" ? "#7c3aed" : "rgba(255,255,255,0.05)";
  return (
    <div>
      <button type="button" onClick={tap} className="press flex h-[220px] w-full flex-col items-center justify-center rounded-[1.75rem] border border-white/10 px-6 text-center transition-colors" style={{ background: bg }}>
        {phase === "idle" && <><Zap className="mb-2 h-8 w-8" /><span className="font-heading text-[18px] font-bold">Tap to start</span><span className="text-[13px] text-white/75">Wait for green, then tap as fast as you can</span></>}
        {phase === "wait" && <span className="font-heading text-[20px] font-bold">Wait for green…</span>}
        {phase === "go" && <span className="font-heading text-[26px] font-bold">TAP!</span>}
        {phase === "early" && <><span className="font-heading text-[18px] font-bold">Too soon! 😅</span><span className="text-[13px] text-white/80">Tap to try again</span></>}
        {phase === "done" && <><span className="font-heading text-[34px] font-bold">{ms} ms</span><span className="text-[13px] text-white/85">{ms < 200 ? "Lightning fast! ⚡" : ms < 300 ? "Great reflexes!" : "Keep practising!"} Tap to go again</span></>}
      </button>
      {best !== null && <p className="mt-3 text-center text-[13px] text-muted-foreground">Best: <b className="text-white">{best} ms</b></p>}
    </div>
  );
}

// -------------------------------------------------------- 32. Number guessing
function GuessTool() {
  const [secret, setSecret] = useState(() => 1 + Math.floor(Math.random() * 100));
  const [guess, setGuess] = useState("");
  const [attempts, setAttempts] = useState(0);
  const [hint, setHint] = useState("I'm thinking of a number between 1 and 100…");
  const [wonGame, setWonGame] = useState(false);

  const tryGuess = () => {
    const n = parseInt(guess);
    if (Number.isNaN(n) || n < 1 || n > 100) { showToast("Enter a number 1–100"); return; }
    const a = attempts + 1;
    setAttempts(a);
    setGuess("");
    if (n === secret) {
      setWonGame(true);
      setHint(`🎉 Correct! The number was ${secret}. You got it in ${a} tries!`);
      awardXp(15, 8, "game");
    } else if (n < secret) setHint(`${n} is too low 📉 — go higher!`);
    else setHint(`${n} is too high 📈 — go lower!`);
  };
  const reset = () => { setSecret(1 + Math.floor(Math.random() * 100)); setAttempts(0); setWonGame(false); setHint("New number picked — 1 to 100…"); };

  return (
    <div className="text-center">
      <p className="rounded-3xl border border-white/10 bg-white/[0.04] px-4 py-4 text-[15px] font-medium">{hint}</p>
      <p className="mt-2.5 text-[12.5px] text-muted-foreground">Attempts: {attempts}</p>
      {!wonGame ? (
        <div className="mt-3.5 flex gap-2">
          <input inputMode="numeric" value={guess} onChange={(e) => setGuess(e.target.value)} onKeyDown={(e) => e.key === "Enter" && tryGuess()} className={inputCls} placeholder="Your guess" />
          <button type="button" onClick={tryGuess} className="gold-btn press shrink-0 rounded-2xl px-5 text-[14px]">Guess</button>
        </div>
      ) : (
        <button type="button" onClick={reset} className="gold-btn press mt-3.5 w-full rounded-full py-3 text-[14.5px]">Play Again</button>
      )}
    </div>
  );
}

// ------------------------------------------------- 33. Rock-paper-scissors
const RPS_CHOICES = [
  { id: "rock", emoji: "✊", label: "Rock" },
  { id: "paper", emoji: "✋", label: "Paper" },
  { id: "scissors", emoji: "✌️", label: "Scissors" },
];
function rpsResult(a: string, b: string): "win" | "lose" | "draw" {
  if (a === b) return "draw";
  if ((a === "rock" && b === "scissors") || (a === "scissors" && b === "paper") || (a === "paper" && b === "rock")) return "win";
  return "lose";
}

function RpsTool() {
  const [score, setScore] = useState({ you: 0, bot: 0 });
  const [last, setLast] = useState<{ you: string; bot: string; res: string } | null>(null);
  const [history, setHistory] = useState<string[]>([]);

  const play = (mine: string) => {
    const bot = RPS_CHOICES[Math.floor(Math.random() * 3)].id;
    const res = rpsResult(mine, bot);
    if (res === "win") setScore((s) => ({ ...s, you: s.you + 1 }));
    if (res === "lose") setScore((s) => ({ ...s, bot: s.bot + 1 }));
    setLast({ you: mine, bot, res });
    setHistory((h) => [res === "win" ? "🟢" : res === "lose" ? "🔴" : "⚪", ...h].slice(0, 14));
    if (res === "win") awardXp(10, 5, "game");
  };
  const emojiOf = (id: string) => RPS_CHOICES.find((c) => c.id === id)?.emoji ?? "";

  return (
    <div className="text-center">
      <div className="flex justify-center gap-2.5">
        {RPS_CHOICES.map((c) => (
          <button key={c.id} type="button" onClick={() => play(c.id)} className="press flex flex-col items-center gap-1 rounded-3xl border border-white/10 bg-white/[0.04] px-5 py-3.5">
            <span className="text-[30px]">{c.emoji}</span>
            <span className="text-[11.5px] font-semibold">{c.label}</span>
          </button>
        ))}
      </div>
      {last && (
        <p className="pop-in mt-4 text-[15px] font-semibold">
          You {emojiOf(last.you)} vs Bot {emojiOf(last.bot)} — {last.res === "win" ? "You win! 🎉" : last.res === "lose" ? "Bot wins 😤" : "Draw 🤝"}
        </p>
      )}
      <p className="mt-2 text-[13px] text-muted-foreground">Score — You {score.you} · Bot {score.bot}</p>
      {history.length > 0 && <p className="mt-2 text-[15px] tracking-wider">{history.join(" ")}</p>}
    </div>
  );
}

// ------------------------------------------------------------ 34. Tap speed
function TapSpeedTool() {
  const [taps, setTaps] = useState(0);
  const [left, setLeft] = useState(10);
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const doneRef = useRef(false);

  useEffect(() => {
    if (!running) return;
    const iv = window.setInterval(() => {
      setLeft((l) => {
        if (l <= 1) {
          window.clearInterval(iv);
          setRunning(false);
          setDone(true);
          if (!doneRef.current) { doneRef.current = true; awardXp(10, 5, "game"); }
          return 0;
        }
        return l - 1;
      });
    }, 1000);
    return () => window.clearInterval(iv);
  }, [running]);

  const tapBtn = () => {
    if (done) return;
    if (!running) { setRunning(true); doneRef.current = false; }
    setTaps((t) => t + 1);
  };
  const reset = () => { setTaps(0); setLeft(10); setDone(false); setRunning(false); doneRef.current = false; };

  return (
    <div className="text-center">
      <p className="font-heading text-[40px] font-bold tabular-nums">{taps}</p>
      <p className="text-[13px] text-muted-foreground">{running ? `${left}s left — keep tapping!` : done ? `Done! ${(taps / 10).toFixed(1)} taps per second ${taps >= 60 ? "🔥" : taps >= 40 ? "⚡" : ""}` : "Tap the button to start the 10-second test"}</p>
      <div className="mx-auto mt-2.5 h-2.5 max-w-[280px] overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-all duration-1000" style={{ width: `${(left / 10) * 100}%`, backgroundImage: "var(--gradient-primary)" }} />
      </div>
      <button type="button" onClick={tapBtn} disabled={done} className="gold-btn press mt-4 h-24 w-full rounded-[1.75rem] font-heading text-[20px]">
        {done ? "Time!" : running ? "TAP TAP TAP!" : "START TAPPING"}
      </button>
      {done && <button type="button" onClick={reset} className="press mt-3 text-[13px] font-semibold" style={{ color: "var(--gold-bright)" }}>Try again</button>}
    </div>
  );
}

// ----------------------------------------------------------- 35. Magic 8-ball
const EIGHT_ANSWERS = [
  "It is certain ✨", "Without a doubt", "Yes, definitely", "Most likely",
  "Signs point to yes 👍", "Reply hazy — ask again", "Don't count on it",
  "My reply is no", "Outlook not so good", "Very doubtful 😬",
  "Ask again later 🔮", "Yes — in due time", "Better not tell you now",
  "Concentrate and ask again", "Absolutely yes! 🎉",
];

function EightBallTool() {
  const [answer, setAnswer] = useState("Ask a yes/no question, then tap the ball");
  const [shaking, setShaking] = useState(false);
  const shake = () => {
    if (shaking) return;
    setShaking(true);
    window.setTimeout(() => {
      setAnswer(EIGHT_ANSWERS[Math.floor(Math.random() * EIGHT_ANSWERS.length)]);
      setShaking(false);
    }, 650);
  };
  return (
    <div className="text-center">
      <button type="button" onClick={shake} className={`press mx-auto flex h-40 w-40 items-center justify-center rounded-full border-4 border-white/15 bg-black shadow-2xl ${shaking ? "animate-bounce" : ""}`} aria-label="Shake the magic 8-ball">
        <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white font-heading text-[34px] font-bold text-black">8</span>
      </button>
      <p className={`mt-5 font-heading text-[18px] font-bold ${shaking ? "opacity-40" : "pop-in"}`}>{shaking ? "The ball is thinking…" : answer}</p>
      <p className="mt-1.5 text-[12.5px] text-muted-foreground">Tap the ball to shake it</p>
    </div>
  );
}

// ------------------------------------------------------ 36. Would you rather
const WYR_PAIRS: { a: string; b: string; aVotes: number; bVotes: number }[] = [
  { a: "Always have Wi-Fi 📶", b: "Always have full battery 🔋", aVotes: 46, bVotes: 54 },
  { a: "Fly like a bird 🕊️", b: "Breathe underwater 🐠", aVotes: 58, bVotes: 42 },
  { a: "Unlimited pizza 🍕", b: "Unlimited biryani 🍛", aVotes: 39, bVotes: 61 },
  { a: "Live in the mountains 🏔️", b: "Live by the beach 🏖️", aVotes: 52, bVotes: 48 },
  { a: "Time travel to the past ⏪", b: "Time travel to the future ⏩", aVotes: 44, bVotes: 56 },
  { a: "Always speak your mind 🗣️", b: "Never speak again 🤐", aVotes: 71, bVotes: 29 },
  { a: "Be a famous singer 🎤", b: "Be a famous cricketer 🏏", aVotes: 35, bVotes: 65 },
  { a: "Winter forever ❄️", b: "Summer forever ☀️", aVotes: 63, bVotes: 37 },
];

function WyrTool() {
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<"a" | "b" | null>(null);
  const pair = WYR_PAIRS[idx];
  const total = pair.aVotes + pair.bVotes + (picked ? 1 : 0);
  const pctA = Math.round(((pair.aVotes + (picked === "a" ? 1 : 0)) / total) * 100);
  const pctB = 100 - pctA;
  const next = () => { setPicked(null); setIdx((i) => (i + 1) % WYR_PAIRS.length); };

  const card = (side: "a" | "b", text: string, pct: number) => (
    <button
      type="button"
      onClick={() => { if (!picked) { setPicked(side); awardXp(3, 1, "fun"); } }}
      className="press relative w-full overflow-hidden rounded-3xl border px-4 py-4 text-left"
      style={{
        borderColor: picked === side ? "var(--gold)" : "rgba(255,255,255,0.1)",
        background: "rgba(255,255,255,0.03)",
      }}
    >
      {picked && <span className="absolute inset-y-0 left-0 transition-all duration-700" style={{ width: `${pct}%`, background: "color-mix(in oklab, var(--gold) 16%, transparent)" }} />}
      <span className="relative flex items-center justify-between gap-2">
        <span className="text-[14.5px] font-semibold">{text}</span>
        {picked && <span className="font-heading text-[17px] font-bold" style={{ color: "var(--gold-bright)" }}>{pct}%</span>}
      </span>
    </button>
  );

  return (
    <div>
      <p className="mb-3 text-center text-[13px] text-muted-foreground">Would you rather…</p>
      <div className="space-y-2.5">
        {card("a", pair.a, pctA)}
        <p className="text-center font-heading text-[13px] font-bold text-muted-foreground">— OR —</p>
        {card("b", pair.b, pctB)}
      </div>
      {picked && (
        <button type="button" onClick={next} className="gold-btn press mt-4 w-full rounded-full py-3 text-[14.5px]">Next Question</button>
      )}
    </div>
  );
}

// -------------------------------------------------------- 37. Compliments
const COMPLIMENTS = [
  "Your smile could end wars and start festivals. 😊",
  "You have the kind of energy rooms get better for. ✨",
  "Your ideas are sharper than you give yourself credit for.",
  "Someone out there is grateful you exist — probably several someones.",
  "You make ordinary days feel a little more cinematic. 🎬",
  "Your kindness is quiet, but it echoes. 💜",
  "You'd be the favourite character in anyone's story.",
  "The world underestimates how strong you are. Their loss.",
  "Your laugh should be a ringtone. 📱",
  "You learn fast, adapt faster, and still stay humble. Rare combo.",
  "Even your bad days have good posture. Keep going. 💪",
  "You're proof that good people still trend. 🔥",
];

function ComplimentTool() {
  const [idx, setIdx] = useState(() => Math.floor(Math.random() * COMPLIMENTS.length));
  const text = COMPLIMENTS[idx];
  return (
    <div className="text-center">
      <p className="text-[40px]">💌</p>
      <p key={idx} className="pop-in mt-2 rounded-3xl border border-white/10 bg-white/[0.04] px-5 py-5 font-heading text-[17px] font-semibold leading-relaxed">{text}</p>
      <div className="mt-4 flex justify-center gap-2.5">
        <button type="button" onClick={() => setIdx(Math.floor(Math.random() * COMPLIMENTS.length))} className="gold-btn press rounded-full px-5 py-2.5 text-[14px]">Another One</button>
        <MiniBtn onClick={() => copyText(text, "Compliment copied — go make someone's day")}>Copy</MiniBtn>
      </div>
    </div>
  );
}
