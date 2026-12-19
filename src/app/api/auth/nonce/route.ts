import type { NextRequest } from "next/server";
import { generateSiweNonce } from "viem/siwe";
import { assertSameOrigin, handler, json, limit } from "@/lib/server/http";
import { requireDb } from "@/lib/server/session";

export const POST = handler(async (req: NextRequest) => {
  assertSameOrigin(req);
  await limit(req, "auth-nonce", 20);
  const d = requireDb();
  const nonce = generateSiweNonce();
  await d.authNonce.create({ data: { nonce, expiresAt: new Date(Date.now() + 10 * 60_000) } });
  return json({ nonce });
});
