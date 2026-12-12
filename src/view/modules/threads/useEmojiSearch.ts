import type { CustomEmojiPreview } from "@domain/thread";
import { useConversationServices } from "@view/backend";
import { search } from "node-emoji";
import { useEffect, useMemo, useState } from "react";

export type PickerEmoji = CustomEmojiPreview & { emoji?: string };
const empty: PickerEmoji[] = [];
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

export function useEmojiSearch(query: string | null, quick: PickerEmoji[] = empty) {
  const { reactionEmojis } = useConversationServices();
  const [custom, setCustom] = useState<{
    term: string;
    items: CustomEmojiPreview[];
    failed?: boolean;
  }>();
  const enabled = query !== null;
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
    const first = term ? standard.filter(({ name }) => name === term) : quick;
    const entries = new Map<string, PickerEmoji>();
    for (const item of [...first, ...(result?.items ?? []), ...standard]) {
      if (!entries.has(item.name)) entries.set(item.name, item);
    }
    return [...entries.values()];
  }, [term, result, enabled, quick]);
  return { options, result };
}
