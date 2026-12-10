// Tiny global toast system (Pass 3, 2026-12-08).
// Any component can call showToast("…") — the <ToastHost/> mounted in the
// hub layout listens for the window event and renders the stack. Gives the
// whole app consistent, immediate feedback for actions (copied, saved,
// reported, voted…) instead of silent state changes.
import { useEffect, useState } from "react";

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

  useEffect(() => {
    const onToast = (e: Event) => {
      const message = (e as CustomEvent<string>).detail;
      if (!message) return;
      const id = Date.now() + Math.random();
      setItems((prev) => [...prev.slice(-2), { id, message }]);
      setTimeout(() => {
        setItems((prev) => prev.filter((t) => t.id !== id));
      }, 2600);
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
