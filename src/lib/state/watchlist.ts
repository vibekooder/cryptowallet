import { createPersistentStore } from "./create-store";

/** CoinGecko ids the user watches. Public data only, stored on this device. */
export const watchlistStore = createPersistentStore<{ ids: string[] }>("vault.watchlist", { ids: [] });

export function toggleWatch(id: string, limit: number | null): { ok: boolean; added?: boolean } {
  const ids = watchlistStore.get().ids;
  if (ids.includes(id)) {
    watchlistStore.set({ ids: ids.filter((x) => x !== id) });
    return { ok: true, added: false };
  }
  if (limit != null && ids.length >= limit) return { ok: false };
  watchlistStore.set({ ids: [...ids, id] });
  return { ok: true, added: true };
}
