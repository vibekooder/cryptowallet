import type { Snapshot } from "@/lib/analytics/insights";
import { createPersistentStore } from "./create-store";

/**
 * Locally recorded portfolio snapshots (public balances + estimated value).
 * Real history of YOUR portfolio starts when tracking begins on this device;
 * nothing is back-filled or invented.
 */
type SnapState = { series: Record<string, Snapshot[]> };
export const snapshotStore = createPersistentStore<SnapState>("vault.snapshots", { series: {} });

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export function snapshotKey(accountId: string, testnet: boolean) {
  return `${accountId}|${testnet ? "testnet" : "mainnet"}`;
}

/** Keeps hourly points for 7 days, then one per day; at most ~400 points. */
export function thin(series: Snapshot[], now = Date.now()): Snapshot[] {
  const recent = series.filter((s) => now - s.t <= 7 * DAY);
  const old = series.filter((s) => now - s.t > 7 * DAY);
  const byDay = new Map<number, Snapshot>();
  for (const s of old) byDay.set(Math.floor(s.t / DAY), s);
  return [...byDay.values(), ...recent].sort((a, b) => a.t - b.t).slice(-400);
}

export function recordSnapshot(key: string, snap: Snapshot, minIntervalMs = HOUR) {
  const cur = snapshotStore.get().series[key] ?? [];
  const last = cur.at(-1);
  if (last && snap.t - last.t < minIntervalMs && last.currency === snap.currency) return false;
  snapshotStore.set((s) => ({ series: { ...s.series, [key]: thin([...cur.filter((x) => x.currency === snap.currency), snap], snap.t) } }));
  return true;
}
