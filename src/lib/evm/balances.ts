import { erc20Abi, type PublicClient } from "viem";
import type { EvmNetwork, TokenConfig } from "@/lib/chains/registry";

export interface EvmBalance {
  networkId: string;
  token?: TokenConfig;
  symbol: string;
  decimals: number;
  raw: bigint;
}

/**
 * Reads the native balance plus every listed ERC-20 balance in one multicall where
 * the chain supports it (falls back to individual calls otherwise).
 */
export async function fetchEvmBalances(client: PublicClient, network: EvmNetwork, owner: `0x${string}`, tokens: TokenConfig[]): Promise<EvmBalance[]> {
  const native = await client.getBalance({ address: owner });
  const out: EvmBalance[] = [{ networkId: network.id, symbol: network.nativeSymbol, decimals: network.nativeDecimals, raw: native }];
  if (!tokens.length) return out;
  let raws: (bigint | null)[];
  if (network.viemChain.contracts?.multicall3) {
    const res = await client.multicall({
      contracts: tokens.map((t) => ({ address: t.address, abi: erc20Abi, functionName: "balanceOf" as const, args: [owner] as const })),
      allowFailure: true,
    });
    raws = res.map((r) => (r.status === "success" ? (r.result as bigint) : null));
  } else {
    raws = await Promise.all(
      tokens.map((t) => client.readContract({ address: t.address, abi: erc20Abi, functionName: "balanceOf", args: [owner] }).catch(() => null)),
    );
  }
  tokens.forEach((t, i) => {
    const raw = raws[i];
    if (raw !== null) out.push({ networkId: network.id, token: t, symbol: t.symbol, decimals: t.decimals, raw });
  });
  return out;
}
