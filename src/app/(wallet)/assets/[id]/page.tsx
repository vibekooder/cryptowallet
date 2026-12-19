"use client";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, EyeOff } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AssetIcon } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Notice, Skeleton } from "@/components/ui/misc";
import { AreaChart } from "@/components/wallet/area-chart";
import { Change, CopyButton, Money, NetworkLabel, TxRow } from "@/components/wallet/common";
import { useHistory } from "@/hooks/use-history";
import { useValuedPortfolio } from "@/hooks/use-portfolio";
import { useSelectedAccount } from "@/hooks/use-stores";
import { useQuery } from "@tanstack/react-query";
import { explorerAddressUrl, getNetwork, parseAssetId } from "@/lib/chains/registry";
import { prefsStore } from "@/lib/state/prefs";
import { formatAmount } from "@/lib/util/format";
import { usePrefs } from "@/hooks/use-stores";

export default function AssetDetail() {
  const { id } = useParams<{ id: string }>();
  const assetKey = decodeURIComponent(id);
  const router = useRouter();
  const account = useSelectedAccount();
  const prefs = usePrefs();
  const p = useValuedPortfolio(account);
  const { networkId, tokenAddress } = parseAssetId(assetKey);
  const network = getNetwork(networkId);
  const nets = network ? [network] : [];
  const h = useHistory(account, nets);
  const holding = p.valued.find((x) => x.id === assetKey);
  const [days, setDays] = useState(30);
  const cur = prefs.fiat === "EUR" ? "eur" : "usd";
  const chart = useQuery({
    queryKey: ["price-history", holding?.coingeckoId, cur, days],
    queryFn: async () => {
      const r = await fetch(`/api/prices/history?id=${holding!.coingeckoId}&currency=${cur}&days=${days}`);
      const b = await r.json();
      if (!r.ok) throw new Error(b.error);
      return b.prices as [number, number][];
    },
    enabled: Boolean(holding?.coingeckoId),
  });

  if (!network) return <EmptyState title="Unknown asset" />;
  const txs = h.items.filter((t) => (tokenAddress ? t.tokenAddress?.toLowerCase() === tokenAddress.toLowerCase() : !t.tokenAddress));
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <AssetIcon symbol={holding?.symbol ?? "?"} color={network.color} size={48} />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{holding?.name ?? "Asset"}</h1>
          <NetworkLabel network={network} />
        </div>
      </div>
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-sm text-muted-foreground">Spendable balance</p>
              {holding ? (
                <p className="text-3xl font-semibold tabular">{formatAmount(holding.raw, holding.decimals, 8)} {holding.symbol}</p>
              ) : (
                <Skeleton className="mt-2 h-8 w-48" />
              )}
              {holding?.pendingRaw ? <p className="text-xs text-warning">Includes {formatAmount(holding.pendingRaw, 8, 8)} unconfirmed</p> : null}
              <p className="mt-1 text-sm"><Money value={holding?.value} reference={p.isReference} /> {p.isReference && <span className="text-xs text-muted-foreground">(reference)</span>}</p>
            </div>
            <div className="flex gap-2">
              <Button asChild><Link href={`/send?asset=${encodeURIComponent(assetKey)}`}><ArrowUpRight /> Send</Link></Button>
              <Button asChild variant="subtle"><Link href="/receive"><ArrowDownLeft /> Receive</Link></Button>
              {network.family === "evm" && <Button asChild variant="subtle"><Link href="/swap"><ArrowLeftRight /> Swap</Link></Button>}
            </div>
          </div>
          {holding?.coingeckoId && (
            <div className="space-y-2 border-t pt-4">
              <div className="flex items-center justify-between">
                <p className="text-sm">
                  Price <span className="font-medium"><Money value={holding.price} /></span> <Change value={holding.change24h} />
                </p>
                <div className="flex gap-1">
                  {[1, 7, 30, 90].map((d) => (
                    <button key={d} onClick={() => setDays(d)} className={`rounded-full px-2.5 py-0.5 text-xs ${days === d ? "bg-muted font-medium" : "text-muted-foreground"}`}>{d === 1 ? "24H" : `${d}D`}</button>
                  ))}
                </div>
              </div>
              {chart.data ? <AreaChart points={chart.data} /> : chart.isError ? <p className="py-8 text-center text-sm text-muted-foreground">{(chart.error as Error).message}</p> : <Skeleton className="h-[180px]" />}
              {p.isReference && <p className="text-xs text-muted-foreground">Mainnet market price shown for reference. Testnet {holding.symbol} has no market value.</p>}
            </div>
          )}
          {tokenAddress && (
            <div className="flex flex-wrap items-center gap-2 border-t pt-4 text-xs text-muted-foreground">
              Contract <span className="font-mono">{tokenAddress}</span>
              <CopyButton value={tokenAddress} />
              {explorerAddressUrl(network, tokenAddress) && <a className="underline" href={explorerAddressUrl(network, tokenAddress)!} target="_blank" rel="noopener noreferrer">Explorer</a>}
              <button
                className="ml-auto inline-flex items-center gap-1 hover:text-foreground"
                onClick={() => {
                  prefsStore.set((s) => ({ ...s, hiddenAssets: [...s.hiddenAssets, assetKey] }));
                  router.push("/portfolio");
                }}
              >
                <EyeOff className="size-3.5" /> Hide token
              </button>
            </div>
          )}
        </CardContent>
      </Card>
      {!holding?.coingeckoId && holding && <Notice>No market price is available for this token, so it is excluded from portfolio totals.</Notice>}
      <Card>
        <CardHeader><CardTitle>Transactions</CardTitle></CardHeader>
        <CardContent className="divide-y px-3">
          {txs.length ? txs.map((t) => <TxRow key={t.id} tx={t} />) : <EmptyState title={h.isLoading ? "Loading…" : "No transactions for this asset"} />}
        </CardContent>
      </Card>
    </div>
  );
}
