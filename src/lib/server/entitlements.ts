import "server-only";
import type { NextRequest } from "next/server";
import { effectivePlan, entitlementsFor, hasFeature, type Feature } from "@/lib/billing/plans";
import { db } from "./db";
import { HttpError } from "./http";
import { env } from "./env";
import { currentSession } from "./session";

/** Entitlements for the signed-in user (free when signed out or without a database). */
export async function entitlementsForRequest(req: NextRequest) {
  const e = env();
  if (e.BILLING_DEV_PLAN && e.NODE_ENV !== "production") {
    return { signedIn: false, userId: null, subscription: null, devOverride: true, ...entitlementsFor(e.BILLING_DEV_PLAN) };
  }
  const s = await currentSession(req);
  const d = db();
  if (!s || !d) return { signedIn: Boolean(s), userId: s?.userId ?? null, subscription: null, ...entitlementsFor("free") };
  const subs = await d.subscription.findMany({ where: { userId: s.userId }, orderBy: { updatedAt: "desc" } });
  const plan = effectivePlan(subs);
  const current = subs.find((x) => x.plan === plan) ?? subs[0] ?? null;
  return {
    signedIn: true,
    userId: s.userId,
    subscription: current ? { plan: current.plan, status: current.status, currentPeriodEnd: current.currentPeriodEnd?.toISOString() ?? null, cancelAtPeriodEnd: current.cancelAtPeriodEnd } : null,
    ...entitlementsFor(plan),
  };
}

/** Server-side gate for premium API endpoints. */
export async function requireFeature(req: NextRequest, f: Feature) {
  const e = await entitlementsForRequest(req);
  if (!hasFeature(e, f)) throw new HttpError(402, "This feature needs a Pro or Advanced plan.", "upgrade_required");
  return e;
}
