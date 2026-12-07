import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

interface Props {
  url: string;
  name?: string;
  onClose: () => void;
}

/**
 * Full-screen profile-photo viewer: dark backdrop, pinch / wheel zoom,
 * drag to pan while zoomed, double-tap to toggle zoom, close on backdrop
 * tap or the X button. One reusable component for every avatar in the app.
 */
export function AvatarViewer({ url, name, onClose }: Props) {
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinchDist = useRef<number | null>(null);
  const lastTap = useRef(0);
  const moved = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const clampPan = (x: number, y: number, s: number) => {
    const maxX = (window.innerWidth * (s - 1)) / 2;
    const maxY = (window.innerHeight * (s - 1)) / 2;
    return {
      x: Math.min(maxX, Math.max(-maxX, x)),
      y: Math.min(maxY, Math.max(-maxY, y)),
    };
  };

  const setZoom = (s: number, cx?: number, cy?: number) => {
    const next = Math.min(4, Math.max(1, s));
    setScale(next);
    if (next === 1) setPos({ x: 0, y: 0 });
    else if (cx !== undefined && cy !== undefined) setPos((p) => clampPan(p.x, p.y, next));
  };

  const onWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    setZoom(scale + (e.deltaY < 0 ? 0.25 : -0.25));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved.current = false;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinchDist.current = Math.hypot(a.x - b.x, a.y - b.y);
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    const prev = pointers.current.get(e.pointerId)!;
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) moved.current = true;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2 && pinchDist.current) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      setZoom(scale * (d / pinchDist.current));
      pinchDist.current = d;
    } else if (pointers.current.size === 1 && scale > 1) {
      setPos((p) => clampPan(p.x + dx, p.y + dy, scale));
    }
  };

  const endPointer = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinchDist.current = null;
  };

  const onClick = (e: React.MouseEvent) => {
    // Backdrop tap closes — but not after a pan/pinch, and not on the image
    // itself unless we're at 1x and it was a clean double-tap check.
    if (moved.current) return;
    if ((e.target as HTMLElement).dataset.backdrop === "1") onClose();
  };

  const onDoubleClick = () => setZoom(scale > 1 ? 1 : 2.5);

  return (
    <div
      data-backdrop="1"
      onClick={onClick}
      className="animate-fade-in fixed inset-0 z-[95] flex items-center justify-center bg-black/95 backdrop-blur-sm"
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 py-4">
        <span className="max-w-[70%] truncate font-heading text-sm font-semibold text-white">
          {name ?? ""}
        </span>
        <button
          onClick={onClose}
          aria-label="Close"
          className="pointer-events-auto flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <img
        src={url}
        alt={name ?? "Profile photo"}
        draggable={false}
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onDoubleClick={onDoubleClick}
        className="max-h-[86vh] max-w-[92vw] select-none rounded-xl object-contain"
        style={{
          transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})`,
          touchAction: "none",
          cursor: scale > 1 ? "grab" : "zoom-in",
        }}
      />
      <span className="pointer-events-none absolute inset-x-0 bottom-5 text-center text-[11px] text-white/50">
        Pinch or scroll to zoom · Double-tap to reset
      </span>
    </div>
  );
}
