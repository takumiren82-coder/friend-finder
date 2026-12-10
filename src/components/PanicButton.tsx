import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useAccess } from "@/lib/access-context";
import { showToast } from "@/lib/toast";

// Feature E (Pass 12, 2026-12-10): user-pickable Panic button colours.
// Double-tap the button → this picker opens. The choice persists in
// localStorage. Red stays the default — a colour change is cosmetic
// ONLY; the button is never removable and its single-tap panic action
// is unchanged.
export const PANIC_COLORS = [
  { id: "red", label: "Emergency Red", from: "#ff2e3f", to: "#d31220" },
  { id: "purple", label: "Purple", from: "#c084fc", to: "#7c3aed" },
  { id: "pink", label: "Pink", from: "#f9a8d4", to: "#db2777" },
  { id: "blue", label: "Blue", from: "#7dd3fc", to: "#2563eb" },
  { id: "green", label: "Green", from: "#6ee7b7", to: "#059669" },
  { id: "amber", label: "Amber", from: "#fcd34d", to: "#d97706" },
] as const;
export type PanicColor = (typeof PANIC_COLORS)[number];
const PANIC_COLOR_KEY = "nealth_panic_color";

function readPanicColor(): PanicColor {
  try {
    const id = localStorage.getItem(PANIC_COLOR_KEY);
    return PANIC_COLORS.find((c) => c.id === id) ?? PANIC_COLORS[0];
  } catch {
    return PANIC_COLORS[0];
  }
}

