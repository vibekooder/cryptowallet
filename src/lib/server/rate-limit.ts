import "server-only";
import { redis } from "./redis";

const local = new Map<string, { count: number; reset: number }>();

export interface RateResult {
  ok: boolean;
  remaining: number;
  resetAt: number;
}

/**
 * Fixed-window rate limiter. Uses Redis (shared across instances) when available,
 * otherwise an in-process map (fine for a single instance / development).
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<RateResult> {
  const now = Date.now();
  const windowStart = Math.floor(now / (windowSeconds * 1000));
  const k = `rl:${key}:${windowStart}`;
  const resetAt = (windowStart + 1) * windowSeconds * 1000;
  const r = redis();
  if (r && r.status === "ready") {
    try {
      const res = await r.multi().incr(k).expire(k, windowSeconds + 1).exec();
      const count = Number(res?.[0]?.[1] ?? 0);
      return { ok: count <= limit, remaining: Math.max(0, limit - count), resetAt };
    } catch {
      /* fall through to local */
    }
  }
  const e = local.get(k);
  const count = e ? e.count + 1 : 1;
  local.set(k, { count, reset: resetAt });
  if (local.size > 10_000) for (const [kk, v] of local) if (v.reset < now) local.delete(kk);
  return { ok: count <= limit, remaining: Math.max(0, limit - count), resetAt };
}
