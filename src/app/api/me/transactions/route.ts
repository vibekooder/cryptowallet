import type { NextRequest } from "next/server";
import { z } from "zod";
import { assertSameOrigin, handler, json, limit, parseJson } from "@/lib/server/http";
import { requireDb, requireSession } from "@/lib/server/session";

const Tx = z.object({
  networkId: z.string().regex(/^(eip155:\d+|bip122:(mainnet|testnet))$/),
  hash: z.string().regex(/^(0x)?[0-9a-fA-F]{64}$/),
  from: z.string().max(100),
  to: z.string().max(100).nullable(),
  value: z.string().regex(/^\d{1,78}$/),
  assetSymbol: z.string().max(16),
  status: z.enum(["pending", "confirmed", "failed", "dropped"]),
  kind: z.enum(["send", "swap", "approve", "contract", "dapp"]),
}).strict();

export const GET = handler(async (req: NextRequest) => {
  const s = await requireSession(req);
  const items = await requireDb().transaction.findMany({ where: { userId: s.userId }, orderBy: { createdAt: "desc" }, take: 200 });
  return json({ items });
});

export const POST = handler(async (req: NextRequest) => {
  assertSameOrigin(req);
  await limit(req, "me-write", 60);
  const s = await requireSession(req);
  const t = await parseJson(req, Tx);
  const row = await requireDb().transaction.upsert({
    where: { networkId_hash: { networkId: t.networkId, hash: t.hash } },
    update: { status: t.status },
    create: { ...t, userId: s.userId },
  });
  return json({ item: row });
});
