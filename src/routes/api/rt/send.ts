import { createFileRoute } from "@tanstack/react-router";
import { getBackend } from "@/lib/backend.server";
import { ipRateLimitOk } from "@/lib/ratelimit";

// Broadcast payloads are signalling/chat-sized. Anything bigger is abuse
// (rows land in D1 and are fanned out to every poller on the channel).
const MAX_PAYLOAD_CHARS = 64_000;

// Realtime broadcast, polling edition: an event is a row in rt_events that
// subscribed clients pick up on their next poll (see rt/poll). Old events
// are pruned opportunistically — broadcasts are ephemeral by nature.
export const Route = createFileRoute("/api/rt/send")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!ipRateLimitOk(request, "rt-send", 600)) {
          return Response.json({ ok: false }, { status: 429 });
        }
        const be = await getBackend();
        if (!be) return Response.json({ ok: false }, { status: 503 });
        let body: { channel?: string; event?: string; payload?: unknown; from?: string };
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false }, { status: 400 });
        }
        if (!body.channel || !body.event) return Response.json({ ok: false }, { status: 400 });
        if (body.channel.length > 200 || body.event.length > 100) {
          return Response.json({ ok: false }, { status: 400 });
        }
        if (JSON.stringify(body.payload ?? {}).length > MAX_PAYLOAD_CHARS) {
          return Response.json({ ok: false }, { status: 413 });
        }
        const now = Date.now();
        await be.db
          .prepare(`INSERT INTO rt_events (channel, event, payload, sender, created_at) VALUES (?, ?, ?, ?, ?)`)
          .bind(body.channel, body.event, JSON.stringify(body.payload ?? {}), body.from ?? "", now)
          .run();
        if (Math.random() < 0.05) {
          await be.db.prepare(`DELETE FROM rt_events WHERE created_at < ?`).bind(now - 5 * 60_000).run();
        }
        return Response.json({ ok: true });
      },
    },
  },
});
