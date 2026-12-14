type Change = (keys: string[]) => string[];
type Persist = (keys: string[]) => Promise<string[]>;

export function favouriteKeys(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.filter((key): key is string => typeof key === "string"))]
    : [];
}

// A mutation replaces the entire array. Serialize writes and replay pending
// intentions over the last acknowledged value, including after a failure.
export function createFavouriteStore(seed: unknown) {
  let committed = favouriteKeys(seed);
  let snapshot = committed;
  let revision = 0;
  let tail = Promise.resolve();
  const pending: Change[] = [];
  const listeners = new Set<() => void>();
  function publish() {
    revision++;
    snapshot = pending.reduce((keys, change) => change(keys), committed);
    listeners.forEach((listener) => listener());
  }
  function enqueue(change: Change, persist: Persist) {
    pending.push(change);
    publish();
    const result = tail.then(async () => {
      try {
        committed = favouriteKeys(await persist(change(committed)));
      } finally {
        pending.shift();
        publish();
      }
    });
    tail = result.catch(() => {});
    return result;
  }
  return {
    read: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async refresh(load: () => Promise<unknown>) {
      const started = revision;
      const keys = await load();
      if (started === revision && !pending.length && keys !== undefined) {
        committed = favouriteKeys(keys);
        publish();
      }
    },
    set(key: string, wanted: boolean, persist: Persist, position = snapshot.length) {
      return enqueue((keys) => {
        if (!wanted) return keys.filter((item) => item !== key);
        if (keys.includes(key)) return keys;
        return [...keys.slice(0, position), key, ...keys.slice(position)];
      }, persist);
    },
    replace(key: string, next: string | null, persist: Persist) {
      if (!snapshot.includes(key) && !pending.length) return Promise.resolve();
      return enqueue(
        (keys) => [
          ...new Set(keys.flatMap((item) => (item !== key ? [item] : next ? [next] : []))),
        ],
        persist,
      );
    },
  };
}

// The login snapshot is distinct across workspaces and sign-ins. Keep the
// shared state only for as long as that snapshot is reachable.
const viewers = new WeakMap<object, Map<string, ReturnType<typeof createFavouriteStore>>>();
export function viewerFavourites(viewer: object, field: string, initial: unknown) {
  const stores = viewers.get(viewer) ?? new Map<string, ReturnType<typeof createFavouriteStore>>();
  viewers.set(viewer, stores);
  if (!stores.has(field)) stores.set(field, createFavouriteStore(initial));
  return stores.get(field)!;
}
