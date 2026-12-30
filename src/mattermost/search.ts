import type { Client4 } from "@mattermost/client";
import type { Channel, ServerChannel } from "@mattermost/types/channels";
import type { Post } from "@mattermost/types/posts";
import type { UserProfile } from "@mattermost/types/users";
import {
  searchQuery,
  withSearchChannelIds,
  type SearchResponse,
  type SearchPage,
  type SearchResult,
  type SearchSuggestion,
  type SearchValueQuery,
} from "@domain/search";
import type { MentionUser } from "@domain/thread";
import { postText } from "./attachments";
import { log } from "../log";

const messageLimit = 12;
const groupLimit = 8;

type SearchSources = {
  joinedChannels: () => Promise<ServerChannel[]>;
  person: (user: UserProfile) => Promise<MentionUser>;
  teamNames: ReadonlyMap<string, string>;
};

const matchingChannels = (channels: readonly ServerChannel[], term: string) => {
  const needle = term.replace(/^~/, "").trim().toLowerCase();
  return channels.filter(
    ({ type, delete_at, name, display_name }) =>
      !delete_at &&
      type !== "D" &&
      (name.toLowerCase().includes(needle) || display_name.toLowerCase().includes(needle)),
  );
};

export async function suggestSearchValues(
  client: Client4,
  { kind, term, byId }: SearchValueQuery,
  { joinedChannels, teamNames }: Pick<SearchSources, "joinedChannels" | "teamNames">,
): Promise<SearchSuggestion[]> {
  if (kind === "person") {
    const name = term.replace(/^@/, "").trim();
    const users = name
      ? await client.searchUsers(name, { limit: groupLimit })
      : await client.getProfiles(0, groupLimit, { active: true });
    return users.slice(0, groupLimit).map(({ id, first_name, last_name, username }) => ({
      value: byId ? id : username,
      label: [first_name, last_name].filter(Boolean).join(" ") || username,
      detail: `@${username}`,
    }));
  }

  const joined = await joinedChannels();
  return matchingChannels(joined, term)
    .slice(0, groupLimit)
    .map((channel) => ({
      value:
        !byId &&
        channel.type !== "G" &&
        !joined.some(
          (other) => !other.delete_at && other.id !== channel.id && other.name === channel.name,
        )
          ? channel.name
          : channel.id,
      label: channel.display_name || channel.name,
      detail:
        teamNames.get(channel.team_id) || (channel.type === "G" ? "Group message" : channel.name),
    }));
}

function searchTerms(query: string, next?: SearchPage) {
  const term = query.trim();
  const { messagesOnly, channelFilter, scope, directoryTerm } = searchQuery(term);
  const input = scope ? directoryTerm.replace(/^[@~]/, "").trim() : term;
  if (!input) return;
  const scoped = scope && (scope === ":user" ? "person" : "channel");
  const only = next?.kind ?? scoped ?? (messagesOnly ? "message" : undefined);
  return {
    term,
    channelFilter,
    only,
    personTerm: !only || only === "person" ? input.replace(/^@/, "").trim() : "",
    channelTerm: !only || only === "channel" ? input.replace(/^~/, "").trim() : "",
  };
}

function resolveChannels(term: string, active: ServerChannel[]) {
  return withSearchChannelIds(term, (name) => {
    if (!name) return [];
    if (active.some(({ id }) => id === name)) return [name];
    const needle = name.toLowerCase();
    const matches = active.filter((channel) => channel.name.toLowerCase() === needle);
    return (
      matches.length
        ? matches
        : active.filter((channel) => channel.display_name.toLowerCase() === needle)
    ).map(({ id }) => id);
  });
}

async function fetchSearchResults(
  client: Client4,
  query: string,
  { joinedChannels, teamNames }: SearchSources,
  next?: SearchPage,
) {
  const search = searchTerms(query, next);
  if (!search) return;
  const { only, term, channelFilter, personTerm, channelTerm } = search;
  const page = next?.page ?? 0;
  const channelList =
    only === "person"
      ? Promise.resolve([])
      : joinedChannels().then((joined) => joined.filter((channel) => !channel.delete_at));
  const directory = channelTerm
    ? Promise.allSettled(
        [...teamNames.keys()].map(async (team) => {
          const found = (await client.searchChannels(team, channelTerm)) ?? [];
          return found.filter((c) => c.team_id === team && c.type === "O" && !c.delete_at);
        }),
      )
    : Promise.resolve([]);
  async function searchPosts() {
    const terms = channelFilter
      ? await channelList.then(
          (joined) => resolveChannels(term, joined),
          () => term,
        )
      : term;
    return client.searchPostsWithParams("", {
      terms,
      per_page: messageLimit,
      page,
      // Mattermost expects seconds east of UTC.
      time_zone_offset: -new Date().getTimezoneOffset() * 60,
    });
  }
  // User search accepts a bounded limit but no page or offset. Request one extra to detect more.
  const limit = Math.min(100, (page + 1) * groupLimit + 1);
  const [posts, channels, people] = await Promise.allSettled([
    !only || only === "message" ? searchPosts() : null,
    channelList,
    personTerm ? client.searchUsers(personTerm, { limit }) : [],
  ]);
  const results = { message: posts, channel: channels, person: people };
  const failures = Object.values(results).filter((result) => result.status === "rejected");
  for (const { reason } of failures) log.error("mattermost", "search", { error: reason });
  if (only ? results[only].status === "rejected" : failures.length === 3)
    throw new Error("Mattermost search failed.");

  return {
    list: posts.status === "fulfilled" ? posts.value : null,
    channels: channels.status === "fulfilled" ? channels.value : undefined,
    users: people.status === "fulfilled" ? (people.value ?? []) : [],
    channelTerm,
    directory,
    incomplete: failures.length > 0,
    page,
  };
}

