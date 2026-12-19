/**
 * RPC provider abstraction (client side).
 *
 * The browser never talks to RPC providers directly: every JSON-RPC call goes to
 * this app's /api/rpc/<chainId> endpoint, which holds provider API keys, applies
 * a method allow-list and rate limits, and fails over between providers.
 * Transactions are signed in the browser; only signed raw transactions are sent.
 */
import { createPublicClient, http, type PublicClient } from "viem";
import type { EvmNetwork } from "@/lib/chains/registry";

const cache = new Map<number, PublicClient>();

export function rpcEndpoint(chainId: number) {
  return `/api/rpc/${chainId}`;
}

export function publicClientFor(network: EvmNetwork): PublicClient {
  let c = cache.get(network.chainId);
  if (!c) {
    c = createPublicClient({
      chain: network.viemChain,
      transport: http(rpcEndpoint(network.chainId), { batch: { wait: 16 }, retryCount: 2, timeout: 20_000 }),
    }) as PublicClient;
    cache.set(network.chainId, c);
  }
  return c;
}
