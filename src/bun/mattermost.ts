import { Client4, WebSocketClient } from "@mattermost/client";
import type { ServerChannel } from "@mattermost/types/channels";
import type { Post } from "@mattermost/types/posts";
import type { UserThreadWithPost } from "@mattermost/types/threads";

import { type Connection, defaultUserAgent } from "@domain/settings";
import type { Category, Channel, Message, MessagePage, Thread, ThreadPage } from "@domain/thread";

import { cached } from "./cached";
import { categorize } from "./categories";
import { gatewaySession } from "./cookie";
import { customEmojis } from "./emoji";
import { fetchImage } from "./image";
import { log } from "./log";

const pageSize = 30;

// Client4 calls the global fetch and offers no hook, so requests to the connected server are
// routed through its gateway session here.
const plainFetch = globalThis.fetch;
let routed: { origin: string; fetch: (input: string, init?: RequestInit) => Promise<Response> };
globalThis.fetch = Object.assign(
  (input: Parameters<typeof fetch>[0], init?: RequestInit) =>
    routed && typeof input === "string" && input.startsWith(`${routed.origin}/`)
      ? routed.fetch(input, init)
      : plainFetch(input, init),
  plainFetch,
);

/**
 * Pages through the threads the user follows and keeps them current over the websocket.
 * `onThread` hears thread changes, `onMessage` hears new posts in threads already listed.
 */
