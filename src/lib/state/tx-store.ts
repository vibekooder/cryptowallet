import type { HistoryItem } from "@/lib/history/types";
import { createPersistentStore } from "./create-store";

/**
 * Transactions this app broadcast, kept locally so they show up instantly (and
 * while the indexer catches up). Contains only public data (hash, addresses, amount).
 */
export interface LocalTx extends HistoryItem {
  account: string; // sender address (lower case)
  kind: "send" | "swap" | "approve" | "dapp";
}

export const txStore = createPersistentStore<{ items: LocalTx[] }>("vault.txs", { items: [] });

export function recordTx(input: Omit<LocalTx, "timestamp"> & { timestamp?: number }) {
  const tx: LocalTx = { ...input, timestamp: input.timestamp ?? Date.now() };
  txStore.set((s) => ({ items: [tx, ...s.items.filter((x) => x.id !== tx.id)].slice(0, 300) }));
}

export function updateTxStatus(id: string, status: LocalTx["status"], extra: Partial<LocalTx> = {}) {
  txStore.set((s) => ({ items: s.items.map((x) => (x.id === id ? { ...x, ...extra, status } : x)) }));
}
