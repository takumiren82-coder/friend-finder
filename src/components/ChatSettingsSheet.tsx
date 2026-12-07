import { useRef, useState } from "react";
import { X, Check, ImagePlus, Loader2 } from "lucide-react";
import {
  ACCENTS,
  WALLPAPERS,
  applyAccent,
  getAccent,
  getWallpaper,
  setWallpaper,
  clearPerChatWallpaper,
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

/** Chat settings: wallpaper (built-ins + custom photo) and accent colour. */
export function ChatSettingsSheet({ room, myId, onClose, onChanged }: Props) {
  const [accent, setAccentState] = useState(getAccent());
  const [wp, setWp] = useState<WallpaperChoice>(() => getWallpaper(room));
  const [perChat, setPerChat] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const pickAccent = (id: string) => {
    const a = ACCENTS.find((x) => x.id === id) ?? ACCENTS[0];
    applyAccent(a);
    setAccentState(a);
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
        className="animate-slide-down max-h-[86dvh] w-full overflow-y-auto rounded-t-3xl border-t border-border bg-[#0c0c0f] px-5 pb-8 pt-4"
      >
        <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-border" />
        <div className="mb-5 flex items-center justify-between">
          <h3 className="font-heading text-base font-semibold text-foreground">Chat settings</h3>
          <button onClick={onClose} aria-label="Close" className="text-muted-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Wallpaper */}
        <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Wallpaper
        </p>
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
        <div className="mb-6 grid grid-cols-4 gap-2.5">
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
        {err && <p className="-mt-3 mb-4 text-[12px] text-primary">{err}</p>}

        {/* Accent */}
        <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
          Accent colour
        </p>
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
        <p className="mt-4 text-[11px] leading-relaxed text-muted-foreground">
          Accent tints your message bubbles, buttons and links across the app. Wallpaper applies to chat
          screens only.
        </p>
      </div>
    </div>
  );
}
