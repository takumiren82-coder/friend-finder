import { createFileRoute } from "@tanstack/react-router";
import { getBackend } from "@/lib/backend.server";
import { ipRateLimitOk } from "@/lib/ratelimit";

export const Route = createFileRoute("/api/rt/untrack")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!ipRateLimitOk(request, "rt-untrack", 300)) {
          return Response.json({ ok: false }, { status: 429 });
        }
        const be = await getBackend();
        if (!be) return Response.json({ ok: false }, { status: 503 });
        let body: { channel?: string; key?: string };
        try {
          body = await request.json();
        } catch {
          return Response.json({ ok: false }, { status: 400 });
        }
        if (body.channel && body.key) {
          await be.db
            .prepare(`DELETE FROM rt_presence WHERE channel = ? AND pkey = ?`)
            .bind(body.channel, body.key)
            .run();
        }
        return Response.json({ ok: true });
      },
    },
  },
});
