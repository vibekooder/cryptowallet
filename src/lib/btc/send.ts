/**
 * Bitcoin (P2WPKH) transaction building and local signing with @scure/btc-signer.
 * Change returns to the sender's address (single-address accounts).
 */
import * as btc from "@scure/btc-signer";
import { hex } from "@scure/base";
import { btcNetworkParams } from "@/lib/wallet/derivation";
import type { EsploraUtxo } from "./esplora";

export const DUST_LIMIT = 546n;
export const MIN_RELAY_FEE_RATE = 1;

export interface BtcBuildInput {
  network: "mainnet" | "testnet";
  from: { address: string; publicKey: Uint8Array };
  to: string;
  amount: bigint; // sats
  feeRate: number; // sat/vB
  utxos: EsploraUtxo[];
  /** Send everything (amount ignored). */
  sendMax?: boolean;
}

export interface BtcBuilt {
  fee: bigint;
  amount: bigint;
  change: bigint;
  vsize: number;
  inputs: number;
  tx: btc.Transaction;
}

export class BtcTxError extends Error {
  constructor(public code: "INSUFFICIENT_FUNDS" | "DUST" | "INVALID", message: string) {
    super(message);
  }
}

export function buildBtcTransfer(i: BtcBuildInput): BtcBuilt {
  const net = btcNetworkParams(i.network);
  const spend = btc.p2wpkh(i.from.publicKey, net);
  if (spend.address !== i.from.address) throw new BtcTxError("INVALID", "Key does not match sender address");
  if (!Number.isFinite(i.feeRate) || i.feeRate <= 0 || i.feeRate > 2000) throw new BtcTxError("INVALID", "Fee rate must be between 1 and 2000 sat/vB");
  if (!i.sendMax && i.amount < DUST_LIMIT) throw new BtcTxError("DUST", `Minimum amount is ${DUST_LIMIT} sats (dust limit).`);
  const inputs = i.utxos.map((u) => ({
    txid: u.txid,
    index: u.vout,
    witnessUtxo: { script: spend.script, amount: BigInt(u.value) },
  }));
  const total = inputs.reduce((s, x) => s + x.witnessUtxo.amount, 0n);
  if (!inputs.length || total === 0n) throw new BtcTxError("INSUFFICIENT_FUNDS", "No spendable bitcoin on this address.");
  // Estimators (notably on testnets) can return < 1 sat/vB; nodes reject below the 1 sat/vB minimum relay fee.
  const feePerByte = BigInt(Math.max(MIN_RELAY_FEE_RATE, Math.ceil(i.feeRate)));
  const selected = i.sendMax
    ? btc.selectUTXO(inputs, [], "all", { changeAddress: i.to, feePerByte, network: net, createTx: true, bip69: true })
    : btc.selectUTXO(inputs, [{ address: i.to, amount: i.amount }], "default", { changeAddress: i.from.address, feePerByte, network: net, createTx: true, bip69: true, dust: DUST_LIMIT });
  if (!selected || !selected.tx) {
    throw new BtcTxError("INSUFFICIENT_FUNDS", "Insufficient bitcoin for the amount plus network fee.");
  }
  const fee = selected.fee ?? 0n;
  const spent = selected.inputs.reduce((sum, x) => sum + (x.witnessUtxo?.amount ?? 0n), 0n);
  const amount = i.sendMax ? total - fee : i.amount;
  const change = i.sendMax ? 0n : spent - amount - fee;
  if (change < 0n) throw new BtcTxError("INVALID", "Coin selection error");
  if (amount < DUST_LIMIT) throw new BtcTxError("DUST", "After fees the amount would be below the dust limit.");
  return { fee, amount, change, vsize: selected.weight ? Math.ceil(selected.weight / 4) : 0, inputs: selected.inputs.length, tx: selected.tx };
}

/** Signs all inputs locally and returns the raw transaction hex + txid. */
export function signBtc(built: BtcBuilt, privateKey: Uint8Array): { hex: string; txid: string } {
  built.tx.sign(privateKey);
  built.tx.finalize();
  return { hex: hex.encode(built.tx.extract()), txid: built.tx.id };
}
