"use client";
import { useQuery } from "@tanstack/react-query";
import { usePrefs } from "./use-stores";

export interface MarketCoin {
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
  sparkline7d: number[] | null;
}

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const b = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(b.error ?? "Market data unavailable");
  return b;
}

export function useCurrency() {
  return usePrefs().fiat === "EUR" ? "eur" : "usd";
}

export function useDiscover(view: string) {
  const cur = useCurrency();
  return useQuery({
    queryKey: ["discover", view, cur],
    queryFn: () => get<{ coins: MarketCoin[]; note?: string; unavailable?: string; asOf: number }>(`/api/market/discover?view=${view}&currency=${cur}`),
    staleTime: 60_000,
    retry: 1,
  });
}

export function useMarkets(ids: string[], sparkline = false) {
  const cur = useCurrency();
  const key = [...new Set(ids)].sort().join(",");
  return useQuery({
    queryKey: ["markets", key, cur, sparkline],
    queryFn: () => get<{ coins: MarketCoin[] }>(`/api/market/markets?ids=${key}&currency=${cur}${sparkline ? "&sparkline=1" : ""}`),
    enabled: key.length > 0,
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: 1,
  });
}

export function useCoinSearch(q: string) {
  const query = q.trim();
  return useQuery({
    queryKey: ["coin-search", query],
    queryFn: () => get<{ results: { id: string; name: string; symbol: string; marketCapRank: number | null; image: string | null }[] }>(`/api/market/search?q=${encodeURIComponent(query)}`),
    enabled: query.length >= 2,
    staleTime: 5 * 60_000,
    retry: 0,
  });
}
