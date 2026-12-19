import "server-only";
import { PLANS, type PlanId } from "@/lib/billing/plans";
import { env } from "./env";
import { HttpError } from "./http";

/**
 * Stripe billing (Checkout + Customer Portal + webhooks), via Stripe's REST API.
 *
 * - The browser never sees the secret key; it only receives Stripe-hosted URLs.
 * - Entitlements change ONLY from verified webhooks, never from a success redirect.
 * - Live keys are refused unless explicitly allowed in production.
 */
export interface BillingConfig {
  secretKey: string;
  webhookSecret?: string;
  prices: Partial<Record<Exclude<PlanId, "free">, string>>;
}

export function billingConfig(): BillingConfig | null {
  const e = env();
  if (!e.STRIPE_SECRET_KEY) return null;
  const live = e.STRIPE_SECRET_KEY.startsWith("sk_live_") || e.STRIPE_SECRET_KEY.startsWith("rk_live_");
  if (live && !(e.NODE_ENV === "production" && e.STRIPE_ALLOW_LIVE === "true")) return null;
  const prices = { pro: e.STRIPE_PRICE_PRO || undefined, advanced: e.STRIPE_PRICE_ADVANCED || undefined };
  return { secretKey: e.STRIPE_SECRET_KEY, webhookSecret: e.STRIPE_WEBHOOK_SECRET || undefined, prices };
}

export function billingStatus() {
  const e = env();
  const c = billingConfig();
  const missing: string[] = [];
  if (!e.STRIPE_SECRET_KEY) missing.push("STRIPE_SECRET_KEY");
  else if (!c) missing.push("STRIPE_SECRET_KEY (live key refused outside production; use an sk_test_ key)");
  if (!e.STRIPE_WEBHOOK_SECRET) missing.push("STRIPE_WEBHOOK_SECRET");
  if (!e.STRIPE_PRICE_PRO) missing.push("STRIPE_PRICE_PRO");
  if (!e.STRIPE_PRICE_ADVANCED) missing.push("STRIPE_PRICE_ADVANCED");
  return { configured: missing.length === 0, testMode: Boolean(c?.secretKey.includes("_test_")), missing };
}

export function planForPrice(priceId: string, cfg: Pick<BillingConfig, "prices">): Exclude<PlanId, "free"> | null {
  for (const [plan, id] of Object.entries(cfg.prices)) if (id && id === priceId) return plan as Exclude<PlanId, "free">;
  return null;
}

/** application/x-www-form-urlencoded encoding with Stripe's bracket syntax for nested objects. */
export function stripeForm(obj: Record<string, unknown>, prefix = ""): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") out.push(...stripeForm(v as Record<string, unknown>, key));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
  }
  return out;
}

export async function stripeRequest<T>(cfg: BillingConfig, method: "GET" | "POST", path: string, body?: Record<string, unknown>, fetcher: typeof fetch = fetch): Promise<T> {
  const r = await fetcher(`https://api.stripe.com/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${cfg.secretKey}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body: body ? stripeForm(body).join("&") : undefined,
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const data = (await r.json().catch(() => ({}))) as T & { error?: { message?: string } };
  if (!r.ok) throw new HttpError(502, `Billing provider error: ${data.error?.message ?? `HTTP ${r.status}`}`, "billing");
  return data;
}

// ───────────────────────── Webhook signature ─────────────────────────

function hex(buf: ArrayBuffer) {
  return Buffer.from(buf).toString("hex");
}

async function hmacSha256Hex(secret: string, payload: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

/** Signs a payload the way Stripe does (used by tests and local tooling). */
export async function signStripePayload(payload: string, secret: string, timestamp = Math.floor(Date.now() / 1000)) {
  return `t=${timestamp},v1=${await hmacSha256Hex(secret, `${timestamp}.${payload}`)}`;
}

/** Verifies the Stripe-Signature header (HMAC-SHA256, v1 scheme) with a replay window. */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSec = 300, now = Math.floor(Date.now() / 1000)) {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  if (!Number.isFinite(t) || !sigs.length) return false;
  if (Math.abs(now - t) > toleranceSec) return false;
  const expected = await hmacSha256Hex(secret, `${t}.${payload}`);
  return sigs.some((s) => safeEqual(s, expected));
}

// ───────────────────────── Event processing ─────────────────────────

export interface StripeSubscription {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  metadata?: Record<string, string>;
  items: { data: { price: { id: string }; current_period_end?: number }[] };
}

export interface StripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

/** Persistence used by webhook processing (Prisma in the app, in-memory in tests). */
export interface BillingStore {
  markEventProcessed(id: string, type: string): Promise<boolean>; // false = already processed
  userIdForCustomer(customerId: string): Promise<string | null>;
  linkCustomer(userId: string, customerId: string): Promise<void>;
  userExists(userId: string): Promise<boolean>;
  upsertSubscription(s: { id: string; userId: string; plan: string; priceId: string; status: string; currentPeriodEnd: Date | null; cancelAtPeriodEnd: boolean }): Promise<void>;
}

export async function applySubscription(sub: StripeSubscription, store: BillingStore, cfg: Pick<BillingConfig, "prices">) {
  const userId = (await store.userIdForCustomer(sub.customer)) ?? sub.metadata?.userId ?? null;
  if (!userId || !(await store.userExists(userId))) return { ok: false as const, reason: "unknown customer" };
  await store.linkCustomer(userId, sub.customer);
  const item = sub.items.data[0];
  const priceId = item?.price.id ?? "";
  const plan = planForPrice(priceId, cfg);
  if (!plan) return { ok: false as const, reason: "unknown price" };
  // Since Stripe API 2025-03-31 the billing period lives on subscription items.
  const end = item?.current_period_end ?? sub.current_period_end;
  await store.upsertSubscription({
    id: sub.id,
    userId,
    plan,
    priceId,
    status: sub.status,
    currentPeriodEnd: end ? new Date(end * 1000) : null,
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
  });
  return { ok: true as const, userId, plan, status: sub.status };
}

export async function processStripeEvent(
  event: StripeEvent,
  store: BillingStore,
  cfg: BillingConfig,
  fetchSubscription: (id: string) => Promise<StripeSubscription>,
) {
  if (!(await store.markEventProcessed(event.id, event.type))) return { handled: false, reason: "duplicate" };
  const obj = event.data.object;
  switch (event.type) {
    case "checkout.session.completed": {
      const userId = (obj.client_reference_id as string) ?? (obj.metadata as Record<string, string> | undefined)?.userId;
      const customer = obj.customer as string | null;
      const subId = obj.subscription as string | null;
      if (obj.mode !== "subscription" || !userId || !customer || !subId) return { handled: false, reason: "not a subscription checkout" };
      if (!(await store.userExists(userId))) return { handled: false, reason: "unknown user" };
      await store.linkCustomer(userId, customer);
      // Re-read the subscription from Stripe rather than trusting the event payload alone.
      const sub = await fetchSubscription(subId);
      return { handled: true, ...(await applySubscription(sub, store, cfg)) };
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted":
    case "customer.subscription.paused":
    case "customer.subscription.resumed":
      return { handled: true, ...(await applySubscription(obj as unknown as StripeSubscription, store, cfg)) };
    default:
      return { handled: false, reason: "ignored event type" };
  }
}

export function planDisplay(plan: PlanId) {
  return PLANS[plan].name;
}
