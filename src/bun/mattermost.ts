import { Client4, ClientError, WebSocketClient } from "@mattermost/client";
import type { ServerChannel } from "@mattermost/types/channels";
import type { Post } from "@mattermost/types/posts";
import type { UserThreadWithPost } from "@mattermost/types/threads";
import type { UserProfile, UserStatus } from "@mattermost/types/users";

import { type Connection, defaultUserAgent } from "@domain/settings";
import type {
  Category,
  Channel,
  ChannelMute,
  MentionTarget,
  MentionUser,
  Message,
  MessagePage,
  Place,
  Profile,
  Reply,
  SpaceChange,
  Status,
  Thread,
  ThreadPage,
} from "@domain/thread";

import { cached } from "./cached";
import { categorize } from "./categories";
import { gatewaySession } from "./cookie";
import { attachmentTexts, permalinks, postText } from "./attachments";
import { customEmojis } from "./emoji";
import { customStatus } from "./status";
import { fetchImage } from "./image";
import { log } from "./log";
import type { openStore, Stored } from "./store";

const pageSize = 30;

/** The zone the user's clock follows; the server sends the flag as a boolean or a string. */
const timeZone = (zone: UserProfile["timezone"]) =>
  (String(zone?.useAutomaticTimezone) === "true"
    ? zone?.automaticTimezone
    : zone?.manualTimezone) || undefined;

/** Full name when the profile has one, the username otherwise. */
const fullName = ({ first_name, last_name, username }: UserProfile) =>
  [first_name, last_name].filter(Boolean).join(" ") || username;

