import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { LexicalNodeMenuPlugin } from "@lexical/react/LexicalNodeMenuPlugin";
import {
  LexicalTypeaheadMenuPlugin,
  MenuOption,
  PUNCTUATION,
  type MenuRenderFn,
  useBasicTypeaheadTriggerMatch,
} from "@lexical/react/LexicalTypeaheadMenuPlugin";
import {
  $createTextNode,
  $getRoot,
  BLUR_COMMAND,
  COMMAND_PRIORITY_NORMAL,
  KEY_ESCAPE_COMMAND,
} from "lexical";
import { Smile } from "lucide-react";
import { search } from "node-emoji";
import { useCallback, useEffect, useMemo, useState } from "react";

import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";

import { ComposerSuggestions } from "./ComposerSuggestions";

const catalog = search("");
const byName = new Map(catalog.map((entry) => [entry.name, entry]));
const favoriteCount = 8;
const punctuation = PUNCTUATION.replace("\\-", "").replace("_", "");

/** Emoji whose name contains the query, with prefix matches first. */
export function findEmoji(query: string) {
  const typed = query.toLowerCase().replace(/^:|:$/g, "");
  if (!typed) return catalog;
  const later = (name: string) => Number(!name.startsWith(typed));
  return catalog
    .filter(({ name }) => name.includes(typed))
    .toSorted((a, b) => later(a.name) - later(b.name));
}

class EmojiOption extends MenuOption {
  constructor(
    readonly name: string,
    readonly emoji: string,
    readonly favorite = false,
  ) {
    super(favorite ? `favorite:${name}` : name);
  }
}

function readUsage(key: string): Record<string, number> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
    if (saved && typeof saved === "object") {
      return Object.fromEntries(
        Object.entries(saved).filter(
          ([name, count]) => byName.has(name) && Number.isSafeInteger(count) && count > 0,
        ),
      );
    }
  } catch {
    // The picker can still keep favorites for this composer when storage is unavailable.
  }
  return {};
}

function emojiOptions(query: string, usage: Record<string, number>) {
  const results = findEmoji(query);
  if (!results.length) return [];
  const favorites = Object.keys(usage)
    .toSorted((a, b) => usage[b]! - usage[a]!)
    .slice(0, favoriteCount);
  const matches = results
    .filter(({ name }) => query || !favorites.includes(name))
    .map(({ name, emoji }) => new EmojiOption(name, emoji));
  return [
    ...matches,
    ...favorites.map((name) => new EmojiOption(name, byName.get(name)!.emoji, true)),
  ];
}

type PickerProps = {
  box: HTMLElement | null;
  disabled: boolean;
  onPick: (emoji: string) => void;
};

export function ComposerEmoji(props: PickerProps) {
  const usageKey = AppActor.useSelector(
    ({ context: { settings, me } }) =>
      `horse.emoji-usage:${JSON.stringify([settings.server, me?.username])}`,
  );
  return <EmojiPicker key={usageKey} usageKey={usageKey} {...props} />;
}

function EmojiPicker({ box, disabled, onPick, usageKey }: PickerProps & { usageKey: string }) {
  const [editor] = useLexicalComposerContext();
  const [usage, setUsage] = useState(() => readUsage(usageKey));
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
  const options = useMemo(
    () => (open ? emojiOptions(browsing ? "" : (query ?? ""), usage) : []),
    [open, browsing, query, usage],
  );

  useEffect(() => {
    if (!browsing) return;
    const stop = editor.registerUpdateListener(({ dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size || dirtyLeaves.size) stopBrowsing();
    });
    const blur = editor.registerCommand(
      BLUR_COMMAND,
      () => {
        stopBrowsing();
        return false;
      },
      COMMAND_PRIORITY_NORMAL,
    );
    return () => {
      stop();
      blur();
    };
  }, [browsing, editor, stopBrowsing]);

  const remember = ({ name }: EmojiOption) => {
    const next = { ...usage, [name]: (usage[name] ?? 0) + 1 };
    setUsage(next);
    try {
      localStorage.setItem(usageKey, JSON.stringify(next));
    } catch {
      // Keep the in-memory count if the webview cannot write to storage.
    }
  };
  const renderMenu: MenuRenderFn<EmojiOption> = (_, menu) => (
    <EmojiSuggestions box={box} menu={menu} />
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
          if (mode === "type") return;
          setMode("browse");
          const root = editor.getRootElement();
          if (root && root.ownerDocument.activeElement !== root) editor.focus();
        }}
      >
        <Smile />
      </Button>
      {browsing && (
        <LexicalNodeMenuPlugin
          nodeKey={editor.getEditorState().read(() => $getRoot().getKey())}
          options={options}
          commandPriority={COMMAND_PRIORITY_NORMAL}
          onClose={stopBrowsing}
          onSelectOption={(option, _, close) => {
            onPick(option.emoji);
            remember(option);
            close();
          }}
          menuRenderFn={renderMenu}
        />
      )}
      <LexicalTypeaheadMenuPlugin
        options={options}
        triggerFn={trigger}
        onQueryChange={setQuery}
        commandPriority={COMMAND_PRIORITY_NORMAL}
        onOpen={startTyping}
        onClose={stopTyping}
        onSelectOption={(option, typed, close) => {
          if (!typed) return;
          const node = $createTextNode(`${option.emoji} `);
          typed.replace(node);
          node.select();
          remember(option);
          close();
        }}
        menuRenderFn={renderMenu}
      />
    </>
  );
}

function EmojiSuggestions({
  box,
  menu: { options, selectedIndex, selectOptionAndCleanUp, setHighlightedIndex },
}: {
  box: HTMLElement | null;
  menu: Parameters<MenuRenderFn<EmojiOption>>[1];
}) {
  const matches = options.filter((option) => !option.favorite);
  const favorites = options.slice(matches.length);
  const grid = "grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))]";

  useEffect(() => {
    if (selectedIndex === null) return;
    options[selectedIndex]?.ref?.current?.scrollIntoView({ block: "nearest" });
  }, [options, selectedIndex]);

  const cell = (option: EmojiOption, index: number) => (
    <div
      key={option.key}
      id={`typeahead-item-${index}`}
      ref={(el) => option.setRefElement(el)}
      role="option"
      aria-label={option.name}
      aria-selected={selectedIndex === index}
      title={`:${option.name}:`}
      className={cn(
        "flex h-11 cursor-pointer items-center justify-center rounded-lg text-xl",
        selectedIndex === index && "bg-accent text-accent-foreground",
      )}
      onMouseDown={(event) => event.preventDefault()}
      onMouseEnter={() => setHighlightedIndex(index)}
      onClick={() => selectOptionAndCleanUp(option)}
    >
      {option.emoji}
    </div>
  );

  return (
    <ComposerSuggestions anchor={box}>
      <div role="listbox" aria-label="Emoji">
        {matches.length ? (
          <div
            role="group"
            aria-label="Emoji results"
            className={cn(grid, "max-h-44 overflow-y-auto overscroll-contain p-1.5")}
          >
            {matches.map(cell)}
          </div>
        ) : (
          <p className="text-muted-foreground p-3 text-sm">No matching emoji</p>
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
