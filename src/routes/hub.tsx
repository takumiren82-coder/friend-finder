import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Delete, Lock } from "lucide-react";
import { PanicButton } from "@/components/PanicButton";
import { IncomingCallHost } from "@/components/IncomingCallHost";
import { Alafi } from "@/components/Alafi";
import { useAccess } from "@/lib/access-context";
import { applyStoredAccent } from "@/lib/chat-theme";
import { ToastHost, showToast } from "@/lib/toast";
import { applyUiPrefs, hashPin, isUnlocked, setUnlocked, useUiPrefs } from "@/lib/prefs";

export const Route = createFileRoute("/hub")({
  component: HubLayout,
});

function HubLayout() {
  const { privateAccessGranted } = useAccess();
  const navigate = useNavigate();
  const [prefs] = useUiPrefs();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [lockDismissed, setLockDismissed] = useState<boolean>(() => isUnlocked());

  // Restore the user's saved chat accent (chat-theme) for the whole hub.
  useEffect(() => {
    applyStoredAccent();
  }, []);

  // Apply comfort prefs (text size, motion, contrast) app-wide, live.
  useEffect(() => {
    applyUiPrefs(prefs);
  }, [prefs]);

  // Haptic tap feedback: one tiny vibration when a button / .press element
  // is tapped, only when the user turned haptics on in Settings.
  useEffect(() => {
    if (!prefs.haptics || typeof window === "undefined") return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("button, .press, a, [role='switch']")) {
        try {
          navigator.vibrate?.(10);
        } catch {
          /* ignore */
        }
      }
    };
    window.addEventListener("pointerdown", onDown);
    return () => window.removeEventListener("pointerdown", onDown);
  }, [prefs.haptics]);

  // GUARD: without granted access (default false, or after refresh), redirect
  // instantly to the article list. Children never render.
  useEffect(() => {
    if (!privateAccessGranted) {
      navigate({ to: "/", replace: true });
    }
  }, [privateAccessGranted, navigate]);

  // Disable the browser back button while inside the Private Hub.
  useEffect(() => {
    if (!privateAccessGranted || typeof window === "undefined") return;
    history.pushState(null, "", location.href);
    const onPop = () => history.pushState(null, "", location.href);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [privateAccessGranted]);

  if (!privateAccessGranted) return null;

  const locked = prefs.appLock && !!prefs.pinHash && !lockDismissed && !isUnlocked();

  return (
    // Fixed-height shell (2026-12-08 sticky-nav fix): the shell never
    // scrolls — only the content region below scrolls, and the BottomNav
    // (position:fixed, rendered by each screen) stays pinned to the
    // viewport bottom at all times, Instagram-style. The page wrapper
    // must NOT carry a transform (see .page-in note in styles.css) or
    // fixed positioning breaks again.
    <div className="flex h-dvh flex-col overflow-hidden bg-background">
      <div
        key={pathname}
        data-hub-scroll
        className="page-in min-h-0 flex-1 overflow-y-auto overflow-x-clip overscroll-contain"
      >
        <Outlet />
      </div>
      <PanicButton />
      {/* Global incoming-call listener: rings on every hub screen. */}
      <IncomingCallHost />
      <Alafi />
      <ToastHost />
      {locked && (
        <PinLockOverlay
          pinHash={prefs.pinHash!}
          onUnlock={() => {
            setUnlocked();
            setLockDismissed(true);
            showToast("Unlocked");
          }}
        />
      )}
    </div>
  );
}

/** Full-screen PIN pad shown when App Lock is on (session-only unlock). */
function PinLockOverlay({ pinHash, onUnlock }: { pinHash: string; onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState(false);
  const [shakeX, setShakeX] = useState(0);

  // Little horizontal shake when the wrong PIN is completed.
  useEffect(() => {
    if (!error) return;
    const steps = [-9, 9, -6, 6, -3, 0];
    let i = 0;
    const id = setInterval(() => {
      setShakeX(steps[Math.min(i, steps.length - 1)]);
      i += 1;
      if (i >= steps.length) clearInterval(id);
    }, 45);
    return () => clearInterval(id);
  }, [error]);

  const press = (d: string) => {
    setError(false);
    if (pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) {
      if (hashPin(next) === pinHash) {
        onUnlock();
      } else {
        setError(true);
        setTimeout(() => setPin(""), 320);
      }
    }
  };

  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"];

  return (
    <div className="fixed inset-0 z-[200] flex flex-col items-center justify-center bg-background px-8">
      <span
        className="flex h-14 w-14 items-center justify-center rounded-2xl"
        style={{ background: "color-mix(in oklab, var(--gold) 14%, transparent)", color: "var(--gold-bright)" }}
      >
        <Lock className="h-6 w-6" />
      </span>
      <p className="font-heading mt-5 text-[26px] font-black tracking-[0.3em]">NEALTH</p>
      <p className="mt-1.5 text-[13.5px] text-muted-foreground">Enter your 4-digit PIN to unlock</p>

      <div
        className="mt-7 flex items-center gap-3.5 transition-transform duration-75"
        style={{ transform: `translateX(${shakeX}px)` }}
      >
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="h-3.5 w-3.5 rounded-full border transition-colors"
            style={{
              borderColor: error ? "#e5484d" : "var(--gold)",
              background: error ? "#e5484d" : i < pin.length ? "var(--gold)" : "transparent",
            }}
          />
        ))}
      </div>
      <p className="mt-3 h-5 text-[13px] font-medium text-[#ff6b70]">{error ? "Wrong PIN — try again" : ""}</p>

      <div className="mt-4 grid w-full max-w-[280px] grid-cols-3 gap-3">
        {keys.map((k) => {
          if (k === "clear" || k === "back") {
            return (
              <button
                key={k}
                type="button"
                aria-label={k === "clear" ? "Clear PIN" : "Backspace"}
                onClick={() => {
                  setError(false);
                  setPin(k === "clear" ? "" : pin.slice(0, -1));
                }}
                className="press flex h-14 items-center justify-center rounded-full text-[13px] font-semibold text-muted-foreground"
              >
                {k === "clear" ? "Clear" : <Delete className="h-5 w-5" />}
              </button>
            );
          }
          return (
            <button
              key={k}
              type="button"
              onClick={() => press(k)}
              className="press flex h-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] font-heading text-[22px] font-semibold"
            >
              {k}
            </button>
          );
        })}
      </div>
    </div>
  );
}
