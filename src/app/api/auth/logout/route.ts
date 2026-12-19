import type { NextRequest } from "next/server";
import { assertSameOrigin, handler, json } from "@/lib/server/http";
import { clearSessionCookie, currentSession, requireDb } from "@/lib/server/session";

export const POST = handler(async (req: NextRequest) => {
  assertSameOrigin(req);
  const s = await currentSession(req);
  if (s) {
    const d = requireDb();
    await d.session.update({ where: { id: s.id }, data: { revokedAt: new Date() } });
    await d.securityEvent.create({ data: { userId: s.userId, type: "sign_out" } });
  }
  await clearSessionCookie();
  return json({ ok: true });
});
