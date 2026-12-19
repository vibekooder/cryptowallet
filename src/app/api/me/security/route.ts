import type { NextRequest } from "next/server";
import { handler, json } from "@/lib/server/http";
import { requireDb, requireSession } from "@/lib/server/session";

export const GET = handler(async (req: NextRequest) => {
  const s = await requireSession(req);
  const d = requireDb();
  const [events, sessions] = await Promise.all([
    d.securityEvent.findMany({ where: { userId: s.userId }, orderBy: { createdAt: "desc" }, take: 30 }),
    d.session.findMany({ where: { userId: s.userId, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" } }),
  ]);
  return json({
    events: events.map((e) => ({ id: e.id, type: e.type, createdAt: e.createdAt, userAgent: e.userAgent })),
    sessions: sessions.map((x) => ({ id: x.id, createdAt: x.createdAt, expiresAt: x.expiresAt, userAgent: x.userAgent, current: x.id === s.id })),
  });
});
