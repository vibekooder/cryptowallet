import { describe, expect, it, vi } from "vitest";
import { forwardRpc, providersFor } from "@/lib/server/rpc";
import { getPrices, PriceUnavailableError } from "@/lib/server/prices";
import { redact } from "@/lib/server/logger";
import { WalletSyncBody } from "@/lib/server/schemas";
import { swapAvailability } from "@/lib/server/swap";
import { evmHistory } from "@/lib/server/history";
import { EVM_NETWORKS, getEvmNetworkByChainId, LOCAL_NETWORK } from "@/lib/chains/registry";
import { anvilUp, RPC } from "./helpers/chain";

const req = (method: string, params: unknown[] = [], id = 1) => ({ jsonrpc: "2.0", id, method, params });
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

describe("RPC proxy", () => {
  it("blocks dangerous or unknown methods without contacting providers", async () => {
    const fetcher = vi.fn();
    for (const m of ["eth_sign", "eth_sendTransaction", "personal_sign", "debug_traceTransaction", "admin_peers", "eth_accounts"]) {
      const r = await forwardRpc(1, req(m), fetcher as unknown as typeof fetch);
      expect((r.body as { error: { code: number } }).error.code).toBe(-32601);
    }
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("fails over to the next provider on HTTP 5xx / 429 / network errors", async () => {
    const calls: string[] = [];
    const fetcher = vi.fn(async (url: string) => {
      calls.push(url);
      if (calls.length === 1) return new Response("busy", { status: 429 });
      return ok({ jsonrpc: "2.0", id: 1, result: "0x10" });
    });
    const r = await forwardRpc(1, req("eth_blockNumber"), fetcher as unknown as typeof fetch);
    expect(r.body).toMatchObject({ result: "0x10" });
    expect(calls.length).toBe(2);
  });

  it("returns a JSON-RPC error when every provider fails (API failure)", async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    const r = await forwardRpc(8453, req("eth_blockNumber"), fetcher as unknown as typeof fetch);
    expect((r.body as { error: { message: string } }).error.message).toMatch(/unavailable/);
    expect(fetcher).toHaveBeenCalledTimes(providersFor(getEvmNetworkByChainId(8453)!).length);
  });

  it("handles batches, keeps order and mixes blocked + forwarded entries", async () => {
    const fetcher = vi.fn(async (_u: string, init: RequestInit) => {
      const body = JSON.parse(init.body as string) as { id: number }[];
      return ok(body.map((b) => ({ jsonrpc: "2.0", id: b.id, result: `r${b.id}` })).reverse());
    });
    const r = await forwardRpc(1, [req("eth_chainId", [], 1), req("eth_sign", [], 2), req("eth_blockNumber", [], 3)], fetcher as unknown as typeof fetch);
    const arr = r.body as { id: number; result?: string; error?: unknown }[];
    expect(arr.map((x) => x.id)).toEqual([1, 2, 3]);
    expect(arr[0].result).toBe("r1");
    expect(arr[1].error).toBeTruthy();
  });

  it("rejects unbounded eth_getLogs, unsupported chains and malformed payloads", async () => {
    const f = vi.fn() as unknown as typeof fetch;
    const logs = await forwardRpc(1, req("eth_getLogs", [{ fromBlock: "0x0", toBlock: "latest" }]), f);
    expect((logs.body as { error: { code: number } }).error.code).toBe(-32602);
    expect((await forwardRpc(999999, req("eth_chainId"), f)).status).toBe(404);
    expect((await forwardRpc(1, { foo: 1 }, f)).status).toBe(400);
  });

  it("forwards to a real node (local Anvil)", async () => {
    if (!(await anvilUp())) return;
    process.env.LOCAL_RPC_URL = RPC;
    process.env.NEXT_PUBLIC_ENABLE_LOCAL_CHAIN = "true";
    const r = await forwardRpc(31337, req("eth_chainId"));
    expect(r.body).toMatchObject({ result: "0x7a69" });
  });
});

describe("market data", () => {
  it("surfaces rate limits as a clear unavailable error", async () => {
    await expect(getPrices(["ethereum-x-test"], (async () => new Response("", { status: 429 })) as unknown as typeof fetch)).rejects.toBeInstanceOf(PriceUnavailableError);
  });
  it("parses prices and ignores malformed ids", async () => {
    const fetcher = vi.fn(async (url: string) => {
      expect(url).not.toContain("DROP");
      return ok({ bitcoin: { usd: 100000, eur: 92000, usd_24h_change: 1.5, eur_24h_change: 1.2 } });
    });
    const p = await getPrices(["bitcoin", "DROP TABLE;"], fetcher as unknown as typeof fetch);
    expect(p.bitcoin.usd).toBe(100000);
  });
});

describe("transaction history", () => {
  it("parses Blockscout/Etherscan responses into history items", async () => {
    const me = "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266";
    const fetcher = vi.fn(async (url: string) => {
      if (url.includes("action=txlist")) return ok({ status: "1", message: "OK", result: [{ hash: "0x" + "1".repeat(64), from: "0xabc", to: me, value: "1000", timeStamp: "1700000000", isError: "0", input: "0x", blockNumber: "5" }] });
      return ok({ status: "0", message: "No transactions found", result: [] });
    });
    const r = await evmHistory(11155111, me, fetcher as unknown as typeof fetch);
    expect(r.available).toBe(true);
    expect(r.items[0]).toMatchObject({ direction: "in", type: "receive", value: "1000", symbol: "ETH", status: "confirmed" });
  });
  it("reports networks without a keyless provider as unavailable", async () => {
    const r = await evmHistory(97, "0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266", vi.fn() as unknown as typeof fetch);
    expect(r).toMatchObject({ available: false });
  });
});

describe("swap gateway", () => {
  it("is disabled on testnets and without an API key", () => {
    expect(swapAvailability(11155111).available).toBe(false);
    delete process.env.ZEROX_API_KEY;
    expect(swapAvailability(1)).toMatchObject({ available: false, reason: expect.stringMatching(/ZEROX_API_KEY/) });
  });
});

describe("security invariants", () => {
  it("logger redacts keys, phrases and secrets", () => {
    const out = JSON.stringify(redact({ mnemonic: "x", note: "test test test test test test test test test test test junk", pk: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80", nested: { password: "p" } }));
    expect(out).not.toContain("junk");
    expect(out).not.toContain("ac0974bec");
    expect(out).not.toContain('"p"');
  });
  it("wallet sync rejects any extra field (no key material can reach the DB)", () => {
    const good = { wallets: [{ localId: "abcdef0123456789", label: "Main", kind: "mnemonic", accounts: [{ chainFamily: "evm", address: "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", derivationPath: "m/44'/60'/0'/0/0", label: "A", index: 0 }] }] };
    expect(WalletSyncBody.safeParse(good).success).toBe(true);
    const bad = structuredClone(good) as Record<string, unknown> & typeof good;
    (bad.wallets[0] as Record<string, unknown>).mnemonic = "test test …";
    expect(WalletSyncBody.safeParse(bad).success).toBe(false);
  });
  it("registry is consistent (checksummed token addresses, unique chain ids, testnet pairs)", async () => {
    const { getAddress } = await import("viem");
    const ids = new Set<number>();
    for (const n of [...EVM_NETWORKS, LOCAL_NETWORK]) {
      expect(ids.has(n.chainId)).toBe(false);
      ids.add(n.chainId);
      expect(n.viemChain.id).toBe(n.chainId);
      for (const t of n.tokens) expect(getAddress(t.address)).toBe(t.address);
    }
    const groups = new Set(EVM_NETWORKS.map((n) => n.group));
    for (const g of groups) {
      expect(EVM_NETWORKS.some((n) => n.group === g && n.isTestnet)).toBe(true);
      expect(EVM_NETWORKS.some((n) => n.group === g && !n.isTestnet)).toBe(true);
    }
  });
  it("server code never imports client key-handling modules", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const path = await import("node:path");
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => (statSync(path.join(d, f)).isDirectory() ? walk(path.join(d, f)) : [path.join(d, f)]));
    const files = [...walk("src/app/api"), ...walk("src/lib/server")];
    for (const f of files) {
      const s = readFileSync(f, "utf8");
      expect(s, f).not.toMatch(/@\/lib\/wallet\/(keyring|crypto|mnemonic|derivation|storage)/);
    }
    const schema = readFileSync("prisma/schema.prisma", "utf8").replace(/\/\/.*$/gm, "");
    expect(schema).not.toMatch(/\b(mnemonic|privateKey|seed|password)\b\s+String/i);
  });
});

describe("rate limiting", () => {
  it("blocks after the limit within a window", async () => {
    const { rateLimit } = await import("@/lib/server/rate-limit");
    const key = `t-${Math.random()}`;
    const results = [];
    for (let i = 0; i < 4; i++) results.push((await rateLimit(key, 3, 60)).ok);
    expect(results).toEqual([true, true, true, false]);
  });
});
