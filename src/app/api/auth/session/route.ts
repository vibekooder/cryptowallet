import type { NextRequest } from "next/server";
import { db } from "@/lib/server/db";
import { handler, json } from "@/lib/server/http";
import { currentSession } from "@/lib/server/session";

export const GET = handler(async (req: NextRequest) => {
  if (!db()) return json({ configured: false, user: null });
  const s = await currentSession(req);
  return json({ configured: true, user: s ? { id: s.user.id, address: s.user.primaryAddress, sessionExpires: s.expiresAt } : null });
});
