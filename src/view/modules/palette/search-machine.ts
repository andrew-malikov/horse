import { assign, enqueueActions, fromPromise, setup, type SnapshotFrom } from "xstate";

import {
  searchCompletion,
  searchFilters,
  searchQuery,
  searchScopes,
  type SearchResponse,
  type SearchPage,
  type SearchSuggestion,
  type SearchValueQuery,
} from "@domain/search";
import type { Backend } from "@view/backend";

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

type Query = { term: string; delay: number };
type SearchServices = Pick<Backend, "search" | "searchValues">;

function readInput(input: string, caret: number, query: Query) {
  const { scope, directoryTerm, terms } = searchQuery(query.term);
  const completion = searchCompletion(input, caret);
  const editingFilter =
    completion?.kind === "keyword" || (completion?.kind === "value" && !completion.complete);
  const valueFilter = completion?.kind === "value" ? completion.filter : undefined;
  const valueKind =
    valueFilter === "in" ? "channel" : valueFilter === "from" ? "person" : undefined;
  const valueRequest: SearchValueQuery | undefined =
    valueKind && completion?.kind === "value"
      ? { kind: valueKind, term: completion.term }
      : undefined;
  const mode = !query.term
    ? "empty"
    : editingFilter
      ? "filter"
      : scope && !directoryTerm.replace(/^[@~]/, "").trim()
        ? "directory"
        : "search";
  return { input, query, scope, terms, completion, valueRequest, mode };
}

function sameValueRequest(a?: SearchValueQuery, b?: SearchValueQuery) {
  return a?.kind === b?.kind && a?.term === b?.term;
}

type Context = ReturnType<typeof readInput> & {
  services: SearchServices;
  page?: SearchPage;
  pageError?: boolean;
  settled?: { query: Query; response: SearchResponse | "error" };
  loadedValues?: { request: SearchValueQuery; options: SearchSuggestion[] | null };
};

export const searchMachine = setup({
  types: {
    input: {} as SearchServices & { initialQuery: string },
    context: {} as Context,
    events: {} as
      | { type: "edit"; input: string; caret: number; delay?: number }
      | { type: "moveCaret"; caret: number }
      | { type: "more"; page: SearchPage }
      | { type: "searchChanged" }
      | { type: "valueRequestChanged" },
  },
  actors: {
    search: fromPromise(
      async ({
        input,
      }: {
        input: { search: Backend["search"]; term: string; page?: SearchPage };
      }) => input.search(input.term, input.page),
    ),
    searchValues: fromPromise(
      async ({
        input,
      }: {
        input: { searchValues: Backend["searchValues"]; request: SearchValueQuery };
      }) => input.searchValues(input.request),
    ),
  },
  delays: {
    searchDelay: ({ context }) => context.query.delay,
    valueDelay: ({ context }) => (context.valueRequest?.term ? 250 : 0),
  },
  actions: {
    updateInput: enqueueActions(({ context, event, enqueue }) => {
      if (event.type !== "edit" && event.type !== "moveCaret") return;
      const input = event.type === "edit" ? event.input : context.input;
      const term = input.trim();
      const query =
        event.type === "edit" && term !== context.query.term
          ? { term, delay: event.delay ?? 550 }
          : context.query;
      const next = readInput(input, event.caret, query);
      enqueue.assign(next);

      if (query !== context.query || (next.mode === "search") !== (context.mode === "search"))
        enqueue.raise({ type: "searchChanged" });
      if (!sameValueRequest(next.valueRequest, context.valueRequest))
        enqueue.raise({ type: "valueRequestChanged" });
    }),
  },
}).createMachine({
  type: "parallel",
  context: ({ input: { initialQuery, ...services } }) => ({
    ...readInput(initialQuery, initialQuery.length, { term: initialQuery.trim(), delay: 0 }),
    services,
  }),
  on: {
    edit: { actions: "updateInput" },
    moveCaret: { actions: "updateInput" },
  },
  states: {
    search: {
      initial: "checking",
      on: {
        searchChanged: {
          target: ".checking",
          actions: assign({ page: undefined, pageError: false }),
        },
      },
      states: {
        checking: {
          always: [
            { guard: ({ context }) => context.mode === "search", target: "debouncing" },
            { target: "idle" },
          ],
        },
        idle: {
          on: {
            more: {
              target: "loading",
              actions: assign({ page: ({ event }) => event.page, pageError: false }),
            },
          },
        },
        debouncing: { after: { searchDelay: "loading" } },
        loading: {
          invoke: {
            src: "search",
            input: ({ context }) => ({
              search: context.services.search,
              term: context.query.term,
              page: context.page,
            }),
            onDone: {
              target: "idle",
              actions: assign({
                settled: ({ context, event }) => {
                  const previous = context.settled?.response;
                  const page = context.page;
                  const response = event.output;
                  if (!page || !previous || previous === "error")
                    return { query: context.query, response };
                  const seen = new Set(
                    previous.results.filter((r) => r.kind === page.kind).map((r) => r.id),
                  );
                  const added = response.results.filter((r) => !seen.has(r.id));
                  const repeated = response.results.length > 0 && !added.length;
                  return {
                    query: context.query,
                    response: {
                      results: [...previous.results, ...added],
                      incomplete: previous.incomplete || response.incomplete,
                      limited: previous.limited || response.limited || repeated,
                      more: [
                        ...(previous.more ?? []).filter((p) => p.kind !== page.kind),
                        ...(repeated ? [] : (response.more ?? [])),
                      ],
                    },
                  };
                },
                page: undefined,
              }),
            },
            onError: {
              target: "idle",
              actions: assign({
                settled: ({ context }) =>
                  context.page ? context.settled : { query: context.query, response: "error" },
                pageError: ({ context }) => !!context.page,
                page: undefined,
              }),
            },
          },
        },
      },
    },
    values: {
      initial: "checking",
      on: { valueRequestChanged: ".checking" },
      states: {
        checking: {
          always: [
            { guard: ({ context }) => !!context.valueRequest, target: "debouncing" },
            { target: "idle" },
          ],
        },
        idle: {},
        debouncing: { after: { valueDelay: "loading" } },
        loading: {
          invoke: {
            src: "searchValues",
            input: ({ context }) => ({
              searchValues: context.services.searchValues,
              request: context.valueRequest!,
            }),
            onDone: {
              target: "idle",
              actions: assign({
                loadedValues: ({ context, event }) => ({
                  request: context.valueRequest!,
                  options: event.output,
                }),
              }),
            },
            onError: {
              target: "idle",
              actions: assign({
                loadedValues: ({ context }) => ({ request: context.valueRequest!, options: null }),
              }),
            },
          },
        },
      },
    },
  },
});

