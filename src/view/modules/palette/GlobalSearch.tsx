import { useMachine } from "@xstate/react";
import { useCommandState } from "cmdk";
import { Hash } from "lucide-react";
import { useLayoutEffect, useRef } from "react";

import type { SearchResult, SearchSuggestion, SearchTarget } from "@domain/search";
import type { Backend } from "@view/backend";
import { CommandGroup, CommandInput, CommandItem, CommandList } from "@view/components/ui/command";
import { Avatar } from "@view/modules/messages/Avatar";
import { formatTime } from "@view/modules/messages/format";
import { copyItem, showContextMenu } from "@view/components/ui/context-menu";
import { usePostLink } from "../messages/MessageActions";
import { MarkdownPreview } from "@view/modules/messages/Markdown";
import { completeSearchInput, searchMachine, searchView } from "./search-machine";

const groups = [
  { kind: "message", heading: "Messages" },
  { kind: "channel", heading: "Channels" },
  { kind: "person", heading: "People" },
] as const;

function ResultPreview({ result, terms }: { result: SearchResult; terms: readonly string[] }) {
  if (result.kind === "message") {
    return (
      <>
        <Avatar name={result.author} src={result.avatar} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground">
            <span className="min-w-0 truncate font-medium text-foreground">{result.author}</span>
            {result.channel && <span className="min-w-0 truncate">{result.channel}</span>}
            <time dateTime={new Date(result.at).toISOString()} className="ml-auto shrink-0">
              {formatTime(result.at)}
            </time>
          </div>
          <div className="mt-1 line-clamp-2 wrap-anywhere">
            <MarkdownPreview text={result.label} searchTerms={terms} />
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      {result.kind === "person" ? (
        <Avatar name={result.label} src={result.avatar} className="size-7" />
      ) : (
        <Hash />
      )}
      <span className="min-w-0 flex-1 truncate">{result.label}</span>
      {result.detail && (
        <span className="max-w-36 shrink-0 truncate text-xs text-muted-foreground">
          {result.detail}
        </span>
      )}
    </>
  );
}

export function GlobalSearch({
  initialQuery,
  search,
  searchValues,
  onSelect,
}: Pick<Backend, "search" | "searchValues"> & {
  initialQuery: string;
  onSelect: (result: SearchTarget) => void;
}) {
  const [snapshot, send] = useMachine(searchMachine, {
    input: { initialQuery, search, searchValues },
  });
  const { more, input, terms, results, suggestions, suggestionHeading, status, busy } =
    searchView(snapshot);
  const postLink = usePostLink();
  function open(result: SearchResult) {
    onSelect({ kind: result.kind, id: result.id, join: result.kind === "channel" && result.join });
  }

  function menu(result: SearchResult) {
    const run = () => open(result);
    switch (result.kind) {
      case "message": {
        const link = postLink(result.id);
        return [
          { label: "Open message", run },
          link ? copyItem("Copy message link", link) : undefined,
          result.label ? copyItem("Copy raw Markdown", result.label) : undefined,
        ];
      }
      case "channel":
        return [
          { label: result.join ? "Join & open" : "Open channel", run },
          copyItem("Copy channel name", result.label),
        ];
      case "person":
        return [{ label: "Open direct message", run }, copyItem("Copy username", result.detail)];
    }
  }

  const field = useRef<HTMLInputElement>(null);
  const restoreCaret = useRef<number>(undefined);
  const selected = useCommandState((state) => state.value);

  useLayoutEffect(() => {
    if (restoreCaret.current === undefined) return;
    field.current?.focus();
    field.current?.setSelectionRange(restoreCaret.current, restoreCaret.current);
    restoreCaret.current = undefined;
  });

  const apply = (suggestion: SearchSuggestion) => {
    const edit = completeSearchInput(snapshot.context, suggestion);
    if (!edit) return;
    restoreCaret.current = edit.caret;
    send(edit);
  };

  return (
    <>
      <CommandInput
        ref={field}
        aria-label="Search Mattermost"
        placeholder="Search messages, channels, and people…"
        className="pr-8"
        value={input}
        onValueChange={(value) =>
          send({ type: "edit", input: value, caret: field.current?.selectionStart ?? value.length })
        }
        onSelect={(event) =>
          send({ type: "moveCaret", caret: event.currentTarget.selectionStart ?? input.length })
        }
        onKeyDown={(event) => {
          if (
            event.key !== "Tab" ||
            event.shiftKey ||
            event.altKey ||
            event.ctrlKey ||
            event.metaKey ||
            event.nativeEvent.isComposing
          )
            return;
          const suggestion =
            suggestions.find(({ value }) => selected === `filter:${value}`) ?? suggestions[0];
          if (!suggestion) return;
          event.preventDefault();
          apply(suggestion);
        }}
        autoFocus
      />
      {status && (
        <p role="status" className="px-3 py-4 text-center text-sm text-muted-foreground">
          {status}
        </p>
      )}
      <CommandList className="max-h-[min(36rem,calc(100dvh-8rem))]" aria-busy={busy}>
        {suggestions.length > 0 && (
          <CommandGroup heading={suggestionHeading}>
            {suggestions.map((suggestion) => (
              <CommandItem
                key={suggestion.value}
                value={`filter:${suggestion.value}`}
                onSelect={() => apply(suggestion)}
              >
                <span className="min-w-0 flex-1 truncate">{suggestion.label}</span>
                {suggestion.detail && (
                  <span className="truncate text-xs text-muted-foreground">
                    {suggestion.detail}
                  </span>
                )}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {groups.map(({ kind, heading }) => {
          const matches = results.filter((result) => result.kind === kind);
          const page = more?.find((p) => p.kind === kind);
          if (!matches.length && !page) return null;
          return (
            <CommandGroup key={kind} heading={heading}>
              {matches.map((result) => (
                <CommandItem
                  key={result.id}
                  value={`${kind}:${result.id}`}
                  className={kind === "message" ? "items-start" : undefined}
                  onSelect={() => open(result)}
                  onMouseDown={(event) => {
                    if (event.button === 2) event.preventDefault();
                  }}
                  onContextMenu={(event) => showContextMenu(event, menu(result))}
                >
                  <ResultPreview result={result} terms={terms} />
                  {result.kind === "channel" && (
                    <span className="text-xs">{result.join ? "Join & open" : "Joined"}</span>
                  )}
                </CommandItem>
              ))}
              {page && (
                <CommandItem
                  disabled={!!snapshot.context.page}
                  value={"more:" + kind}
                  onSelect={() => send({ type: "more", page })}
                >
                  Show more {heading.toLowerCase()}
                </CommandItem>
              )}
            </CommandGroup>
          );
        })}
      </CommandList>
    </>
  );
}
