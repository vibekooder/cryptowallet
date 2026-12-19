"use client";
import { useQueries } from "@tanstack/react-query";
import type { ValuedHolding } from "./use-portfolio";
import { usePrefs } from "./use-stores";

/**
 * Portfolio performance = CURRENT holdings × HISTORICAL prices.
 * This shows how the value of what you hold now has moved; it does not replay
 * past balances (that would require full historical balance indexing).
 */
export function usePerformance(holdings: ValuedHolding[], days: number) {
  const { fiat } = usePrefs();
  const cur = fiat === "EUR" ? "eur" : "usd";
  const byId = new Map<string, number>();
  for (const h of holdings) if (h.coingeckoId && h.amount > 0) byId.set(h.coingeckoId, (byId.get(h.coingeckoId) ?? 0) + h.amount);
  const ids = [...byId.keys()].sort();
  const qs = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["price-history", id, cur, days],
      queryFn: async () => {
        const r = await fetch(`/api/prices/history?id=${id}&currency=${cur}&days=${days}`);
        const b = (await r.json()) as { prices: [number, number][]; error?: string };
        if (!r.ok) throw new Error(b.error ?? "Unavailable");
        return b.prices;
      },
      staleTime: 5 * 60_000,
      retry: 1,
    })),
  });
  {
    const error = qs.find((q) => q.error)?.error as Error | undefined;
    if (!ids.length) return { points: [] as [number, number][], isLoading: false, error: undefined };
    if (qs.some((q) => !q.data)) return { points: [], isLoading: qs.some((q) => q.isLoading), error };
    const base = qs[0].data!;
    const points: [number, number][] = base.map(([t]) => {
      let total = 0;
      ids.forEach((id, i) => {
        const series = qs[i].data!;
        // nearest earlier price
        let lo = 0;
        let hi = series.length - 1;
        while (lo < hi) {
          const mid = (lo + hi + 1) >> 1;
          if (series[mid][0] <= t) lo = mid;
          else hi = mid - 1;
        }
        total += (series[lo]?.[1] ?? 0) * byId.get(id)!;
      });
      return [t, total];
    });
    return { points, isLoading: false, error };
  }
}
