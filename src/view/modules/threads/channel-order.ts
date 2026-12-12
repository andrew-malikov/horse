import type { Preferences } from "@domain/settings";
import type { Category } from "@domain/thread";

type Order = Preferences["channelOrder"];

export function arrangeChannels(categories: readonly Category[], order: Order) {
  if (!order.length) return categories;
  const available = new Map(
    categories.flatMap((c) => c.channels.map((ch) => [ch.id, ch] as const)),
  );
  const arranged = categories.map(({ name }) => {
    const saved = order.find((entry) => entry.name === name);
    const channels =
      saved?.ids.flatMap((id) => {
        const channel = available.get(id);
        available.delete(id);
        return channel ?? [];
      }) ?? [];
    return { name, channels };
  });
  // New channels and channels whose destination disappeared keep their server category.
  categories.forEach(({ channels }, i) => {
    arranged[i]!.channels.push(...channels.filter((ch) => available.has(ch.id)));
  });
  return arranged;
}

export function moveChannel(
  categories: readonly Category[],
  order: Order,
  id: string,
  name: string,
  index: number,
): Order {
  const target = categories.find((c) => c.name === name);
  if (!target || !categories.some((c) => c.channels.some((ch) => ch.id === id))) return order;
  const ids = target.channels.map((ch) => ch.id);
  const from = ids.indexOf(id);
  if (from === index || (from === index - 1 && from >= 0)) return order;
  if (from >= 0) ids.splice(from, 1);
  ids.splice(from >= 0 && from < index ? index - 1 : index, 0, id);
  return [
    ...order
      .filter((c) => c.name !== name)
      .map((c) => ({ name: c.name, ids: c.ids.filter((other) => other !== id) })),
    { name, ids },
  ];
}
