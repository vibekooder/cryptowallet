"use client";
import { Star } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState, Notice, Skeleton } from "@/components/ui/misc";
import { Change, PageHeader, Sparkline } from "@/components/wallet/common";
import { Gate } from "@/components/wallet/gate";
import { CoinRow, useWatchlist } from "@/components/wallet/market";
import { useEntitlements } from "@/hooks/use-entitlements";
import { useMarkets, type MarketCoin } from "@/hooks/use-market";

type Sort = "rank" | "change24h" | "change7d" | "name";

export default function Watchlist() {
  const ids = useWatchlist();
  const e = useEntitlements();
  const advanced = e.can("watchlist.advanced");
  const m = useMarkets(ids, advanced);
  const [sort, setSort] = useState<Sort>("rank");
  const coins = [...(m.data?.coins ?? [])].sort((a: MarketCoin, b: MarketCoin) =>
    sort === "name" ? a.name.localeCompare(b.name) : sort === "rank" ? (a.marketCapRank ?? 1e9) - (b.marketCapRank ?? 1e9) : (b[sort] ?? -1e9) - (a[sort] ?? -1e9),
  );
  const missing = m.data ? ids.filter((id) => !m.data!.coins.some((c) => c.id === id)) : [];
  return (
    <div className="space-y-5">
      <PageHeader
        title="Watchlist"
        description={e.limits.watchlist == null ? "Tokens you follow." : `Tokens you follow (${ids.length} of ${e.limits.watchlist} on the Free plan).`}
        actions={<Button asChild variant="outline" size="sm"><Link href="/discover">Find tokens</Link></Button>}
      />
      {ids.length === 0 ? (
        <Card><EmptyState icon={<Star className="size-5" />} title="Your watchlist is empty">Tap the star next to any token in <Link href="/discover" className="underline">Discover</Link> to follow its price.</EmptyState></Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">Sort</span>
            {(["rank", "change24h", ...(advanced ? (["change7d"] as const) : []), "name"] as Sort[]).map((s) => (
              <button key={s} onClick={() => setSort(s)} aria-pressed={sort === s} className={`rounded-full border px-2.5 py-1 ${sort === s ? "border-foreground bg-muted" : "bg-card"}`}>
                {s === "rank" ? "Market cap" : s === "change24h" ? "24h change" : s === "change7d" ? "7d change" : "Name"}
              </button>
            ))}
          </div>
          <Card>
            <CardContent className="px-3 py-2">
              {m.isLoading ? Array.from({ length: Math.min(ids.length, 6) }, (_, i) => <Skeleton key={i} className="my-2 h-12" />) : m.error ? (
                <Notice tone="warning" className="my-2" title="Market data unavailable">{(m.error as Error).message}</Notice>
              ) : (
                coins.map((c) => (
                  <CoinRow
                    key={c.id}
                    c={c}
                    extra={advanced ? (
                      <div className="hidden w-40 items-center gap-2 md:flex">
                        <Sparkline values={c.sparkline7d} />
                        <div className="text-right text-[11px] leading-tight"><p>7d <Change value={c.change7d} /></p><p>30d <Change value={c.change30d} /></p></div>
                      </div>
                    ) : undefined}
                  />
                ))
              )}
              {missing.length > 0 && <p className="px-2 py-2 text-xs text-muted-foreground">No market data for: {missing.join(", ")}.</p>}
            </CardContent>
          </Card>
          <Gate feature="watchlist.advanced" title="7-day sparklines, 7D/30D performance and sorting" compact>{null}</Gate>
        </>
      )}
    </div>
  );
}
