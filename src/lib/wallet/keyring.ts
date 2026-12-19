/**
 * Keyring: the in-memory, unlocked state of the local vault (client only).
 *
 * Secrets (phrases, private keys, seeds) live in this module's closure and are
 * never put into React state, logs, URLs, storage in plaintext, or network
 * requests. UI code reads only the public `Account` list via `useKeyring()`.
 * Signing helpers hand back viem LocalAccounts / BTC keys for the duration of a
 * single signing operation.
 */
import { privateKeyToAccount, type LocalAccount } from "viem/accounts";
import { deriveAccounts } from "./accounts";
import {
  decryptJson,
  encryptWithSessionKey,
  newSessionKey,
  sessionKeyFor,
  WrongPasswordError,
  type SessionKey,
} from "./crypto";
import { deriveBtc, deriveEvm } from "./derivation";
import { isValidMnemonic, normalizeMnemonic, seedFromMnemonic } from "./mnemonic";
import {
  clearUnlockGuard,
  deleteVault,
  getUnlockGuard,
  loadEncryptedVault,
  recordUnlockFailure,
  saveEncryptedVault,
} from "./storage";
import type { Account, MnemonicWalletSecret, VaultContents, WalletSecret } from "./types";
import { randomId } from "@/lib/util/encoding";

export type KeyringStatus = "loading" | "empty" | "locked" | "unlocked";

export interface KeyringSnapshot {
  status: KeyringStatus;
  accounts: Account[];
  wallets: { id: string; label: string; kind: WalletSecret["kind"]; backedUp: boolean; accountCount: number }[];
  selectedAccountId: string | null;
}

const SELECTED_KEY = "vault.selectedAccount";

let vault: VaultContents | null = null;
let sessionKey: SessionKey | null = null;
const seeds = new Map<string, Uint8Array>();
let snapshot: KeyringSnapshot = { status: "loading", accounts: [], wallets: [], selectedAccountId: null };
const listeners = new Set<() => void>();

function emit(next: Partial<KeyringSnapshot>) {
  snapshot = { ...snapshot, ...next };
  listeners.forEach((l) => l());
}

export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSnapshot(): KeyringSnapshot {
  return snapshot;
}

const SERVER_SNAPSHOT: KeyringSnapshot = { status: "loading", accounts: [], wallets: [], selectedAccountId: null };
export function getServerSnapshot(): KeyringSnapshot {
  return SERVER_SNAPSHOT;
}

/** Reads whether a vault exists. Call once on app start. */
export async function initKeyring(): Promise<void> {
  if (snapshot.status !== "loading") return;
  const blob = await loadEncryptedVault();
  emit({ status: blob ? "locked" : "empty" });
}

async function rebuild() {
  if (!vault) return;
  const accounts: Account[] = [];
  for (const w of vault.wallets) accounts.push(...(await deriveAccounts(w, seeds)));
  const stored = typeof localStorage !== "undefined" ? localStorage.getItem(SELECTED_KEY) : null;
  const selected = accounts.find((a) => a.id === (snapshot.selectedAccountId ?? stored)) ?? accounts[0] ?? null;
  emit({
    status: "unlocked",
    accounts,
    wallets: vault.wallets.map((w) => ({
      id: w.id,
      label: w.label,
      kind: w.kind,
      backedUp: w.kind === "mnemonic" ? w.backedUp : true,
      accountCount: w.kind === "mnemonic" ? w.accountCount : 1,
    })),
    selectedAccountId: selected?.id ?? null,
  });
}

async function persist() {
  if (!vault || !sessionKey) throw new Error("Vault is locked");
  await saveEncryptedVault(await encryptWithSessionKey(vault, sessionKey));
}

export class UnlockThrottledError extends Error {
  constructor(public retryAt: number) {
    super("Too many attempts");
  }
}