export async function connectMattermost(
  { server, token, session: etc, antibot, userAgent }: Connection,
  onThread: (thread: Thread) => void,
  onMessage: (threadId: string, message: Message) => void,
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
  // Full name when the profile has one, the username otherwise.
  const username = cached(async (id) => {
    const { first_name, last_name, username } = await client.getUser(id);
    return [first_name, last_name].filter(Boolean).join(" ") || username;
  });
  const picture = cached((id) => fetchImage(client, client.getProfilePictureUrl(id, 0)));
  // A missing picture leaves the initials in its place.
  const avatar = (userId: string) =>
    picture(userId).catch((error) => {
      log.error("mattermost", "avatar", { error });
      return undefined;
    });
  const describe = async ({ type, name, display_name }: ServerChannel) => {
    // A group message channel is named by a hash; its display name lists the members.
    if (type === "G") return { channel: display_name };
    if (type !== "D") return { channel: name };
    // A direct message channel is named after both user ids; it shows as the other user.
    const other = name.split("__").find((userId) => userId !== me.id) ?? me.id;
    return { channel: await username(other), avatar: await avatar(other) };
  };
  const channelOf = cached(async (id) => describe(await client.getChannel(id)));
  const emojis = customEmojis(client);
  // shortcut: every preview seen stays in memory for the session; bound the cache if that grows too big.
  const preview = cached((id) => fetchImage(client, client.getFilePreviewUrl(id, 0)));
  // Attachments without a preview, like PDFs, are left out; a preview that fails to load too.
  const images = async (post: Post) =>
    (
      await Promise.all(
        (post.metadata?.files ?? [])
          .filter((file) => file.has_preview_image)
          .map(async ({ id, name }) => {
            try {
              return [{ id, name, src: await preview(id) }];
            } catch (error) {
              log.error("mattermost", "preview", { error });
              return [];
            }
          }),
      )
    ).flat();
  const reactions = (post: Post) => {
    const counts: Record<string, number> = {};
    for (const { emoji_name } of post.metadata?.reactions ?? [])
      counts[emoji_name] = (counts[emoji_name] ?? 0) + 1;
    return counts;
  };
  // The channel to post replies in, by id of every thread listed so far.
  const channels = new Map<string, string>();

  const toMessage = async (post: Post): Promise<Message> => ({
    id: post.id,
    user: await username(post.user_id),
    avatar: await avatar(post.user_id),
    at: post.create_at,
    text: post.message,
    emojis: await emojis(post),
    images: await images(post),
    reactions: reactions(post),
  });

  const toThread = async ({ id, post, reply_count, last_reply_at }: UserThreadWithPost) => {
    channels.set(id, post.channel_id);
    return {
      id,
      ...(await channelOf(post.channel_id)),
      text: post.message,
      emojis: await emojis(post),
      replies: reply_count,
      lastAt: Math.max(last_reply_at, post.create_at),
    } satisfies Thread;
  };

  /** `cursor` holds, per team with more to load, the thread id to continue before. */
  const threads = async (cursor?: string): Promise<ThreadPage> => {
    const before: Record<string, string | undefined> = cursor
      ? JSON.parse(cursor)
      : Object.fromEntries(teams.map((team) => [team.id, undefined]));
    const next: Record<string, string> = {};
    const lists = await Promise.all(
      Object.entries(before).map(async ([teamId, last]) => {
        const page = await client.getUserThreads(me.id, teamId, {
          before: last,
          perPage: pageSize,
        });
        if (page.threads.length === pageSize) next[teamId] = page.threads.at(-1)!.id;
        return page.threads;
      }),
    );
    // Direct message threads show up under every team.
    const unique = [...new Map(lists.flat().map((t) => [t.id, t])).values()];
    // shortcut: teams page independently, so with several teams a page can hold a thread older
    // than one the next page brings; merge by last reply time if that shows up in practice.
    return {
      threads: (await Promise.all(unique.map(toThread))).sort((a, b) => b.lastAt - a.lastAt),
      cursor: Object.keys(next).length > 0 ? JSON.stringify(next) : undefined,
    };
  };

  // Bun's WebSocket takes headers, so the upgrade request passes the gateway too, with the cookie as
  // fresh as the last API request left it; the shared DOM typings hide that overload.
  const socket = new WebSocketClient({
    newWebSocketFn: (url) =>
      new WebSocket(url, {
        headers: session.headers(),
      } satisfies Bun.WebSocketOptions as never),
  });
  // The library's event enum is a const enum, which this build can't import; match on the wire names.
  socket.addMessageListener(async (message) => {
    const { event, data } = message as { event: string; data: Record<string, string> };
    log.debug("mattermost", event);
    try {
      if (event === "posted") {
        const post: Post = JSON.parse(data.post!);
        if (!channels.has(post.root_id) || post.type.startsWith("system_")) return;
        onMessage(post.root_id, await toMessage(post));
      } else if (event === "thread_updated") {
        // Fires for followed threads only, on every reply, so it is also how new threads arrive.
        onThread(await toThread(JSON.parse(data.thread!)));
      }
    } catch (error) {
      log.error("mattermost", event, { error });
    }
  });
  // shortcut: edits, deletes and posts missed while offline are not applied; restart Horse to see them.
  socket.initialize(`${url.replace(/^http/, "ws")}/api/v4/websocket`, token);

  return {
    threads,
    /** Every channel the user is in across teams, under the sidebar categories they set up. */
    channels: async (): Promise<Category[]> => {
      const [lists, sidebars] = await Promise.all([
        Promise.all(teams.map((team) => client.getMyChannels(team.id))),
        Promise.all(teams.map((team) => client.getChannelCategories(me.id, team.id))),
      ]);
      // Direct message channels show up under every team.
      const unique = [...new Map(lists.flat().map((c) => [c.id, c])).values()];
      const listed = await Promise.all(
        unique.map(async (c): Promise<Channel> => {
          const shown = await describe(c);
          return { id: c.id, name: shown.channel, avatar: shown.avatar, lastAt: c.last_post_at };
        }),
      );
      const ordered = sidebars.flatMap(({ categories, order }) =>
        order.flatMap((id) => categories.filter((c) => c.id === id)),
      );
      return categorize(ordered, listed);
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
    reply: async ({ threadId, text }: { threadId: string; text: string }) => {
      const channel_id = channels.get(threadId);
      if (!channel_id) throw new Error(`No thread ${threadId}`);
      // The websocket echo of this post reaches the view too; it skips messages it already has.
      return toMessage(await client.createPost({ channel_id, root_id: threadId, message: text }));
    },
    close: () => socket.close(),
  };
}
