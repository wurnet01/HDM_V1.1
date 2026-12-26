import { getSql } from "@/lib/db";
import { MEDIA_KINDS, type MediaKind, verifyMediaSignature } from "./media-url.server";

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

function notFound() {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
}

async function loadDataUrl(kind: MediaKind, id: string): Promise<string | null> {
  const sql = await getSql();
  if (kind === "post" || kind === "story") {
    const numeric = Number(id);
    if (!Number.isInteger(numeric) || numeric <= 0) return null;
    const rows =
      kind === "post"
        ? await sql<{ url: string | null }>`select url from post_media where id = ${numeric} limit 1`
        : await sql<{ url: string | null }>`select media_url as url from stories where id = ${numeric} limit 1`;
    return rows[0]?.url ?? null;
  }
  const rows =
    kind === "avatar"
      ? await sql<{ url: string | null }>`select avatar_url as url from profiles where user_id = ${id} limit 1`
      : await sql<{ url: string | null }>`select cover_url as url from profiles where user_id = ${id} limit 1`;
  return rows[0]?.url ?? null;
}

export async function serveMedia(request: Request, rawKind: string, rawId: string): Promise<Response> {
  if (!MEDIA_KINDS.has(rawKind as MediaKind)) return notFound();
  const kind = rawKind as MediaKind;
  const id = decodeURIComponent(rawId);
  const params = new URL(request.url).searchParams;
  const version = params.get("v") ?? "";
  const exp = params.get("e") ?? "";
  const sig = params.get("s") ?? "";
  if (!verifyMediaSignature(kind, id, version, exp, sig)) {
    return new Response("Forbidden", { status: 403, headers: { "Cache-Control": "no-store" } });
  }

  const dataUrl = await loadDataUrl(kind, id);
  const match = dataUrl ? /^data:([a-z0-9.+/-]+);base64,/i.exec(dataUrl) : null;
  if (!dataUrl || !match) return notFound();
  const contentType = match[1].toLowerCase();
  if (!ALLOWED_TYPES.has(contentType)) return notFound();

  const bytes = Buffer.from(dataUrl.slice(match[0].length), "base64");
  const headers = new Headers({
    "Content-Type": contentType,
    "Cache-Control": "private, max-age=604800, immutable",
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
  });

  // Safari will not play <video> without byte-range support.
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const size = bytes.length;
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(size - 1, end);
    if (start > end || start >= size) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    const chunk = bytes.subarray(start, end + 1);
    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(chunk.length));
    return new Response(new Uint8Array(chunk), { status: 206, headers });
  }

  headers.set("Content-Length", String(bytes.length));
  return new Response(new Uint8Array(bytes), { status: 200, headers });
}