export async function unlock(password: string): Promise<void> {
  const guard = await getUnlockGuard();
  if (guard.lockedUntil > Date.now()) throw new UnlockThrottledError(guard.lockedUntil);
  const blob = await loadEncryptedVault();
  if (!blob) throw new Error("No wallet found on this device");
  try {
    vault = await decryptJson<VaultContents>(blob, password);
  } catch (e) {
    if (e instanceof WrongPasswordError) {
      const g = await recordUnlockFailure();
      if (g.lockedUntil > Date.now()) throw new UnlockThrottledError(g.lockedUntil);
    }
    throw e;
  }
  sessionKey = await sessionKeyFor(blob, password);
  await clearUnlockGuard();
  await rebuild();
}

/** Clears every secret from memory. */
export function lock() {
  vault = null;
  sessionKey = null;
  seeds.forEach((s) => s.fill(0));
  seeds.clear();
  if (snapshot.status === "unlocked") emit({ status: "locked", accounts: [], wallets: [] });
}

/** Verifies the password without changing state (for revealing secrets). */
export async function verifyPassword(password: string): Promise<boolean> {
  const blob = await loadEncryptedVault();
  if (!blob) return false;
  try {
    await decryptJson(blob, password);
    return true;
  } catch {
    return false;
  }
}

/** Creates the vault with its first wallet. Overwrites nothing: fails if a vault exists. */
export async function createVault(password: string, first: { kind: "mnemonic"; mnemonic: string; backedUp: boolean; label?: string; passphrase?: string } | { kind: "privateKey"; privateKey: `0x${string}`; label?: string }) {
  if (await loadEncryptedVault()) throw new Error("A wallet already exists on this device. Unlock it or reset it first.");
  sessionKey = await newSessionKey(password);
  vault = { version: 1, wallets: [] };
  await addWalletInternal(first);
  await persist();
  await rebuild();
}

async function addWalletInternal(input: Parameters<typeof createVault>[1]): Promise<WalletSecret> {
  if (!vault) throw new Error("Vault is locked");
  let w: WalletSecret;
  if (input.kind === "mnemonic") {
    if (!isValidMnemonic(input.mnemonic)) throw new Error("Invalid recovery phrase");
    const mnemonic = normalizeMnemonic(input.mnemonic);
    if (vault.wallets.some((x) => x.kind === "mnemonic" && x.mnemonic === mnemonic && (x.passphrase ?? "") === (input.passphrase ?? ""))) {
      throw new Error("This recovery phrase is already imported.");
    }
    w = {
      id: randomId(),
      kind: "mnemonic",
      label: input.label || `Wallet ${vault.wallets.length + 1}`,
      mnemonic,
      passphrase: input.passphrase || undefined,
      accountCount: 1,
      accountLabels: {},
      createdAt: Date.now(),
      backedUp: input.backedUp,
    };
  } else {
    const pk = normalizePrivateKey(input.privateKey);
    const addr = privateKeyToAccount(pk).address;
    if (snapshot.accounts.some((a) => a.evmAddress === addr)) throw new Error("This account is already in your wallet.");
    w = { id: randomId(), kind: "privateKey", label: input.label || `Imported ${addr.slice(0, 6)}`, privateKey: pk, createdAt: Date.now() };
  }
  vault.wallets.push(w);
  return w;
}

export function normalizePrivateKey(input: string): `0x${string}` {
  const hex = input.trim().replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("A private key is 64 hexadecimal characters.");
  const pk = `0x${hex.toLowerCase()}` as `0x${string}`;
  // Throws for zero or out-of-range keys.
  privateKeyToAccount(pk);
  return pk;
}

export async function addWallet(input: Parameters<typeof createVault>[1]) {
  const w = await addWalletInternal(input);
  try {
    await persist();
  } catch (e) {
    vault?.wallets.pop();
    throw e;
  }
  await rebuild();
  return w.id;
}

export async function addAccount(walletId: string) {
  const w = requireWallet(walletId);
  if (w.kind !== "mnemonic") throw new Error("Imported private keys hold a single account.");
  w.accountCount += 1;
  await persist();
  await rebuild();
  return `${walletId}:${w.accountCount - 1}`;
}

