import "server-only";
import { createHash } from "node:crypto";
import { headers } from "next/headers";

export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
}

/** Salted hash — lets us count/limit per visitor without storing raw IPs. */
export function hashIp(ip: string) {
  return createHash("sha256")
    .update(`${process.env.LOOKUP_HASH_SALT ?? ""}:${ip}`)
    .digest("base64url")
    .slice(0, 22);
}

/**
 * Small fixed-window rate limiter (per server instance). Good enough to blunt
 * brute-forcing job sheet + mobile digits; swap for Redis/Upstash if we scale out.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  if (buckets.size > 5000) for (const [k, b] of buckets) if (b.resetAt < now) buckets.delete(k);
  const b = buckets.get(key);
  if (!b || b.resetAt < now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, remaining: limit - 1 };
  }
  b.count++;
  return { ok: b.count <= limit, remaining: Math.max(0, limit - b.count) };
}
