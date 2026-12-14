export function typingUsers(
  username: (id: string) => Promise<string>,
  publish?: (typing: Record<string, string[]>) => void,
) {
  const active = new Map<
    string,
    { conversation: string; name?: string; timer: ReturnType<typeof setTimeout> }
  >();
  function update() {
    const names: Record<string, string[]> = {};
    for (const { conversation, name } of active.values()) {
      if (name) (names[conversation] ??= []).push(name);
    }
    publish?.(names);
  }
  function stop(conversation: string, user: string) {
    const key = conversation + ":" + user;
    const entry = active.get(key);
    if (!entry) return;
    clearTimeout(entry.timer);
    active.delete(key);
    if (entry.name) update();
  }
  return {
    async start(conversation: string, user: string) {
      if (!publish) return;
      const key = conversation + ":" + user;
      const previous = active.get(key);
      const timer = setTimeout(() => stop(conversation, user), 5000);
      if (previous) {
        clearTimeout(previous.timer);
        previous.timer = timer;
        return;
      }
      const entry = { conversation, timer, name: "" };
      active.set(key, entry);
      const name = await username(user).catch(() => "Someone");
      // The post or timeout may arrive before the profile does.
      if (active.get(key) !== entry) return;
      entry.name = name;
      update();
    },
    stop,
    clear() {
      for (const entry of active.values()) clearTimeout(entry.timer);
      active.clear();
    },
  };
}