export async function renameAccount(accountId: string, label: string) {
  const [walletId, idx] = accountId.split(":");
  const w = requireWallet(walletId);
  const clean = label.trim().slice(0, 40);
  if (!clean) throw new Error("Name cannot be empty");
  if (w.kind === "mnemonic") w.accountLabels[Number(idx)] = clean;
  else w.label = clean;
  await persist();
  await rebuild();
}

export async function renameWallet(walletId: string, label: string) {
  const w = requireWallet(walletId);
  const clean = label.trim().slice(0, 40);
  if (!clean) throw new Error("Name cannot be empty");
  w.label = clean;
  await persist();
  await rebuild();
}

export async function markBackedUp(walletId: string) {
  const w = requireWallet(walletId);
  if (w.kind === "mnemonic") w.backedUp = true;
  await persist();
  await rebuild();
}

export async function removeWallet(walletId: string, password: string) {
  if (!(await verifyPassword(password))) throw new WrongPasswordError();
  if (!vault) throw new Error("Vault is locked");
  if (vault.wallets.length <= 1) throw new Error("This is your only wallet. Use “Reset this device” instead.");
  vault.wallets = vault.wallets.filter((w) => w.id !== walletId);
  seeds.delete(walletId);
  await persist();
  await rebuild();
}

export async function changePassword(current: string, next: string) {
  if (!(await verifyPassword(current))) throw new WrongPasswordError();
  sessionKey = await newSessionKey(next);
  await persist();
}

/** Permanently deletes the local vault. Funds remain recoverable only with the recovery phrase. */
export async function resetDevice() {
  lock();
  await deleteVault();
  localStorage.removeItem(SELECTED_KEY);
  emit({ status: "empty", accounts: [], wallets: [], selectedAccountId: null });
}

export function selectAccount(accountId: string) {
  if (!snapshot.accounts.some((a) => a.id === accountId)) return;
  localStorage.setItem(SELECTED_KEY, accountId);
  emit({ selectedAccountId: accountId });
}

/** Reveals a secret after re-checking the password. */
export async function revealSecret(walletId: string, password: string): Promise<{ kind: "mnemonic" | "privateKey"; value: string }> {
  if (!(await verifyPassword(password))) throw new WrongPasswordError();
  const w = requireWallet(walletId);
  return w.kind === "mnemonic" ? { kind: "mnemonic", value: w.mnemonic } : { kind: "privateKey", value: w.privateKey };
}

export async function revealAccountPrivateKey(accountId: string, password: string): Promise<`0x${string}`> {
  if (!(await verifyPassword(password))) throw new WrongPasswordError();
  return (await evmPrivateKey(accountId));
}

function requireWallet(walletId: string): WalletSecret {
  const w = vault?.wallets.find((x) => x.id === walletId);
  if (!w) throw new Error(vault ? "Wallet not found" : "Vault is locked");
  return w;
}

async function seedOf(w: MnemonicWalletSecret) {
  let s = seeds.get(w.id);
  if (!s) {
    s = await seedFromMnemonic(w.mnemonic, w.passphrase);
    seeds.set(w.id, s);
  }
  return s;
}

async function evmPrivateKey(accountId: string): Promise<`0x${string}`> {
  const [walletId, idx] = accountId.split(":");
  const w = requireWallet(walletId);
  if (w.kind === "privateKey") return w.privateKey;
  return deriveEvm(await seedOf(w), Number(idx)).privateKey;
}

/** Returns a viem LocalAccount able to sign locally. Never leaves the browser. */
export async function getEvmSigner(accountId: string): Promise<LocalAccount> {
  return privateKeyToAccount(await evmPrivateKey(accountId));
}

export async function getBtcKey(accountId: string, network: "mainnet" | "testnet") {
  const [walletId, idx] = accountId.split(":");
  const w = requireWallet(walletId);
  if (w.kind !== "mnemonic") throw new Error("Bitcoin is available only for wallets created from a recovery phrase.");
  return deriveBtc(await seedOf(w), Number(idx), network);
}

export function isUnlocked() {
  return vault !== null;
}
