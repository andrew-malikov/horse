import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  LexicalTypeaheadMenuPlugin,
  MenuOption,
  PUNCTUATION,
  type MenuRenderFn,
  useBasicTypeaheadTriggerMatch,
} from "@lexical/react/LexicalTypeaheadMenuPlugin";
import { $createTextNode, COMMAND_PRIORITY_NORMAL, KEY_ESCAPE_COMMAND } from "lexical";
import { Smile } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";

import { Button } from "@view/components/ui/button";
import { Input } from "@view/components/ui/input";
import { cn } from "@view/lib/tw";

import { PickerImage } from "../messages/PickerImage";
import { ComposerSuggestions, suggestionAnchorClass } from "./ComposerSuggestions";
import { useEmojiSearch, type PickerEmoji } from "../messages/useEmojiSearch";

const punctuation = PUNCTUATION.replace("\\-", "").replace("_", "");

class EmojiOption extends MenuOption {
  get text() {
    return this.emoji ?? `:${this.name}:`;
  }
  constructor(
    readonly name: string,
    readonly emoji: string | undefined,
    readonly favorite = false,
    readonly src?: string,
  ) {
    super(favorite ? `favorite:${name}` : name);
  }
}

function emojiOptions(
  results: PickerEmoji[],
  query: string,
  favorites: PickerEmoji[],
  limit: number,
) {
  if (!results.length) return [];
  const matches = results
    .filter(({ name }) => query || !favorites.some((item) => item.name === name))
    .slice(0, limit)
    .map(({ name, emoji, src }) => new EmojiOption(name, emoji, false, src));
  return [
    ...matches,
    ...favorites
      .filter(({ name }) => !query || !matches.some((item) => item.name === name))
      .map(({ name, emoji, src }) => new EmojiOption(name, emoji, true, src)),
  ];
}

type PickerProps = {
  box: HTMLElement | null;
  disabled: boolean;
  onPick: (emoji: string) => void;
};

export function ComposerEmoji({ box, disabled, onPick }: PickerProps) {
  const [editor] = useLexicalComposerContext();
  const [mode, setMode] = useState<"browse" | "type" | null>(null);
  const [query, setQuery] = useState<string | null>(null);
  const trigger = useBasicTypeaheadTriggerMatch(":", { minLength: 2, punctuation });
  const startTyping = useCallback(() => setMode("type"), []);
  const stopTyping = useCallback(
    () => setMode((current) => (current === "type" ? null : current)),
    [],
  );
  const stopBrowsing = useCallback(
    () => setMode((current) => (current === "browse" ? null : current)),
    [],
  );
  const browsing = !disabled && mode === "browse";
  const open = !disabled && mode !== null;
  const [search, setSearch] = useState("");
  const term = browsing ? search : (query ?? "");
  const { options: results, result, favorites, remember } = useEmojiSearch(open ? term : null);
  const [columns, setColumns] = useState(10);
  useEffect(() => {
    if (!open || !box) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setColumns(Math.max(1, Math.floor((entry.contentRect.width - 12) / 32)));
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [box, open]);
  const options = useMemo(
    () => emojiOptions(results, term, favorites, columns * 4),
    [results, term, favorites, columns],
  );
  const empty = !result
    ? "Searching…"
    : result.failed
      ? "Couldn’t load custom emoji"
      : "No matching emoji";

  const renderMenu: MenuRenderFn<EmojiOption> = (_, menu) => (
    <EmojiSuggestions box={box} menu={menu} empty={empty} />
  );

  return (
    <>
      <Button
        variant="ghost"
        size="icon-sm"
        className={cn("rounded-full", open && "bg-accent")}
        aria-label="Pick emoji"
        aria-expanded={open}
        aria-haspopup="listbox"
        title="Pick emoji"
        disabled={disabled}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          if (browsing) return stopBrowsing();
          editor.dispatchCommand(
            KEY_ESCAPE_COMMAND,
            new KeyboardEvent("keydown", { key: "Escape" }),
          );
          setSearch("");
          setMode("browse");
        }}
      >
        <Smile />
      </Button>
      {browsing && (
        <EmojiBrowser
          box={box}
          options={options}
          empty={empty}
          search={search}
          setSearch={setSearch}
          close={stopBrowsing}
          onPick={(option) => {
            onPick(option.text);
            remember(option.name);
            stopBrowsing();
          }}
        />
      )}
      <LexicalTypeaheadMenuPlugin
        anchorClassName={suggestionAnchorClass}
        options={options}
        triggerFn={trigger}
        onQueryChange={setQuery}
        commandPriority={COMMAND_PRIORITY_NORMAL}
        onOpen={startTyping}
        onClose={stopTyping}
        onSelectOption={(option, typed, close) => {
          if (!typed) return;
          const node = $createTextNode(`${option.text} `);
          typed.replace(node);
          node.select();
          remember(option.name);
          close();
        }}
        menuRenderFn={renderMenu}
      />
    </>
  );
}

