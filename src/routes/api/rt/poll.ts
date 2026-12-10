import { createFileRoute } from "@tanstack/react-router";
import { getBackend } from "@/lib/backend.server";
import { ipRateLimitOk } from "@/lib/ratelimit";

// One poll returns (a) broadcast events newer than `after` for the channel
// and (b) the channel's live presence map (entries heartbeat-refreshed
// within the last 20 s), shaped like Supabase's presenceState():
// { key: [state, ...] }.
export const Route = createFileRoute("/api/rt/poll")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // One poll per ~900 ms per subscribed channel is the design;
        // 900/min/IP leaves room for several channels at once.
        if (!ipRateLimitOk(request, "rt-poll", 900)) {
          return Response.json({ events: [], presence: {} }, { status: 429 });
        }
        const be = await getBackend();
        if (!be) return Response.json({ events: [], presence: {} }, { status: 503 });
        const url = new URL(request.url);
        const channel = url.searchParams.get("channel") ?? "";
        const after = Number(url.searchParams.get("after") ?? 0) || 0;
        if (!channel) return Response.json({ events: [], presence: {} }, { status: 400 });
        const { results } = await be.db
          .prepare(`SELECT id, event, payload, sender FROM rt_events WHERE channel = ? AND id > ? ORDER BY id ASC LIMIT 100`)
          .bind(channel, after)
          .all<{ id: number; event: string; payload: string; sender: string }>();
        const events = results.map((r) => {
          let payload: unknown = {};
          try {
            payload = JSON.parse(r.payload);
          } catch {
            /* keep {} */
          }
          return { id: r.id, event: r.event, payload, from: r.sender };
        });
        const cutoff = Date.now() - 20_000;
        const { results: pres } = await be.db
          .prepare(`SELECT pkey, state FROM rt_presence WHERE channel = ? AND updated_at > ?`)
          .bind(channel, cutoff)
          .all<{ pkey: string; state: string }>();
        const presence: Record<string, unknown[]> = {};
        for (const p of pres) {
          let state: unknown = {};
          try {
            state = JSON.parse(p.state);
          } catch {
            /* keep {} */
          }
          (presence[p.pkey] ??= []).push(state);
        }
        return Response.json({ events, presence });
      },
    },
  },
});
