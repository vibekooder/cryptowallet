import type { NextRequest } from "next/server";
import { billingStatus } from "@/lib/server/billing";
import { entitlementsForRequest } from "@/lib/server/entitlements";
import { handler, json, limit } from "@/lib/server/http";

export const GET = handler(async (req: NextRequest) => {
  await limit(req, "entitlements", 120);
  const e = await entitlementsForRequest(req);
  const b = billingStatus();
  return json({ ...e, userId: undefined, billing: { configured: b.configured, testMode: b.testMode } });
});
