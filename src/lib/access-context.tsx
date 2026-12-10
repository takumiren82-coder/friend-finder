import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { clearUnlocked } from "@/lib/prefs";

// Memory-only access flag for the Private Hub.
// IMPORTANT: this state lives in React memory ONLY. It is never written to
// localStorage, sessionStorage, or cookies — so a browser refresh clears it
// and privateAccessGranted resets to false automatically.
interface AccessContextValue {
  privateAccessGranted: boolean;
  grantAccess: () => void;
  revokeAccess: () => void;
}

const AccessContext = createContext<AccessContextValue | undefined>(undefined);

export function AccessProvider({ children }: { children: ReactNode }) {
  const [privateAccessGranted, setGranted] = useState(false); // always FALSE by default
  // Pass 12 (2026-12-10): grant/revoke also reset the PIN session-unlock.
  // Grant happens ONLY at the gate (never inside the hub), so clearing here
  // means every fresh hub entry asks the PIN again; revoke (Panic exit)
  // re-arms it the moment the hub is left.
  const grantAccess = useCallback(() => {
    clearUnlocked();
    setGranted(true);
  }, []);
  const revokeAccess = useCallback(() => {
    clearUnlocked();
    setGranted(false);
  }, []);
  return (
    <AccessContext.Provider value={{ privateAccessGranted, grantAccess, revokeAccess }}>
      {children}
    </AccessContext.Provider>
  );
}

export function useAccess() {
  const ctx = useContext(AccessContext);
  if (!ctx) throw new Error("useAccess must be used within an AccessProvider");
  return ctx;
}