import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export type MediaKind = "post" | "story" | "avatar" | "cover";
export const MEDIA_KINDS = new Set<MediaKind>(["post", "story", "avatar", "cover"]);

const WEEK_SECONDS = 7 * 24 * 60 * 60;
const globalRef = globalThis as typeof globalThis & { __hdmMediaSecret__?: string };

function secret() {
  const configured = process.env.BETTER_AUTH_SECRET?.trim();
  if (configured) return configured;
  globalRef.__hdmMediaSecret__ ??= randomBytes(32).toString("hex");
  return globalRef.__hdmMediaSecret__;
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url").slice(0, 32);
}

export function versionOf(stamp: unknown): string {
  if (!stamp) return "0";
  const time = new Date(stamp instanceof Date ? stamp : String(stamp)).getTime();
  return Number.isFinite(time) ? Math.floor(time / 1000).toString(36) : "0";
}

/**
 * Capability URL for a stored media blob. Only issued after the server has decided the
 * viewer may see the item. The expiry is bucketed to week boundaries so the URL stays
 * identical (and browser-cacheable) for at least a week.
 */
export function signedMediaUrl(kind: MediaKind, id: string | number, version = "0") {
  const exp = (Math.floor(Date.now() / 1000 / WEEK_SECONDS) + 2) * WEEK_SECONDS;
  const key = String(id);
  const sig = sign(`${kind}:${key}:${version}:${exp}`);
  return `/api/media/${kind}/${encodeURIComponent(key)}?v=${version}&e=${exp}&s=${sig}`;
}

export function verifyMediaSignature(kind: MediaKind, id: string, version: string, exp: string, sig: string) {
  const expires = Number(exp);
  if (!Number.isInteger(expires) || expires * 1000 < Date.now()) return false;
  const expected = Buffer.from(sign(`${kind}:${id}:${version}:${exp}`));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
