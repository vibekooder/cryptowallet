import "server-only";
import { getAddress, isAddress } from "viem";
import { getEvmNetworkByChainId } from "@/lib/chains/registry";
import { env } from "./env";

/**
 * DEX aggregation via the 0x Swap API v2 (AllowanceHolder flow).
 * Requires ZEROX_API_KEY (free tier at https://dashboard.0x.org). Mainnets only:
 * 0x does not support testnets, so swaps are disabled in testnet mode.
 */
export const NATIVE_TOKEN = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

/**
 * 0x AllowanceHolder contract addresses. Quotes whose transaction target is not
 * one of these are rejected, so a compromised/malicious API response cannot
 * redirect a signature to an arbitrary contract.
 */
export const ALLOWANCE_HOLDERS = new Set(
  ["0x0000000000001fF3684f28c67538d4D072C22734"].map((a) => a.toLowerCase()),
);

export interface SwapParams {
  chainId: number;
  sellToken: string;
  buyToken: string;
  sellAmount: string;
  taker: string;
  slippageBps: number;
}

export class SwapUnavailableError extends Error {}

export function swapAvailability(chainId: number): { available: boolean; reason?: string } {
  const n = getEvmNetworkByChainId(chainId);
  if (!n) return { available: false, reason: "Unsupported network" };
  if (!n.swapSupported) return { available: false, reason: `Swaps are not available on ${n.name}. DEX aggregators only route on mainnets.` };
  if (!env().ZEROX_API_KEY) return { available: false, reason: "Swaps need a 0x API key. Set ZEROX_API_KEY on the server." };
  return { available: true };
}

function validate(p: SwapParams) {
  for (const t of [p.sellToken, p.buyToken, p.taker]) if (!isAddress(t, { strict: false })) throw new SwapUnavailableError("Invalid address");
  if (!/^\d{1,78}$/.test(p.sellAmount) || BigInt(p.sellAmount) === 0n) throw new SwapUnavailableError("Invalid amount");
  if (!Number.isInteger(p.slippageBps) || p.slippageBps < 1 || p.slippageBps > 5000) throw new SwapUnavailableError("Slippage must be between 0.01% and 50%");
  if (p.sellToken.toLowerCase() === p.buyToken.toLowerCase()) throw new SwapUnavailableError("Choose two different tokens");
}

export async function zeroExRequest(kind: "price" | "quote", p: SwapParams, fetcher: typeof fetch = fetch) {
  const avail = swapAvailability(p.chainId);
  if (!avail.available) throw new SwapUnavailableError(avail.reason);
  validate(p);
  const qs = new URLSearchParams({
    chainId: String(p.chainId),
    sellToken: getAddress(p.sellToken),
    buyToken: getAddress(p.buyToken),
    sellAmount: p.sellAmount,
    taker: getAddress(p.taker),
    slippageBps: String(p.slippageBps),
  });
  const r = await fetcher(`https://api.0x.org/swap/allowance-holder/${kind}?${qs}`, {
    headers: { "0x-api-key": env().ZEROX_API_KEY!, "0x-version": "v2", accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const body = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (!r.ok) throw new SwapUnavailableError(String((body as { message?: string }).message ?? `Swap provider error (HTTP ${r.status})`));
  if (body.liquidityAvailable === false) throw new SwapUnavailableError("No liquidity available for this pair and amount.");
  if (kind === "quote") {
    const tx = body.transaction as { to?: string } | undefined;
    if (!tx?.to || !ALLOWANCE_HOLDERS.has(tx.to.toLowerCase())) throw new SwapUnavailableError("Quote rejected: unexpected settlement contract.");
    const spender = (body.issues as { allowance?: { spender?: string } | null } | undefined)?.allowance?.spender;
    if (spender && !ALLOWANCE_HOLDERS.has(spender.toLowerCase())) throw new SwapUnavailableError("Quote rejected: unexpected approval spender.");
  }
  return body;
}
