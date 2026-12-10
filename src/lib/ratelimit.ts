// Tiny in-isolate fixed-window rate limiter for the Worker's API routes and
// server functions.
//
// Workers isolates are ephemeral and per-PoP, so this is NOT a global quota —
// it blunts bulk scraping / credit-burning floods from a single IP without
// any extra infrastructure (no KV/D1 writes per request). A determined
// attacker rotating IPs can exceed it; the real fix for the AI endpoints is
// authenticated quotas, which needs real user accounts (see
// SECURITY-AUDIT-2026-12-08.md, residual risks).
//
// The module is pure in-memory state, so it is safe to import from server
// function files; the counters only ever run inside the Worker isolate.

interface Window {
  count: number;
  resetAt: number;
}

const windows = new Map<string, Window>();
const MAX_KEYS = 10_000;

function sweep(now: number): void {
  if (windows.size < MAX_KEYS) return;
  for (const [k, w] of windows) {
    if (w.resetAt <= now) windows.delete(k);
  }
}

/** Returns true when the call is allowed, false when the limit is hit. */
export function rateLimitOk(bucket: string, key: string, limit: number, windowMs = 60_000): boolean {
  const now = Date.now();
  sweep(now);
  const id = `${bucket}:${key}`;
  const w = windows.get(id);
  if (!w || w.resetAt <= now) {
    windows.set(id, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (w.count >= limit) return false;
  w.count += 1;
  return true;
}

/** Best-effort client IP: Cloudflare's header first, then XFF. */
export function clientIpFromHeaders(get: (name: string) => string | null | undefined): string {
  const cf = get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return "unknown";
}

export function clientIp(request: Request): string {
  return clientIpFromHeaders((n) => request.headers.get(n));
}

export function ipRateLimitOk(request: Request, bucket: string, limit: number): boolean {
  return rateLimitOk(bucket, clientIp(request), limit);
}

/**
 * Rate-limit check for TanStack server functions, whose handlers have no
 * Request parameter. Reads the current request via a dynamic import of the
 * server-only request accessor so this module stays safe to import from
 * .functions.ts files (whose non-handler code also ships to the client).
 * Fails OPEN (returns true) if the request can't be determined — a limiter
 * bug must never take the app's AI features down with it.
 */
export async function serverFnRateLimitOk(bucket: string, limit: number): Promise<boolean> {
  try {
    const mod = (await import("@tanstack/react-start/server")) as {
      getRequest?: () => Request;
    };
    const req = mod.getRequest?.();
    if (!req) return true;
    return ipRateLimitOk(req, bucket, limit);
  } catch {
    return true;
  }
}
