import type { NextRequest } from "next/server";
import { z } from "zod";
import { billingConfig, billingStatus, stripeRequest } from "@/lib/server/billing";
import { entitlementsForRequest } from "@/lib/server/entitlements";
import { env } from "@/lib/server/env";
import { assertSameOrigin, handler, HttpError, json, limit, parseJson } from "@/lib/server/http";
import { requireDb, requireSession } from "@/lib/server/session";

const Body = z.object({ plan: z.enum(["pro", "advanced"]) }).strict();

/** Creates a Stripe Checkout Session (subscription mode). Returns the Stripe-hosted URL. */
export const POST = handler(async (req: NextRequest) => {
  assertSameOrigin(req);
  await limit(req, "billing", 10);
  const session = await requireSession(req);
  const { plan } = await parseJson(req, Body);
  const cfg = billingConfig();
  const status = billingStatus();
  if (!cfg || !status.configured) throw new HttpError(503, `Billing is not configured on this server (missing: ${status.missing.join(", ")}).`, "billing_unconfigured");
  const price = cfg.prices[plan]!;
  const current = await entitlementsForRequest(req);
  if (current.plan !== "free") throw new HttpError(409, "You already have a subscription. Change or cancel it in the billing portal.", "has_subscription");
  const user = await requireDb().user.findUniqueOrThrow({ where: { id: session.userId } });
  const origin = env().APP_ORIGIN ?? req.nextUrl.origin;
  const cs = await stripeRequest<{ id: string; url: string }>(cfg, "POST", "/checkout/sessions", {
    mode: "subscription",
    line_items: { 0: { price, quantity: 1 } },
    client_reference_id: user.id,
    customer: user.stripeCustomerId ?? undefined,
    metadata: { userId: user.id, plan },
    subscription_data: { metadata: { userId: user.id, plan } },
    success_url: `${origin}/premium?checkout=success`,
    cancel_url: `${origin}/premium?checkout=cancelled`,
  });
  return json({ url: cs.url });
});
