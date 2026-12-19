"use client";
import { useSyncExternalStore } from "react";
import { getServerSnapshot, getSnapshot, subscribe } from "@/lib/wallet/keyring";
import { prefsStore } from "@/lib/state/prefs";
import { txStore } from "@/lib/state/tx-store";
import { allNetworks, type Network } from "@/lib/chains/registry";

export function useKeyring() {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function useSelectedAccount() {
  const k = useKeyring();
  return k.accounts.find((a) => a.id === k.selectedAccountId) ?? null;
}

export function usePrefs() {
  return useSyncExternalStore(prefsStore.subscribe, prefsStore.get, prefsStore.serverSnapshot);
}

export function useLocalTxs() {
  return useSyncExternalStore(txStore.subscribe, txStore.get, txStore.serverSnapshot).items;
}

/** Networks visible in the current mode (testnet/mainnet), minus hidden ones. */
export function useActiveNetworks(): Network[] {
  const p = usePrefs();
  return allNetworks().filter((n) => n.isTestnet === p.testnetMode && !p.hiddenNetworks.includes(n.id));
}
