import { Input } from "@view/components/ui/input";
import { Search } from "lucide-react";
import { useId, useRef, useState } from "react";

import { useEmojiSearch } from "./useEmojiSearch";

const quick = [
  { name: "+1", emoji: "👍" },
  { name: "heart", emoji: "❤️" },
  { name: "tada", emoji: "🎉" },
  { name: "eyes", emoji: "👀" },
  { name: "white_check_mark", emoji: "✅" },
  { name: "smile", emoji: "😄" },
];
const columns = quick.length;

export function ReactionPicker({ onPick }: { onPick: (name: string, src?: string) => void }) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState("");
  const listId = useId();
  const viewport = useRef<HTMLDivElement>(null);
  const { options, result } = useEmojiSearch(query, quick);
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
          className="h-10 rounded-b-none border-0 pl-9 shadow-none focus-visible:ring-0 focus-visible:bg-muted dark:focus-visible:bg-muted dark:bg-transparent"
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
              onPick(active, options[index]?.src);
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
              onClick={() => onPick(name, src)}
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