export function PanicButton() {
  const navigate = useNavigate();
  const { revokeAccess } = useAccess();
  const [panicColor, setPanicColor] = useState<PanicColor>(() => readPanicColor());
  const [pickerOpen, setPickerOpen] = useState(false);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Never let a deferred panic fire after the button has unmounted.
  useEffect(
    () => () => {
      if (tapTimer.current) clearTimeout(tapTimer.current);
    },
    [],
  );
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    try {
      const raw = localStorage.getItem("nealth_panic_pos");
      if (raw) return JSON.parse(raw) as { x: number; y: number };
    } catch {
      /* ignore */
    }
    return { x: 0, y: 0 };
  });
  const dragging = useRef(false);
  const moved = useRef(false);
  const start = useRef({ x: 0, y: 0, px: 0, py: 0 });
  const posRef = useRef(pos);
  posRef.current = pos;

  useEffect(() => {
    if (pos.x === 0 && pos.y === 0) {
      setPos({ x: window.innerWidth - 90, y: window.innerHeight - 170 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const move = (clientX: number, clientY: number) => {
      if (!dragging.current) return;
      const dx = clientX - start.current.x;
      const dy = clientY - start.current.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved.current = true;
      const nx = Math.min(window.innerWidth - 78, Math.max(8, start.current.px + dx));
      const ny = Math.min(window.innerHeight - 78, Math.max(8, start.current.py + dy));
      setPos({ x: nx, y: ny });
    };
    const onMouseMove = (e: MouseEvent) => move(e.clientX, e.clientY);
    const onTouchMove = (e: TouchEvent) => move(e.touches[0].clientX, e.touches[0].clientY);
    const onUp = () => {
      if (dragging.current && !moved.current) {
        // Feature E: double-tap opens the colour picker. A single tap
        // keeps the panic action — deferred by one small double-tap
        // window (280ms) so the two gestures can be told apart. The
        // panic itself is unchanged and still fires on every plain tap.
        if (tapTimer.current) {
          clearTimeout(tapTimer.current);
          tapTimer.current = null;
          setPickerOpen(true);
        } else {
          tapTimer.current = setTimeout(() => {
            tapTimer.current = null;
            revokeAccess();
            navigate({ to: "/" });
          }, 280);
        }
      } else if (dragging.current && moved.current) {
        if (tapTimer.current) {
          clearTimeout(tapTimer.current);
          tapTimer.current = null;
        }
        // Persist the dragged position so it stays where the user left it.
        try {
          localStorage.setItem("nealth_panic_pos", JSON.stringify(posRef.current));
        } catch {
          /* ignore */
        }
      }
      dragging.current = false;
    };
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("mouseup", onUp);
    window.addEventListener("touchend", onUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("mouseup", onUp);
      window.removeEventListener("touchend", onUp);
    };
  }, [navigate, revokeAccess]);

  const onDown = (clientX: number, clientY: number) => {
    dragging.current = true;
    moved.current = false;
    start.current = { x: clientX, y: clientY, px: pos.x, py: pos.y };
  };

  return (
    <>
    <button
      aria-label="Panic alert — double-tap for colour"
      onMouseDown={(e) => onDown(e.clientX, e.clientY)}
      onTouchStart={(e) => onDown(e.touches[0].clientX, e.touches[0].clientY)}
      style={{
        left: pos.x,
        top: pos.y,
        // Theme-adaptive: the ring and outer glow take the active theme's
        // accent (violet on Default, purple on Purple Premium, pink on
        // Pink Premium) while the emergency-red core stays recognisable.
        boxShadow: `0 8px 24px -6px ${panicColor.from}b3, 0 0 0 2px var(--gold), 0 0 22px -2px var(--gold)`,
      }}
      className="fixed z-50 flex h-14 w-14 touch-none select-none flex-col items-center justify-center rounded-full text-center"
    >
      <span
        className="absolute inset-0 rounded-full"
        style={{
          background: `linear-gradient(135deg, ${panicColor.from} 0%, ${panicColor.to} 100%)`,
        }}
      />
      <span
        className="pointer-events-none absolute -inset-1 rounded-full opacity-25"
        style={{ background: "radial-gradient(circle, var(--gold) 0%, transparent 70%)" }}
      />
      <span className="relative z-10 font-heading text-[8.5px] font-extrabold leading-tight tracking-wide text-white">
        PANIC
        <br />
        ALERT
      </span>
    </button>
    {/* Feature E: colour picker — opens on double-tap only. Picking a
        colour saves it (localStorage) and closes; the panic action is
        never part of this menu and the button can never be hidden. */}
    {pickerOpen && (
      <div
        className="fixed z-[60] w-60 rounded-3xl border border-white/10 bg-[#0c0c11]/95 p-4 shadow-2xl backdrop-blur-xl"
        style={{
          left: Math.min(
            Math.max(8, pos.x - 176),
            (typeof window !== "undefined" ? window.innerWidth : 360) - 248,
          ),
          top: pos.y > 280 ? pos.y - 216 : pos.y + 70,
        }}
      >
        <div className="mb-3 flex items-center justify-between">
          <p className="text-[13.5px] font-semibold text-white">Panic Button ka Color</p>
          <button
            type="button"
            aria-label="Band karo"
            onClick={() => setPickerOpen(false)}
            className="press flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/80"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {PANIC_COLORS.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => {
                setPanicColor(c);
                try {
                  localStorage.setItem(PANIC_COLOR_KEY, c.id);
                } catch {
                  /* ignore */
                }
                setPickerOpen(false);
                showToast(`Panic button ka color: ${c.label}`);
              }}
              className="press flex flex-col items-center gap-1.5"
            >
              <span
                className={`h-11 w-11 rounded-full ${
                  panicColor.id === c.id ? "ring-2 ring-white ring-offset-2 ring-offset-black" : "ring-1 ring-white/25"
                }`}
                style={{ background: `linear-gradient(135deg, ${c.from} 0%, ${c.to} 100%)` }}
              />
              <span className="text-[10px] font-medium text-white/70">{c.label}</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-snug text-white/45">
          Single tap = Panic, pehle jaisa hi chalega. Ye sirf button ka rang hai — button kabhi
          hide nahi hota.
        </p>
      </div>
    )}
    </>
  );
}