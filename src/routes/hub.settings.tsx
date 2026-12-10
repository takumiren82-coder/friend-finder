import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import {
  Accessibility,
  ArrowLeft,
  BadgeCheck,
  Bell,
  Camera,
  ChevronRight,
  Contrast,
  Crown,
  Database,
  Download,
  Eye,
  EyeOff,
  FileText,
  Globe,
  Heart,
  HelpCircle,
  Info,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  Palette,
  Shield,
  ShieldAlert,
  Smartphone,
  Star,
  Trash2,
  Trophy,
  Type,
  User,
  UserX,
  Vibrate,
  Volume2,
  Wrench,
  X,
} from "lucide-react";
import { BottomNav } from "@/components/BottomNav";
import { Avatar, VerifiedTick } from "@/components/ProfileView";
import { getMyName } from "@/lib/identity";
import { isVerified, loadSocial, myProfile } from "@/lib/social";
import { hashPin, useUiPrefs, type FontScale } from "@/lib/prefs";
import { showToast } from "@/lib/toast";
import { levelForXp, loadXp } from "@/lib/extras-store";
import {
  ACCENTS,
  THEME_PRESETS,
  applyAccent,
  applyPreset,
  getAccent,
  getActivePreset,
  type ThemePreset,
} from "@/lib/chat-theme";

export const Route = createFileRoute("/hub/settings")({
  component: SettingsPage,
});

const TOGGLE_KEY = "nealth_settings_v1";
type Toggles = Record<string, boolean>;
const DEFAULT_TOGGLES: Toggles = {
  privateAccount: false,
  ghostMode: false,
  screenshotAlerts: true,
  readReceipts: true,
  pushLikes: true,
  pushFollows: true,
  pushMessages: true,
  storyReplies: true,
  dataSaver: false,
  hdUploads: true,
  autoPlay: true,
  darkOnly: true,
};

function loadToggles(): Toggles {
  try {
    return { ...DEFAULT_TOGGLES, ...JSON.parse(localStorage.getItem(TOGGLE_KEY) ?? "{}") };
  } catch {
    return { ...DEFAULT_TOGGLES };
  }
}

const STORAGE_BUDGET = 5 * 1024 * 1024; // assume a 5 MB local budget

function storageUsage(): { bytes: number; label: string; pct: number } {
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k) continue;
      bytes += (k.length + (localStorage.getItem(k)?.length ?? 0)) * 2; // UTF-16
    }
  } catch { /* ignore */ }
  const label =
    bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return { bytes, label, pct: Math.min(100, (bytes / STORAGE_BUDGET) * 100) };
}

