import type { Client4 } from "@mattermost/client";
import type { Channel, ServerChannel } from "@mattermost/types/channels";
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

async function fetchSearchResults(
  client: Client4,
  query: string,
  { joinedChannels, teamNames }: SearchSources,
  next?: SearchPage,
) {
  const term = query.trim();
  const { messagesOnly, channelFilter, scope, directoryTerm } = searchQuery(term);
  const input = scope ? directoryTerm.replace(/^[@~]/, "").trim() : term;
  if (!input) return;
  const page = next?.page ?? 0;
  const wants = (kind: SearchResult["kind"]) =>
    next
      ? next.kind === kind
      : scope
        ? kind === (scope === ":user" ? "person" : "channel")
        : !messagesOnly || kind === "message";
  const personTerm = input.replace(/^@/, "").trim();
  const channelTerm = wants("channel") ? input.replace(/^~/, "").trim() : "";
  const channelList = wants("channel") || wants("message") ? joinedChannels() : Promise.resolve([]);
  const directory = channelTerm
    ? Promise.allSettled(
        [...teamNames.keys()].map(async (team) => {
          const found = (await client.searchChannels(team, channelTerm)) ?? [];
          return found.filter((c) => c.team_id === team && c.type === "O" && !c.delete_at);
        }),
      )
    : Promise.resolve([]);
  // User search accepts a bounded limit but no page or offset. Request one extra to detect more.
  const limit = Math.min(100, (page + 1) * groupLimit + 1);
  const postTerms =
    wants("message") && channelFilter
      ? channelList.then(
          (joined) =>
            withSearchChannelIds(term, (name) => {
              const needle = name.toLowerCase();
              if (!needle) return [];
              const active = joined.filter((channel) => !channel.delete_at);
              const exact = active.find(({ id }) => id === name);
              if (exact) return [exact.id];
              const matches = active.filter((channel) => channel.name.toLowerCase() === needle);
              return (
                matches.length
                  ? matches
                  : active.filter((channel) => channel.display_name.toLowerCase() === needle)
              ).map(({ id }) => id);
            }),
          () => term,
        )
      : Promise.resolve(term);
  const [posts, channels, people] = await Promise.allSettled([
    wants("message")
      ? postTerms.then((terms) =>
          client.searchPostsWithParams("", {
            terms,
            per_page: messageLimit,
            page,
            // Mattermost expects seconds east of UTC.
            time_zone_offset: -new Date().getTimezoneOffset() * 60,
          }),
        )
      : null,
    channelList,
    wants("person") && personTerm ? client.searchUsers(personTerm, { limit }) : [],
  ]);
  const failures = [posts, channels, people].filter((result) => result.status === "rejected");
  for (const { reason } of failures) log.error("mattermost", "search", { error: reason });
  if (
    (posts.status === "rejected" && (messagesOnly || !!next || failures.length === 3)) ||
    ((next || scope) &&
      ((wants("person") && people.status === "rejected") ||
        (wants("channel") && channels.status === "rejected")))
  ) {
    throw new Error("Mattermost search failed.");
  }

  return {
    posts,
    channels,
    people,
    channelTerm,
    directory,
    incomplete: failures.length > 0,
    page,
  };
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
  const { posts, channels, people, channelTerm, directory, page } = response;
  const more: SearchPage[] = [];
  const activeChannels =
    channels.status === "fulfilled" ? channels.value.filter(({ delete_at }) => !delete_at) : [];
  const byChannel = new Map(activeChannels.map((channel) => [channel.id, channel]));
  const list = posts.status === "fulfilled" ? posts.value : null;
  if (list && list.order.length >= messageLimit) more.push({ kind: "message", page: page + 1 });
  const matches = list
    ? list.order
        .map((id) => list.posts[id])
        .filter((post) => post !== undefined)
        .filter((post) => !post.delete_at && !post.type.startsWith("system_"))
    : [];

  const users = people.status === "fulfilled" ? (people.value ?? []) : [];
  const offset = page * groupLimit;
  if (users.length > offset + groupLimit) more.push({ kind: "person", page: page + 1 });
  const peopleFound = users.slice(offset, offset + groupLimit);
  const profiles = new Map(peopleFound.map((user) => [user.id, user]));
  const authorIds = [...new Set(matches.map(({ user_id }) => user_id))].filter(
    (id) => id && !profiles.has(id),
  );
  let incomplete = response.incomplete;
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

  const results: SearchResult[] = matches.map((post) => {
    const author = shown.get(post.user_id);
    const channel = byChannel.get(post.channel_id);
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
  const publicLists = await directory;
  if (channelTerm) {
    const found = new Map<string, Channel>(
      matchingChannels(activeChannels, channelTerm).map((c) => [c.id, c]),
    );
    if (channels.status === "fulfilled")
      for (const result of publicLists) {
        if (result.status === "fulfilled")
          for (const c of result.value) if (!byChannel.has(c.id)) found.set(c.id, c);
      }
    if (found.size > offset + groupLimit) more.push({ kind: "channel", page: page + 1 });
    for (const c of [...found.values()].slice(offset, offset + groupLimit)) {
      results.push({
        kind: "channel",
        id: c.id,
        label: c.display_name || c.name,
        detail: teamNames.get(c.team_id),
        join: !byChannel.has(c.id),
      });
    }
  }
  for (const { id, username } of peopleFound) {
    const user = shown.get(id)!;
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
    incomplete: incomplete || publicLists.some((r) => r.status === "rejected"),
  };
}
