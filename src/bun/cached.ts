/** Caches lookups by id; a failed lookup is retried next time. */
export const cached = <T>(load: (id: string) => Promise<T>) => {
  const cache = new Map<string, Promise<T>>();
  return (id: string) => {
    let value = cache.get(id);
    if (!value) {
      value = load(id);
      value.catch(() => cache.delete(id));
      cache.set(id, value);
    }
    return value;
  };
};
