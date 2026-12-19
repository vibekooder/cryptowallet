"use client";
import { Lock } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useEntitlements } from "@/hooks/use-entitlements";
import { PLANS, type Feature } from "@/lib/billing/plans";

const REQUIRED: Record<Feature, "pro" | "advanced"> = {
  "analytics.advanced": "pro",
  "analytics.history": "pro",
  "alerts.advanced": "pro",
  "tracking.unlimited": "pro",
  "watchlist.advanced": "pro",
  "analytics.risk": "advanced",
  "reports.export": "advanced",
  "dashboards.multiple": "advanced",
};

export function requiredPlan(f: Feature) {
  return PLANS[REQUIRED[f]];
}

/** Shows children when the plan includes the feature; otherwise a clear, working upgrade prompt. */
export function Gate({ feature, title, children, compact }: { feature: Feature; title: string; children: React.ReactNode; compact?: boolean }) {
  const e = useEntitlements();
  if (e.can(feature)) return <>{children}</>;
  const plan = requiredPlan(feature);
  return (
    <div className={compact ? "flex flex-wrap items-center gap-3 rounded-lg bg-muted px-4 py-3 text-sm" : "flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-8 text-center"}>
      <span className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-0.5 text-[11px] font-medium text-accent-ink">
        <Lock className="size-3" /> {plan.name}
      </span>
      <p className="font-medium">{title}</p>
      {!compact && <p className="max-w-sm text-sm text-muted-foreground">Included in {plan.name} (${plan.monthlyUsd}/month). Wallet features stay free.</p>}
      <Button asChild size="sm" variant="outline" className={compact ? "ml-auto" : "mt-1"}>
        <Link href="/premium">See plans</Link>
      </Button>
    </div>
  );
}
