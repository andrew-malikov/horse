import type { CustomEmojiPreview } from "@domain/thread";
import { useConversationServices } from "@view/backend";
import { Input } from "@view/components/ui/input";
import { Search } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { findEmoji } from "./ComposerEmoji";

const quick = [
  { name: "+1", emoji: "👍" },
  { name: "heart", emoji: "❤️" },
  { name: "tada", emoji: "🎉" },
  { name: "eyes", emoji: "👀" },
  { name: "white_check_mark", emoji: "✅" },
  { name: "smile", emoji: "😄" },
];
const columns = quick.length;
type PickerEmoji = CustomEmojiPreview & { emoji?: string };

export function ReactionPicker({ onPick }: { onPick: (name: string) => void }) {
  const { reactionEmojis } = useConversationServices();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const [custom, setCustom] = useState<{
    term: string;
    items: CustomEmojiPreview[];
    failed?: boolean;
  }>();
  const listId = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const term = query.trim().toLowerCase().replace(/^:|:$/g, "");
  useEffect(() => {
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
  }, [reactionEmojis, term]);

  const result = custom?.term === term ? custom : undefined;
  const options = useMemo(() => {
    const standard = findEmoji(term);
    const first = term ? standard.filter(({ name }) => name === term) : quick;
    const entries = new Map<string, PickerEmoji>();
    for (const item of [...first, ...(result?.items ?? []), ...standard]) {
      if (!entries.has(item.name)) entries.set(item.name, item);
    }
    return [...entries.values()];
  }, [term, result]);
  const index = Math.max(
    0,
    options.findIndex(({ name }) => name === selected),
  );
  const active = options[index]?.name;
  const optionId = (name: string) => `${listId}-${name}`;

  return (
    <div className="flex min-h-0 w-full flex-col">
      <div className="relative shrink-0 border-b">
        <Search
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute top-3 left-3 size-4"
        />
        <Input
          className="h-10 rounded-b-none border-0 pl-9 shadow-none focus-visible:ring-inset dark:bg-transparent"
          role="combobox"
          aria-label="Search emoji"
          aria-autocomplete="list"
          aria-expanded={true}
          aria-controls={listId}
          aria-activedescendant={active ? optionId(active) : undefined}
          placeholder="Search emoji…"
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setSelected("");
            viewport.current?.scrollTo({ top: 0 });
          }}
          onKeyDown={(event) => {
            if (
              event.nativeEvent.isComposing ||
              event.altKey ||
              event.metaKey ||
              event.shiftKey ||
              event.ctrlKey
            )
              return;
            if (event.key === "Enter" && active) {
              event.preventDefault();
              onPick(active);
              return;
            }
            const { selectionStart, selectionEnd, value } = event.currentTarget;
            const step = {
              ArrowUp: -columns,
              ArrowDown: columns,
              ArrowLeft: selectionEnd === 0 ? -1 : 0,
              ArrowRight: selectionStart === value.length ? 1 : 0,
            }[event.key];
            if (!step || !active) return;
            event.preventDefault();
            const next = options[Math.max(0, Math.min(index + step, options.length - 1))]!.name;
            setSelected(next);
            event.currentTarget.ownerDocument
              .getElementById(optionId(next))
              ?.scrollIntoView({ block: "nearest" });
          }}
        />
      </div>
      <div ref={viewport} className="max-h-72 min-h-0 overflow-y-auto overscroll-contain">
        <div id={listId} role="listbox" aria-label="Emoji" className="grid grid-cols-6 p-1">
          {options.map(({ name, emoji, src }) => (
            <div
              key={name}
              id={optionId(name)}
              role="option"
              aria-label={name}
              aria-selected={active === name}
              title={`:${name}:`}
              className="aria-selected:bg-accent aria-selected:text-accent-foreground flex h-11 min-w-0 cursor-pointer items-center justify-center rounded-lg text-xl"
              onMouseDown={(event) => event.preventDefault()}
              onPointerMove={() => setSelected(name)}
              onClick={() => onPick(name)}
            >
              {src ? (
                <img src={src} alt="" className="size-6 object-contain" />
              ) : (
                (emoji ?? <span className="truncate px-0.5 text-xs">{name}</span>)
              )}
            </div>
          ))}
        </div>
        {!options.length && (
          <div role="status" className="text-muted-foreground px-3 pb-4 pt-2 text-sm">
            {result
              ? result.failed
                ? "Couldn’t load custom emoji"
                : "No matching emoji"
              : "Searching…"}
          </div>
        )}
      </div>
      {active && (
        <div
          aria-hidden="true"
          className="text-muted-foreground h-8 shrink-0 truncate border-t px-3 py-1.5 text-xs"
        >
          :{active}:
        </div>
      )}
    </div>
  );
}
