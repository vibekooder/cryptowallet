import "server-only";
import Redis from "ioredis";
import { env } from "./env";
import { log } from "./logger";

let client: Redis | null | undefined;

/** Returns a shared Redis client, or null when REDIS_URL is not configured/unreachable. */
export function redis(): Redis | null {
  if (client !== undefined) return client;
  const url = env().REDIS_URL;
  if (!url) return (client = null);
  client = new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: false });
  client.on("error", (e) => log.warn("redis error", { error: e.message }));
  return client;
}

export async function cacheGet<T>(key: string): Promise<T | null> {
  const r = redis();
  if (r && r.status === "ready") {
    const v = await r.get(key).catch(() => null);
    return v ? (JSON.parse(v) as T) : null;
  }
  const m = memory.get(key);
  if (m && m.exp > Date.now()) return m.v as T;
  return null;
}

export async function cacheSet(key: string, value: unknown, ttlSeconds: number) {
  const r = redis();
  if (r && r.status === "ready") {
    await r.set(key, JSON.stringify(value), "EX", ttlSeconds).catch(() => null);
    return;
  }
  if (memory.size > 5000) memory.clear();
  memory.set(key, { v: value, exp: Date.now() + ttlSeconds * 1000 });
}

const memory = new Map<string, { v: unknown; exp: number }>();