// Client4 calls the global fetch and offers no hook, so requests to the connected server are
// routed through its gateway session here.
const plainFetch = globalThis.fetch;
let routed: {
  origin: string;
  fetch: (input: string, init?: RequestInit) => Promise<Response>;
};
globalThis.fetch = Object.assign(
  (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
    routed && typeof input === "string" && input.startsWith(`${routed.origin}/`)
      ? routed.fetch(input, init)
      : plainFetch(input, init),
  plainFetch,
);

/**
 * Lists the threads the user follows from the store, which it fills from the server and keeps
 * current over the websocket.
 */
export async function connectMattermost(
  { server, token, session: etc, antibot, userAgent }: Connection,
  store: ReturnType<typeof openStore>,
  onThread: (thread: Thread) => void,
  onMessage: (threadId: string, message: Message) => void,
  onChannelsChanged: () => void,
  onSession: (session: string) => void,
) {
  const url = new URL(server).origin;
  const client = new Client4();
  client.setUrl(url);
  client.setToken(token);
  const session = gatewaySession(
    { session: etc, antibot, userAgent: userAgent || defaultUserAgent },
    onSession,
    plainFetch,
  );
  routed = { origin: url, fetch: session.fetch };

  const me = await client.getMe();
  const teams = await client.getMyTeams();
  const userById = cached((id) => client.getUser(id));
  const username = cached(async (id) => fullName(await userById(id)));
  const picture = cached((id) => fetchImage(client, client.getProfilePictureUrl(id, 0)));
  // A missing picture leaves the initials in its place.
  const avatar = (userId: string) =>
    picture(userId).catch((error) => {
      log.error("mattermost", "avatar", { error });
      return undefined;
    });
  // A direct message channel is named after both user ids; it shows as the other user.
  const otherUser = (name: string) => name.split("__").find((userId) => userId !== me.id) ?? me.id;
  const describe = async ({ type, name, display_name }: ServerChannel) => {
    // A group message channel is named by a hash; its display name lists the members.
    if (type === "G") return { channel: display_name };
    if (type !== "D") return { channel: name };
    const other = otherUser(name);
    return { channel: await username(other), avatar: await avatar(other) };
  };
  const channel = cached((id) => client.getChannel(id));
  const channelOf = cached(async (id) => describe(await channel(id)));
  const emojis = customEmojis(client);
  // shortcut: every preview seen stays in memory for the session; bound the cache if that grows too big.
  const preview = cached((id) => fetchImage(client, client.getFilePreviewUrl(id, 0)));
  // A file without a preview, like a PDF, or whose preview fails to load, shows by name only.
  const files = (post: Post) =>
    Promise.all(
      (post.metadata?.files ?? []).map(async ({ id, name, has_preview_image }) => {
        if (!has_preview_image) return { id, name };
        try {
          return { id, name, src: await preview(id) };
        } catch (error) {
          log.error("mattermost", "preview", { error });
          return { id, name };
        }
      }),
    );
  const reactions = async (post: Post) => {
    const list = post.metadata?.reactions ?? [];
    const names = await Promise.all(list.map(({ user_id }) => username(user_id)));
    const users: Record<string, string[]> = {};
    list.forEach(({ emoji_name }, i) => (users[emoji_name] ??= []).push(names[i]!));
    return users;
  };
  // shortcut: a linked post stays as first seen for the session; edits show after a restart.
  const linked = cached((id) => client.getPost(id));
  // A link to a post the user can't read, or that's gone, stays just a link.
  const quotes = async (post: Post) => {
    const found = await Promise.all(
      permalinks(postText(post), url).map(async (id) => {
        try {
          const quoted = await linked(id);
          const author = await userById(quoted.user_id);
          return [
            {
              id,
              origin: url,
              user: fullName(author),
              username: author.username,
              avatar: await avatar(quoted.user_id),
              text: postText(quoted),
              emojis: await emojis(quoted),
              channel: (await channelOf(quoted.channel_id)).channel,
            },
          ];
        } catch (error) {
          log.error("mattermost", "quote", { error });
          return [];
        }
      }),
    );
    return found.flat();
  };
  const toProfile = async (
    user: UserProfile,
    { status, dnd_end_time }: UserStatus,
  ): Promise<Profile> => ({
    name: fullName(user),
    username: user.username,
    position: user.position || undefined,
    email: user.email || undefined,
    timeZone: timeZone(user.timezone),
    avatar: await avatar(user.id),
    status: status as Status,
    dndUntil: status === "dnd" && dnd_end_time ? dnd_end_time * 1000 : undefined,
    customStatus: customStatus(user.props?.customStatus),
  });
  // Fetched afresh each time: the status changes on the server, by other clients and by itself.
  const profile = async () =>
    toProfile(...(await Promise.all([client.getMe(), client.getStatus(me.id)])));
  // The channel to post replies in, by id of every thread listed so far.
  const channels = new Map<string, string>();
  // Ids of the channels whose posts show by channel: direct and group messages listed, and any opened.
  const direct = new Set<string>();
  // Direct message channels show up under every team.
  const myChannels = async () => {
    const lists = await Promise.all(teams.map((team) => client.getMyChannels(team.id)));
    return [...new Map(lists.flat().map((c) => [c.id, c])).values()];
  };
  const toChannel = async (c: ServerChannel): Promise<Channel> => {
    const shown = await describe(c);
    const isDirect = c.type === "D" || c.type === "G";
    if (isDirect) direct.add(c.id);
    return {
      id: c.id,
      name: shown.channel,
      avatar: shown.avatar,
      lastAt: c.last_post_at,
      direct: isDirect,
    };
  };

  const toMessage = async (post: Post): Promise<Message> => ({
    id: post.id,
    user: await username(post.user_id),
    username: (await userById(post.user_id)).username,
    avatar: await avatar(post.user_id),
    at: post.create_at,
    text: post.message,
    bot: post.props?.from_bot === "true" || post.props?.from_webhook === "true",
    attachments: attachmentTexts(post),
    emojis: await emojis(post),
    files: await files(post),
    reactions: await reactions(post),
    quotes: await quotes(post),
  });

  const toThread = async (
    { id, post, reply_count, last_reply_at }: UserThreadWithPost,
    { space, settled, unread }: Place & { unread: boolean },
  ) => {
    channels.set(id, post.channel_id);
    return {
      id,
      space,
      settled,
      unread,
      ...(await channelOf(post.channel_id)),
      text: postText(post),
      emojis: await emojis(post),
      replies: reply_count,
      lastAt: Math.max(last_reply_at, post.create_at),
    } satisfies Thread;
  };

  const stored = (thread: UserThreadWithPost): Stored => ({
    id: thread.id,
    lastAt: Math.max(thread.last_reply_at, thread.post.create_at),
    data: JSON.stringify(thread),
  });
  const teamIds = teams.map((team) => team.id);

  /** Saves every page of the team's threads that `filter` picks; answers with their ids. */
  const drain = async (teamId: string, filter: { since?: number; unread?: boolean }) => {
    const ids: string[] = [];
    for (let before: string | undefined; ;) {
      // oxlint-disable-next-line no-await-in-loop -- each page starts where the last one ended
      const { threads } = await client.getUserThreads(me.id, teamId, {
        ...filter,
        before,
        perPage: pageSize,
      });
      for (const thread of threads) store.saveThread(url, stored(thread));
      ids.push(...threads.map((t) => t.id));
      if (threads.length < pageSize) return ids;
      before = threads.at(-1)!.id;
    }
  };
  // Every unread thread gets stored, so the counts are whole however far back the lists reach.
  const syncUnread = async () => {
    const unreadIds = await Promise.all(teamIds.map((teamId) => drain(teamId, { unread: true })));
    store.readAllBut(url, unreadIds.flat());
  };
  await syncUnread();
  // Catch up on threads that changed while Horse was closed; teams never paged have nothing to catch up.
  await Promise.all(
    teamIds.map(async (teamId) => {
      const horizon = store.horizon(teamId);
      if (!horizon) return;
      const started = Date.now();
      // shortcut: the local clock stands in for the server's, with a margin for skew; saving
      // a thread twice is harmless. Threads the user stopped following stay listed.
      await drain(teamId, { since: horizon.synced - 10 * 60_000 });
      store.setHorizon(teamId, { ...horizon, synced: started });
    }),
  );

  // Bun's WebSocket takes headers, so the upgrade request passes the gateway too, with the cookie as
  // fresh as the last API request left it; the shared DOM typings hide that overload.
  const socket = new WebSocketClient({
    newWebSocketFn: (socketUrl) =>
      new WebSocket(socketUrl, {
        headers: session.headers(),
      } satisfies Bun.WebSocketOptions as never),
  });
  let connectionId = "";
  let channelRefresh: ReturnType<typeof setTimeout> | undefined;
  let closed = false;
  // A mention may arrive as both a post and a thread update.
  const channelsChanged = () => {
    if (closed || channelRefresh !== undefined) return;
    channelRefresh = setTimeout(() => {
      channelRefresh = undefined;
      onChannelsChanged();
    }, 150);
  };
  // The library's event enum is a const enum, which this build can't import; match on the wire names.
  socket.addMessageListener(async (message) => {
    const { event, data } = message as {
      event: string;
      data: Record<string, string>;
    };
    log.debug("mattermost", event);
    try {
      if (event === "hello") {
        const reconnected = connectionId !== "";
        connectionId = data.connection_id ?? "";
        if (reconnected) {
          await syncUnread();
          channelsChanged();
        }
      } else if (event === "posted") {
        const post: Post = JSON.parse(data.post!);
        if (data.mentions && (JSON.parse(data.mentions) as string[]).includes(me.id))
          channelsChanged();
        const known = channels.has(post.root_id) || direct.has(post.channel_id);
        if (!known || post.type.startsWith("system_")) return;
        // shortcut: a reply in a direct channel doesn't bump its root's reply count until reloaded.
        onMessage(post.root_id || post.channel_id, await toMessage(post));
      } else if (event === "thread_updated") {
        // Fires for followed threads only, on every reply, so it is also how new threads arrive.
        const thread: UserThreadWithPost = JSON.parse(data.thread!);
        const filed = store.saveThread(url, stored(thread));
        if (thread.unread_mentions || Number(data.previous_unread_mentions)) channelsChanged();
        onThread(await toThread(thread, filed));
      } else if (event === "thread_read_changed") {
        // The user read the thread, here or in another client.
        if (!data.thread_id) {
          await syncUnread();
          channelsChanged();
          return;
        }
        const mentions =
          data.unread_mentions === undefined ? undefined : Number(data.unread_mentions);
        const filed = store.read(data.thread_id, Number(data.timestamp), mentions);
        if (mentions || Number(data.previous_unread_mentions)) channelsChanged();
        if (filed) onThread(await toThread(JSON.parse(filed.data), filed));
      } else if (
        event === "channel_member_updated" ||
        event === "channel_viewed" ||
        event === "multiple_channels_viewed" ||
        event === "post_unread" ||
        event.startsWith("sidebar_category_")
      ) {
        channelsChanged();
      }
    } catch (error) {
      log.error("mattermost", event, { error });
    }
  });
  // shortcut: edits and deletes are not applied, nor posts missed while offline in threads already open.
  socket.initialize(`${url.replace(/^http/, "ws")}/api/v4/websocket`, token);

  return {
    /** A page of the threads filed at the place, newest first. */
    threads: async (query: Place & { cursor?: string }): Promise<ThreadPage> => {
      const page = await store.threads(url, teamIds, query, async (teamId, before) => {
        const { threads } = await client.getUserThreads(me.id, teamId, {
          before,
          perPage: pageSize,
        });
        return {
          threads: threads.map(stored),
          before: threads.length === pageSize ? threads.at(-1)!.id : null,
        };
      });
      return {
        threads: await Promise.all(page.threads.map((t) => toThread(JSON.parse(t.data), t))),
        cursor: page.cursor,
      };
    },
    /** Marks the thread read up to now, on the server too, so other clients see it read. */
    read: async (threadId: string) => {
      const unread = store.unreadThread(threadId, url);
      if (!unread) return null;
      const thread: UserThreadWithPost = JSON.parse(unread.data);
      const { team_id } = await channel(thread.post.channel_id);
      // Direct messages belong to no team; any of the user's teams reaches them.
      const { last_viewed_at, unread_mentions } = await client.updateThreadReadForUser(
        me.id,
        team_id || teamIds[0]!,
        threadId,
        Date.now(),
      );
      const filed = store.read(threadId, last_viewed_at, unread_mentions);
      if (!filed) throw new Error(`No thread ${threadId}`);
      return toThread(JSON.parse(filed.data), filed);
    },
    me: profile,
    setStatus: async ({ status, dndUntil }: { status: Status; dndUntil?: number }) => {
      await client.updateStatus({
        user_id: me.id,
        status,
        manual: true,
        // Mattermost counts this one in seconds.
        dnd_end_time: dndUntil && Math.floor(dndUntil / 1000),
      });
      return profile();
    },
    clearCustomStatus: async () => {
      await client.unsetCustomStatus();
      return profile();
    },
    counts: () => store.counts(url),
    spaces: (change?: SpaceChange) => store.spaces(change, JSON.stringify([url, me.id])),
    /** Files the thread at the place. */
    place: async ({ threadId, ...place }: Place & { threadId: string }) => {
      const filed = store.place(threadId, place);
      if (!filed) throw new Error(`No thread ${threadId}`);
      return toThread(JSON.parse(filed.data), filed);
    },
    /** Every channel the user is in across teams, under the sidebar categories they set up. */
    channels: async (): Promise<Category[]> => {
      const [unique, sidebars, memberships] = await Promise.all([
        myChannels(),
        Promise.all(teams.map((team) => client.getChannelCategories(me.id, team.id))),
        Promise.all(teamIds.map((teamId) => client.getMyChannelMembers(teamId))),
      ]);
      const byChannel = new Map(memberships.flat().map((member) => [member.channel_id, member]));
      const replies = store.threadMentions(url);
      const listed = await Promise.all(
        unique.map(async (item) => {
          const member = byChannel.get(item.id);
          return Object.assign(await toChannel(item), {
            mentions:
              (member?.mention_count_root ?? member?.mention_count ?? 0) + (replies[item.id] ?? 0),
            muted: member?.notify_props?.mark_unread === "mention",
          });
        }),
      );
      const ordered = sidebars.flatMap(({ categories, order }) =>
        order.flatMap((id) => categories.filter((c) => c.id === id)),
      );
      return categorize(ordered, listed);
    },
    setChannelMuted: async ({ channelId, muted }: ChannelMute) => {
      await client.updateChannelNotifyProps({
        channel_id: channelId,
        user_id: me.id,
        mark_unread: muted ? "mention" : "all",
      });
    },
    viewChannel: async (channelId: string) => {
      await client.viewMyChannel(channelId);
    },
    /** `cursor` holds the oldest post loaded so far, to continue before. */
    posts: async (channelId: string, cursor?: string): Promise<MessagePage> => {
      direct.add(channelId);
      // Collapsed threads: top-level posts only, each with its reply count.
      const { posts, order } = cursor
        ? await client.getPostsBefore(channelId, cursor, 0, pageSize, false, true)
        : await client.getPosts(channelId, 0, pageSize, false, true);
      const page = order.map((id) => posts[id]!).sort((a, b) => a.create_at - b.create_at);
      return {
        messages: await Promise.all(
          page
            .filter((post) => !post.root_id && !post.type.startsWith("system_"))
            .map(async (post) =>
              Object.assign(await toMessage(post), {
                replies: post.reply_count,
                // Without the extended flag the server sends each participant as just an id.
                participants: await Promise.all(
                  ((post.participants ?? []) as { id: string }[]).map(async ({ id }) => ({
                    name: await username(id),
                    avatar: await avatar(id),
                  })),
                ),
              }),
            ),
        ),
        cursor: order.length === pageSize ? page[0]!.id : undefined,
      };
    },
    /** `cursor` holds the oldest reply loaded so far, to continue before. */
    messages: async (threadId: string, cursor?: string): Promise<MessagePage> => {
      const from: { id: string; at: number } | undefined = cursor ? JSON.parse(cursor) : undefined;
      // Newest replies first; every page brings the root post along too.
      const { posts, order, has_next } = await client.getPaginatedPostThread(threadId, {
        direction: "up",
        perPage: pageSize,
        fromPost: from?.id,
        fromCreateAt: from?.at,
      });
      const page = order.map((id) => posts[id]!).sort((a, b) => a.create_at - b.create_at);
      const oldest = page.find((post) => post.id !== threadId);
      return {
        messages: await Promise.all(
          page.filter((post) => !post.type.startsWith("system_")).map(toMessage),
        ),
        cursor:
          has_next && oldest ? JSON.stringify({ id: oldest.id, at: oldest.create_at }) : undefined,
      };
    },
    canSchedule: async () => (await client.getClientConfig()).ScheduledPosts === "true",
    reply: async ({ threadId, text, files: uploads = [], scheduledAt }: Reply) => {
      if (
        scheduledAt !== undefined &&
        !(scheduledAt > Date.now() && Number.isSafeInteger(scheduledAt))
      ) {
        throw new Error("Choose a send time in the future.");
      }
      const top = direct.has(threadId);
      const channel_id = top ? threadId : channels.get(threadId);
      if (!channel_id) throw new Error(`No thread ${threadId}`);
      const form = new FormData();
      form.append("channel_id", channel_id);
      const blobs = await Promise.all(
        uploads.map(async ({ data }) => (await plainFetch(data)).blob()),
      );
      blobs.forEach((blob, i) => form.append("files", blob, uploads[i]!.name));
      const uploaded = uploads.length > 0 ? (await client.uploadFile(form)).file_infos : [];
      const file_ids = uploaded.map(({ id }) => id);
      const post = { channel_id, root_id: top ? "" : threadId, message: text, file_ids };
      if (scheduledAt !== undefined) {
        await client.createScheduledPost({ ...post, scheduled_at: scheduledAt }, connectionId);
        return null;
      }
      // The websocket echo of this post reaches the view too; it skips messages it already has.
      const sent = await client.createPost(post);
      try {
        return await toMessage(sent);
      } catch (error) {
        // The post already exists. A failed preview or profile lookup must not prompt a resend.
        log.error("mattermost", "sent post details", { error });
        return {
          id: sent.id,
          user: fullName(me),
          username: me.username,
          text: sent.message,
          at: sent.create_at,
          files: uploaded.map(({ id, name }) => ({ id, name })),
        };
      }
    },
    users: async (term: string, id: string): Promise<MentionUser[]> => {
      // As Mattermost's own box asks: those in the channel, then everyone else.
      const channel_id = direct.has(id) ? id : channels.get(id);
      // The server wants a team with a channel; direct and group messages have none, so any of ours.
      const team_id = channel_id && ((await channel(channel_id)).team_id || teamIds[0]!);
      const { users, out_of_channel = [] } = await client.autocompleteUsers(
        term,
        team_id ?? "",
        channel_id ?? "",
      );
      return Promise.all(
        [...users, ...out_of_channel].map(async (user) => ({
          name: fullName(user),
          username: user.username,
          avatar: await avatar(user.id),
        })),
      );
    },
    mention: async (handle: string): Promise<MentionTarget> => {
      const name = handle.toLowerCase();
      const user = await client.getUserByUsername(name).catch((error: unknown) => {
        if (error instanceof ClientError && error.status_code === 404) return null;
        throw error;
      });
      if (user) return toProfile(user, await client.getStatus(user.id));

      // Search is also available on servers without the groups-by-name endpoint.
      const groups = await client.searchGroups({
        q: name,
        filter_allow_reference: true,
        include_member_count: true,
      });
      const group = groups.find((candidate) => candidate.name.toLowerCase() === name);
      if (!group) throw new Error(`Mention not found: @${handle}`);

      // shortcut: quick look previews 10 members; paginate if it needs to show the whole group.
      const members = await client.getProfilesInGroup(group.id, 0, 10).catch((error) => {
        log.error("mattermost", "group members", { error });
        return undefined;
      });
      return {
        handle: group.name,
        name: group.display_name || group.name,
        memberCount: group.member_count,
        members: members?.map((member) => ({ name: fullName(member), username: member.username })),
      };
    },
    close: () => {
      closed = true;
      clearTimeout(channelRefresh);
      socket.close();
    },
  };
}
