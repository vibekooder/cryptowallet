/** Tiny external store persisted to localStorage (non-sensitive data only). */
export function createPersistentStore<T>(key: string, initial: T, migrate?: (v: Partial<T>) => T) {
  let state: T = initial;
  let loaded = false;
  const listeners = new Set<() => void>();
  function load() {
    if (loaded || typeof window === "undefined") return;
    loaded = true;
    try {
      const raw = localStorage.getItem(key);
      if (raw) state = migrate ? migrate(JSON.parse(raw)) : { ...initial, ...JSON.parse(raw) };
    } catch {
      /* ignore corrupt data */
    }
  }
  return {
    get(): T {
      load();
      return state;
    },
    serverSnapshot: () => initial,
    set(update: Partial<T> | ((s: T) => T)) {
      load();
      state = typeof update === "function" ? update(state) : { ...state, ...update };
      try {
        localStorage.setItem(key, JSON.stringify(state));
      } catch {
        /* quota */
      }
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      const onStorage = (e: StorageEvent) => {
        if (e.key === key) {
          loaded = false;
          load();
          l();
        }
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(l);
        window.removeEventListener("storage", onStorage);
      };
    },
  };
}
