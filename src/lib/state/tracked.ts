import { getAddress, isAddress } from "viem";
import { checkBtcAddress } from "@/lib/btc/address";
import { createPersistentStore } from "./create-store";

/**
 * Public wallets the user follows (watch-only). Only addresses and labels are
 * stored; tracking never involves private keys and cannot sign anything.
 */
export interface TrackedWallet {
  id: string;
  label: string;
  family: "evm" | "btc";
  address: string;
  /** For Bitcoin: which network the address belongs to. */
  btcNetwork?: "mainnet" | "testnet";
  addedAt: number;
}

export const trackedStore = createPersistentStore<{ wallets: TrackedWallet[] }>("vault.tracked", { wallets: [] });

export type ParsedAddress = { ok: true; family: "evm"; address: `0x${string}` } | { ok: true; family: "btc"; address: string; btcNetwork: "mainnet" | "testnet" } | { ok: false; error: string };

export function parseTrackableAddress(input: string): ParsedAddress {
  const v = input.trim();
  if (!v) return { ok: false, error: "Enter an address." };
  if (/^0x/i.test(v)) {
    if (!isAddress(v, { strict: false })) return { ok: false, error: "Not a valid EVM address (0x followed by 40 hex characters)." };
    if (!isAddress(v, { strict: true })) return { ok: false, error: "Checksum mismatch: the address may contain a typo." };
    if (/^0x0{40}$/i.test(v)) return { ok: false, error: "The zero address cannot be tracked." };
    return { ok: true, family: "evm", address: getAddress(v) };
  }
  if (/\.(eth|sol|bnb)$/i.test(v)) return { ok: false, error: "Names (ENS etc.) are not supported yet. Paste the address." };
  for (const net of ["mainnet", "testnet"] as const) {
    const c = checkBtcAddress(v, net);
    if (c.ok) return { ok: true, family: "btc", address: c.address, btcNetwork: net };
  }
  return { ok: false, error: "Not a recognised EVM or Bitcoin address. Seed phrases and private keys are never needed to track a wallet." };
}

/** Owner shape consumed by the portfolio/history hooks (watch-only, no keys). */
export function trackedOwner(w: TrackedWallet) {
  return {
    id: `tracked:${w.id}`,
    evmAddress: w.family === "evm" ? (w.address as `0x${string}`) : null,
    btc: w.family === "btc" ? { mainnet: w.btcNetwork === "mainnet" ? w.address : "", testnet: w.btcNetwork === "testnet" ? w.address : "" } : null,
  };
}
