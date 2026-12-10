import { useRef, useState } from "react";
import { X, Check, ImagePlus, Loader2, Palette, Image as ImageIcon, Droplets } from "lucide-react";
import {
  ACCENTS,
  WALLPAPERS,
  THEME_PRESETS,
  applyAccent,
  applyPreset,
  getAccent,
  getActivePreset,
  getWallpaper,
  setWallpaper,
  clearPerChatWallpaper,
  type ThemePreset,
  type WallpaperChoice,
} from "@/lib/chat-theme";
import { compressImage, uploadChatMedia } from "@/lib/chat-media";

interface Props {
  room: string | null;
  myId: string;
  onClose: () => void;
  /** Bump this to make the chat screen re-read the wallpaper. */
  onChanged: () => void;
}

/** Chat settings: theme presets, wallpaper (built-ins + custom photo), accent. */
export function ChatSettingsSheet({ room, myId, onClose, onChanged }: Props) {
  const [accent, setAccentState] = useState(getAccent());
  const [preset, setPresetState] = useState<ThemePreset | null>(() => getActivePreset());
  const [wp, setWp] = useState<WallpaperChoice>(() => getWallpaper(room));
  const [perChat, setPerChat] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickPreset = (p: ThemePreset) => {
    applyPreset(p);
    setPresetState(p);
    setAccentState(p.accent);
    setWp(getWallpaper(room));
    onChanged();
  };

  const pickAccent = (id: string) => {
    const a = ACCENTS.find((x) => x.id === id) ?? ACCENTS[0];
    applyAccent(a);
    setAccentState(a);
    // A custom accent overrides the preset's accent only; surfaces stay, so
    // the preset card stays lit only while its own accent is the active one.
    setPresetState(getActivePreset());
  };

  const pickWallpaper = (choice: WallpaperChoice) => {
    setWallpaper(choice, room, perChat);
    setWp(getWallpaper(room));
    onChanged();
  };

  const pickCustom = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setErr(null);
    setUploading(true);
    try {
      const blob = await compressImage(f, 1080, 0.72);
      let url: string;
      if (room) {
        url = await uploadChatMedia(room, myId, blob, "wallpaper.jpg", "image/jpeg");
      } else {
        url = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(new Error("Could not read that photo."));
          r.readAsDataURL(blob);
        });
      }
      pickWallpaper({ kind: "custom", id: "custom", url });
    } catch {
      setErr("Could not set that photo. Try a smaller one.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="animate-fade-in fixed inset-0 z-[60] flex items-end bg-black/70 backdrop-blur-sm" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="premium-sheet animate-slide-up max-h-[86dvh] w-full overflow-y-auto rounded-t-[28px] border-t border-border px-5 pb-8 pt-4"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border" />
        <div className="mb-5 flex items-center justify-between">
          <h3 className="font-heading text-[17px] font-semibold text-foreground">Chat settings</h3>
          <button onClick={onClose} aria-label="Close" className="press flex h-9 w-9 items-center justify-center rounded-full bg-white/5 text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Theme presets — grouped glass card */}
        <section className="mb-4 rounded-[24px] border border-white/[0.07] bg-white/[0.03] p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-primary">
              <Palette className="h-4 w-4" />
            </span>
            <p className="text-[13px] font-semibold text-foreground">Theme</p>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
          {THEME_PRESETS.map((p) => {
            const active = preset?.id === p.id;
            return (
              <button
                key={p.id}
                onClick={() => pickPreset(p)}
                className="press group flex flex-col text-left"
                aria-pressed={active}
              >
                <span
                  className={`relative block h-[74px] w-full overflow-hidden rounded-2xl border-2 transition-all duration-300 ${
                    active
                      ? "border-primary shadow-[var(--shadow-glow)]"
                      : "border-white/10 group-hover:border-white/25"
                  }`}
                  style={{ background: p.preview }}
                >
                  {/* mini scene: story dot, bubble, send pill — a feel, not a copy */}
                  <span
                    className="absolute left-2 top-2 h-4 w-4 rounded-full border-2"
                    style={{ borderColor: p.accent.bright, background: p.surfaces.card }}
                  />
                  <span
                    className="absolute bottom-2 left-2 h-2 w-3/5 rounded-full bg-white/15"
                  />
                  <span
                    className="absolute bottom-2 right-2 h-4 w-4 rounded-full shadow-md"
                    style={{ background: p.gradient }}
                  />
                  {active && (
                    <span className="absolute right-1.5 top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                      <Check className="h-3 w-3" />
                    </span>
                  )}
                </span>
                <span className={`mt-1.5 text-[11px] font-semibold leading-tight ${active ? "text-foreground" : "text-foreground/80"}`}>
                  {p.label}
                </span>
                <span className="text-[9.5px] leading-tight text-muted-foreground">{p.tagline}</span>
              </button>
            );
          })}
          </div>
        </section>

        {/* Wallpaper — grouped glass card */}
        <section className="mb-4 rounded-[24px] border border-white/[0.07] bg-white/[0.03] p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-primary">
              <ImageIcon className="h-4 w-4" />
            </span>
            <p className="text-[13px] font-semibold text-foreground">Wallpaper</p>
          </div>
        {room && (
          <div className="mb-3 flex items-center justify-between">
            <span className="text-[12px] text-muted-foreground">Apply to this chat only</span>
            <button
              role="switch"
              aria-checked={perChat}
              onClick={() => {
                const next = !perChat;
                setPerChat(next);
                if (!next) {
                  clearPerChatWallpaper(room);
                  setWp(getWallpaper(null));
                  onChanged();
                }
              }}
              className={`relative h-6 w-11 rounded-full transition-colors ${perChat ? "bg-primary" : "bg-border"}`}
            >
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white transition-all ${perChat ? "left-[22px]" : "left-0.5"}`} />
            </button>
          </div>
        )}
        <div className="grid grid-cols-4 gap-2.5">
          {WALLPAPERS.map((w) => {
            const active = wp.kind === "builtin" && wp.id === w.id;
            return (
              <button key={w.id} onClick={() => pickWallpaper({ kind: "builtin", id: w.id })} className="flex flex-col items-center gap-1.5">
                <span
                  className={`h-14 w-full rounded-xl border-2 ${active ? "border-primary" : "border-white/10"}`}
                  style={{ background: w.swatch }}
                />
                <span className={`text-[10px] ${active ? "text-foreground" : "text-muted-foreground"}`}>{w.label}</span>
              </button>
            );
          })}
          <button onClick={() => fileRef.current?.click()} className="flex flex-col items-center gap-1.5" disabled={uploading}>
            <span
              className={`flex h-14 w-full items-center justify-center rounded-xl border-2 ${wp.kind === "custom" ? "border-primary" : "border-dashed border-white/15"}`}
              style={wp.kind === "custom" && wp.url ? { background: `url("${wp.url}") center/cover` } : undefined}
            >
              {uploading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : <ImagePlus className="h-5 w-5 text-muted-foreground" />}
            </span>
            <span className={`text-[10px] ${wp.kind === "custom" ? "text-foreground" : "text-muted-foreground"}`}>My photo</span>
          </button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickCustom} />
        {err && <p className="mt-3 text-[12px] text-primary">{err}</p>}
        </section>

        {/* Accent — grouped glass card */}
        <section className="rounded-[24px] border border-white/[0.07] bg-white/[0.03] p-4">
          <div className="mb-3 flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/15 text-primary">
              <Droplets className="h-4 w-4" />
            </span>
            <p className="text-[13px] font-semibold text-foreground">Accent colour</p>
          </div>
          <div className="flex items-center gap-3">
          {ACCENTS.map((a) => (
            <button
              key={a.id}
              onClick={() => pickAccent(a.id)}
              aria-label={a.label}
              className="flex flex-col items-center gap-1.5"
            >
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 ${accent.id === a.id ? "border-white" : "border-transparent"}`}
                style={{ background: a.gold }}
              >
                {accent.id === a.id && <Check className="h-4 w-4 text-white" />}
              </span>
              <span className={`text-[10px] ${accent.id === a.id ? "text-foreground" : "text-muted-foreground"}`}>
                {a.label}
              </span>
            </button>
          ))}
          </div>
        </section>
        <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
          A theme restyles the whole app — surfaces, accent and chat wallpaper in one tap. Picking an
          accent colour afterwards changes the accent only and keeps your theme's surfaces. Wallpaper
          applies to chat screens only.
        </p>
      </div>
    </div>
  );
}
