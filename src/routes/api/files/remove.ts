import { createFileRoute } from "@tanstack/react-router";
import { fileKey, getBackend } from "@/lib/backend.server";
import { ipRateLimitOk } from "@/lib/ratelimit";

// Delete files from KV + the D1 index (Supabase Storage `remove` shape).
export const Route = createFileRoute("/api/files/remove")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!ipRateLimitOk(request, "files-remove", 60)) {
          return Response.json({ data: null, error: { message: "Too many requests" } }, { status: 429 });
        }
        const be = await getBackend();
        if (!be) return Response.json({ data: null, error: { message: "Backend unavailable" } }, { status: 503 });
        let body: { bucket?: string; paths?: string[] };
        try {
          body = await request.json();
        } catch {
          return Response.json({ data: null, error: { message: "Bad JSON" } }, { status: 400 });
        }
        const bucket = body.bucket ?? "";
        const paths = (body.paths ?? []).filter((p) => p && !p.includes("..")).slice(0, 100);
        try {
          for (const p of paths) {
            await be.kv.delete(fileKey(bucket, p));
            await be.db
              .prepare(`DELETE FROM files WHERE bucket = ? AND path = ?`)
              .bind(bucket, p)
              .run();
          }
          return Response.json({ data: [], error: null });
        } catch (e) {
          console.error("[files] remove failed:", e instanceof Error ? e.message : e);
          return Response.json(
            { data: null, error: { message: "Remove failed" } },
            { status: 500 },
          );
        }
      },
    },
  },
});
