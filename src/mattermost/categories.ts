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

type Sidebar = {
  categories: readonly { id: string; display_name: string }[];
  order: readonly string[];
};

function orderedNames({ categories, order }: Sidebar) {
  const names = new Map(categories.map((c) => [c.id, c.display_name]));
  return order.map((id) => names.get(id));
}

// Mattermost expects a complete permutation, including categories hidden in Horse.
export function teamCategoryOrder(sidebar: Sidebar, names: string[]) {
  const rank = new Map(names.map((name, i) => [name, i]));
  const positions = orderedNames(sidebar).flatMap((name, i) =>
    name && rank.has(name) ? [{ i, rank: rank.get(name)! }] : [],
  );
  const sorted = [...positions].sort((a, b) => a.rank - b.rank);
  const order = [...sidebar.order];
  positions.forEach(({ i }, j) => {
    order[i] = sidebar.order[sorted[j]!.i]!;
  });
  return order;
}

// Teams have no shared order. Keep local placement between teams, but respect each
// server sidebar within its slots. The first team wins conflicting shared names.
export function mergeCategoryOrder(categories: Category[], sidebars: Sidebar[], names: string[]) {
  const byName = new Map(categories.map((c) => [c.name, c]));
  let merged = [...new Set([...names, ...byName.keys()])].filter((name) => byName.has(name));
  for (const sidebar of [...sidebars].reverse()) {
    const ordered = new Set(orderedNames(sidebar).filter((name) => name && byName.has(name)));
    const iterator = ordered.values();
    merged = merged.map((name) => (ordered.has(name) ? iterator.next().value! : name));
  }
  return merged.map((name) => byName.get(name)!);
}
