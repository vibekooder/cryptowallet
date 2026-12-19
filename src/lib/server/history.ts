import "server-only";
import { createPublicClient, http, type Hex } from "viem";
import { getEvmNetworkByChainId, type EvmNetwork } from "@/lib/chains/registry";
import type { HistoryItem, HistoryResult } from "@/lib/history/types";
import { decodeApproval } from "@/lib/history/approvals";
import { env } from "./env";
import { cacheGet, cacheSet } from "./redis";

/**
 * Transaction history from real chain data.
 * Provider order: Etherscan V2 multichain API (ETHERSCAN_API_KEY) → Blockscout
 * (keyless, where an instance exists) → direct block scan (local dev chain only).
 */
interface ScanTx {
  hash: string;
  from: string;
  to: string;
  value: string;
  timeStamp: string;
  isError?: string;
  txreceipt_status?: string;
  contractAddress?: string;
  tokenSymbol?: string;
  tokenDecimal?: string;
  functionName?: string;
  input?: string;
  blockNumber: string;
}

async function scanApi(base: string, params: Record<string, string>, fetcher: typeof fetch): Promise<ScanTx[]> {
  const url = `${base}?${new URLSearchParams(params)}`;
  const r = await fetcher(url, { signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!r.ok) throw new Error(`History provider HTTP ${r.status}`);
  const body = (await r.json()) as { status: string; message: string; result: ScanTx[] | string };
  if (Array.isArray(body.result)) return body.result;
  if (/no transactions/i.test(body.message) || body.result === "" ) return [];
  throw new Error(typeof body.result === "string" ? body.result.slice(0, 120) : "History provider error");
}

function mapScan(network: EvmNetwork, owner: string, list: ScanTx[], isToken: boolean): HistoryItem[] {
  const me = owner.toLowerCase();
  return list.map((t) => {
    const incoming = t.to?.toLowerCase() === me && t.from?.toLowerCase() !== me;
    const failed = t.isError === "1" || t.txreceipt_status === "0";
    const isCall = !isToken && t.input && t.input !== "0x";
    const approval = isCall && t.from?.toLowerCase() === me ? decodeApproval(t.to, t.input) : null;
    return {
      id: `${network.id}:${t.hash}:${isToken ? t.contractAddress : "n"}`,
      networkId: network.id,
      hash: t.hash,
      from: t.from,
      to: t.to,
      direction: t.from?.toLowerCase() === me && t.to?.toLowerCase() === me ? "self" : incoming ? "in" : "out",
      type: isToken ? (incoming ? "receive" : "send") : approval ? "approve" : isCall ? "contract" : incoming ? "receive" : "send",
      method: isCall ? (t.functionName?.split("(")[0] || t.input?.slice(0, 10)) : undefined,
      ...(approval ? { approval } : {}),
      value: t.value,
      symbol: isToken ? (t.tokenSymbol ?? "TOKEN") : network.nativeSymbol,
      decimals: isToken ? Number(t.tokenDecimal ?? 18) : network.nativeDecimals,
      tokenAddress: isToken ? t.contractAddress : undefined,
      timestamp: Number(t.timeStamp) * 1000,
      status: failed ? "failed" : "confirmed",
      blockNumber: Number(t.blockNumber),
    } satisfies HistoryItem;
  });
}

async function viaScanApi(network: EvmNetwork, address: string, fetcher: typeof fetch): Promise<{ items: HistoryItem[]; source: string } | null> {
  const key = env().ETHERSCAN_API_KEY;
  let base: string;
  let extra: Record<string, string>;
  let source: string;
  if (key) {
    base = "https://api.etherscan.io/v2/api";
    extra = { chainid: String(network.chainId), apikey: key };
    source = "Etherscan";
  } else if (network.blockscoutUrl) {
    base = `${network.blockscoutUrl}/api`;
    extra = {};
    source = "Blockscout";
  } else return null;
  const common = { module: "account", address, sort: "desc", page: "1", offset: "50", ...extra };
  const [normal, tokens] = await Promise.all([
    scanApi(base, { ...common, action: "txlist" }, fetcher),
    scanApi(base, { ...common, action: "tokentx" }, fetcher).catch(() => [] as ScanTx[]),
  ]);
  const tokenHashes = new Set(tokens.map((t) => t.hash));
  // Token transfers replace the zero-value contract call that carried them.
  const items = [
    ...mapScan(network, address, normal.filter((t) => !(tokenHashes.has(t.hash) && t.value === "0")), false),
    ...mapScan(network, address, tokens, true),
  ].sort((a, b) => b.timestamp - a.timestamp);
  return { items, source };
}

/** Local dev chain has no indexer: scan the most recent blocks directly. */
async function viaBlockScan(network: EvmNetwork, address: string): Promise<HistoryItem[]> {
  const client = createPublicClient({ chain: network.viemChain, transport: http(env().LOCAL_RPC_URL) });
  const latest = await client.getBlockNumber();
  const me = address.toLowerCase();
  const out: HistoryItem[] = [];
  const from = latest > 200n ? latest - 200n : 0n;
  for (let n = latest; n >= from && n >= 0n; n--) {
    const block = await client.getBlock({ blockNumber: n, includeTransactions: true });
    for (const tx of block.transactions) {
      if (typeof tx === "string") continue;
      const isErc20 = tx.input.startsWith("0xa9059cbb") && tx.input.length >= 138;
      const tokenTo = isErc20 ? (`0x${tx.input.slice(34, 74)}` as string) : null;
      const touches = tx.from.toLowerCase() === me || tx.to?.toLowerCase() === me || tokenTo?.toLowerCase() === me;
      if (!touches) continue;
      const receipt = await client.getTransactionReceipt({ hash: tx.hash as Hex });
      const counterparty = isErc20 ? tokenTo! : tx.to ?? "";
      const approval = tx.from.toLowerCase() === me ? decodeApproval(tx.to, tx.input) : null;
      const incoming = counterparty.toLowerCase() === me && tx.from.toLowerCase() !== me;
      out.push({
        id: `${network.id}:${tx.hash}`,
        networkId: network.id,
        hash: tx.hash,
        from: tx.from,
        to: counterparty,
        direction: incoming ? "in" : "out",
        type: isErc20 ? (incoming ? "receive" : "send") : approval ? "approve" : tx.input !== "0x" ? "contract" : incoming ? "receive" : "send",
        ...(approval ? { approval, method: approval.kind === "all" ? "setApprovalForAll" : "approve" } : {}),
        value: isErc20 ? BigInt(`0x${tx.input.slice(74, 138)}`).toString() : tx.value.toString(),
        symbol: isErc20 ? "TOKEN" : network.nativeSymbol,
        decimals: isErc20 ? 18 : 18,
        tokenAddress: isErc20 ? (tx.to ?? undefined) : undefined,
        timestamp: Number(block.timestamp) * 1000,
        status: receipt.status === "success" ? "confirmed" : "failed",
        blockNumber: Number(n),
      });
    }
    if (n === 0n) break;
  }
  return out;
}

export async function evmHistory(chainId: number, address: string, fetcher: typeof fetch = fetch): Promise<HistoryResult> {
  const network = getEvmNetworkByChainId(chainId);
  if (!network) return { available: false, reason: "Unsupported network", items: [] };
  const cacheKey = `hist:${chainId}:${address.toLowerCase()}`;
  const cached = await cacheGet<HistoryResult>(cacheKey);
  if (cached) return cached;
  let result: HistoryResult;
  if (network.isLocal) {
    result = { available: true, source: "Local block scan", items: await viaBlockScan(network, address) };
  } else {
    const r = await viaScanApi(network, address, fetcher);
    result = r
      ? { available: true, source: r.source, items: r.items }
      : { available: false, reason: `No keyless history provider for ${network.name}. Set ETHERSCAN_API_KEY to enable it.`, items: [] };
  }
  await cacheSet(cacheKey, result, network.isLocal ? 2 : 20);
  return result;
}
