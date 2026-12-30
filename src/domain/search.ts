export type SearchResult = {
  id: string;
  label: string;
} & (
  | { kind: "message"; author: string; avatar?: string; at: number; channel?: string }
  | { kind: "channel"; detail?: string; join?: boolean }
  | { kind: "person"; detail: string; avatar?: string }
);

export type SearchTarget = Pick<SearchResult, "kind" | "id"> & { join?: boolean };
export type SearchPage = { kind: SearchResult["kind"]; page: number };

export type SearchResponse = {
  results: SearchResult[];
  incomplete: boolean;
  more?: SearchPage[];
  limited?: boolean;
};

export const searchFilters = {
  in: "Channel",
  from: "Author",
  before: "Before a date",
  after: "After a date",
  on: "On a date",
} as const;

export type SearchFilter = keyof typeof searchFilters;

export const searchScopes = {
  ":user": "People only",
  ":channel": "Joined and public channels",
} as const;

type SearchScope = keyof typeof searchScopes;
const searchScope = (token: string) => {
  const lower = token.toLowerCase();
  return Object.hasOwn(searchScopes, lower) ? (lower as SearchScope) : undefined;
};

export type SearchValueQuery = { kind: "channel" | "person"; term: string; byId?: boolean };
export type SearchSuggestion = { value: string; label: string; detail?: string };

export function searchValueKind(filter: SearchFilter): SearchValueQuery["kind"] | undefined {
  if (filter === "in") return "channel";
  if (filter === "from") return "person";
}

const filters = [...Object.keys(searchFilters), "channel"].join("|");
const tokens = new RegExp(
  String.raw`-?"[^"]*(?:"|$)|-?(${filters}):\s*(?:"[^"]*(?:"|$)|[^\s"]*)|\S+`,
  "gi",
);

/** Recognizes Mattermost's message filters for routing and previews. The server parses the query. */
export function searchQuery(query: string) {
  const terms: string[] = [];
  const directory: string[] = [];
  let scope: SearchScope | undefined;
  let messagesOnly = false;
  let channelFilter = false;
  for (const [token, modifier] of query.matchAll(tokens)) {
    const nextScope = searchScope(token);
    if (nextScope) {
      scope = nextScope;
      continue;
    }
    if (modifier) {
      messagesOnly = true;
      if (/^(in|channel)$/i.test(modifier)) channelFilter = true;
    } else if (token && !token.startsWith("-")) {
      directory.push(token.replace(/^"|"$/g, ""));
      const term = token.replace(/^"|"$|\*$/g, "");
      if (term) terms.push(term);
    }
  }
  return { terms, messagesOnly, channelFilter, scope, directoryTerm: directory.join(" ") };
}

/** Mattermost's cross-team search identifies a channel unambiguously by ID. */
export function withSearchChannelIds(query: string, resolve: (name: string) => string[]) {
  return query.replace(tokens, (token: string, modifier: string | undefined) => {
    if (!modifier || !/^(in|channel)$/i.test(modifier)) return token;
    const name = token
      .slice(token.indexOf(":") + 1)
      .trim()
      .replace(/^"|"$/g, "")
      .replace(/^~/, "");
    const ids = resolve(name);
    const prefix = token.startsWith("-") ? "-in:" : "in:";
    return ids.length ? ids.map((id) => `${prefix}${id}`).join(" ") : token;
  });
}

type SearchCompletion = { start: number; end: number; term: string } & (
  | { kind: "keyword"; prefix: string }
  | { kind: "value"; filter: SearchFilter; complete: boolean }
);

function isCompleteValue(filter: SearchFilter, value: string, term: string) {
  if (value.startsWith('"') && !value.endsWith('"')) return false;
  if (searchValueKind(filter)) return term.replace(/^[@~]/, "") !== "";
  return /^\d{4}-\d{1,2}-\d{1,2}$/.test(term);
}

/** The filter token under the caret, with the range a suggestion replaces. */
export function searchCompletion(query: string, caret: number): SearchCompletion | undefined {
  for (const match of query.matchAll(tokens)) {
    const [token, modifier] = match;
    const start = match.index;
    const end = start + token.length;
    if (caret <= start || caret > end) continue;

    if (modifier) {
      const valueStart = start + token.indexOf(":") + 1;
      if (caret < valueStart) return;
      const value = query.slice(valueStart, caret).trimStart();
      const term = value.replace(/^"|"$/g, "").trim();
      const keyword = modifier.toLowerCase();
      const filter = keyword === "channel" ? "in" : (keyword as SearchFilter);
      return {
        kind: "value",
        filter,
        term,
        complete: isCompleteValue(filter, value, term),
        start: valueStart,
        end,
      };
    }

    const typed = query.slice(start, caret);
    const prefix = /^(-?):([a-z]*)$/i.exec(typed);
    if (prefix && /^-?:[a-z]*$/i.test(token) && !searchScope(typed)) {
      return { kind: "keyword", term: prefix[2]!.toLowerCase(), prefix: prefix[1]!, start, end };
    }
  }
}
