import type { Category, ListedChannel } from "@domain/thread";

/**
 * Lays `channels` out in `categories`, given in sidebar order. Every team has its own categories,
 * so ones sharing a name are joined, and a channel in several teams, like a direct message, shows once.
 */
export function categorize(
  categories: readonly { display_name: string; sorting: string; channel_ids: readonly string[] }[],
  channels: readonly ListedChannel[],
): Category[] {
  const byId = new Map(channels.map((c) => [c.id, c]));
  const byName = new Map<string, ListedChannel[]>();
  for (const { display_name, sorting, channel_ids } of categories) {
    const listed = channel_ids.flatMap((id) => byId.get(id) ?? []);
    for (const { id } of listed) byId.delete(id);
    if (sorting === "recent") listed.sort((a, b) => b.lastAt - a.lastAt);
    if (sorting === "alpha") listed.sort((a, b) => a.name.localeCompare(b.name));
    byName.set(display_name, [...(byName.get(display_name) ?? []), ...listed]);
  }
  for (const channel of byId.values()) {
    const name = channel.direct ? "Direct Messages" : "Channels";
    const listed = byName.get(name);
    if (listed) listed.push(channel);
    else byName.set(name, [channel]);
  }
  return [...byName]
    .filter(([, listed]) => listed.length > 0)
    .map(([name, listed]) => ({ name, channels: listed }));
}
