import type { NextRequest } from "next/server";
import { WalletSyncBody as Body } from "@/lib/server/schemas";
import { assertSameOrigin, handler, json, limit, parseJson } from "@/lib/server/http";
import { requireDb, requireSession } from "@/lib/server/session";

export const GET = handler(async (req: NextRequest) => {
  const s = await requireSession(req);
  const wallets = await requireDb().walletMetadata.findMany({ where: { userId: s.userId }, include: { accounts: true } });
  return json({ wallets });
});

export const PUT = handler(async (req: NextRequest) => {
  assertSameOrigin(req);
  await limit(req, "me-write", 30);
  const s = await requireSession(req);
  const { wallets } = await parseJson(req, Body, 200_000);
  const d = requireDb();
  await d.$transaction(async (tx) => {
    await tx.walletMetadata.deleteMany({ where: { userId: s.userId, localId: { notIn: wallets.map((w) => w.localId) } } });
    for (const w of wallets) {
      const meta = await tx.walletMetadata.upsert({
        where: { userId_localId: { userId: s.userId, localId: w.localId } },
        update: { label: w.label, kind: w.kind },
        create: { userId: s.userId, localId: w.localId, label: w.label, kind: w.kind },
      });
      await tx.walletAccount.deleteMany({ where: { walletId: meta.id } });
      if (w.accounts.length) await tx.walletAccount.createMany({ data: w.accounts.map((a) => ({ ...a, walletId: meta.id })) });
    }
  });
  return json({ ok: true, synced: wallets.length });
});
