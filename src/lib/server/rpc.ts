import "server-only";
import { getEvmNetworkByChainId, type EvmNetwork } from "@/lib/chains/registry";
import { env } from "./env";
import { log } from "./logger";

/**
 * Server-side RPC provider abstraction.
 * Order: RPC_URL_<chainId> (comma separated) → Alchemy (ALCHEMY_API_KEY) → public endpoints.
 * Requests fail over to the next provider on network errors, HTTP 429/5xx or timeouts.
 */
export function providersFor(network: EvmNetwork): string[] {
  if (network.isLocal) return [env().LOCAL_RPC_URL];
  const urls: string[] = [];
  const custom = process.env[`RPC_URL_${network.chainId}`];
  if (custom) urls.push(...custom.split(",").map((s) => s.trim()).filter(Boolean));
  const alchemy = env().ALCHEMY_API_KEY;
  if (alchemy && network.alchemySlug) urls.push(`https://${network.alchemySlug}.g.alchemy.com/v2/${alchemy}`);
  urls.push(...network.publicRpcUrls);
  return [...new Set(urls)];
}

/** Read and broadcast methods a wallet needs. Anything else (e.g. eth_sign, debug_*, admin_*) is refused. */
export const ALLOWED_METHODS = new Set([
  "eth_chainId",
  "net_version",
  "eth_blockNumber",
  "eth_getBalance",
  "eth_getCode",
  "eth_getStorageAt",
  "eth_call",
  "eth_estimateGas",
  "eth_gasPrice",
  "eth_maxPriorityFeePerGas",
  "eth_feeHistory",
  "eth_getTransactionCount",
  "eth_getTransactionByHash",
  "eth_getTransactionReceipt",
  "eth_getBlockByNumber",
  "eth_getBlockByHash",
  "eth_getLogs",
  "eth_sendRawTransaction",
]);

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: number | string | null;
  method: string;
  params?: unknown[];
}

function rpcError(id: JsonRpcRequest["id"], code: number, message: string) {
  return { jsonrpc: "2.0" as const, id, error: { code, message } };
}

export function validateRpcPayload(payload: unknown): { ok: true; items: JsonRpcRequest[]; batch: boolean } | { ok: false; error: string } {
  const batch = Array.isArray(payload);
  const items = (batch ? payload : [payload]) as JsonRpcRequest[];
  if (!items.length || items.length > 50) return { ok: false, error: "Batch must contain 1-50 requests" };
  for (const it of items) {
    if (!it || typeof it !== "object" || it.jsonrpc !== "2.0" || typeof it.method !== "string") return { ok: false, error: "Invalid JSON-RPC request" };
    if (it.params !== undefined && !Array.isArray(it.params)) return { ok: false, error: "params must be an array" };
  }
  return { ok: true, items, batch };
}

/** eth_getLogs is limited to a 5,000 block window to protect providers. */
function checkLogRange(it: JsonRpcRequest): string | null {
  if (it.method !== "eth_getLogs") return null;
  const f = (it.params?.[0] ?? {}) as { fromBlock?: string; toBlock?: string; blockHash?: string };
  if (f.blockHash) return null;
  const from = f.fromBlock?.startsWith("0x") ? parseInt(f.fromBlock, 16) : NaN;
  const to = f.toBlock?.startsWith("0x") ? parseInt(f.toBlock, 16) : NaN;
  if (Number.isNaN(from) || Number.isNaN(to) || to - from > 5000) return "eth_getLogs requires an explicit block range of at most 5000 blocks";
  return null;
}

export async function forwardRpc(chainId: number, payload: unknown, fetcher: typeof fetch = fetch): Promise<{ status: number; body: unknown }> {
  const network = getEvmNetworkByChainId(chainId);
  if (!network) return { status: 404, body: rpcError(null, -32601, "Unsupported chain") };
  const v = validateRpcPayload(payload);
  if (!v.ok) return { status: 400, body: rpcError(null, -32600, v.error) };

  const blocked = new Map<JsonRpcRequest["id"], ReturnType<typeof rpcError>>();
  const forward: JsonRpcRequest[] = [];
  for (const it of v.items) {
    if (!ALLOWED_METHODS.has(it.method)) blocked.set(it.id, rpcError(it.id, -32601, `Method ${it.method} is not allowed`));
    else {
      const rangeErr = checkLogRange(it);
      if (rangeErr) blocked.set(it.id, rpcError(it.id, -32602, rangeErr));
      else forward.push({ jsonrpc: "2.0", id: it.id, method: it.method, params: it.params ?? [] });
    }
  }

  let results: unknown[] = [];
  if (forward.length) {
    const providers = providersFor(network);
    let lastErr = "no providers";
    let done = false;
    for (const url of providers) {
      try {
        const res = await fetcher(url, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(forward.length === 1 && !v.batch ? forward[0] : forward),
          signal: AbortSignal.timeout(15_000),
          cache: "no-store",
        });
        if (res.status === 429 || res.status >= 500) {
          lastErr = `HTTP ${res.status}`;
          continue;
        }
        const body = await res.json();
        results = Array.isArray(body) ? body : [body];
        done = true;
        break;
      } catch (e) {
        lastErr = e instanceof Error ? e.name : "error";
        continue;
      }
    }
    if (!done) {
      log.warn("all rpc providers failed", { chainId, lastErr });
      results = forward.map((f) => rpcError(f.id, -32603, "All RPC providers are unavailable. Try again shortly."));
    }
  }

  const byId = new Map<unknown, unknown>();
  for (const r of results) byId.set((r as { id: unknown }).id, r);
  const ordered = v.items.map((it) => blocked.get(it.id) ?? byId.get(it.id) ?? rpcError(it.id, -32603, "No response"));
  return { status: 200, body: v.batch ? ordered : ordered[0] };
}
