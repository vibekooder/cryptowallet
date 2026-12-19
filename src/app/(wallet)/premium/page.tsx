"use client";
import { useQuery } from "@tanstack/react-query";
import { Check, Crown } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, Notice } from "@/components/ui/misc";
import { PageHeader } from "@/components/wallet/common";
import { useEntitlements } from "@/hooks/use-entitlements";
import { useSelectedAccount } from "@/hooks/use-stores";
import { signIn } from "@/lib/account-sync";
import { api } from "@/lib/api-client";
import { PLAN_ORDER, PLANS, type PlanId } from "@/lib/billing/plans";
import { friendlyError } from "@/lib/util/format";

function PremiumInner() {
  const e = useEntitlements();
  const account = useSelectedAccount();
  const params = useSearchParams();
  const checkout = params.get("checkout");
  const [busy, setBusy] = useState<string | null>(null);
  const session = useQuery({ queryKey: ["session"], queryFn: () => api<{ configured: boolean; user: { address: string } | null }>("/api/auth/session") });

  // After Stripe redirects back, entitlements change only when the signed webhook arrives: poll briefly.
  const [polls, setPolls] = useState(0);
  const waiting = checkout === "success" && e.plan === "free" && polls < 15;
  const { refetch } = e;
  useEffect(() => {
    if (!waiting) return;
    const t = setTimeout(() => {
      refetch();
      setPolls((n) => n + 1);
    }, 2000);
    return () => clearTimeout(t);
  }, [waiting, polls, refetch]);

  async function doSignIn() {
    if (!account) return;
    setBusy("signin");
    try {
      await signIn(account);
      await Promise.all([session.refetch(), e.refetch()]);
      toast.success("Signed in");
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setBusy(null);
    }
  }

  async function subscribe(plan: PlanId) {
    setBusy(plan);
    try {
      const { url } = await api<{ url: string }>("/api/billing/checkout", { method: "POST", body: { plan } });
      if (!/^https:\/\/checkout\.stripe\.com\//.test(url)) throw new Error("Unexpected checkout address");
      window.location.assign(url);
    } catch (err) {
      toast.error(friendlyError(err));
      setBusy(null);
    }
  }

  async function portal() {
    setBusy("portal");
    try {
      const { url } = await api<{ url: string }>("/api/billing/portal", { method: "POST", body: {} });
      if (!/^https:\/\/billing\.stripe\.com\//.test(url)) throw new Error("Unexpected billing portal address");
      window.location.assign(url);
    } catch (err) {
      toast.error(friendlyError(err));
      setBusy(null);
    }
  }

  const signedIn = Boolean(session.data?.user);
  return (
    <div className="space-y-6">
      <PageHeader title="Premium" description="Optional plans for advanced insight. Your wallet, keys and transactions are free and never depend on a subscription." />
      {checkout === "success" &&
        (e.plan !== "free" ? (
          <Notice title={`Welcome to ${PLANS[e.plan].name}`}>Your plan is active.</Notice>
        ) : waiting ? (
          <Notice title="Confirming your payment">Waiting for confirmation from Stripe…</Notice>
        ) : (
          <Notice tone="warning" title="Payment not confirmed yet">Stripe has not confirmed the subscription. If you were charged, it will appear shortly; refresh this page.</Notice>
        ))}
      {checkout === "cancelled" && <Notice>Checkout cancelled. You were not charged.</Notice>}
      {e.devOverride && <Notice tone="warning" title="Developer override active">BILLING_DEV_PLAN is set on this development server, so plan features are unlocked without billing.</Notice>}
      {!e.billing.configured && !e.devOverride && (
        <Notice title="Billing is not configured on this server">
          Subscriptions need Stripe keys (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO, STRIPE_PRICE_ADVANCED). Until then, plans cannot be purchased; see the README.
        </Notice>
      )}
      {e.billing.configured && e.billing.testMode && <Notice title="Stripe test mode">Payments use Stripe test cards only. No real money is charged.</Notice>}

      {e.billing.configured && !signedIn && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 p-5">
            <div className="flex-1">
              <p className="font-medium">Sign in to subscribe</p>
              <p className="text-sm text-muted-foreground">
                Your plan is linked to an account you prove with a signature from {account?.label ?? "your account"}. Signing in is free, sends no transaction and shares no keys.
              </p>
            </div>
            <Button onClick={doSignIn} loading={busy === "signin"} disabled={!session.data?.configured}>
              {session.data?.configured === false ? "Accounts not configured" : "Sign in with wallet"}
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {PLAN_ORDER.map((id) => {
          const p = PLANS[id];
          const current = e.plan === id;
          return (
            <Card key={id} className={current ? "border-foreground" : undefined}>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  {id !== "free" && <Crown className="size-4 text-accent-ink" />}
                  {p.name} {current && <Badge tone="accent">Current</Badge>}
                </CardTitle>
                <p className="text-2xl font-semibold">
                  {p.monthlyUsd === 0 ? "Free" : `$${p.monthlyUsd}`}
                  <span className="text-sm font-normal text-muted-foreground">{p.monthlyUsd ? " / month" : ""}</span>
                </p>
                <p className="text-sm text-muted-foreground">{p.tagline}</p>
              </CardHeader>
              <CardContent className="space-y-4">
                <ul className="space-y-1.5 text-sm">
                  {p.highlights.map((h) => (
                    <li key={h} className="flex gap-2">
                      <Check className="mt-0.5 size-4 shrink-0 text-success" />
                      {h}
                    </li>
                  ))}
                </ul>
                {id === "free" ? null : current ? (
                  e.subscription ? (
                    <Button variant="outline" className="w-full" onClick={portal} loading={busy === "portal"}>
                      Manage billing
                    </Button>
                  ) : null
                ) : e.plan !== "free" && e.subscription ? (
                  <Button variant="outline" className="w-full" onClick={portal} loading={busy === "portal"}>
                    Change plan in billing portal
                  </Button>
                ) : (
                  <Button className="w-full" variant={id === "pro" ? "accent" : "default"} onClick={() => subscribe(id)} loading={busy === id} disabled={!e.billing.configured || !signedIn || e.devOverride}>
                    {!e.billing.configured ? "Unavailable" : !signedIn ? "Sign in first" : `Subscribe to ${p.name}`}
                  </Button>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>
      {e.subscription && (
        <p className="text-sm text-muted-foreground">
          Status: {e.subscription.status}
          {e.subscription.currentPeriodEnd && ` · ${e.subscription.cancelAtPeriodEnd ? "ends" : "renews"} ${new Date(e.subscription.currentPeriodEnd).toLocaleDateString()}`}
        </p>
      )}
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>Prices in USD, billed monthly by Stripe. Taxes may apply. Cancel any time in the billing portal; access continues until the end of the paid period.</p>
        <p>
          Plans unlock software features only. They are not investment, custody or exchange services. See the{" "}
          <Link href="/legal/terms" className="underline">Terms</Link> and <Link href="/legal/risk" className="underline">Risk disclosure</Link>.
        </p>
      </div>
    </div>
  );
}

export default function Premium() {
  return (
    <Suspense>
      <PremiumInner />
    </Suspense>
  );
}