export function completeSearchInput(
  { input, completion }: Pick<Context, "input" | "completion">,
  suggestion: SearchSuggestion,
) {
  if (!completion) return;
  const tail = input.slice(completion.end);
  const replacement =
    completion.kind === "keyword" ? completion.prefix + suggestion.value : suggestion.value;
  const completedToken = completion.kind === "value" || suggestion.value.startsWith(":");
  const gap = completedToken && !/^\s/.test(tail) ? " " : "";
  return {
    type: "edit" as const,
    input: input.slice(0, completion.start) + replacement + gap + tail,
    caret: completion.start + replacement.length + (completedToken ? 1 : 0),
    delay: completedToken ? 0 : undefined,
  };
}

function searchSuggestions({ completion, valueRequest, loadedValues }: Context) {
  const values = sameValueRequest(loadedValues?.request, valueRequest)
    ? loadedValues?.options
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
      valueRequest?.kind === "channel"
        ? "Channel suggestions"
        : valueRequest?.kind === "person"
          ? "People suggestions"
          : "Date suggestions";
    suggestions = valueRequest ? (values ?? []) : dateSuggestions(completion.term);
    if (
      completion.complete &&
      suggestions.some(({ value }) => value.toLowerCase() === completion.term.toLowerCase())
    )
      suggestions = [];
  }

  return { suggestions, suggestionHeading, values };
}

export function searchView(snapshot: SnapshotFrom<typeof searchMachine>) {
  const { input, query, scope, terms, completion, valueRequest, mode, settled } = snapshot.context;
  const { suggestions, suggestionHeading, values } = searchSuggestions(snapshot.context);
  const response = mode === "search" && settled?.query === query ? settled.response : undefined;
  const results = response && response !== "error" ? response.results : [];
  const pending =
    !response &&
    (snapshot.matches({ search: "debouncing" }) || snapshot.matches({ search: "loading" }));
  const busy = pending && !suggestions.length;
  let status: string | undefined;
  if (mode === "empty") status = "Type : to see search filters.";
  else if (mode === "filter") {
    if (valueRequest && values === undefined) status = "Loading suggestions…";
    else if (values === null) status = "Suggestions couldn’t be loaded.";
    else if (!suggestions.length) {
      if (completion?.kind === "keyword") status = "No matching filters.";
      else status = valueRequest ? "Enter a filter value." : "Enter a date as YYYY-MM-DD.";
    }
  } else if (mode === "directory")
    status = scope === ":user" ? "Type a name or username." : "Type a channel name.";
  else if (busy) status = "Searching…";
  else if (response === "error") status = "Mattermost search failed.";
  else if (snapshot.context.pageError) status = "Couldn’t load more. Select Show more to retry.";
  else if (snapshot.context.page) status = "Loading more…";
  else if (response?.incomplete) status = "Some search results couldn’t be loaded.";
  else if (response?.limited) status = "Server result limit reached. Refine your search.";
  else if (!pending && !response?.more?.length && results.length === 0 && !suggestions.length)
    status = "No results.";

  return {
    more: response && response !== "error" ? response.more : undefined,
    input,
    terms,
    results,
    suggestions,
    suggestionHeading,
    status,
    busy,
  };
}
