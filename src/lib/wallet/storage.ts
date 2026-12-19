/**
 * Browser persistence (IndexedDB via idb-keyval).
 * - "vault:v1": the AES-GCM encrypted vault. Never stored in plaintext.
 * - "unlock-guard": failed unlock counter for local brute-force throttling.
 */
import { createStore, del, get, set } from "idb-keyval";
import type { EncryptedBlob } from "./crypto";

const VAULT_KEY = "vault:v1";
const GUARD_KEY = "unlock-guard";

let store: ReturnType<typeof createStore> | null = null;
function db() {
  if (!store) store = createStore("vault-wallet", "kv");
  return store;
}

export async function loadEncryptedVault(): Promise<EncryptedBlob | undefined> {
  return get<EncryptedBlob>(VAULT_KEY, db());
}

export async function saveEncryptedVault(blob: EncryptedBlob): Promise<void> {
  await set(VAULT_KEY, blob, db());
}

export async function deleteVault(): Promise<void> {
  await del(VAULT_KEY, db());
  await del(GUARD_KEY, db());
}

export interface UnlockGuard {
  failures: number;
  lockedUntil: number;
}

export async function getUnlockGuard(): Promise<UnlockGuard> {
  return (await get<UnlockGuard>(GUARD_KEY, db())) ?? { failures: 0, lockedUntil: 0 };
}

export async function recordUnlockFailure(): Promise<UnlockGuard> {
  const g = await getUnlockGuard();
  const failures = g.failures + 1;
  // After 5 failures, back off exponentially: 30s, 60s, 120s … capped at 1h.
  const delay = failures >= 5 ? Math.min(30_000 * 2 ** (failures - 5), 3_600_000) : 0;
  const next = { failures, lockedUntil: delay ? Date.now() + delay : 0 };
  await set(GUARD_KEY, next, db());
  return next;
}

export async function clearUnlockGuard(): Promise<void> {
  await del(GUARD_KEY, db());
}
