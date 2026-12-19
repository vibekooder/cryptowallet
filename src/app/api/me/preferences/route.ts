import type { NextRequest } from "next/server";
import { z } from "zod";
import { assertSameOrigin, handler, json, limit, parseJson } from "@/lib/server/http";
import { requireDb, requireSession } from "@/lib/server/session";

const Prefs = z.object({
  fiatCurrency: z.enum(["USD", "EUR"]),
  theme: z.enum(["system", "light", "dark"]),
  testnetMode: z.boolean(),
  hiddenNetworks: z.array(z.string().max(40)).max(50),
  autoLockMinutes: z.number().int().min(1).max(240),
}).strict();

export const GET = handler(async (req: NextRequest) => {
  const s = await requireSession(req);
  const p = await requireDb().userPreferences.findUnique({ where: { userId: s.userId } });
  return json({ preferences: p });
});

export const PUT = handler(async (req: NextRequest) => {
  assertSameOrigin(req);
  await limit(req, "me-write", 60);
  const s = await requireSession(req);
  const data = await parseJson(req, Prefs);
  const p = await requireDb().userPreferences.upsert({ where: { userId: s.userId }, update: data, create: { userId: s.userId, ...data } });
  return json({ preferences: p });
});
