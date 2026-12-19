import "server-only";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { db } from "./db";
import { env } from "./env";
import { HttpError } from "./http";

/**
 * Optional account sessions (Sign-In with Ethereum). The wallet itself never
 * needs a session; it only enables syncing non-sensitive metadata.
 * Cookie: opaque random token, httpOnly, SameSite=Strict, Secure in production.
 * Database: only the SHA-256 hash of the token is stored.
 */
export const SESSION_COOKIE = "vault_session";
export const SESSION_TTL_MS = 7 * 24 * 3600 * 1000;

export async function sha256Hex(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Buffer.from(d).toString("hex");
}

export function newToken() {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url");
}

export async function setSessionCookie(token: string, expires: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: env().NODE_ENV === "production",
    path: "/",
    expires,
  });
}

export async function clearSessionCookie() {
  (await cookies()).delete(SESSION_COOKIE);
}

export function requireDb() {
  const d = db();
  if (!d) throw new HttpError(503, "Account sync is not configured on this server (DATABASE_URL missing).", "no_db");
  return d;
}

export async function currentSession(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const d = db();
  if (!d) return null;
  const s = await d.session.findUnique({ where: { tokenHash: await sha256Hex(token) }, include: { user: true } });
  if (!s || s.revokedAt || s.expiresAt < new Date()) return null;
  return s;
}

export async function requireSession(req: NextRequest) {
  const s = await currentSession(req);
  if (!s) throw new HttpError(401, "Sign in required", "unauthenticated");
  return s;
}
