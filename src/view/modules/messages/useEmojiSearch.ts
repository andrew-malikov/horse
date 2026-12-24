import { AppActor } from "@view/app-machine";
import { standardEmoji } from "@shared/emoji";
import type { CustomEmojiPreview } from "@domain/thread";
import { useConversationServices } from "@view/backend";
import { search } from "node-emoji";
import { useEffect, useMemo, useState } from "react";

export type PickerEmoji = CustomEmojiPreview & { emoji?: string };
const quick = [
  { name: "+1", emoji: "👍" },
  { name: "heart", emoji: "❤️" },
  { name: "tada", emoji: "🎉" },
  { name: "eyes", emoji: "👀" },
  { name: "white_check_mark", emoji: "✅" },
  { name: "smile", emoji: "😄" },
  { name: "fire", emoji: "🔥" },
  { name: "rocket", emoji: "🚀" },
];

const catalog = search("");

/** Emoji whose name contains the query, with prefix matches first. */
export function findEmoji(query: string) {
  const typed = query.toLowerCase().replace(/^:|:$/g, "");
  if (!typed) return catalog;
  const later = (name: string) => Number(!name.startsWith(typed));
  return catalog
    .filter(({ name }) => name.includes(typed))
    .toSorted((a, b) => later(a.name) - later(b.name));
}

function readUsage(key: string): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (saved && typeof saved === "object") {
      return Object.fromEntries(
        Object.entries(saved).filter(
          ([name, count]) => /^[\w+-]+$/.test(name) && Number.isSafeInteger(count) && count > 0,
        ),
      );
    }
  } catch {
    // Ignore unavailable or malformed storage.
  }
  return {};
}

export function useEmojiUsage() {
  const key = AppActor.useSelector(
    ({ context: { settings, me } }) =>
      `horse.emoji-usage:${JSON.stringify([settings.server, me?.username])}`,
  );
  function remember(name: string) {
    const counts = readUsage(key);
    const next = { ...counts, [name]: (Object.hasOwn(counts, name) ? counts[name]! : 0) + 1 };
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Storage can be unavailable in the webview.
    }
  }
  return { key, remember };
}

function useFavorites(enabled: boolean) {
  const { key, remember } = useEmojiUsage();
  const { emojiImage } = useConversationServices();
  const usage = useMemo(() => (enabled ? readUsage(key) : {}), [key, enabled]);
  const [favorites, setFavorites] = useState<PickerEmoji[]>([]);
  useEffect(() => {
    if (!enabled) return;
    let active = true;

    const names = Object.keys(usage)
      .toSorted((a, b) => usage[b]! - usage[a]!)
      .slice(0, 8);
    void Promise.all(
      names.map(async (name) => {
        const emoji = standardEmoji(name);
        return emoji
          ? { name, emoji }
          : { name, src: await emojiImage(name).catch(() => undefined) };
      }),
    ).then((items) => {
      if (active) setFavorites(items.filter((item) => item.emoji || item.src));
    });
    return () => {
      active = false;
    };
  }, [usage, enabled, emojiImage]);
  return { favorites, remember, usage };
}

export function useEmojiSearch(query: string | null) {
  const { reactionEmojis } = useConversationServices();
  const [custom, setCustom] = useState<{
    term: string;
    items: CustomEmojiPreview[];
    failed?: boolean;
  }>();
  const enabled = query !== null;
  const { favorites, remember, usage } = useFavorites(enabled);
  const term = (query ?? "").trim().toLowerCase().replace(/^:|:$/g, "");
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const load = () => {
      void reactionEmojis(term).then(
        (items) => {
          if (active) setCustom({ term, items });
        },
        () => {
          if (active) setCustom({ term, items: [], failed: true });
        },
      );
    };
    const wait = term ? setTimeout(load, 150) : undefined;
    if (!term) load();
    return () => {
      active = false;
      clearTimeout(wait);
    };
  }, [reactionEmojis, term, enabled]);

  const result = custom?.term === term ? custom : undefined;
  const options = useMemo(() => {
    if (!enabled) return [];
    const standard = findEmoji(term);
    const first = term ? standard.filter(({ name }) => name === term) : [...favorites, ...quick];
    const entries = new Map<string, PickerEmoji>();
    for (const item of [...first, ...(result?.items ?? []), ...standard]) {
      if (!entries.has(item.name)) entries.set(item.name, item);
    }
    const score = (name: string) =>
      term && name === term ? Infinity : Object.hasOwn(usage, name) ? usage[name]! : 0;
    return [...entries.values()].sort((a, b) => score(b.name) - score(a.name));
  }, [term, result, enabled, favorites, usage]);
  return { options, result, favorites, remember };
}
