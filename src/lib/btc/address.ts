import * as btc from "@scure/btc-signer";
import { btcNetworkParams } from "@/lib/wallet/derivation";

export type BtcAddressCheck = { ok: true; address: string; warning?: string } | { ok: false; error: string };

/** Validates a Bitcoin address for the given network (catches mainnet/testnet and EVM mix-ups). */
export function checkBtcAddress(input: string, network: "mainnet" | "testnet"): BtcAddressCheck {
  const v = input.trim();
  if (!v) return { ok: false, error: "Enter a recipient address." };
  if (/^0x[0-9a-fA-F]{40}$/.test(v)) return { ok: false, error: "This is an EVM (0x) address. Bitcoin can only be sent to a Bitcoin address." };
  try {
    btc.Address(btcNetworkParams(network)).decode(v);
    return { ok: true, address: v };
  } catch {
    try {
      btc.Address(btcNetworkParams(network === "mainnet" ? "testnet" : "mainnet")).decode(v);
      return { ok: false, error: network === "mainnet" ? "This is a testnet address. It cannot receive mainnet bitcoin." : "This is a mainnet address. Switch to Bitcoin mainnet or use a testnet (tb1…) address." };
    } catch {
      return { ok: false, error: "Invalid Bitcoin address." };
    }
  }
}
