import * as btc from "@scure/btc-signer";
import { hex } from "@scure/base";
import { describe, expect, it } from "vitest";
import { checkBtcAddress } from "@/lib/btc/address";
import { btcBalanceFromStats, EsploraClient, type EsploraUtxo } from "@/lib/btc/esplora";
import { buildBtcTransfer, BtcTxError, signBtc } from "@/lib/btc/send";
import { deriveBtc } from "@/lib/wallet/derivation";
import { seedFromMnemonic } from "@/lib/wallet/mnemonic";

const ABANDON = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const utxo = (value: number, i = 0): EsploraUtxo => ({ txid: (i + 1).toString(16).padStart(64, "a"), vout: 0, value, status: { confirmed: true } });

describe("Bitcoin module (separate from EVM)", async () => {
  const seed = await seedFromMnemonic(ABANDON);
  const me = deriveBtc(seed, 0, "testnet");
  const dest = deriveBtc(seed, 1, "testnet").address;

  it("validates addresses per network and catches EVM/BTC mix-ups", () => {
    expect(checkBtcAddress(me.address, "testnet").ok).toBe(true);
    expect(checkBtcAddress(me.address, "mainnet")).toMatchObject({ ok: false, error: expect.stringMatching(/testnet address/) });
    expect(checkBtcAddress("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", "testnet")).toMatchObject({ ok: false, error: expect.stringMatching(/mainnet address/) });
    expect(checkBtcAddress("0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266", "mainnet")).toMatchObject({ ok: false, error: expect.stringMatching(/EVM/) });
    expect(checkBtcAddress("tb1qnotvalid", "testnet").ok).toBe(false);
  });

  it("builds and locally signs a valid P2WPKH transaction with change", () => {
    const built = buildBtcTransfer({ network: "testnet", from: { address: me.address, publicKey: me.publicKey }, to: dest, amount: 30_000n, feeRate: 5, utxos: [utxo(50_000), utxo(20_000, 1)] });
    expect(built.fee).toBeGreaterThan(0n);
    expect(built.amount + built.fee + built.change).toBe(built.inputs === 2 ? 70_000n : 50_000n);
    expect(built.change).toBeGreaterThan(0n);
    const { hex: raw, txid } = signBtc(built, me.privateKey);
    const tx = btc.Transaction.fromRaw(hex.decode(raw));
    expect(tx.id).toBe(txid);
    const outs = Array.from({ length: tx.outputsLength }, (_, i) => tx.getOutput(i));
    const addrs = outs.map((o) => btc.Address(btc.TEST_NETWORK).encode(btc.OutScript.decode(o.script!)));
    expect(addrs).toContain(dest);
    expect(outs.find((_, i) => addrs[i] === dest)!.amount).toBe(30_000n);
    expect(outs.reduce((s, o) => s + o.amount!, 0n)).toBe(built.amount + built.change);
    // fee rate respected (vsize-based)
    expect(Number(built.fee) / tx.vsize).toBeGreaterThanOrEqual(4.9);
  });

  it("raises sub-1 sat/vB testnet estimates to the 1 sat/vB relay minimum", () => {
    const built = buildBtcTransfer({ network: "testnet", from: { address: me.address, publicKey: me.publicKey }, to: dest, amount: 10_000n, feeRate: 0.1, utxos: [utxo(50_000)] });
    const { hex: raw } = signBtc(built, me.privateKey);
    expect(Number(built.fee) / btc.Transaction.fromRaw(hex.decode(raw)).vsize).toBeGreaterThanOrEqual(1);
  });

  it("sends the whole balance minus fee with sendMax", () => {
    const built = buildBtcTransfer({ network: "testnet", from: { address: me.address, publicKey: me.publicKey }, to: dest, amount: 0n, sendMax: true, feeRate: 2, utxos: [utxo(10_000), utxo(5_000, 1)] });
    expect(built.amount + built.fee).toBe(15_000n);
    expect(built.change).toBe(0n);
  });

  it("detects insufficient funds and dust", () => {
    const base = { network: "testnet" as const, from: { address: me.address, publicKey: me.publicKey }, to: dest, feeRate: 5 };
    expect(() => buildBtcTransfer({ ...base, amount: 100_000n, utxos: [utxo(50_000)] })).toThrow(BtcTxError);
    expect(() => buildBtcTransfer({ ...base, amount: 100n, utxos: [utxo(50_000)] })).toThrow(/dust/);
    expect(() => buildBtcTransfer({ ...base, amount: 1000n, utxos: [] })).toThrow(/No spendable/);
  });

  it("refuses a key that does not match the sender address", () => {
    const other = deriveBtc(seed, 5, "testnet");
    expect(() => buildBtcTransfer({ network: "testnet", from: { address: me.address, publicKey: other.publicKey }, to: dest, amount: 1000n, feeRate: 1, utxos: [utxo(5000)] })).toThrow(/does not match/);
  });

  it("computes balances from Esplora stats and surfaces API failures", async () => {
    expect(btcBalanceFromStats({ chain_stats: { funded_txo_sum: 1000, spent_txo_sum: 400, tx_count: 2 }, mempool_stats: { funded_txo_sum: 50, spent_txo_sum: 0, tx_count: 1 } })).toEqual({ confirmed: 600n, unconfirmed: 50n, total: 650n });
    const failing = new EsploraClient("http://x", async () => new Response("down", { status: 503 }));
    await expect(failing.utxos(me.address)).rejects.toThrow(/503/);
    const rejecting = new EsploraClient("http://x", async () => new Response("bad-txns-inputs-missingorspent", { status: 400 }));
    await expect(rejecting.broadcast("00")).rejects.toThrow(/missingorspent/);
  });
});
