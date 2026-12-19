"use client";
import { useQuery } from "@tanstack/react-query";
import { entitlementsFor, hasFeature, type Entitlements, type Feature, type PlanId } from "@/lib/billing/plans";

export interface EntitlementsResponse extends Entitlements {
  signedIn: boolean;
  devOverride?: boolean;
  subscription: { plan: PlanId; status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean } | null;
  billing: { configured: boolean; testMode: boolean };
}

const FREE: EntitlementsResponse = { ...entitlementsFor("free"), signedIn: false, subscription: null, billing: { configured: false, testMode: false } };

export function useEntitlements() {
  const q = useQuery({
    queryKey: ["entitlements"],
    queryFn: async () => {
      const r = await fetch("/api/me/entitlements", { credentials: "same-origin" });
      if (!r.ok) throw new Error("Could not load plan");
      return (await r.json()) as EntitlementsResponse;
    },
    staleTime: 60_000,
    retry: 1,
  });
  const e = q.data ?? FREE;
  return { ...e, isLoading: q.isLoading, refetch: q.refetch, can: (f: Feature) => hasFeature(e, f) };
}