type Menu = Pick<
  Parameters<MenuRenderFn<EmojiOption>>[1],
  "options" | "selectedIndex" | "selectOptionAndCleanUp" | "setHighlightedIndex"
>;

function EmojiBrowser({
  box,
  options,
  empty,
  search,
  setSearch,
  close,
  onPick,
}: {
  box: HTMLElement | null;
  options: EmojiOption[];
  empty: string;
  search: string;
  setSearch: (text: string) => void;
  close: () => void;
  onPick: (option: EmojiOption) => void;
}) {
  const [editor] = useLexicalComposerContext();
  const listId = useId();
  const [index, highlight] = useState(0);
  const selectedIndex = options[index] ? index : 0;
  return (
    <EmojiSuggestions
      box={box}
      empty={empty}
      listId={listId}
      menu={{
        options,
        selectedIndex,
        setHighlightedIndex: highlight,
        selectOptionAndCleanUp: onPick,
      }}
    >
      <Input
        autoFocus
        role="combobox"
        aria-label="Search emoji"
        aria-expanded="true"
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={options.length ? `${listId}-${selectedIndex}` : undefined}
        placeholder="Search emoji…"
        value={search}
        className="rounded-none border-0 border-b shadow-none focus-visible:ring-0 dark:bg-transparent"
        onBlur={close}
        onChange={(event) => {
          setSearch(event.currentTarget.value);
          highlight(0);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Escape") {
            event.stopPropagation();
            close();
            editor.focus();
          } else if (event.key === "Enter") {
            event.preventDefault();
            const option = options[selectedIndex];
            if (option) onPick(option);
          } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            highlight(
              Math.max(
                0,
                Math.min(options.length - 1, selectedIndex + (event.key === "ArrowDown" ? 1 : -1)),
              ),
            );
          }
        }}
      />
    </EmojiSuggestions>
  );
}

function EmojiSuggestions({
  box,
  listId,
  children,
  empty,
  menu: { options, selectedIndex, selectOptionAndCleanUp, setHighlightedIndex },
}: {
  box: HTMLElement | null;
  menu: Menu;
  listId?: string;
  children?: React.ReactNode;
  empty: string;
}) {
  const matches = options.filter((option) => !option.favorite);
  const favorites = options.slice(matches.length);
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(2rem,1fr))]";

  useEffect(() => {
    if (selectedIndex === null) return;
    options[selectedIndex]?.ref?.current?.scrollIntoView({ block: "nearest" });
  }, [options, selectedIndex]);

  const cell = (option: EmojiOption, index: number) => (
    <div
      key={option.key}
      id={`${listId ?? "typeahead-item"}-${index}`}
      ref={(el) => option.setRefElement(el)}
      role="option"
      aria-label={option.name}
      aria-selected={selectedIndex === index}
      title={`:${option.name}:`}
      className={cn(
        "flex h-8 cursor-pointer items-center justify-center rounded-md text-base [&_img]:size-5",
        selectedIndex === index && "bg-accent text-accent-foreground",
      )}
      onMouseDown={(event) => event.preventDefault()}
      onMouseEnter={() => setHighlightedIndex(index)}
      onClick={() => selectOptionAndCleanUp(option)}
    >
      {option.emoji ?? <PickerImage name={option.name} src={option.src} />}
    </div>
  );

  return (
    <ComposerSuggestions anchor={box}>
      {children}
      <div id={listId} role="listbox" aria-label="Emoji">
        {matches.length ? (
          <div role="group" aria-label="Emoji results" className={cn(grid, "p-1.5")}>
            {matches.map(cell)}
          </div>
        ) : (
          <p className="text-muted-foreground p-3 text-sm">{empty}</p>
        )}
        {favorites.length > 0 && (
          <div role="group" aria-label="Favorites" className="border-t p-1.5">
            <div className="text-muted-foreground px-2 py-1 text-xs">Favorites</div>
            <div className={grid}>
              {favorites.map((option, index) => cell(option, matches.length + index))}
            </div>
          </div>
        )}
      </div>
    </ComposerSuggestions>
  );
}