async function searchProfiles(
  client: Client4,
  person: SearchSources["person"],
  people: UserProfile[],
  matches: Post[],
) {
  const profiles = new Map(people.map((user) => [user.id, user]));
  const authorIds = [...new Set(matches.map(({ user_id }) => user_id))].filter(
    (id) => id && !profiles.has(id),
  );
  let incomplete = false;
  if (authorIds.length) {
    const authors = await client.getProfilesByIds(authorIds).catch((error) => {
      incomplete = true;
      log.error("mattermost", "search authors", { error });
      return [];
    });
    for (const user of authors) profiles.set(user.id, user);
  }
  const shown = new Map(
    await Promise.all([...profiles].map(async ([id, user]) => [id, await person(user)] as const)),
  );
  return { shown, incomplete };
}

function mergeChannels(
  joined: ServerChannel[] | undefined,
  term: string,
  directory: PromiseSettledResult<Channel[]>[],
) {
  const byId = new Map(joined?.map((channel) => [channel.id, channel]));
  // Without membership data we cannot safely offer a channel to join.
  if (!joined || !term) return { byId, matches: [] };
  const found = new Map<string, Channel>(matchingChannels(joined, term).map((c) => [c.id, c]));
  for (const result of directory) {
    if (result.status === "rejected") continue;
    for (const channel of result.value) {
      if (!byId.has(channel.id)) found.set(channel.id, channel);
    }
  }
  return { byId, matches: [...found.values()] };
}

export async function searchMattermost(
  client: Client4,
  query: string,
  sources: SearchSources,
  next?: SearchPage,
): Promise<SearchResponse> {
  const response = await fetchSearchResults(client, query, sources, next);
  if (!response) return { results: [], incomplete: false };
  const { person, teamNames } = sources;
  const { list, channels, users, channelTerm, directory, page } = response;
  const more: SearchPage[] = [];
  if (list && list.order.length >= messageLimit) more.push({ kind: "message", page: page + 1 });
  const matches = list
    ? list.order
        .map((id) => list.posts[id])
        .filter((post) => post !== undefined)
        .filter((post) => !post.delete_at && !post.type.startsWith("system_"))
    : [];

  const offset = page * groupLimit;
  function groupPage<T>(kind: "person" | "channel", items: T[]) {
    if (items.length > offset + groupLimit) more.push({ kind, page: page + 1 });
    return items.slice(offset, offset + groupLimit);
  }
  const peopleFound = groupPage("person", users);
  const [profiles, publicLists] = await Promise.all([
    searchProfiles(client, person, peopleFound, matches),
    directory,
  ]);
  const { byId, matches: channelsFound } = mergeChannels(channels, channelTerm, publicLists);
  const results: SearchResult[] = matches.map((post) => {
    const author = profiles.shown.get(post.user_id);
    const channel = byId.get(post.channel_id);
    return {
      kind: "message",
      id: post.id,
      label: postText(post),
      author: author?.name ?? "Unknown author",
      avatar: author?.avatar,
      at: post.create_at,
      channel:
        channel && (channel.type === "D" ? "Direct message" : channel.display_name || channel.name),
    };
  });
  for (const c of groupPage("channel", channelsFound)) {
    results.push({
      kind: "channel",
      id: c.id,
      label: c.display_name || c.name,
      detail: teamNames.get(c.team_id),
      join: !byId.has(c.id),
    });
  }
  for (const { id, username } of peopleFound) {
    const user = profiles.shown.get(id)!;
    results.push({
      kind: "person",
      id,
      label: user.name,
      avatar: user.avatar,
      detail: `@${username}`,
    });
  }
  return {
    results,
    more,
    limited: users.length >= 100,
    incomplete:
      response.incomplete ||
      profiles.incomplete ||
      publicLists.some((r) => r.status === "rejected"),
  };
}
