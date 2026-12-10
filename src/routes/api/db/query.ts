import { createFileRoute } from "@tanstack/react-router";
import { getBackend, runQuery, type QuerySpec } from "@/lib/backend.server";
import { ipRateLimitOk } from "@/lib/ratelimit";

// Generic table endpoint backing the compat client in src/lib/supabase.ts.
// The query spec is validated against a strict table/column allowlist in
// backend.server.ts; all values are bound parameters.
export const Route = createFileRoute("/api/db/query")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Legit use is a handful of queries per screen + adaptive change
        // polling (a message channel re-polls ~300 ms after each cycle,
        // 2 queries per cycle, several channels per phone). 1800/min/IP
        // covers that and still only bites bulk scrapers.
        if (!ipRateLimitOk(request, "db-query", 1800)) {
          return Response.json(
            { data: null, error: { message: "Too many requests" } },
            { status: 429 },
          );
        }
        const be = await getBackend();
        if (!be) {
          return Response.json(
            { data: null, error: { message: "Backend storage is not available on this deploy." } },
            { status: 503 },
          );
        }
        let spec: QuerySpec;
        try {
          spec = (await request.json()) as QuerySpec;
        } catch {
          return Response.json({ data: null, error: { message: "Bad JSON" } }, { status: 400 });
        }
        const { data, error } = await runQuery(be.db, spec);
        return Response.json({ data, error: error ? { message: error } : null });
      },
    },
  },
});
