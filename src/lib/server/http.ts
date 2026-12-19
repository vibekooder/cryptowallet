import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { z } from "zod";
import { env } from "./env";
import { log } from "./logger";
import { rateLimit } from "./rate-limit";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code = "error") {
    super(message);
  }
}

export function json(data: unknown, init?: ResponseInit) {
  return NextResponse.json(data, { ...init, headers: { "cache-control": "no-store", ...(init?.headers ?? {}) } });
}

export function clientIp(req: NextRequest): string {
  if (env().TRUST_PROXY === "true") {
    const fwd = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (fwd) return fwd;
  }
  return req.headers.get("x-real-ip") ?? "local";
}

export async function hashIp(ip: string) {
  const data = new TextEncoder().encode(`${ip}:${env().SESSION_SECRET ?? "dev"}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Buffer.from(digest).toString("hex").slice(0, 32);
}

/**
 * CSRF protection for state-changing requests: require a same-origin Origin
 * header (browsers always send it on POST/PUT/DELETE) and a JSON content type,
 * on top of SameSite=Strict session cookies.
 */
export function assertSameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const expected = env().APP_ORIGIN ?? req.nextUrl.origin;
  if (!origin || origin !== expected) throw new HttpError(403, "Cross-origin request blocked", "csrf");
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") throw new HttpError(403, "Cross-site request blocked", "csrf");
}

export async function parseJson<T extends z.ZodType>(req: NextRequest, schema: T, maxBytes = 64_000): Promise<z.infer<T>> {
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.includes("application/json")) throw new HttpError(415, "Expected application/json");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Request too large");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, `Invalid request: ${parsed.error.issues.map((i) => i.path.join(".") || i.message).join(", ")}`, "validation");
  return parsed.data;
}

export async function limit(req: NextRequest, bucket: string, max: number, windowSeconds = 60) {
  const r = await rateLimit(`${bucket}:${clientIp(req)}`, max, windowSeconds);
  if (!r.ok) throw new HttpError(429, "Too many requests. Slow down and try again shortly.", "rate_limited");
}

/** Wraps a route handler with uniform error handling (no stack traces or secrets leak to clients). */
export function handler<C>(fn: (req: NextRequest, ctx: C) => Promise<Response>) {
  return async (req: NextRequest, ctx: C) => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message, code: e.code }, { status: e.status });
      log.error("unhandled api error", { path: req.nextUrl.pathname, error: e });
      return json({ error: "Internal error", code: "internal" }, { status: 500 });
    }
  };
}
