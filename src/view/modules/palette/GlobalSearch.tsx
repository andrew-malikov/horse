import { useCommandState } from "cmdk";
import { Hash } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  searchCompletion,
  searchFilters,
  searchQuery,
  searchScopes,
  type SearchResponse,
  type SearchResult,
  type SearchSuggestion,
  type SearchTarget,
  type SearchValueQuery,
} from "@domain/search";
import type { Backend } from "@view/backend";
import { CommandGroup, CommandInput, CommandItem, CommandList } from "@view/components/ui/command";
import { Avatar } from "@view/modules/threads/Avatar";
import { formatTime } from "@view/modules/threads/format";
import { MarkdownPreview } from "@view/modules/threads/Markdown";

const groups = [
  { kind: "message", heading: "Messages" },
  { kind: "channel", heading: "Channels" },
  { kind: "person", heading: "People" },
] as const;

const keywordSuggestions = [
  ...Object.entries(searchFilters).map(([filter, detail]) => ({ value: `${filter}:`, detail })),
  ...Object.entries(searchScopes).map(([value, detail]) => ({ value, detail })),
].map(({ value, detail }) => ({ value, detail, label: value }));

function dateSuggestions(term: string): SearchSuggestion[] {
  const now = new Date();
  return (["Today", "Yesterday", "A week ago"] as const)
    .map((label, index) => {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - [0, 1, 7][index]!);
      const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
      const value = local.toISOString().slice(0, 10);
      return { value, label, detail: value };
    })
    .filter(
      ({ label, value }) =>
        value.startsWith(term) || label.toLowerCase().startsWith(term.toLowerCase()),
    );
}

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
  const [input, setInput] = useState(initialQuery);
  const [caret, setCaret] = useState(initialQuery.length);
  const [query, setQuery] = useState({ term: initialQuery.trim(), delay: 0 });
  const [settled, setSettled] = useState<{
    query: typeof query;
    response: SearchResponse | "error";
  }>();
  const [loadedValues, setLoadedValues] = useState<{
    request: SearchValueQuery;
    options: SearchSuggestion[] | null;
  }>();
  const field = useRef<HTMLInputElement>(null);
  const restoreCaret = useRef<number>(undefined);
  const selected = useCommandState((state) => state.value);
  const { scope, directoryTerm, terms } = searchQuery(query.term);
  const completion = searchCompletion(input, caret);
  const editingFilter =
    completion?.kind === "keyword" || (completion?.kind === "value" && !completion.complete);
  const valueFilter = completion?.kind === "value" ? completion.filter : undefined;
  const valueKind =
    valueFilter === "in" ? "channel" : valueFilter === "from" ? "person" : undefined;
  const valueTerm = completion?.kind === "value" ? completion.term : "";
  const needsDirectoryTerm = scope && !directoryTerm.replace(/^[@~]/, "").trim();
  const ready = query.term !== "" && !editingFilter && !needsDirectoryTerm;

  useLayoutEffect(() => {
    if (restoreCaret.current === undefined) return;
    field.current?.focus();
    field.current?.setSelectionRange(restoreCaret.current, restoreCaret.current);
    restoreCaret.current = undefined;
  });

  useEffect(() => {
    if (!valueKind) return;
    const request: SearchValueQuery = { kind: valueKind, term: valueTerm };
    let active = true;
    const timer = setTimeout(
      async () => {
        const options = await searchValues(request).catch(() => null);
        if (active) setLoadedValues({ request, options });
      },
      request.term ? 250 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [valueKind, valueTerm, searchValues]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const response = await search(query.term);
        if (active) setSettled({ query, response });
      } catch {
        if (active) setSettled({ query, response: "error" });
      }
    }, query.delay);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, search, ready]);

  const setText = (value: string, position: number, delay = 550) => {
    setInput(value);
    setCaret(position);
    const term = value.trim();
    if (term !== query.term) setQuery({ term, delay });
  };
  const apply = (suggestion: SearchSuggestion) => {
    if (!completion) return;
    const tail = input.slice(completion.end);
    const replacement =
      completion.kind === "keyword" ? completion.prefix + suggestion.value : suggestion.value;
    const completedToken = completion.kind === "value" || suggestion.value.startsWith(":");
    const gap = completedToken && !/^\s/.test(tail) ? " " : "";
    const value = input.slice(0, completion.start) + replacement + gap + tail;
    const position = completion.start + replacement.length + (completedToken ? 1 : 0);
    restoreCaret.current = position;
    setText(value, position, completedToken ? 0 : 550);
  };

  const values =
    loadedValues &&
    loadedValues.request.kind === valueKind &&
    loadedValues.request.term === valueTerm
      ? loadedValues.options
      : undefined;
  let suggestions: SearchSuggestion[] = [];
  let suggestionHeading: string | undefined;
  if (completion?.kind === "keyword") {
    suggestionHeading = "Search filters";
    suggestions = keywordSuggestions.filter(
      ({ value }) =>
        (!completion.prefix || !value.startsWith(":")) &&
        value.replace(/^:/, "").startsWith(completion.term),
    );
  } else if (completion?.kind === "value") {
    suggestionHeading =
      valueKind === "channel"
        ? "Channel suggestions"
        : valueKind === "person"
          ? "People suggestions"
          : "Date suggestions";
    suggestions = valueKind ? (values ?? []) : dateSuggestions(valueTerm);
    if (
      completion.complete &&
      suggestions.some(({ value }) => value.toLowerCase() === valueTerm.toLowerCase())
    )
      suggestions = [];
  }

  const response = !editingFilter && settled?.query === query ? settled.response : undefined;
  const results = response && response !== "error" ? response.results : [];
  const pending = ready && !response;
  let status: string | undefined;
  if (!query.term) status = "Type : to see search filters.";
  else if (editingFilter) {
    if (valueKind && values === undefined) status = "Loading suggestions…";
    else if (values === null) status = "Suggestions couldn’t be loaded.";
    else if (!suggestions.length) {
      if (!valueFilter) status = "No matching filters.";
      else status = valueKind ? "Enter a filter value." : "Enter a date as YYYY-MM-DD.";
    }
  } else if (needsDirectoryTerm)
    status = scope === ":user" ? "Type a name or username." : "Type a channel name.";
  else if (pending && !suggestions.length) status = "Searching…";
  else if (response === "error") status = "Mattermost search failed.";
  else if (response?.incomplete) status = "Some search results couldn’t be loaded.";
  else if (!pending && results.length === 0 && !suggestions.length) status = "No results.";

  return (
    <>
      <CommandInput
        ref={field}
        aria-label="Search Mattermost"
        placeholder="Search messages, channels, and people…"
        className="pr-8"
        value={input}
        onValueChange={(value) => setText(value, field.current?.selectionStart ?? value.length)}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart ?? input.length)}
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
      <CommandList
        className="max-h-[min(36rem,calc(100dvh-8rem))]"
        aria-busy={pending && !suggestions.length}
      >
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
          if (!matches.length) return null;
          return (
            <CommandGroup key={kind} heading={heading}>
              {matches.map((result) => (
                <CommandItem
                  key={result.id}
                  value={`${kind}:${result.id}`}
                  className={kind === "message" ? "items-start" : undefined}
                  onSelect={() => onSelect({ kind, id: result.id })}
                >
                  <ResultPreview result={result} terms={terms} />
                </CommandItem>
              ))}
            </CommandGroup>
          );
        })}
      </CommandList>
    </>
  );
}
