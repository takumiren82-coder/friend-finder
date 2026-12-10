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
        // Adaptive polling: a message channel polls again ~300 ms after
        // the previous cycle finishes, so several open channels from one
        // phone legitimately reach a few polls/sec. 1800/min/IP covers
        // that and still blunts bulk scrapers.
        if (!ipRateLimitOk(request, "rt-poll", 1800)) {
          return Response.json({ events: [], presence: {} }, { status: 429 });
        }
        const be = await getBackend();
        if (!be) return Response.json({ events: [], presence: {} }, { status: 503 });
        const url = new URL(request.url);
        const channel = url.searchParams.get("channel") ?? "";
        const after = Number(url.searchParams.get("after") ?? 0) || 0;
        if (!channel) return Response.json({ events: [], presence: {} }, { status: 400 });
        const cutoff = Date.now() - 20_000;
        // Events + presence in parallel — sequential D1 round trips were
        // doubling this endpoint's latency (0.65–1.94 s observed live).
        const [{ results }, { results: pres }] = await Promise.all([
          be.db
            .prepare(`SELECT id, event, payload, sender FROM rt_events WHERE channel = ? AND id > ? ORDER BY id ASC LIMIT 100`)
            .bind(channel, after)
            .all<{ id: number; event: string; payload: string; sender: string }>(),
          be.db
            .prepare(`SELECT pkey, state FROM rt_presence WHERE channel = ? AND updated_at > ?`)
            .bind(channel, cutoff)
            .all<{ pkey: string; state: string }>(),
        ]);
        const events = results.map((r) => {
          let payload: unknown = {};
          try {
            payload = JSON.parse(r.payload);
          } catch {
            /* keep {} */
          }
          return { id: r.id, event: r.event, payload, from: r.sender };
        });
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
