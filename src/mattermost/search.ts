import type { Client4 } from "@mattermost/client";
import type { ServerChannel } from "@mattermost/types/channels";
import type { UserProfile } from "@mattermost/types/users";
import {
  searchQuery,
  withSearchChannelIds,
  type SearchResponse,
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

export async function searchMattermost(
  client: Client4,
  query: string,
  { joinedChannels, person, teamNames }: SearchSources,
): Promise<SearchResponse> {
  const term = query.trim();
  if (!term) return { results: [], incomplete: false };

  const { messagesOnly, channelFilter, scope, directoryTerm } = searchQuery(term);
  if (scope) {
    const needle = directoryTerm.replace(/^[@~]/, "").trim();
    if (!needle) return { results: [], incomplete: false };
    const kind = scope === ":user" ? "person" : "channel";
    const results: SearchResult[] =
      kind === "person"
        ? await Promise.all(
            (await client.searchUsers(needle, { limit: groupLimit }))
              .slice(0, groupLimit)
              .map(async (user): Promise<SearchResult> => {
                const shown = await person(user);
                return {
                  kind,
                  id: user.id,
                  label: shown.name,
                  avatar: shown.avatar,
                  detail: `@${user.username}`,
                };
              }),
          )
        : matchingChannels(await joinedChannels(), needle)
            .slice(0, groupLimit)
            .map((channel) => ({
              kind,
              id: channel.id,
              label: channel.display_name || channel.name,
              detail: teamNames.get(channel.team_id),
            }));
    return { results, incomplete: false };
  }
  const personTerm = term.replace(/^@/, "").trim();
  const channelList = joinedChannels();
  const postTerms = channelFilter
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
    postTerms.then((terms) =>
      client.searchPostsWithParams("", {
        terms,
        per_page: messageLimit,
        // Mattermost expects seconds east of UTC.
        time_zone_offset: -new Date().getTimezoneOffset() * 60,
      }),
    ),
    channelList,
    !messagesOnly && personTerm ? client.searchUsers(personTerm, { limit: groupLimit }) : [],
  ]);
  const failures = [posts, channels, people].filter((result) => result.status === "rejected");
  for (const { reason } of failures) log.error("mattermost", "search", { error: reason });
  if (posts.status === "rejected" && (messagesOnly || failures.length === 3)) {
    throw new Error("Mattermost search failed.");
  }

  const activeChannels =
    channels.status === "fulfilled" ? channels.value.filter(({ delete_at }) => !delete_at) : [];
  const byChannel = new Map(activeChannels.map((channel) => [channel.id, channel]));
  const matches =
    posts.status === "fulfilled"
      ? posts.value.order
          .map((id) => posts.value.posts[id])
          .filter((post) => post !== undefined)
          .filter((post) => !post.delete_at && !post.type.startsWith("system_"))
          .slice(0, messageLimit)
      : [];

  const peopleFound = people.status === "fulfilled" ? people.value.slice(0, groupLimit) : [];
  const profiles = new Map(peopleFound.map((user) => [user.id, user]));
  const authorIds = [...new Set(matches.map(({ user_id }) => user_id))].filter(
    (id) => id && !profiles.has(id),
  );
  if (authorIds.length) {
    const authors = await client.getProfilesByIds(authorIds).catch((error) => {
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
  if (!messagesOnly) {
    const channelTerm = term.replace(/^~/, "").trim().toLowerCase();
    if (channelTerm) {
      for (const channel of matchingChannels(activeChannels, channelTerm).slice(0, groupLimit)) {
        results.push({
          kind: "channel",
          id: channel.id,
          label: channel.display_name || channel.name,
          detail: teamNames.get(channel.team_id),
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
  }
  return { results, incomplete: !messagesOnly && failures.length > 0 };
}
