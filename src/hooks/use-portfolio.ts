"use client";
import { useQueries, useQuery } from "@tanstack/react-query";
import { assetId, type Network, type TokenConfig } from "@/lib/chains/registry";
import { fetchEvmBalances } from "@/lib/evm/balances";
import { publicClientFor } from "@/lib/evm/client";
import { btcBalanceFromStats, EsploraClient } from "@/lib/btc/esplora";
import { friendlyError, toNumber } from "@/lib/util/format";

/** Anything with public addresses: a local account or a watch-only tracked wallet. */
export interface AddressOwner {
  id: string;
  evmAddress: `0x${string}` | null;
  btc: { mainnet: string; testnet: string } | null;
}
import { useActiveNetworks, usePrefs } from "./use-stores";

export interface Holding {
  id: string;
  network: Network;
  symbol: string;
  name: string;
  decimals: number;
  raw: bigint;
  /** Unconfirmed BTC (mempool) included in raw; shown separately. */
  pendingRaw?: bigint;
  coingeckoId?: string;
  tokenAddress?: `0x${string}`;
  isNative: boolean;
}

export interface PriceQuote {
  usd: number;
  eur: number;
  usd_24h_change: number | null;
  eur_24h_change: number | null;
}

export function btcClient(network: "mainnet" | "testnet") {
  return new EsploraClient(`/api/btc/${network}`);
}

export function tokensFor(network: Network, custom: Record<string, TokenConfig[]>): TokenConfig[] {
  if (network.family !== "evm") return [];
  const extra = custom[network.id] ?? [];
  const seen = new Set(network.tokens.map((t) => t.address.toLowerCase()));
  return [...network.tokens, ...extra.filter((t) => !seen.has(t.address.toLowerCase()))];
}

export function addressFor(account: AddressOwner, network: Network): string | null {
  if (network.family === "evm") return account.evmAddress;
  if (!account.btc) return null;
  return (network.isTestnet ? account.btc.testnet : account.btc.mainnet) || null;
}

async function loadHoldings(network: Network, account: AddressOwner, custom: Record<string, TokenConfig[]>): Promise<Holding[]> {
  if (network.family === "evm") {
    if (!account.evmAddress) return [];
    const tokens = tokensFor(network, custom);
    const bals = await fetchEvmBalances(publicClientFor(network), network, account.evmAddress, tokens);
    return bals.map((b) => ({
      id: assetId(network.id, b.token?.address),
      network,
      symbol: b.symbol,
      name: b.token?.name ?? network.nativeName,
      decimals: b.decimals,
      raw: b.raw,
      coingeckoId: b.token ? b.token.coingeckoId : network.nativeCoingeckoId,
      tokenAddress: b.token?.address,
      isNative: !b.token,
    }));
  }
  const addr = addressFor(account, network);
  if (!addr) return [];
  const stats = await btcClient(network.btcNetwork).address(addr);
  const bal = btcBalanceFromStats(stats);
  return [{ id: assetId(network.id), network, symbol: network.nativeSymbol, name: network.nativeName, decimals: 8, raw: bal.total, pendingRaw: bal.unconfirmed, coingeckoId: network.nativeCoingeckoId, isNative: true }];
}

export function useHoldings(account: AddressOwner | null) {
  const networks = useActiveNetworks();
  const prefs = usePrefs();
  const queries = useQueries({
    queries: networks.map((n) => ({
      queryKey: ["holdings", n.id, account?.id, n.family === "evm" ? tokensFor(n, prefs.customTokens).length : 0],
      queryFn: () => loadHoldings(n, account!, prefs.customTokens),
      enabled: Boolean(account && addressFor(account, n)),
      refetchInterval: 30_000,
      retry: 1,
    })),
  });
  {
    const holdings: Holding[] = [];
    const errors: { network: Network; error: string }[] = [];
    queries.forEach((q, i) => {
      if (q.data) holdings.push(...q.data.filter((h) => !prefs.hiddenAssets.includes(h.id)));
      if (q.error) errors.push({ network: networks[i], error: friendlyError(q.error) });
    });
    return {
      holdings,
      errors,
      isLoading: queries.some((q) => q.isLoading),
      isFetching: queries.some((q) => q.isFetching),
      refetch: () => queries.forEach((q) => q.refetch()),
      networks,
    };
  }
}

export function usePrices(ids: string[]) {
  const key = [...new Set(ids.filter(Boolean))].sort();
  return useQuery({
    queryKey: ["prices", key.join(",")],
    queryFn: async () => {
      const r = await fetch(`/api/prices?ids=${key.join(",")}`);
      const body = (await r.json()) as { prices: Record<string, PriceQuote>; error?: string };
      if (!r.ok) throw new Error(body.error ?? "Market data unavailable");
      return body.prices;
    },
    enabled: key.length > 0,
    refetchInterval: 60_000,
    staleTime: 30_000,
    retry: 1,
  });
}

export interface ValuedHolding extends Holding {
  amount: number;
  price?: number;
  value?: number;
  change24h?: number | null;
}

/** Combines balances with prices. On testnets values are "reference only" (mainnet price × test balance). */
export function useValuedPortfolio(account: AddressOwner | null) {
  const h = useHoldings(account);
  const prefs = usePrefs();
  const prices = usePrices(h.holdings.map((x) => x.coingeckoId ?? ""));
  const cur = prefs.fiat === "EUR" ? "eur" : "usd";
  const valued: ValuedHolding[] = h.holdings
    .map((x) => {
      const q = x.coingeckoId ? prices.data?.[x.coingeckoId] : undefined;
      const amount = toNumber(x.raw, x.decimals);
      return { ...x, amount, price: q?.[cur], value: q ? amount * q[cur] : undefined, change24h: q ? q[`${cur}_24h_change`] : undefined };
    })
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || b.amount - a.amount);
  const total = valued.reduce((s, x) => s + (x.value ?? 0), 0);
  const prevTotal = valued.reduce((s, x) => s + (x.value && x.change24h != null ? x.value / (1 + x.change24h / 100) : x.value ?? 0), 0);
  const change24h = prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : null;
  return { ...h, valued, total, change24h, prices, isReference: prefs.testnetMode, currency: prefs.fiat };
}
