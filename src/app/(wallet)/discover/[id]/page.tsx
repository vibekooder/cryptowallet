"use client";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { use, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, Notice, Skeleton } from "@/components/ui/misc";
import { AreaChart } from "@/components/wallet/area-chart";
import { Change, CopyButton, TokenLogo } from "@/components/wallet/common";
import { WatchButton } from "@/components/wallet/market";
import { TokenSecurityCheck } from "@/components/wallet/token-security";
import { useCurrency } from "@/hooks/use-market";
import { usePrefs } from "@/hooks/use-stores";
import { getEvmNetworkByChainId, explorerAddressUrl } from "@/lib/chains/registry";
import { COINGECKO_PLATFORMS } from "@/lib/market/platforms";
import { formatFiat } from "@/lib/util/format";

interface CoinDetail {
  id: string;
  symbol: string;
  name: string;
  image: string | null;
  price: number | null;
  marketCap: number | null;
  marketCapRank: number | null;
  volume24h: number | null;
  change24h: number | null;
  change7d: number | null;
  change30d: number | null;
  description: string;
  homepage: string | null;
  categories: string[];
  platforms: Record<string, string>;
  circulatingSupply: number | null;
  totalSupply: number | null;
  ath: number | null;
  athDate: string | null;
}

function Stat({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="rounded-lg bg-muted px-3 py-2.5">
      <p className="text-[11px] text-muted-foreground">{k}</p>
      <p className="tabular text-sm font-medium">{v}</p>
    </div>
  );
}

export default function TokenDetails({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const cur = useCurrency();
  const { fiat } = usePrefs();
  const [days, setDays] = useState(30);
  const coin = useQuery({
    queryKey: ["coin", id, cur],
    queryFn: async () => {
      const r = await fetch(`/api/market/coin/${encodeURIComponent(id)}?currency=${cur}`);
      const b = (await r.json()) as { coin?: CoinDetail; error?: string };
      if (!r.ok || !b.coin) throw new Error(b.error ?? "Unavailable");
      return b.coin;
    },
    retry: 1,
  });
  const hist = useQuery({
    queryKey: ["price-history", id, cur, days],
    queryFn: async () => {
      const r = await fetch(`/api/prices/history?id=${encodeURIComponent(id)}&currency=${cur}&days=${days}`);
      const b = (await r.json()) as { prices: [number, number][]; error?: string };
      if (!r.ok) throw new Error(b.error ?? "Unavailable");
      return b.prices;
    },
    staleTime: 5 * 60_000,
    retry: 1,
  });
  const c = coin.data;
  const money = (v: number | null | undefined, compact = false) => (v == null ? "—" : formatFiat(v, fiat, { compact }));
  const contracts = c ? Object.entries(c.platforms) : [];

  return (
    <div className="space-y-5">
      <Button asChild variant="ghost" size="sm" className="-ml-2"><Link href="/discover"><ArrowLeft /> Discover</Link></Button>
      {coin.isLoading ? (
        <Skeleton className="h-40" />
      ) : coin.error ? (
        <Notice tone="warning" title="Token unavailable">{(coin.error as Error).message}</Notice>
      ) : c ? (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <TokenLogo src={c.image} symbol={c.symbol} size={44} />
            <div className="flex-1">
              <h1 className="text-2xl font-semibold tracking-tight">{c.name} <span className="text-base font-normal text-muted-foreground">{c.symbol}</span></h1>
              <p className="flex items-center gap-2 text-sm">
                <span className="tabular text-lg font-medium">{money(c.price)}</span>
                <Change value={c.change24h} /> <span className="text-xs text-muted-foreground">24h</span>
                {c.marketCapRank && <Badge>#{c.marketCapRank}</Badge>}
              </p>
            </div>
            <WatchButton id={c.id} name={c.name} />
          </div>
          <Card>
            <CardContent className="space-y-3 p-5">
              <div className="flex justify-end gap-1">
                {[1, 7, 30, 90, 365].map((d) => (
                  <button key={d} onClick={() => setDays(d)} className={`rounded-full px-2.5 py-1 text-xs ${days === d ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground"}`}>{d === 1 ? "24H" : d === 365 ? "1Y" : `${d}D`}</button>
                ))}
              </div>
              {hist.data && hist.data.length > 1 ? <AreaChart points={hist.data} /> : hist.isLoading ? <Skeleton className="h-[180px]" /> : <div className="grid h-[180px] place-items-center text-sm text-muted-foreground">{hist.error ? (hist.error as Error).message : "No price history"}</div>}
            </CardContent>
          </Card>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat k="Market cap" v={money(c.marketCap, true)} />
            <Stat k="24h volume" v={money(c.volume24h, true)} />
            <Stat k="7d" v={<Change value={c.change7d} />} />
            <Stat k="30d" v={<Change value={c.change30d} />} />
            <Stat k="Circulating supply" v={c.circulatingSupply != null ? c.circulatingSupply.toLocaleString("en-US", { maximumFractionDigits: 0 }) : "—"} />
            <Stat k="Total supply" v={c.totalSupply != null ? c.totalSupply.toLocaleString("en-US", { maximumFractionDigits: 0 }) : "—"} />
            <Stat k="All-time high" v={money(c.ath)} />
            <Stat k="ATH date" v={c.athDate ? new Date(c.athDate).toLocaleDateString() : "—"} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Contracts and security</CardTitle>
              <p className="text-sm text-muted-foreground">Always check the contract address. Scam tokens copy names and symbols of real ones.</p>
            </CardHeader>
            <CardContent className="space-y-4">
              {contracts.length === 0 && <p className="text-sm text-muted-foreground">No token contracts listed. This is usually a native coin of its own blockchain.</p>}
              {contracts.map(([platform, address]) => {
                const meta = COINGECKO_PLATFORMS[platform];
                const net = meta ? getEvmNetworkByChainId(meta.chainId) : undefined;
                const url = net && /^0x[0-9a-fA-F]{40}$/.test(address) ? explorerAddressUrl(net, address) : null;
                return (
                  <div key={platform} className="space-y-2 border-b pb-4 last:border-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{meta?.name ?? platform}</span>
                      {!meta && <Badge>Network not supported in Owlet</Badge>}
                      <span className="break-all font-mono text-xs text-muted-foreground">{address}</span>
                      <CopyButton value={address} />
                      {url && <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">Explorer <ExternalLink className="size-3" /></a>}
                    </div>
                    {meta && /^0x[0-9a-fA-F]{40}$/.test(address) && <TokenSecurityCheck chainId={meta.chainId} address={address} />}
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {(c.description || c.homepage || c.categories.length > 0) && (
            <Card>
              <CardHeader><CardTitle>About</CardTitle></CardHeader>
              <CardContent className="space-y-3 text-sm">
                {c.categories.length > 0 && <div className="flex flex-wrap gap-1.5">{c.categories.map((x) => <Badge key={x}>{x}</Badge>)}</div>}
                {c.description && <p className="whitespace-pre-line leading-relaxed text-muted-foreground">{c.description}</p>}
                {c.homepage && (
                  <p className="text-xs text-muted-foreground">
                    Website listed by CoinGecko: <span className="font-mono">{c.homepage}</span>. Type addresses yourself or use bookmarks; do not trust links from messages or token names.
                  </p>
                )}
              </CardContent>
            </Card>
          )}
          <p className="text-xs text-muted-foreground">Market data: CoinGecko. Information only, not investment advice.</p>
        </>
      ) : null}
    </div>
  );
}
