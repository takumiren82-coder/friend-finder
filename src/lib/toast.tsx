// Tiny global toast system (Pass 3, 2026-12-08).
// Any component can call showToast("…") — the <ToastHost/> mounted in the
// hub layout listens for the window event and renders the stack. Gives the
// whole app consistent, immediate feedback for actions (copied, saved,
// reported, voted…) instead of silent state changes.
import { useEffect, useRef, useState } from "react";

const EVENT = "nealth-toast";

export function showToast(message: string) {
  try {
    window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: message }));
  } catch {
    /* ignore */
  }
}

interface ToastItem {
  id: number;
  message: string;
}

export function ToastHost() {
  const [items, setItems] = useState<ToastItem[]>([]);
  // Pass 12 (2026-12-10): dedupe — the same message fired repeatedly (e.g.
  // tapping a disabled-looking button again and again) used to stack up to
  // 3 identical pills on screen. Now an identical visible toast is kept
  // once and only its dismiss timer is refreshed.
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timersMap = timers.current;
    const onToast = (e: Event) => {
      const message = (e as CustomEvent<string>).detail;
      if (!message) return;
      const existing = timersMap.get(message);
      if (existing) {
        clearTimeout(existing);
        timersMap.set(
          message,
          setTimeout(() => {
            timersMap.delete(message);
            setItems((prev) => prev.filter((t) => t.message !== message));
          }, 2600),
        );
        return;
      }
      const id = Date.now() + Math.random();
      setItems((prev) => [...prev.slice(-2), { id, message }]);
      timersMap.set(
        message,
        setTimeout(() => {
          timersMap.delete(message);
          setItems((prev) => prev.filter((t) => t.id !== id));
        }, 2600),
      );
    };
    window.addEventListener(EVENT, onToast);
    return () => window.removeEventListener(EVENT, onToast);
  }, []);

  if (items.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-28 z-[120] flex flex-col items-center gap-2 px-6">
      {items.map((t) => (
        <div
          key={t.id}
          className="pop-in max-w-sm rounded-full border border-white/15 bg-black/85 px-4 py-2.5 text-center text-[13px] font-medium text-white shadow-2xl backdrop-blur-md"
        >
          {t.message}
        </div>
      ))}
    </div>
  );
}
