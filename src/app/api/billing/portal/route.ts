import type { NextRequest } from "next/server";
import { billingConfig, stripeRequest } from "@/lib/server/billing";
import { env } from "@/lib/server/env";
import { assertSameOrigin, handler, HttpError, json, limit } from "@/lib/server/http";
import { requireDb, requireSession } from "@/lib/server/session";

/** Opens the Stripe Customer Portal (change plan, update card, cancel, invoices). */
export const POST = handler(async (req: NextRequest) => {
  assertSameOrigin(req);
  await limit(req, "billing", 10);
  const session = await requireSession(req);
  const cfg = billingConfig();
  if (!cfg) throw new HttpError(503, "Billing is not configured on this server.", "billing_unconfigured");
  const user = await requireDb().user.findUniqueOrThrow({ where: { id: session.userId } });
  if (!user.stripeCustomerId) throw new HttpError(404, "No billing account yet. Subscribe to a plan first.", "no_customer");
  const origin = env().APP_ORIGIN ?? req.nextUrl.origin;
  const p = await stripeRequest<{ url: string }>(cfg, "POST", "/billing_portal/sessions", { customer: user.stripeCustomerId, return_url: `${origin}/premium` });
  return json({ url: p.url });
});
