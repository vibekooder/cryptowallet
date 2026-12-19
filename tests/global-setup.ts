import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Starts a throwaway Anvil node (Foundry) for integration tests: a real EVM
 * chain with real signing, mempool and receipts — no mocks. Install Foundry
 * (https://getfoundry.sh) or set ANVIL_BIN. If unavailable, chain tests skip.
 */
let proc: ChildProcess | null = null;

export async function setup() {
  const bin = process.env.ANVIL_BIN ?? [path.join(os.homedir(), ".foundry/bin/anvil"), "anvil"].find((p) => p === "anvil" || existsSync(p))!;
  const port = process.env.ANVIL_PORT ?? "8545";
  try {
    proc = spawn(bin, ["--port", port, "--silent", "--chain-id", "31337"], { stdio: "ignore" });
    proc.on("error", () => (proc = null));
  } catch {
    proc = null;
  }
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_chainId", params: [] }) });
      if (r.ok) {
        process.env.ANVIL_AVAILABLE = "1";
        return;
      }
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  process.env.ANVIL_AVAILABLE = "0";
}

export async function teardown() {
  proc?.kill();
}
