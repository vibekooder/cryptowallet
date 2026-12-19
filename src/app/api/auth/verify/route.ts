import type { NextRequest } from "next/server";
import { verifyMessage } from "viem";
import { parseSiweMessage, validateSiweMessage } from "viem/siwe";
import { z } from "zod";
import { assertSameOrigin, clientIp, handler, hashIp, HttpError, json, limit, parseJson } from "@/lib/server/http";
import { newToken, requireDb, SESSION_TTL_MS, setSessionCookie, sha256Hex } from "@/lib/server/session";

const Body = z.object({ message: z.string().max(4000), signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/) });

/** Sign-In with Ethereum (EIP-4361): proves control of an address; no keys are sent. */
export const POST = handler(async (req: NextRequest) => {
  assertSameOrigin(req);
  await limit(req, "auth-verify", 10);
  const d = requireDb();
  const { message, signature } = await parseJson(req, Body);
  const parsed = parseSiweMessage(message);
  const ipHash = await hashIp(clientIp(req));
  const ua = req.headers.get("user-agent")?.slice(0, 200) ?? null;
  const fail = async (detail: string) => {
    await d.securityEvent.create({ data: { type: "sign_in_failed", ipHash, userAgent: ua, detail } });
    throw new HttpError(401, "Sign-in failed", "auth_failed");
  };
  if (!parsed.address || !parsed.nonce) return fail("malformed");
  const valid = validateSiweMessage({ message: parsed, domain: req.nextUrl.host, nonce: parsed.nonce, time: new Date() });
  if (!valid) return fail("invalid_fields");
  const n = await d.authNonce.findUnique({ where: { nonce: parsed.nonce } });
  if (!n || n.usedAt || n.expiresAt < new Date()) return fail("nonce");
  await d.authNonce.update({ where: { nonce: n.nonce }, data: { usedAt: new Date() } });
  const ok = await verifyMessage({ address: parsed.address, message, signature: signature as `0x${string}` });
  if (!ok) return fail("signature");
  const address = parsed.address.toLowerCase();
  const user = await d.user.upsert({ where: { primaryAddress: address }, update: {}, create: { primaryAddress: address, preferences: { create: {} } } });
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await d.session.create({ data: { userId: user.id, tokenHash: await sha256Hex(token), expiresAt, userAgent: ua, ipHash } });
  await d.securityEvent.create({ data: { userId: user.id, type: "sign_in", ipHash, userAgent: ua } });
  await setSessionCookie(token, expiresAt);
  return json({ user: { id: user.id, address: user.primaryAddress } });
});
