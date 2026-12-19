"use client";
import { useQueries } from "@tanstack/react-query";
import type { Network } from "@/lib/chains/registry";
import type { HistoryItem, HistoryResult } from "@/lib/history/types";
import type { EsploraTx } from "@/lib/btc/esplora";
import { addressFor, btcClient, tokensFor, type AddressOwner } from "./use-portfolio";
import { useLocalTxs, usePrefs } from "./use-stores";
import { friendlyError } from "@/lib/util/format";

function mapBtc(network: Network, me: string, txs: EsploraTx[]): HistoryItem[] {
  return txs.map((t) => {
    const fromMe = t.vin.some((i) => i.prevout?.scriptpubkey_address === me);
    const toMe = t.vout.filter((o) => o.scriptpubkey_address === me).reduce((s, o) => s + o.value, 0);
    const toOthers = t.vout.filter((o) => o.scriptpubkey_address !== me);
    const outValue = toOthers.reduce((s, o) => s + o.value, 0);
    return {
      id: `${network.id}:${t.txid}`,
      networkId: network.id,
      hash: t.txid,
      from: fromMe ? me : t.vin[0]?.prevout?.scriptpubkey_address ?? "unknown",
      to: fromMe ? toOthers[0]?.scriptpubkey_address ?? me : me,
      direction: fromMe ? (outValue ? "out" : "self") : "in",
      type: fromMe ? "send" : "receive",
      value: String(fromMe ? outValue : toMe),
      symbol: network.nativeSymbol,
      decimals: 8,
      timestamp: (t.status.block_time ?? 0) * 1000,
      status: t.status.confirmed ? "confirmed" : "pending",
      blockNumber: t.status.block_height,
      fee: fromMe ? String(t.fee) : undefined,
    };
  });
}

async function load(network: Network, account: AddressOwner): Promise<HistoryResult> {
  const addr = addressFor(account, network);
  if (!addr) return { available: false, reason: "No address on this network", items: [] };
  if (network.family === "btc") {
    const txs = await btcClient(network.btcNetwork).txs(addr);
    return { available: true, source: "Esplora", items: mapBtc(network, addr, txs) };
  }
  const r = await fetch(`/api/history?chainId=${network.chainId}&address=${addr}`);
  const body = (await r.json()) as HistoryResult;
  if (!r.ok && !body.reason) throw new Error("History unavailable");
  return body;
}

export function useHistory(account: AddressOwner | null, networks: Network[]) {
  const local = useLocalTxs();
  const prefs = usePrefs();
  const qs = useQueries({
    queries: networks.map((n) => ({
      queryKey: ["history", n.id, account?.id],
      queryFn: () => load(n, account!),
      enabled: Boolean(account && addressFor(account, n)),
      refetchInterval: 45_000,
      retry: 1,
    })),
  });
  {
    const ids = new Set(networks.map((n) => n.id));
    const remote: HistoryItem[] = [];
    const unavailable: { network: Network; reason: string }[] = [];
    qs.forEach((q, i) => {
      const n = networks[i];
      if (q.data?.available) {
        const tokens = tokensFor(n, prefs.customTokens);
        remote.push(
          ...q.data.items.map((it) => {
            // Local block scan cannot read token metadata; fill it from the registry.
            if (it.symbol === "TOKEN" && it.tokenAddress) {
              const t = tokens.find((x) => x.address.toLowerCase() === it.tokenAddress!.toLowerCase());
              if (t) return { ...it, symbol: t.symbol, decimals: t.decimals };
            }
            return it;
          }),
        );
      } else if (q.data && !q.data.available) unavailable.push({ network: n, reason: q.data.reason ?? "Unavailable" });
      else if (q.error) unavailable.push({ network: n, reason: friendlyError(q.error) });
    });
    const addrs = account ? [account.evmAddress?.toLowerCase(), account.btc?.mainnet, account.btc?.testnet].filter(Boolean) : [];
    const remoteHashes = new Set(remote.map((r) => `${r.networkId}:${r.hash.toLowerCase()}`));
    const localItems = local.filter((l) => ids.has(l.networkId) && addrs.includes(l.account) && !remoteHashes.has(`${l.networkId}:${l.hash.toLowerCase()}`));
    const items = [...localItems, ...remote].sort((a, b) => (b.timestamp || Number.MAX_SAFE_INTEGER) - (a.timestamp || Number.MAX_SAFE_INTEGER));
    return { items, unavailable, isLoading: qs.some((q) => q.isLoading), refetch: () => qs.forEach((q) => q.refetch()) };
  }
}
