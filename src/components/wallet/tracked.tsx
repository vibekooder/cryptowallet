"use client";
import { useSyncExternalStore } from "react";
import { trackedStore } from "@/lib/state/tracked";

export function useTracked() {
  return useSyncExternalStore(trackedStore.subscribe, trackedStore.get, trackedStore.serverSnapshot).wallets;
}
