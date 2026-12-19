import type { NextRequest } from "next/server";
import { assertSameOrigin, handler, HttpError, json } from "@/lib/server/http";
import { requireDb, requireSession } from "@/lib/server/session";

export const DELETE = handler(async (req: NextRequest, ctx: { params: Promise<{ id: string }> }) => {
  assertSameOrigin(req);
  const s = await requireSession(req);
  const { id } = await ctx.params;
  const d = requireDb();
  const r = await d.session.updateMany({ where: { id, userId: s.userId, revokedAt: null }, data: { revokedAt: new Date() } });
  if (!r.count) throw new HttpError(404, "Session not found");
  await d.securityEvent.create({ data: { userId: s.userId, type: "session_revoked" } });
  return json({ ok: true });
});
