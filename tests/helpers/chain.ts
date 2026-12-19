import { readFileSync } from "node:fs";
import path from "node:path";
import { createPublicClient, createWalletClient, http, parseEther, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { anvil } from "viem/chains";

export const RPC = `http://127.0.0.1:${process.env.ANVIL_PORT ?? "8545"}`;
/** Anvil's well-known dev account #0 — test-only, holds no real value. */
export const FUNDER = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");

export const publicClient = createPublicClient({ chain: anvil, transport: http(RPC) }) as PublicClient;
export const funderClient = createWalletClient({ chain: anvil, transport: http(RPC), account: FUNDER });

export async function anvilUp(): Promise<boolean> {
  try {
    await publicClient.getChainId();
    return true;
  } catch {
    return false;
  }
}

export async function fund(to: `0x${string}`, eth: string) {
  const hash = await funderClient.sendTransaction({ to, value: parseEther(eth) });
  await publicClient.waitForTransactionReceipt({ hash });
}

let compiled: { abi: unknown[]; bytecode: `0x${string}` } | null = null;
function compileToken() {
  if (compiled) return compiled;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const solc = require("solc");
  const source = readFileSync(path.join(__dirname, "../fixtures/TestToken.sol"), "utf8");
  const out = JSON.parse(
    solc.compile(JSON.stringify({ language: "Solidity", sources: { "TestToken.sol": { content: source } }, settings: { evmVersion: "paris", outputSelection: { "*": { "*": ["abi", "evm.bytecode.object"] } } } })),
  );
  const c = out.contracts["TestToken.sol"].TestToken;
  compiled = { abi: c.abi, bytecode: `0x${c.evm.bytecode.object}` };
  return compiled;
}

export async function deployToken(holder: `0x${string}`, amount: bigint): Promise<`0x${string}`> {
  const { abi, bytecode } = compileToken();
  const hash = await funderClient.deployContract({ abi, bytecode, args: [holder, amount] });
  const r = await publicClient.waitForTransactionReceipt({ hash });
  return r.contractAddress!;
}
