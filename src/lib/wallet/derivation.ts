/**
 * Hierarchical deterministic key derivation (BIP32).
 *
 *  EVM:     BIP44  m/44'/60'/0'/0/{index}      (MetaMask / Ledger Live compatible)
 *  Bitcoin: BIP84  m/84'/{coin}'/0'/0/{index}  native SegWit (P2WPKH), coin 0 = mainnet, 1 = testnet
 *
 * Bitcoin uses its own derivation path, key encoding and address format. An EVM
 * address can never receive BTC and vice versa; the two are derived separately.
 */
import { HDKey } from "@scure/bip32";
import * as btc from "@scure/btc-signer";
import { bytesToHex } from "viem";
import { privateKeyToAddress } from "viem/accounts";

export const EVM_PATH = (index: number) => `m/44'/60'/0'/0/${index}`;
export const BTC_PATH = (coinType: 0 | 1, index: number) => `m/84'/${coinType}'/0'/0/${index}`;

export interface EvmDerived {
  path: string;
  address: `0x${string}`;
  privateKey: `0x${string}`;
}

export interface BtcDerived {
  path: string;
  address: string;
  publicKey: Uint8Array;
  privateKey: Uint8Array;
}

function assertIndex(index: number) {
  if (!Number.isInteger(index) || index < 0 || index >= 2 ** 31) throw new Error("Invalid account index");
}

export function deriveEvm(seed: Uint8Array, index: number): EvmDerived {
  assertIndex(index);
  const path = EVM_PATH(index);
  const node = HDKey.fromMasterSeed(seed).derive(path);
  if (!node.privateKey) throw new Error("Derivation failed");
  const privateKey = bytesToHex(node.privateKey);
  return { path, privateKey, address: privateKeyToAddress(privateKey) };
}

export function btcNetworkParams(network: "mainnet" | "testnet") {
  return network === "mainnet" ? btc.NETWORK : btc.TEST_NETWORK;
}

export function deriveBtc(seed: Uint8Array, index: number, network: "mainnet" | "testnet"): BtcDerived {
  assertIndex(index);
  const coinType = network === "mainnet" ? 0 : 1;
  const path = BTC_PATH(coinType, index);
  const node = HDKey.fromMasterSeed(seed).derive(path);
  if (!node.privateKey || !node.publicKey) throw new Error("Derivation failed");
  const payment = btc.p2wpkh(node.publicKey, btcNetworkParams(network));
  if (!payment.address) throw new Error("Address encoding failed");
  return { path, address: payment.address, publicKey: node.publicKey, privateKey: node.privateKey };
}
