import type { TokenConfig } from "@/lib/chains/registry";
import { createPersistentStore } from "./create-store";

export interface Preferences {
  /** Testnet mode is ON by default: development must never touch real funds. */
  testnetMode: boolean;
  fiat: "USD" | "EUR";
  hiddenNetworks: string[];
  autoLockMinutes: number;
  hideBalances: boolean;
  /** User-added ERC-20 tokens, keyed by network id. Public data only. */
  customTokens: Record<string, TokenConfig[]>;
  /** Tokens the user hid from the asset list (asset ids). */
  hiddenAssets: string[];
}

export const DEFAULT_PREFS: Preferences = {
  testnetMode: true,
  fiat: "USD",
  hiddenNetworks: [],
  autoLockMinutes: 15,
  hideBalances: false,
  customTokens: {},
  hiddenAssets: [],
};

export const prefsStore = createPersistentStore<Preferences>("vault.prefs", DEFAULT_PREFS, (v) => ({ ...DEFAULT_PREFS, ...v }));
