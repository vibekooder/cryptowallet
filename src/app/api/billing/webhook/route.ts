import type { NextRequest } from "next/server";
import { billingConfig, processStripeEvent, stripeRequest, verifyStripeSignature, type StripeEvent, type StripeSubscription } from "@/lib/server/billing";
import { prismaBillingStore } from "@/lib/server/billing-store";
import { handler, HttpError, json } from "@/lib/server/http";
import { log } from "@/lib/server/logger";
import { requireDb } from "@/lib/server/session";

/**
 * Stripe webhook endpoint. Signature-verified (STRIPE_WEBHOOK_SECRET); the
 * only place where subscriptions — and therefore entitlements — change.
 */
export const POST = handler(async (req: NextRequest) => {
  const cfg = billingConfig();
  if (!cfg?.webhookSecret) throw new HttpError(503, "Billing webhook not configured", "billing_unconfigured");
  const payload = await req.text();
  if (payload.length > 512_000) throw new HttpError(413, "Payload too large");
  if (!(await verifyStripeSignature(payload, req.headers.get("stripe-signature"), cfg.webhookSecret))) {
    throw new HttpError(400, "Invalid signature", "bad_signature");
  }
  const event = JSON.parse(payload) as StripeEvent;
  const result = await processStripeEvent(event, prismaBillingStore(requireDb()), cfg, (id) => stripeRequest<StripeSubscription>(cfg, "GET", `/subscriptions/${encodeURIComponent(id)}`));
  log.info("stripe webhook", { type: event.type, handled: result.handled });
  return json({ received: true });
});