function SettingsPage() {
  const navigate = useNavigate();
  const me = myProfile(getMyName());
  const [toggles, setToggles] = useState<Toggles>(loadToggles);
  const [preset, setPreset] = useState<ThemePreset | null>(() => getActivePreset());
  const [accentId, setAccentId] = useState(() => getAccent().id);
  const [prefs, setPrefs] = useUiPrefs();
  const [pinSheet, setPinSheet] = useState<null | { enableAfter: boolean }>(null);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [usage, setUsage] = useState(storageUsage);
  const xpState = loadXp();
  const myLevel = levelForXp(xpState.xp);

  const clearCache = async () => {
    try {
      if ("caches" in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      const doomed: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("nealth_cache")) doomed.push(k);
      }
      doomed.forEach((k) => localStorage.removeItem(k));
    } catch { /* ignore */ }
    setUsage(storageUsage());
    showToast("Cache cleared");
  };

  const downloadData = () => {
    const payload = {
      profile: me,
      social: loadSocial(),
      xp: loadXp(),
      exportedAt: new Date().toISOString(),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "nealth-my-data.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast("Your data was downloaded");
  };

  const setToggle = (key: string, v: boolean) => {
    setToggles((prev) => {
      const next = { ...prev, [key]: v };
      try {
        localStorage.setItem(TOGGLE_KEY, JSON.stringify(next));
      } catch { /* ignore */ }
      return next;
    });
  };

  const pickPreset = (p: ThemePreset) => {
    applyPreset(p);
    setPreset(p);
    setAccentId(p.accent.id);
  };

  return (
    <div className="hub-screen-bg min-h-screen pb-32">
      <div className="mx-auto w-full max-w-md px-5 pt-5">
        <header className="flex items-center gap-3">
          <button type="button" aria-label="Back" onClick={() => navigate({ to: "/hub/profile" })} className="icon-btn press">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <h1 className="font-heading text-[20px] font-bold">Settings</h1>
        </header>

        {/* Account card */}
        <section className="glass-card mt-5 flex items-center gap-3.5 rounded-[1.75rem] p-4">
          <Avatar profile={me} size={56} ring />
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 font-heading text-[16px] font-bold">
              {me.name} <VerifiedTick profile={me} size={16} />
            </p>
            <p className="truncate text-[13px] text-muted-foreground">
              @{me.handle} · {isVerified(me) ? "Verified · Plus (Owner)" : "Standard account"}
            </p>
          </div>
          <ChevronRight className="h-5 w-5 text-muted-foreground" />
        </section>

        <Group title="Account">
          <Row Icon={User} label="Edit Profile" sub="Name, bio, photo" onClick={() => navigate({ to: "/hub/profile" })} />
          <Row Icon={BadgeCheck} label="Verified Badge" sub="Rule: Plus account or 5K+ followers" value={isVerified(me) ? "Active" : "Locked"} />
          <Row Icon={Camera} label="Profile Photo" sub="Change your DP" onClick={() => navigate({ to: "/hub" })} />
          <Row Icon={Smartphone} label="Devices" sub="This phone · Android" />
          <Row Icon={Globe} label="Language" sub="English (India)" />
        </Group>

        {/* Appearance — Premium Themes picker, cloned from the photo */}
        <Group title="Appearance">
          <div className="px-4 pb-1 pt-3">
            <p className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Crown className="h-4 w-4" style={{ color: "var(--gold-bright)" }} />
              Premium Themes
            </p>
            <p className="mt-0.5 text-[12px] text-muted-foreground">Unlock with Plus</p>
          </div>
          <div className="space-y-2.5 px-3 pb-3">
            {THEME_PRESETS.map((p) => {
              const active = preset?.id === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => pickPreset(p)}
                  className="press relative block w-full overflow-hidden rounded-3xl text-left"
                  style={{
                    border: active
                      ? "2px solid var(--gold)"
                      : "1px solid rgba(255,255,255,0.12)",
                  }}
                >
                  <span className="block h-[74px] w-full" style={{ background: p.preview }} />
                  <span className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/35 to-transparent" />
                  <span className="absolute inset-y-0 left-4 flex flex-col justify-center">
                    <span className="flex items-center gap-2 font-heading text-[15.5px] font-bold text-white">
                      {p.label}
                      {p.premium && <Crown className="h-4 w-4 text-[#f5b83c]" />}
                    </span>
                    <span className="text-[12px] text-white/75">{p.tagline}</span>
                  </span>
                  {active && (
                    <span
                      className="absolute right-3.5 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-white"
                      style={{ backgroundImage: "var(--gradient-primary)" }}
                    >
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="px-4 pb-3">
            <p className="flex items-center gap-2 pb-2 text-[13px] font-medium">
              <Palette className="h-4 w-4 text-muted-foreground" /> Chat accent
            </p>
            <div className="flex flex-wrap gap-2">
              {ACCENTS.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => {
                    applyAccent(a);
                    setAccentId(a.id);
                  }}
                  className="press flex items-center gap-2 rounded-full border px-3 py-1.5 text-[12.5px] font-medium"
                  style={{
                    borderColor: accentId === a.id ? a.gold : "rgba(255,255,255,0.12)",
                    background: accentId === a.id ? "color-mix(in oklab, " + a.gold + " 16%, transparent)" : "transparent",
                  }}
                >
                  <span className="h-3.5 w-3.5 rounded-full" style={{ background: a.gold }} />
                  {a.label}
                </button>
              ))}
            </div>
          </div>
          <Toggle Icon={Moon} label="Dark Theme Only" sub="This app is designed dark" k="darkOnly" toggles={toggles} setToggle={setToggle} />
        </Group>

        <Group title="Comfort & Accessibility">
          <div className="px-4 py-3">
            <p className="flex items-center gap-3.5">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
                style={{ background: "color-mix(in oklab, var(--gold) 13%, transparent)", color: "var(--gold-bright)" }}
              >
                <Type className="h-[18px] w-[18px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[14.5px] font-medium">Text Size</span>
                <span className="block truncate text-[12px] text-muted-foreground">Applies across chats & labels</span>
              </span>
            </p>
            <div className="mt-3 flex gap-1.5 rounded-full border border-white/10 bg-white/[0.03] p-1">
              {(
                [
                  { id: "s", label: "S" },
                  { id: "m", label: "M" },
                  { id: "l", label: "L" },
                  { id: "xl", label: "XL" },
                ] as { id: FontScale; label: string }[]
              ).map((o) => {
                const active = prefs.fontScale === o.id;
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => setPrefs({ ...prefs, fontScale: o.id })}
                    className="press flex-1 rounded-full py-2 text-[13px] font-semibold"
                    style={
                      active
                        ? { backgroundImage: "var(--gradient-primary)", color: "#fff" }
                        : { color: "var(--muted-foreground)" }
                    }
                  >
                    {o.label}
                  </button>
                );
              })}
            </div>
          </div>
          <PrefToggle
            Icon={Accessibility}
            label="Reduce Motion"
            sub="Calms animations app-wide"
            on={prefs.reduceMotion}
            onChange={(v) => setPrefs({ ...prefs, reduceMotion: v })}
          />
          <PrefToggle
            Icon={Contrast}
            label="High Contrast"
            sub="Stronger borders & brighter text"
            on={prefs.highContrast}
            onChange={(v) => setPrefs({ ...prefs, highContrast: v })}
          />
          <PrefToggle
            Icon={Vibrate}
            label="Haptic Feedback"
            sub="Tiny vibration on taps (Android)"
            on={prefs.haptics}
            onChange={(v) => setPrefs({ ...prefs, haptics: v })}
          />
        </Group>

        <Group title="Privacy">
          <Toggle Icon={Lock} label="Private Account" sub="Only followers see your posts" k="privateAccount" toggles={toggles} setToggle={setToggle} />
          <Toggle Icon={EyeOff} label="Ghost Mode" sub="Hide your online status" k="ghostMode" toggles={toggles} setToggle={setToggle} />
          <Toggle Icon={Eye} label="Read Receipts" sub="Seen ticks in chat" k="readReceipts" toggles={toggles} setToggle={setToggle} />
          <Toggle Icon={Camera} label="Screenshot Alerts" sub="Notify when someone screenshots" k="screenshotAlerts" toggles={toggles} setToggle={setToggle} />
          <Row Icon={UserX} label="Blocked Accounts" sub="Manage who can't reach you" />
          <Row Icon={Shield} label="Who Can See Me" sub="Everyone · Followers · Nobody" value="Everyone" />
        </Group>

        <Group title="Notifications">
          <Toggle Icon={Heart} label="Likes" sub="When someone likes your post" k="pushLikes" toggles={toggles} setToggle={setToggle} />
          <Toggle Icon={User} label="New Followers" sub="When someone follows you" k="pushFollows" toggles={toggles} setToggle={setToggle} />
          <Toggle Icon={Bell} label="Messages" sub="Chat message alerts" k="pushMessages" toggles={toggles} setToggle={setToggle} />
          <Toggle Icon={Volume2} label="Story Replies" sub="Replies to your stories" k="storyReplies" toggles={toggles} setToggle={setToggle} />
        </Group>

        <Group title="Safety">
          <Row Icon={ShieldAlert} label="Panic Button" sub="Always one tap away, on every screen" value="On" />
          <PrefToggle
            Icon={Lock}
            label="App Lock"
            sub={prefs.pinHash ? "PIN set · Asks when the app reopens" : "Lock the hub behind a 4-digit PIN"}
            on={prefs.appLock}
            onChange={(v) => {
              if (v && !prefs.pinHash) {
                // No PIN yet — set one first, then the lock turns on.
                setPinSheet({ enableAfter: true });
                return;
              }
              setPrefs({ ...prefs, appLock: v });
            }}
          />
          <Row
            Icon={KeyRound}
            label="Set / Change PIN"
            sub={prefs.appLock && prefs.pinHash ? "PIN set" : prefs.pinHash ? "PIN set · App Lock is off" : "No PIN set yet"}
            onClick={() => setPinSheet({ enableAfter: false })}
          />
          <Row Icon={Shield} label="Block & Report" sub="Report abuse or spam" />
          <Row Icon={FileText} label="Comment Filters" sub="Hide offensive comments" value="On" />
        </Group>

        <Group title="Data & Storage">
          <Toggle Icon={Database} label="Data Saver" sub="Lower quality media on mobile data" k="dataSaver" toggles={toggles} setToggle={setToggle} />
          <Toggle Icon={Star} label="HD Uploads" sub="Best quality photos & videos" k="hdUploads" toggles={toggles} setToggle={setToggle} />
          <Toggle Icon={Smartphone} label="Auto-play Videos" sub="In feed and reels" k="autoPlay" toggles={toggles} setToggle={setToggle} />
          <div className="px-4 py-3">
            <div className="flex items-baseline justify-between">
              <span className="text-[14.5px] font-medium">Storage Used</span>
              <span className="text-[12.5px] font-medium text-muted-foreground">
                {usage.label} of 5 MB
              </span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${Math.max(2, usage.pct)}%`, backgroundImage: "var(--gradient-primary)" }}
              />
            </div>
            <p className="mt-1.5 text-[12px] text-muted-foreground">NEALTH data saved on this phone</p>
          </div>
          <Row Icon={Download} label="Download Your Data" sub="Posts, stories and profile info" onClick={downloadData} />
          <Row Icon={Trash2} label="Clear Cache" sub="Free up space on this phone" danger onClick={clearCache} />
        </Group>

        <Group title="More">
          <Row Icon={Wrench} label="Extras & Tools" sub="40+ mini tools, games & trackers" onClick={() => navigate({ to: "/hub/extras" })} />
          <Row
            Icon={Trophy}
            label="Achievements"
            sub={`${xpState.xp} XP earned · ${xpState.coins} coins`}
            value={`Level ${myLevel.level}`}
            onClick={() => navigate({ to: "/hub/extras" })}
          />
        </Group>

        <Group title="Support">
          <Row Icon={HelpCircle} label="Help Centre" sub="FAQs and contact" />
          <Row Icon={Info} label="About NEALTH" sub="Version 3.1 · Pass 3" onClick={() => setWhatsNewOpen(true)} />
          <Row Icon={FileText} label="Terms & Privacy Policy" sub="How your data is handled" />
        </Group>

        <button
          type="button"
          onClick={() => {
            try {
              sessionStorage.removeItem("nealth_unlocked_session");
            } catch { /* ignore */ }
            navigate({ to: "/" });
          }}
          className="press mt-6 flex w-full items-center justify-center gap-2 rounded-full border border-[#e5484d]/40 bg-[#e5484d]/10 py-3.5 text-[15px] font-semibold text-[#ff6b70]"
        >
          <LogOut className="h-5 w-5" /> Log Out
        </button>
        <p className="mt-4 text-center text-[11.5px] text-muted-foreground">
          NEALTH · Made for your people, your parties, your world.
        </p>
      </div>

      {pinSheet && (
        <PinSheet
          isNew={!prefs.pinHash}
          onClose={() => setPinSheet(null)}
          onSave={(pin) => {
            setPrefs({
              ...prefs,
              pinHash: hashPin(pin),
              appLock: pinSheet.enableAfter ? true : prefs.appLock,
            });
            setPinSheet(null);
            showToast(pinSheet.enableAfter ? "PIN set — App Lock is on" : "PIN saved");
          }}
        />
      )}

      {whatsNewOpen && (
        <Sheet title="What's New in Pass 3" onClose={() => setWhatsNewOpen(false)}>
          <p className="mb-3 text-[13px] text-muted-foreground">
            Version 3.1 · 150 new features across the whole app. Highlights:
          </p>
          <ul className="space-y-2.5">
            {[
              "Extras hub: 40+ mini tools, games & trackers in one place",
              "Message & post reactions, plus polls in chats and stories",
              "App Lock with a 4-digit PIN, plus session unlock",
              "Text size (S–XL), Reduce Motion, High Contrast & haptics",
              "Story stickers and freehand drawing in the story editor",
              "Watch Later for reels — save now, binge anytime",
              "Mood & habit trackers with streaks that actually stick",
              "Achievements & XP: level up as you use NEALTH",
              "Download your data anytime, straight from Settings",
            ].map((line) => (
              <li key={line} className="flex gap-2.5 text-[13.5px] leading-snug">
                <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: "var(--gold)" }} />
                {line}
              </li>
            ))}
          </ul>
        </Sheet>
      )}

      <BottomNav active="profile" />
    </div>
  );
}

function Sheet({
  title,
  children,
  onClose,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/60 backdrop-blur-[2px]" onClick={onClose}>
      <div
        className="animate-slide-up premium-sheet max-h-[86dvh] w-full max-w-md overflow-y-auto rounded-t-[2rem] px-5 pb-8 pt-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-white/20" />
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-heading text-lg font-semibold">{title}</h3>
          <button type="button" aria-label="Close" onClick={onClose} className="icon-btn press h-9 w-9">
            <X className="h-4.5 w-4.5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function PinSheet({
  isNew,
  onClose,
  onSave,
}: {
  isNew: boolean;
  onClose: () => void;
  onSave: (pin: string) => void;
}) {
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const pinOk = /^\d{4}$/.test(pin);
  const valid = pinOk && (!isNew || pin === confirm);

  const save = () => {
    if (!pinOk) {
      setError("Enter a 4-digit PIN (numbers only).");
      return;
    }
    if (isNew && pin !== confirm) {
      setError("PINs don't match — type the same PIN twice.");
      return;
    }
    onSave(pin);
  };

  const field =
    "w-full rounded-2xl border border-white/12 bg-white/[0.04] px-4 py-3.5 text-center font-heading text-[22px] font-bold tracking-[0.6em] outline-none placeholder:text-[15px] placeholder:font-normal placeholder:tracking-normal";

  return (
    <Sheet title={isNew ? "Set your PIN" : "Change PIN"} onClose={onClose}>
      <p className="mb-4 text-[13px] text-muted-foreground">
        This 4-digit PIN locks the NEALTH hub on this phone. You'll enter it once per session when App
        Lock is on.
      </p>
      <input
        className={field}
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        placeholder="New PIN"
        aria-label="New PIN"
        value={pin}
        onChange={(e) => {
          setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
          setError("");
        }}
      />
      {isNew && (
        <input
          className={`${field} mt-3`}
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          placeholder="Confirm PIN"
          aria-label="Confirm PIN"
          value={confirm}
          onChange={(e) => {
            setConfirm(e.target.value.replace(/\D/g, "").slice(0, 4));
            setError("");
          }}
        />
      )}
      {error && <p className="mt-3 text-[13px] font-medium text-[#ff6b70]">{error}</p>}
      <button
        type="button"
        disabled={!valid}
        onClick={save}
        className="press mt-5 w-full rounded-full py-3.5 text-[15px] font-semibold text-white disabled:opacity-40"
        style={{ backgroundImage: "var(--gradient-primary)" }}
      >
        Save PIN
      </button>
    </Sheet>
  );
}

function PrefToggle({
  Icon,
  label,
  sub,
  on,
  onChange,
}: {
  Icon: typeof User;
  label: string;
  sub?: string;
  on: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex w-full items-center gap-3.5 px-4 py-3">
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
        style={{
          background: "color-mix(in oklab, var(--gold) 13%, transparent)",
          color: "var(--gold-bright)",
        }}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-medium">{label}</span>
        {sub && <span className="block truncate text-[12px] text-muted-foreground">{sub}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        className="press relative h-7 w-12 shrink-0 rounded-full transition-colors"
        style={{ background: on ? "var(--gold)" : "rgba(255,255,255,0.16)" }}
      >
        <span
          className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all"
          style={{ left: on ? "calc(100% - 26px)" : "2px" }}
        />
      </button>
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-6">
      <h2 className="mb-2 px-1.5 text-[12.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {title}
      </h2>
      <div className="glass-card divide-y divide-white/[0.06] rounded-[1.75rem] py-1">{children}</div>
    </section>
  );
}

function Row({
  Icon,
  label,
  sub,
  value,
  danger,
  onClick,
}: {
  Icon: typeof User;
  label: string;
  sub?: string;
  value?: string;
  danger?: boolean;
  onClick?: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className="press flex w-full items-center gap-3.5 px-4 py-3 text-left">
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
        style={{
          background: danger ? "rgba(229,72,77,0.12)" : "color-mix(in oklab, var(--gold) 13%, transparent)",
          color: danger ? "#ff6b70" : "var(--gold-bright)",
        }}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[14.5px] font-medium ${danger ? "text-[#ff6b70]" : ""}`}>{label}</span>
        {sub && <span className="block truncate text-[12px] text-muted-foreground">{sub}</span>}
      </span>
      {value && <span className="text-[12.5px] font-medium text-muted-foreground">{value}</span>}
      <ChevronRight className="h-4.5 w-4.5 shrink-0 text-muted-foreground/70" />
    </button>
  );
}

function Toggle({
  Icon,
  label,
  sub,
  k,
  toggles,
  setToggle,
}: {
  Icon: typeof User;
  label: string;
  sub?: string;
  k: string;
  toggles: Toggles;
  setToggle: (k: string, v: boolean) => void;
}) {
  const on = !!toggles[k];
  return (
    <div className="flex w-full items-center gap-3.5 px-4 py-3">
      <span
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
        style={{
          background: "color-mix(in oklab, var(--gold) 13%, transparent)",
          color: "var(--gold-bright)",
        }}
      >
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14.5px] font-medium">{label}</span>
        {sub && <span className="block truncate text-[12px] text-muted-foreground">{sub}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => setToggle(k, !on)}
        className="press relative h-7 w-12 shrink-0 rounded-full transition-colors"
        style={{ background: on ? "var(--gold)" : "rgba(255,255,255,0.16)" }}
      >
        <span
          className="absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all"
          style={{ left: on ? "calc(100% - 26px)" : "2px" }}
        />
      </button>
    </div>
  );
}
