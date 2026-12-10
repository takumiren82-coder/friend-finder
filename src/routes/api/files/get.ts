import { createFileRoute } from "@tanstack/react-router";
import { fileKey, getBackend } from "@/lib/backend.server";

// Serve a stored file (the compat client's getPublicUrl points here).
// Supports HTTP Range so gallery videos can stream/seek.
//
// Stored-XSS defence: the uploader chose the stored content type, so it is
// NOT trusted. Only known inert media types are served inline with their
// real type; everything else is forced to application/octet-stream with
// an attachment disposition. Every response also carries
// `content-security-policy: sandbox` + `nosniff`, so even a direct
// top-level navigation to a stored file can never execute script in this
// app's origin. (Subresource loads — <img>, <video>, <audio> — are
// unaffected by the sandbox header.)
const INLINE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/heic",
  "image/heif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "audio/mp4",
  "audio/aac",
]);

function safeServing(stored: string | null): { type: string; attachment: boolean } {
  const t = (stored ?? "").split(";")[0].trim().toLowerCase();
  if (INLINE_TYPES.has(t)) return { type: t, attachment: false };
  return { type: "application/octet-stream", attachment: true };
}

const FILE_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "sandbox",
};

export const Route = createFileRoute("/api/files/get")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const be = await getBackend();
        if (!be) return new Response("Backend unavailable", { status: 503 });
        const url = new URL(request.url);
        const bucket = url.searchParams.get("bucket") ?? "";
        const path = url.searchParams.get("path") ?? "";
        if (!bucket || !path || path.includes("..")) return new Response("Bad path", { status: 400 });
        const buf = await be.kv.get(fileKey(bucket, path), "arrayBuffer");
        if (!buf) return new Response("Not found", { status: 404 });
        const row = await be.db
          .prepare(`SELECT content_type FROM files WHERE bucket = ? AND path = ?`)
          .bind(bucket, path)
          .first<{ content_type: string | null }>();
        const { type, attachment } = safeServing(row?.content_type ?? null);
        const extraHeaders: Record<string, string> = { ...FILE_HEADERS };
        if (attachment) extraHeaders["content-disposition"] = "attachment";
        const total = buf.byteLength;
        const range = request.headers.get("range");
        if (range) {
          const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
          if (m) {
            const start = m[1] ? parseInt(m[1], 10) : 0;
            const end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
            if (start <= end && start < total) {
              return new Response(buf.slice(start, end + 1), {
                status: 206,
                headers: {
                  ...extraHeaders,
                  "content-type": type,
                  "content-length": String(end - start + 1),
                  "content-range": `bytes ${start}-${end}/${total}`,
                  "accept-ranges": "bytes",
                },
              });
            }
          }
        }
        return new Response(buf, {
          status: 200,
          headers: {
            ...extraHeaders,
            "content-type": type,
            "content-length": String(total),
            "accept-ranges": "bytes",
            "cache-control": "public, max-age=3600",
          },
        });
      },
    },
  },
});
