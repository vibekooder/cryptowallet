"use client";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Clock, RefreshCw, Wallet } from "lucide-react";
import Link from "next/link";
import { NetworkDot } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Notice } from "@/components/ui/misc";
import { Change, HoldingRow, HoldingSkeleton, Money, TxRow } from "@/components/wallet/common";
import { useHistory } from "@/hooks/use-history";
import { useValuedPortfolio } from "@/hooks/use-portfolio";
import { useKeyring, usePrefs, useSelectedAccount } from "@/hooks/use-stores";
import { formatAmount } from "@/lib/util/format";

export default function Dashboard() {
  const account = useSelectedAccount();
  const k = useKeyring();
  const prefs = usePrefs();
  const p = useValuedPortfolio(account);
  const h = useHistory(account, p.networks);
  const wallet = k.wallets.find((w) => w.id === account?.walletId);
  const nonZero = p.valued.filter((x) => x.raw > 0n);
  const byNetwork = p.networks.map((n) => {
    const items = p.valued.filter((x) => x.network.id === n.id);
    const failed = p.errors.some((e) => e.network.id === n.id);
    return { n, value: items.reduce((s, x) => s + (x.value ?? 0), 0), native: items.find((x) => x.isNative), loaded: items.length > 0, failed };
  });

  return (
    <div className="space-y-6">
      {wallet && !wallet.backedUp && (
        <Notice tone="danger" title="Your recovery phrase is not verified">
          If you lose this device you will lose access to your funds. <Link href="/security">Verify your backup now</Link>.
        </Notice>
      )}

      <section className="space-y-5 pt-2">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Total balance</span>
          {p.isReference && <span className="rounded-full bg-warning-soft px-2 py-0.5 text-[11px] text-warning">Testnet · reference value only</span>}
          <button onClick={p.refetch} className="ml-auto rounded-full p-1.5 hover:bg-muted" aria-label="Refresh balances">
            <RefreshCw className={`size-3.5 ${p.isFetching ? "animate-spin" : ""}`} />
          </button>
        </div>
        <div className="flex flex-wrap items-baseline gap-3">
          <Money value={p.prices.data ? p.total : undefined} className="text-4xl font-semibold tracking-tight sm:text-5xl" />
          <Change value={p.change24h} />
          <span className="text-xs text-muted-foreground">24h</span>
        </div>
        {p.prices.isError && <p className="text-xs text-muted-foreground">Market prices are unavailable right now ({(p.prices.error as Error).message}). Balances below are live.</p>}
        <div className="grid grid-cols-3 gap-2 sm:flex">
          <Button asChild size="lg"><Link href="/send"><ArrowUpRight /> Send</Link></Button>
          <Button asChild size="lg" variant="subtle"><Link href="/receive"><ArrowDownLeft /> Receive</Link></Button>
          <Button asChild size="lg" variant="subtle"><Link href="/swap"><ArrowLeftRight /> Swap</Link></Button>
        </div>
        <p className="text-xs text-muted-foreground">
          Fiat values are estimates from market data. Spendable balances are the on-chain amounts shown per asset.
        </p>
      </section>

      {p.errors.length > 0 && (
        <Notice tone="warning" title={`${p.errors.length} network${p.errors.length > 1 ? "s" : ""} could not be reached`}>
          {p.errors.map((e) => `${e.network.shortName} (${e.error})`).join(", ")}. Balances there may be missing; retrying automatically.
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>Assets</CardTitle>
            <Link href="/portfolio" className="text-sm text-muted-foreground hover:text-foreground">View all</Link>
          </CardHeader>
          <CardContent className="px-3">
            {p.isLoading && !p.valued.length ? (
              Array.from({ length: 4 }, (_, i) => <HoldingSkeleton key={i} />)
            ) : nonZero.length ? (
              nonZero.slice(0, 6).map((x) => <HoldingRow key={x.id} h={x} reference={p.isReference} />)
            ) : (
              <EmptyState icon={<Wallet className="size-5" />} title="No assets yet">
                {prefs.testnetMode ? "Get free test funds from a faucet, then refresh." : "Receive crypto to get started."}{" "}
                <Link href="/receive" className="underline">Show my address</Link>
              </EmptyState>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Networks</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            {byNetwork.map(({ n, value, native, loaded, failed }) => (
              <div key={n.id} className="flex items-center gap-3 py-2 text-sm">
                <NetworkDot color={n.color} />
                <span className="flex-1">{n.shortName}</span>
                <span className="tabular text-muted-foreground">{native ? `${formatAmount(native.raw, native.decimals, 4)} ${native.symbol}` : loaded ? "" : failed ? <span className="text-warning">Unreachable</span> : n.family === "btc" && !account?.btc ? "N/A" : "…"}</span>
                <Money value={loaded ? value : undefined} reference={p.isReference} className="w-24 text-right" />
              </div>
            ))}
            {account && !account.btc && <p className="pt-2 text-xs text-muted-foreground">Bitcoin is available for wallets created from a recovery phrase.</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Recent activity</CardTitle>
          <Link href="/activity" className="text-sm text-muted-foreground hover:text-foreground">View all</Link>
        </CardHeader>
        <CardContent className="px-3">
          {h.isLoading && !h.items.length ? (
            Array.from({ length: 3 }, (_, i) => <HoldingSkeleton key={i} />)
          ) : h.items.length ? (
            h.items.slice(0, 5).map((t) => <TxRow key={t.id} tx={t} />)
          ) : (
            <EmptyState icon={<Clock className="size-5" />} title="No transactions yet">Transactions on your active networks will appear here.</EmptyState>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
