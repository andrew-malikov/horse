/** Caches lookups by id; a failed lookup is retried next time. */
export const cached = <T>(load: (id: string) => Promise<T>) => {
  const cache = new Map<string, Promise<T>>();
  const get = (id: string) => {
    let value = cache.get(id);
    if (!value) {
      value = load(id);
      value.catch(() => {
        if (cache.get(id) === value) cache.delete(id);
      });
      cache.set(id, value);
    }
    return value;
  };
  return Object.assign(get, {
    set: (id: string, value: T) => cache.set(id, Promise.resolve(value)),
    invalidate: (id: string) => cache.delete(id),
    clear: () => cache.clear(),
  });
};
