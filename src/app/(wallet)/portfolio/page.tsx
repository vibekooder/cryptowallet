"use client";
import { PieChart } from "lucide-react";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, Notice, Skeleton } from "@/components/ui/misc";
import { AddTokenDialog } from "@/components/wallet/add-token-dialog";
import { AreaChart } from "@/components/wallet/area-chart";
import { Change, HoldingRow, HoldingSkeleton, Money, PageHeader } from "@/components/wallet/common";
import { usePerformance } from "@/hooks/use-performance";
import { useValuedPortfolio } from "@/hooks/use-portfolio";
import { usePrefs, useSelectedAccount } from "@/hooks/use-stores";
import { prefsStore } from "@/lib/state/prefs";

const PALETTE = ["var(--accent)", "#16a34a", "#f59e0b", "#8b5cf6", "#ef4444", "#0ea5e9", "#a3a3a3"];

export default function Portfolio() {
  const account = useSelectedAccount();
  const prefs = usePrefs();
  const p = useValuedPortfolio(account);
  const [days, setDays] = useState(30);
  const perf = usePerformance(p.valued, days);
  const priced = p.valued.filter((x) => (x.value ?? 0) > 0);
  // Allocation groups the same asset across networks (e.g. ETH on Base + Arbitrum).
  const groups = new Map<string, number>();
  priced.forEach((x) => groups.set(x.symbol.replace(/^t/, ""), (groups.get(x.symbol.replace(/^t/, "")) ?? 0) + (x.value ?? 0)));
  const alloc = [...groups.entries()].sort((a, b) => b[1] - a[1]);
  const top = alloc.slice(0, 6);
  const other = alloc.slice(6).reduce((s, [, v]) => s + v, 0);
  const slices = other > 0 ? [...top, ["Other", other] as [string, number]] : top;
  const change = perf.points.length > 1 ? ((perf.points.at(-1)![1] - perf.points[0][1]) / (perf.points[0][1] || 1)) * 100 : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Portfolio" description="Estimated market value of your balances across active networks." actions={<AddTokenDialog />} />
      {p.isReference && <Notice tone="warning" title="Testnet mode">Values use mainnet prices for reference only. Testnet assets cannot be sold and are worth nothing.</Notice>}
      <Card>
        <CardContent className="space-y-4 p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">Estimated value ({prefs.fiat})</p>
              <div className="flex items-baseline gap-3">
                <Money value={p.prices.data ? p.total : undefined} className="text-3xl font-semibold" />
                <Change value={change} />
                <span className="text-xs text-muted-foreground">{days === 1 ? "24h" : `${days}d`}</span>
              </div>
            </div>
            <div className="flex gap-1">
              {[1, 7, 30, 90, 365].map((d) => (
                <button key={d} onClick={() => setDays(d)} className={`rounded-full px-2.5 py-1 text-xs ${days === d ? "bg-muted font-medium" : "text-muted-foreground hover:text-foreground"}`}>{d === 1 ? "24H" : d === 365 ? "1Y" : `${d}D`}</button>
              ))}
            </div>
          </div>
          {perf.points.length > 1 ? (
            <AreaChart points={perf.points} />
          ) : perf.isLoading ? (
            <Skeleton className="h-[180px]" />
          ) : (
            <div className="grid h-[180px] place-items-center text-sm text-muted-foreground">{perf.error ? perf.error.message : "No priced assets to chart yet."}</div>
          )}
          <p className="text-xs text-muted-foreground">Performance applies historical market prices to your current holdings. It does not reflect past deposits or withdrawals.</p>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <Card>
          <CardHeader><CardTitle>Allocation</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            {slices.length ? (
              <>
                <div className="flex h-2.5 overflow-hidden rounded-full bg-muted">
                  {slices.map(([k, v], i) => <span key={k} style={{ width: `${(v / p.total) * 100}%`, background: PALETTE[i % PALETTE.length] }} />)}
                </div>
                <ul className="space-y-2 text-sm">
                  {slices.map(([k, v], i) => (
                    <li key={k} className="flex items-center gap-2">
                      <span className="size-2 rounded-full" style={{ background: PALETTE[i % PALETTE.length] }} />
                      <span className="flex-1">{k}</span>
                      <span className="tabular text-muted-foreground">{((v / p.total) * 100).toFixed(1)}%</span>
                      <Money value={v} className="w-24 text-right" reference={p.isReference} />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <EmptyState icon={<PieChart className="size-5" />} title="Nothing to allocate">Priced balances will appear here.</EmptyState>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>All assets</CardTitle></CardHeader>
          <CardContent className="px-3">
            {p.isLoading && !p.valued.length ? Array.from({ length: 5 }, (_, i) => <HoldingSkeleton key={i} />) : p.valued.map((x) => <HoldingRow key={x.id} h={x} reference={p.isReference} />)}
            {prefs.hiddenAssets.length > 0 && (
              <button className="mt-2 px-2 text-xs text-muted-foreground underline" onClick={() => prefsStore.set({ hiddenAssets: [] })}>
                Show {prefs.hiddenAssets.length} hidden token{prefs.hiddenAssets.length > 1 ? "s" : ""}
              </button>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
