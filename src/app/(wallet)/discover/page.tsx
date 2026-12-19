"use client";
import { Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EmptyState, Notice, Skeleton, Tabs, TabsList, TabsTrigger } from "@/components/ui/misc";
import { PageHeader, TokenLogo } from "@/components/wallet/common";
import { CoinRow, WatchButton } from "@/components/wallet/market";
import { useCoinSearch, useDiscover } from "@/hooks/use-market";

const VIEWS = [
  { id: "trending", label: "Trending" },
  { id: "popular", label: "Popular" },
  { id: "gainers", label: "Top gainers" },
  { id: "losers", label: "Top losers" },
  { id: "new", label: "New" },
];

function SearchResults({ q }: { q: string }) {
  const s = useCoinSearch(q);
  if (s.isLoading) return <div className="space-y-2 p-3">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>;
  if (s.error) return <Notice tone="warning" className="m-3">{(s.error as Error).message}</Notice>;
  if (!s.data?.results.length) return <EmptyState icon={<Search className="size-5" />} title="No tokens found">Check the spelling, or paste the token name. Be careful with look-alike names.</EmptyState>;
  return (
    <div className="px-3 py-2">
      {s.data.results.map((r) => (
        <Link key={r.id} href={`/discover/${r.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted">
          <TokenLogo src={r.image} symbol={r.symbol} size={28} />
          <span className="flex-1"><span className="font-medium">{r.name}</span> <span className="text-xs text-muted-foreground">{r.symbol}</span></span>
          <span className="text-xs text-muted-foreground">{r.marketCapRank ? `#${r.marketCapRank}` : "Unranked"}</span>
          <WatchButton id={r.id} name={r.name} />
        </Link>
      ))}
    </div>
  );
}

export default function Discover() {
  const [view, setView] = useState("trending");
  const [q, setQ] = useState("");
  const d = useDiscover(view);
  return (
    <div className="space-y-5">
      <PageHeader title="Discover" description="Market data for tokens across networks. Listing here is not an endorsement or a safety rating." />
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tokens by name or symbol" className="pl-10" aria-label="Search tokens" />
      </div>
      {q.trim().length >= 2 ? (
        <Card><SearchResults q={q} /></Card>
      ) : (
        <>
          <Tabs value={view} onValueChange={setView}>
            <TabsList className="flex-wrap">
              {VIEWS.map((v) => <TabsTrigger key={v.id} value={v.id}>{v.label}</TabsTrigger>)}
            </TabsList>
          </Tabs>
          {d.data?.note && <p className="text-xs text-muted-foreground">{d.data.note}</p>}
          <Card>
            <CardContent className="px-3 py-2">
              {d.isLoading ? (
                Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="my-2 h-12" />)
              ) : d.error ? (
                <Notice tone="warning" className="my-2" title="Market data unavailable">{(d.error as Error).message}</Notice>
              ) : d.data?.unavailable ? (
                <Notice className="my-2" title="Not available">{d.data.unavailable}</Notice>
              ) : d.data?.coins.length ? (
                d.data.coins.map((c) => <CoinRow key={c.id} c={c} />)
              ) : (
                <EmptyState title="Nothing to show">No tokens match this view right now.</EmptyState>
              )}
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground">Data: CoinGecko. Prices are indicative and can differ from what you get in a swap.</p>
        </>
      )}
    </div>
  );
}
