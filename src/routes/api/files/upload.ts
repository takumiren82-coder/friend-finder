import { createFileRoute } from "@tanstack/react-router";
import { fileKey, getBackend } from "@/lib/backend.server";
import { ipRateLimitOk } from "@/lib/ratelimit";

// Upload one file blob: body is the raw file, bucket/path come as query
// params (paths contain slashes, so they travel encoded, not in the URL path).
// Blob goes to KV, index row to D1. KV values cap at 25 MB.
const MAX_BYTES = 25 * 1024 * 1024;
// Active-content types are refused outright: a stored file is later served
// from this app's own origin, so an uploaded HTML/SVG/script file would
// otherwise become a stored-XSS payload (see files/get.ts, which also
// forces safe serving types as defence in depth).
const BLOCKED_TYPES = [
  "text/html",
  "application/xhtml+xml",
  "image/svg+xml",
  "text/javascript",
  "application/javascript",
  "application/x-javascript",
  "text/x-html",
];
export const Route = createFileRoute("/api/files/upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!ipRateLimitOk(request, "files-upload", 60)) {
          return Response.json({ data: null, error: { message: "Too many requests" } }, { status: 429 });
        }
        const be = await getBackend();
        if (!be) return Response.json({ data: null, error: { message: "Backend unavailable" } }, { status: 503 });
        const url = new URL(request.url);
        const bucket = url.searchParams.get("bucket") ?? "";
        const path = url.searchParams.get("path") ?? "";
        if (!/^[a-z0-9_-]+$/i.test(bucket) || !path || path.includes("..")) {
          return Response.json({ data: null, error: { message: "Bad bucket or path" } }, { status: 400 });
        }
        const declaredType = (request.headers.get("content-type") ?? "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        if (BLOCKED_TYPES.includes(declaredType)) {
          return Response.json({ data: null, error: { message: "File type not allowed" } }, { status: 415 });
        }
        const declaredLen = Number(request.headers.get("content-length") ?? 0);
        if (declaredLen > MAX_BYTES) {
          return Response.json({ data: null, error: { message: "File too large" } }, { status: 413 });
        }
        try {
          const buf = await request.arrayBuffer();
          if (buf.byteLength > MAX_BYTES) {
            return Response.json({ data: null, error: { message: "File too large" } }, { status: 413 });
          }
          await be.kv.put(fileKey(bucket, path), buf);
          const name = path.split("/").pop() ?? path;
          const contentType = request.headers.get("content-type");
          await be.db
            .prepare(
              `INSERT INTO files (bucket, path, name, size, content_type, created_at)
               VALUES (?, ?, ?, ?, ?, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
               ON CONFLICT (bucket, path) DO UPDATE SET
                 size = excluded.size, content_type = excluded.content_type,
                 created_at = excluded.created_at`,
            )
            .bind(bucket, path, name, buf.byteLength, contentType)
            .run();
          return Response.json({ data: { path }, error: null });
        } catch (e) {
          console.error("[files] upload failed:", e instanceof Error ? e.message : e);
          return Response.json(
            { data: null, error: { message: "Upload failed" } },
            { status: 500 },
          );
        }
      },
    },
  },
});
