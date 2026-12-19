import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { effectivePlan } from "@/lib/billing/plans";
import {
  billingConfig,
  billingStatus,
  planForPrice,
  processStripeEvent,
  signStripePayload,
  stripeForm,
  stripeRequest,
  verifyStripeSignature,
  type BillingConfig,
  type BillingStore,
  type StripeSubscription,
} from "@/lib/server/billing";
import { resetEnvCache } from "@/lib/server/env";

const SECRET = "whsec_test_secret_for_unit_tests";
const cfg: BillingConfig = { secretKey: "sk_test_x", webhookSecret: SECRET, prices: { pro: "price_pro", advanced: "price_adv" } };

function memoryStore() {
  const users = new Map<string, { customer?: string }>([["user_1", {}]]);
  const subs = new Map<string, { userId: string; plan: string; status: string; currentPeriodEnd: Date | null; cancelAtPeriodEnd: boolean }>();
  const events = new Set<string>();
  const store: BillingStore = {
    async markEventProcessed(id) {
      if (events.has(id)) return false;
      events.add(id);
      return true;
    },
    async userIdForCustomer(c) {
      return [...users.entries()].find(([, u]) => u.customer === c)?.[0] ?? null;
    },
    async linkCustomer(userId, c) {
      users.get(userId)!.customer = c;
    },
    async userExists(id) {
      return users.has(id);
    },
    async upsertSubscription(s) {
      subs.set(s.id, s);
    },
  };
  return { store, users, subs };
}

const sub = (over: Partial<StripeSubscription> = {}): StripeSubscription => ({
  id: "sub_1",
  customer: "cus_1",
  status: "active",
  cancel_at_period_end: false,
  metadata: { userId: "user_1" },
  items: { data: [{ price: { id: "price_pro" }, current_period_end: 1_900_000_000 }] },
  ...over,
});

describe("Stripe webhook signatures", () => {
  it("accepts a valid signature and rejects tampering, wrong secret, missing or stale headers", async () => {
    const payload = JSON.stringify({ id: "evt_1", type: "ping" });
    const now = Math.floor(Date.now() / 1000);
    const header = await signStripePayload(payload, SECRET, now);
    expect(await verifyStripeSignature(payload, header, SECRET, 300, now)).toBe(true);
    expect(await verifyStripeSignature(payload + " ", header, SECRET, 300, now)).toBe(false);
    expect(await verifyStripeSignature(payload, header, "whsec_other", 300, now)).toBe(false);
    expect(await verifyStripeSignature(payload, null, SECRET, 300, now)).toBe(false);
    expect(await verifyStripeSignature(payload, "garbage", SECRET, 300, now)).toBe(false);
    expect(await verifyStripeSignature(payload, header, SECRET, 300, now + 301)).toBe(false); // replay window
  });
  it("accepts any matching v1 signature (secret rotation)", async () => {
    const payload = "{}";
    const now = 1_800_000_000;
    const good = await signStripePayload(payload, SECRET, now);
    const v1 = good.split("v1=")[1];
    expect(await verifyStripeSignature(payload, `t=${now},v1=deadbeef,v1=${v1}`, SECRET, 300, now)).toBe(true);
  });
});

