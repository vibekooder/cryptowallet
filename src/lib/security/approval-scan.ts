import { encodeFunctionData, erc20Abi, erc721Abi, maxUint256, type PublicClient } from "viem";
import type { EvmNetwork, TokenConfig } from "@/lib/chains/registry";
import type { HistoryItem } from "@/lib/history/types";
import type { ApprovalState } from "./alerts";

/**
 * Finds token permissions the account granted (from its transaction history)
 * and reads their CURRENT on-chain state. Coverage is limited to approvals that
 * appear in the history window the indexer returns.
 */
export function approvalCandidates(items: HistoryItem[]) {
  const map = new Map<string, { networkId: string; kind: "erc20" | "all"; token: string; spender: string }>();
  for (const t of items) {
    if (!t.approval || t.status === "failed") continue;
    const key = `${t.networkId}:${t.approval.kind}:${t.approval.token.toLowerCase()}:${t.approval.spender.toLowerCase()}`;
    if (!map.has(key)) map.set(key, { networkId: t.networkId, kind: t.approval.kind, token: t.approval.token, spender: t.approval.spender });
  }
  return [...map.values()];
}

const UNLIMITED = maxUint256 / 2n;

export async function readApprovalStates(
  client: PublicClient,
  network: EvmNetwork,
  owner: `0x${string}`,
  candidates: { kind: "erc20" | "all"; token: string; spender: string }[],
  knownTokens: TokenConfig[],
): Promise<ApprovalState[]> {
  return Promise.all(
    candidates.map(async (c) => {
      const token = c.token as `0x${string}`;
      const spender = c.spender as `0x${string}`;
      const known = knownTokens.find((t) => t.address.toLowerCase() === c.token.toLowerCase());
      const [code, symbol] = await Promise.all([
        client.getCode({ address: spender }).catch(() => undefined),
        known?.symbol ?? client.readContract({ address: token, abi: erc20Abi, functionName: "symbol" }).catch(() => "token"),
      ]);
      const base = { networkId: network.id, kind: c.kind, token: c.token, tokenSymbol: String(symbol).slice(0, 16), spender: c.spender, spenderIsContract: Boolean(code && code !== "0x") };
      if (c.kind === "erc20") {
        const [allowance, decimals] = await Promise.all([
          client.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [owner, spender] }),
          known?.decimals ?? client.readContract({ address: token, abi: erc20Abi, functionName: "decimals" }).catch(() => undefined),
        ]);
        return { ...base, allowance, decimals: decimals === undefined ? undefined : Number(decimals), unlimited: allowance >= UNLIMITED };
      }
      const approvedForAll = await client.readContract({ address: token, abi: erc721Abi, functionName: "isApprovedForAll", args: [owner, spender] });
      return { ...base, approvedForAll };
    }),
  );
}

/** Calldata that revokes a permission: approve(spender, 0) or setApprovalForAll(operator, false). */
export function revokeCall(a: Pick<ApprovalState, "kind" | "token" | "spender">) {
  const to = a.token as `0x${string}`;
  const spender = a.spender as `0x${string}`;
  return a.kind === "erc20"
    ? { to, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender, 0n] }) }
    : { to, data: encodeFunctionData({ abi: erc721Abi, functionName: "setApprovalForAll", args: [spender, false] }) };
}
