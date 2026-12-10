import { createFileRoute } from "@tanstack/react-router";
import { getBackend, listFileRows } from "@/lib/backend.server";
import { ipRateLimitOk } from "@/lib/ratelimit";

// Emulates Supabase Storage `list(prefix)`: immediate children of the
// prefix — folders come back with id=null, files with their metadata.
export const Route = createFileRoute("/api/files/list")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!ipRateLimitOk(request, "files-list", 300)) {
          return Response.json({ data: null, error: { message: "Too many requests" } }, { status: 429 });
        }
        const be = await getBackend();
        if (!be) return Response.json({ data: null, error: { message: "Backend unavailable" } }, { status: 503 });
        let body: { bucket?: string; prefix?: string; limit?: number; sortBy?: { column?: string; order?: string } };
        try {
          body = await request.json();
        } catch {
          return Response.json({ data: null, error: { message: "Bad JSON" } }, { status: 400 });
        }
        const bucket = body.bucket ?? "";
        const prefix = (body.prefix ?? "").replace(/\/+$/, "");
        // An empty prefix would enumerate EVERY file in the bucket (paths
        // embed room + user id). The app always lists within a room
        // (gallery.ts), so require at least that scope.
        if (!prefix || prefix.includes("..")) {
          return Response.json({ data: null, error: { message: "Prefix required" } }, { status: 400 });
        }
        const rows = await listFileRows(be.db, bucket);
        const folders = new Map<string, string>();
        const files: Array<Record<string, unknown>> = [];
        for (const r of rows) {
          if (prefix && !r.path.startsWith(prefix + "/")) continue;
          const rest = prefix ? r.path.slice(prefix.length + 1) : r.path;
          const slash = rest.indexOf("/");
          if (slash === -1) {
            files.push({
              name: r.name,
              id: r.path,
              created_at: r.created_at,
              updated_at: r.created_at,
              metadata: { size: r.size, mimetype: r.content_type },
            });
          } else {
            const folder = rest.slice(0, slash);
            const prev = folders.get(folder);
            if (!prev || r.created_at > prev) folders.set(folder, r.created_at);
          }
        }
        const desc = body.sortBy?.order !== "asc";
        files.sort((a, b) =>
          desc
            ? String(b.created_at).localeCompare(String(a.created_at))
            : String(a.created_at).localeCompare(String(b.created_at)),
        );
        const limited = files.slice(0, Math.min(body.limit ?? 1000, 1000));
        const folderEntries = [...folders.entries()].map(([name, created]) => ({
          name,
          id: null,
          created_at: created,
          updated_at: created,
          metadata: null,
        }));
        return Response.json({ data: [...folderEntries, ...limited], error: null });
      },
    },
  },
});