describe("Stripe event processing → entitlements", () => {
  it("checkout completion links the customer and activates the plan from Stripe's subscription record", async () => {
    const { store, users, subs } = memoryStore();
    const fetchSub = vi.fn(async () => sub());
    const r = await processStripeEvent(
      { id: "evt_a", type: "checkout.session.completed", data: { object: { mode: "subscription", client_reference_id: "user_1", customer: "cus_1", subscription: "sub_1" } } },
      store,
      cfg,
      fetchSub,
    );
    expect(r).toMatchObject({ handled: true, ok: true, plan: "pro" });
    expect(fetchSub).toHaveBeenCalledWith("sub_1");
    expect(users.get("user_1")!.customer).toBe("cus_1");
    expect(subs.get("sub_1")).toMatchObject({ plan: "pro", status: "active", currentPeriodEnd: new Date(1_900_000_000_000) });
    expect(effectivePlan([...subs.values()])).toBe("pro");
  });
  it("is idempotent: a replayed event id is ignored", async () => {
    const { store } = memoryStore();
    const ev = { id: "evt_dup", type: "customer.subscription.updated", data: { object: sub() as unknown as Record<string, unknown> } };
    expect((await processStripeEvent(ev, store, cfg, vi.fn())).handled).toBe(true);
    expect(await processStripeEvent(ev, store, cfg, vi.fn())).toMatchObject({ handled: false, reason: "duplicate" });
  });
  it("upgrades, cancels and downgrades entitlements from subscription events", async () => {
    const { store, subs } = memoryStore();
    await processStripeEvent({ id: "e1", type: "customer.subscription.created", data: { object: sub() as never } }, store, cfg, vi.fn());
    await processStripeEvent({ id: "e2", type: "customer.subscription.updated", data: { object: sub({ items: { data: [{ price: { id: "price_adv" } }] }, current_period_end: 1_950_000_000 }) as never } }, store, cfg, vi.fn());
    expect(subs.get("sub_1")).toMatchObject({ plan: "advanced", currentPeriodEnd: new Date(1_950_000_000_000) });
    expect(effectivePlan([...subs.values()])).toBe("advanced");
    await processStripeEvent({ id: "e3", type: "customer.subscription.deleted", data: { object: sub({ status: "canceled" }) as never } }, store, cfg, vi.fn());
    expect(effectivePlan([...subs.values()])).toBe("free");
  });
  it("ignores unknown prices, unknown customers and unrelated events", async () => {
    const { store, subs } = memoryStore();
    expect(await processStripeEvent({ id: "x1", type: "customer.subscription.created", data: { object: sub({ items: { data: [{ price: { id: "price_other" } }] } }) as never } }, store, cfg, vi.fn())).toMatchObject({ ok: false, reason: "unknown price" });
    expect(await processStripeEvent({ id: "x2", type: "customer.subscription.created", data: { object: sub({ customer: "cus_x", metadata: {} }) as never } }, store, cfg, vi.fn())).toMatchObject({ ok: false, reason: "unknown customer" });
    expect(await processStripeEvent({ id: "x3", type: "invoice.paid", data: { object: {} } }, store, cfg, vi.fn())).toMatchObject({ handled: false });
    expect(await processStripeEvent({ id: "x4", type: "checkout.session.completed", data: { object: { mode: "payment", client_reference_id: "user_1" } } }, store, cfg, vi.fn())).toMatchObject({ handled: false });
    expect(subs.size).toBe(0);
  });
});

describe("Stripe API client and configuration", () => {
  const saved = { ...process.env };
  beforeEach(() => {
    for (const k of Object.keys(process.env)) if (k.startsWith("STRIPE_") || k === "BILLING_DEV_PLAN") delete process.env[k];
    resetEnvCache();
  });
  afterAll(() => {
    process.env = saved;
    resetEnvCache();
  });
  it("encodes nested form bodies the way Stripe expects", () => {
    expect(stripeForm({ mode: "subscription", line_items: { 0: { price: "p", quantity: 1 } }, metadata: { userId: "u 1" }, customer: undefined })).toEqual([
      "mode=subscription",
      "line_items%5B0%5D%5Bprice%5D=p",
      "line_items%5B0%5D%5Bquantity%5D=1",
      "metadata%5BuserId%5D=u%201",
    ]);
  });
  it("sends the secret only in the Authorization header and surfaces Stripe errors", async () => {
    const fetcher = vi.fn(async (_url: string, init: RequestInit) => {
      expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk_test_x");
      expect(String(init.body)).not.toContain("sk_test_x");
      return new Response(JSON.stringify({ error: { message: "No such price" } }), { status: 400 });
    });
    await expect(stripeRequest(cfg, "POST", "/checkout/sessions", { a: 1 }, fetcher as unknown as typeof fetch)).rejects.toThrow(/No such price/);
  });
  it("reports missing configuration and refuses live keys outside production", () => {
    expect(billingStatus()).toMatchObject({ configured: false, missing: expect.arrayContaining(["STRIPE_SECRET_KEY", "STRIPE_PRICE_PRO"]) });
    process.env.STRIPE_SECRET_KEY = "sk_live_abc";
    resetEnvCache();
    expect(billingConfig()).toBeNull();
    process.env.STRIPE_SECRET_KEY = "sk_test_abc";
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_x";
    process.env.STRIPE_PRICE_PRO = "price_pro";
    process.env.STRIPE_PRICE_ADVANCED = "price_adv";
    resetEnvCache();
    expect(billingStatus()).toEqual({ configured: true, testMode: true, missing: [] });
    expect(planForPrice("price_adv", billingConfig()!)).toBe("advanced");
    expect(planForPrice("price_x", billingConfig()!)).toBeNull();
  });
});
