/**
 * Subscription plans and entitlements (client-safe, no secrets).
 *
 * Paid plans unlock PLATFORM features only (analytics, tracking limits,
 * alerts, reports). Blockchain functionality — creating/importing wallets,
 * holding keys, sending, receiving, swapping, connecting to dApps — is never
 * behind a paywall, and a lapsed subscription never blocks access to funds.
 */
export type PlanId = "free" | "pro" | "advanced";

export type Feature =
  | "analytics.advanced" // 30D/90D/1Y performance, insights
  | "analytics.history" // recorded portfolio history chart
  | "analytics.risk" // risk indicators + unusual balance changes
  | "reports.export" // CSV portfolio/activity reports
  | "watchlist.advanced" // 7d/30d columns, sparklines
  | "alerts.advanced" // address-poisoning + unusual-transfer heuristics
  | "tracking.unlimited"
  | "dashboards.multiple"; // combined view across tracked wallets

export interface PlanDefinition {
  id: PlanId;
  name: string;
  /** Display price in USD per month. The charged amount is defined by the Stripe Price, not by this number. */
  monthlyUsd: number;
  tagline: string;
  highlights: string[];
  features: Feature[];
  limits: { trackedWallets: number; watchlist: number };
}

const INF = Number.POSITIVE_INFINITY;

export const PLANS: Record<PlanId, PlanDefinition> = {
  free: {
    id: "free",
    name: "Free",
    monthlyUsd: 0,
    tagline: "Everything you need to hold and move crypto.",
    highlights: ["Create and import wallets", "Send, receive and swap", "Basic portfolio (24H / 7D)", "Token discovery", "Transaction history", "Security center and approval checks", "Track 2 public wallets", "Watchlist of 10 tokens"],
    features: [],
    limits: { trackedWallets: 2, watchlist: 10 },
  },
  pro: {
    id: "pro",
    name: "Pro",
    monthlyUsd: 9.99,
    tagline: "Deeper insight into your portfolio.",
    highlights: ["Advanced analytics (30D / 90D / 1Y)", "Portfolio insights", "Recorded portfolio history", "Advanced alerts (address poisoning, unusual transfers)", "Unlimited wallet tracking", "Advanced watchlist (7D / 30D, sparklines)"],
    features: ["analytics.advanced", "analytics.history", "alerts.advanced", "tracking.unlimited", "watchlist.advanced"],
    limits: { trackedWallets: INF, watchlist: INF },
  },
  advanced: {
    id: "advanced",
    name: "Advanced",
    monthlyUsd: 19.99,
    tagline: "Wallet intelligence for power users.",
    highlights: ["Everything in Pro", "Risk monitoring and unusual balance changes", "Combined dashboard across tracked wallets", "CSV reports for portfolio and activity"],
    features: ["analytics.advanced", "analytics.history", "alerts.advanced", "tracking.unlimited", "watchlist.advanced", "analytics.risk", "reports.export", "dashboards.multiple"],
    limits: { trackedWallets: INF, watchlist: INF },
  },
};

export const PLAN_ORDER: PlanId[] = ["free", "pro", "advanced"];

/** Stripe subscription statuses that grant access. past_due keeps access during Stripe's retry window. */
export const ENTITLED_STATUSES = new Set(["active", "trialing", "past_due"]);

export interface Entitlements {
  plan: PlanId;
  features: Feature[];
  limits: { trackedWallets: number | null; watchlist: number | null };
}

export function entitlementsFor(plan: PlanId): Entitlements {
  const p = PLANS[plan];
  const fin = (n: number) => (Number.isFinite(n) ? n : null);
  return { plan, features: [...p.features], limits: { trackedWallets: fin(p.limits.trackedWallets), watchlist: fin(p.limits.watchlist) } };
}

/** Highest plan among the user's subscriptions whose status grants access. */
export function effectivePlan(subs: { plan: string; status: string }[]): PlanId {
  let best: PlanId = "free";
  for (const s of subs) {
    if (!ENTITLED_STATUSES.has(s.status) || !(s.plan in PLANS)) continue;
    if (PLAN_ORDER.indexOf(s.plan as PlanId) > PLAN_ORDER.indexOf(best)) best = s.plan as PlanId;
  }
  return best;
}

export function hasFeature(e: Pick<Entitlements, "features"> | null | undefined, f: Feature) {
  return Boolean(e?.features.includes(f));
}

/** null limit = unlimited. */
export function withinLimit(limit: number | null | undefined, count: number) {
  return limit == null || count < limit;
}
