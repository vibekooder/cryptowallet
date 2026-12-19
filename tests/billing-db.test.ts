import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { effectivePlan } from "@/lib/billing/plans";
import { processStripeEvent, type BillingConfig } from "@/lib/server/billing";
import { prismaBillingStore } from "@/lib/server/billing-store";

/**
 * Billing persistence against a real PostgreSQL database with the project's
 * migrations applied. Runs when TEST_DATABASE_URL is set; skipped otherwise.
 */
const url = process.env.TEST_DATABASE_URL;
const cfg: BillingConfig = { secretKey: "sk_test_x", webhookSecret: "whsec_x", prices: { pro: "price_pro", advanced: "price_adv" } };
let d: PrismaClient;

describe.skipIf(!url)("billing persistence (PostgreSQL)", () => {
  beforeAll(async () => {
    d = new PrismaClient({ adapter: new PrismaPg({ connectionString: url! }) });
    await d.stripeEvent.deleteMany();
    await d.subscription.deleteMany();
    await d.user.deleteMany({ where: { primaryAddress: { startsWith: "0xbilling" } } });
  });
  afterAll(async () => {
    await d?.$disconnect();
  });

  it("stores subscriptions, links the customer and dedupes events", async () => {
    const user = await d.user.create({ data: { primaryAddress: "0xbilling000000000000000000000000000000001" } });
    const store = prismaBillingStore(d);
    const subscription = { id: "sub_db_1", customer: "cus_db_1", status: "active", metadata: { userId: user.id }, items: { data: [{ price: { id: "price_adv" }, current_period_end: 1_900_000_000 }] } };
    const ev = { id: "evt_db_1", type: "checkout.session.completed", data: { object: { mode: "subscription", client_reference_id: user.id, customer: "cus_db_1", subscription: "sub_db_1" } } };
    const r = await processStripeEvent(ev, store, cfg, vi.fn(async () => subscription));
    expect(r).toMatchObject({ handled: true, ok: true, plan: "advanced" });
    expect((await d.user.findUniqueOrThrow({ where: { id: user.id } })).stripeCustomerId).toBe("cus_db_1");
    expect(effectivePlan(await d.subscription.findMany({ where: { userId: user.id } }))).toBe("advanced");
    expect(await processStripeEvent(ev, store, cfg, vi.fn())).toMatchObject({ handled: false, reason: "duplicate" });

    // Cancellation arrives as a subscription event keyed by customer only.
    await processStripeEvent({ id: "evt_db_2", type: "customer.subscription.deleted", data: { object: { ...subscription, metadata: {}, status: "canceled" } } }, store, cfg, vi.fn());
    expect(effectivePlan(await d.subscription.findMany({ where: { userId: user.id } }))).toBe("free");
    expect(await d.subscription.count({ where: { userId: user.id } })).toBe(1);
  });
});
