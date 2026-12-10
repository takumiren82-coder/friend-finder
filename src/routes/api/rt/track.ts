import { createFileRoute } from "@tanstack/react-router";
import { getBackend } from "@/lib/backend.server";
import { ipRateLimitOk } from "@/lib/ratelimit";

// Presence state is a small identity blob (name/id/flags) — cap it so the
// presence table can't be used as free bulk storage.
const MAX_STATE_CHARS = 4_000;

// Presence heartbeat: clients re-POST their state every few seconds while
// subscribed; poll drops entries older than 20 s.
export const Route = createFileRoute("/api/rt/track")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Heartbeats are one POST per few seconds per channel; 600/min/IP
        // covers many simultaneous channels and only bites floods.
        if (!ipRateLimitOk(request, "rt-track", 600)) {
          return Response.json({ ok: false }, { status: 429 });
        }
        const be = await getBackend();
        if (!be) return Response.json({ ok: false }, { status: 503 });
        let body: { channel?: string; key?: string; state?: unknown };
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false }, { status: 400 });
        }
        if (!body.channel || !body.key) return Response.json({ ok: false }, { status: 400 });
        if (JSON.stringify(body.state ?? {}).length > MAX_STATE_CHARS) {
          return Response.json({ ok: false }, { status: 413 });
        }
        await be.db
          .prepare(
            `INSERT INTO rt_presence (channel, pkey, state, updated_at) VALUES (?, ?, ?, ?)
             ON CONFLICT (channel, pkey) DO UPDATE SET state = excluded.state, updated_at = excluded.updated_at`,
          )
          .bind(body.channel, body.key, JSON.stringify(body.state ?? {}), Date.now())
          .run();
        return Response.json({ ok: true });
      },
    },
  },
});
