"use client";
import { ArrowLeft, Clock, ExternalLink } from "lucide-react";
import Link from "next/link";
import { use } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, EmptyState, Notice } from "@/components/ui/misc";
import { CopyButton, HoldingRow, HoldingSkeleton, Money, TxRow } from "@/components/wallet/common";
import { useTracked } from "@/components/wallet/tracked";
import { useHistory } from "@/hooks/use-history";
import { useValuedPortfolio } from "@/hooks/use-portfolio";
import { explorerAddressUrl } from "@/lib/chains/registry";
import { trackedOwner } from "@/lib/state/tracked";

export default function TrackedWalletPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const w = useTracked().find((x) => x.id === id);
  const owner = w ? trackedOwner(w) : null;
  const p = useValuedPortfolio(owner);
  const nets = p.networks.filter((n) => (w?.family === "evm" ? n.family === "evm" : n.family === "btc"));
  const h = useHistory(owner, nets);
  if (!w) return <Card><EmptyState title="Wallet not found">It may have been removed. <Link href="/tracking" className="underline">Back to tracking</Link></EmptyState></Card>;
  const explorer = nets[0] ? explorerAddressUrl(nets[0], w.address) : null;
  const held = p.valued.filter((x) => x.raw > 0n);
  return (
    <div className="space-y-5">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href="/tracking"><ArrowLeft /> Wallet tracking</Link></Button>
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">{w.label} <Badge>Watch-only</Badge></h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground">
          {w.address} <CopyButton value={w.address} />
          {explorer && <a href={explorer} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-foreground">Explorer <ExternalLink className="size-3" /></a>}
        </p>
      </div>
      <Card>
        <CardContent className="p-5">
          <p className="text-sm text-muted-foreground">Estimated value</p>
          <Money value={p.prices.data ? p.total : undefined} reference={p.isReference} className="text-3xl font-semibold" />
          {p.isReference && <p className="mt-1 text-xs text-muted-foreground">Test networks: reference value only.</p>}
        </CardContent>
      </Card>
      {p.errors.map((e) => <Notice key={e.network.id} tone="warning" title={`${e.network.name} unavailable`}>{e.error}</Notice>)}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Token holdings</CardTitle></CardHeader>
          <CardContent className="px-3">
            {p.isLoading && !held.length ? Array.from({ length: 3 }, (_, i) => <HoldingSkeleton key={i} />) : held.length ? held.map((x) => <HoldingRow key={x.id} h={x} reference={p.isReference} link={false} />) : <EmptyState title="No balances">No balances on active networks for known tokens.</EmptyState>}
            <p className="px-2 pt-2 text-xs text-muted-foreground">Shows native coins and the tokens in Owlet&apos;s list plus tokens you added. Other tokens held by this address are not listed.</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Recent transactions</CardTitle></CardHeader>
          <CardContent className="px-3">
            {h.items.slice(0, 25).map((t) => <TxRow key={t.id} tx={t} />)}
            {!h.isLoading && !h.items.length && <EmptyState icon={<Clock className="size-5" />} title="No transactions found">On the active networks.</EmptyState>}
            {h.unavailable.map((u) => <p key={u.network.id} className="px-2 py-1 text-xs text-muted-foreground">{u.network.shortName}: {u.reason}</p>)}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
