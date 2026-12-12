import type { Group } from "@mattermost/types/groups";
import { Client4, ClientError, WebSocketClient } from "@mattermost/client";
import type { ServerChannel } from "@mattermost/types/channels";
import type { Post } from "@mattermost/types/posts";
import type { Reaction } from "@mattermost/types/reactions";
import type { UserThreadWithPost } from "@mattermost/types/threads";
import type { UserProfile, UserStatus } from "@mattermost/types/users";

import { parseMeetingLink } from "@domain/meeting";
import type { SearchTarget, SearchValueQuery } from "@domain/search";
import { type Connection, defaultUserAgent } from "@domain/settings";
import { guest, parseChatLink, parsePermalink } from "@domain/thread";
import type {
  Category,
  Channel,
  ChannelMute,
  ChatDestination,
  MentionTarget,
  MentionUser,
  Message,
  MessagePage,
  Place,
  PostAction,
  Profile,
  Quote,
  Reply,
  SaveMessages,
  SavedMessagePage,
  SpaceRule,
  SpaceChange,
  Status,
  Thread,
  ThreadPage,
} from "@domain/thread";

import type { BotDialog, DialogAnswer } from "@domain/bot";
import { botDialogs } from "./bot-dialogs";
import { calendar } from "./calendar";
import { cached } from "./cached";
import { categorize } from "./categories";
import { GatewaySessionError, gatewaySession } from "./cookie";
import { postAttachments, permalinks, postText } from "./attachments";
import { customEmojis } from "./emoji";
import { searchMattermost, suggestSearchValues } from "./search";
import { customStatus } from "./status";
import { fetchImage } from "./image";
import { log } from "./log";
import { createMeetingRooms } from "./meeting-room";
import type { Filed, openStore, Stored } from "./store";

const pageSize = 30;
const channelKinds = {
  O: "Public channel",
  P: "Private channel",
  D: "Direct message",
  G: "Group message",
  threads: "Threads",
};

/** The zone the user's clock follows; the server sends the flag as a boolean or a string. */
const timeZone = (zone: UserProfile["timezone"]) =>
  (String(zone?.useAutomaticTimezone) === "true"
    ? zone?.automaticTimezone
    : zone?.manualTimezone) || undefined;

/** Full name when the profile has one, the username otherwise. */
const fullName = ({ first_name, last_name, username }: UserProfile) =>
  [first_name, last_name].filter(Boolean).join(" ") || username;

// Client4 calls global fetch with the object returned by getOptions. Associate each
// request with its own client so a candidate login never replaces a working gateway.
const plainFetch = globalThis.fetch;
const routes = new WeakMap<RequestInit, ReturnType<typeof gatewaySession>["fetch"]>();
globalThis.fetch = Object.assign((input: Parameters<typeof fetch>[0], init?: RequestInit) => {
  const send = init && routes.get(init);
  return send && typeof input === "string" ? send(input, init) : plainFetch(input, init);
}, plainFetch);

// Verify the new browser session independently of the account currently routed through Client4.
export async function verifyBrowserLogin(connection: Connection): Promise<Connection> {
  let session = connection.session;
  const gateway = gatewaySession(
    connection,
    (fresh) => {
      session = fresh;
    },
    plainFetch,
  );
  const response = await gateway.fetch(connection.server + "/api/v4/users/me", {
    headers: { Authorization: `Bearer ${connection.token}` },
    signal: AbortSignal.timeout(15_000),
  });
  const user = response.ok ? await response.json().catch(() => null) : null;
  if (!user || typeof user.id !== "string" || !user.id)
    throw new Error("Mattermost could not verify this session. Please sign in again.");
  return { ...connection, session };
}

/**
 * Lists the threads the user follows from the store, which it fills from the server and keeps
 * current over the websocket.
 */
export async function connectMattermost(
  { server, token, session: etc, antibot, userAgent }: Connection,
  database: ReturnType<typeof openStore>,
  onThread: (thread: Thread) => void,
  onMessage: (threadId: string, message: Message) => void,
  onPostsChanged: (ids?: string[]) => void,
  onSynced: (update: { threads: Thread[]; removed: string[] }) => void,
  onChannelsChanged: () => void,
  onSession: (session: string) => void,
  onDialog?: (request: BotDialog) => void,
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
  const getOptions = client.getOptions.bind(client);
  client.getOptions = (options) => {
    const init = getOptions(options);
    routes.set(init, (input, request) =>
      input.startsWith(url + "/") ? session.fetch(input, request) : plainFetch(input, request),
    );
    return init;
  };
  const authenticatedRequest = (target: string, options: RequestInit) => {
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return session.fetch(target, { ...options, headers });
  };
  const meetings = createMeetingRooms(url, {
    request: authenticatedRequest,
    connect: (target) => {
      const headers = new Headers(session.headers());
      const gatewayCookies = headers.get("Cookie");
      headers.set("Cookie", [gatewayCookies, `MMAUTHTOKEN=${token}`].filter(Boolean).join("; "));
      headers.set("Origin", url);
      return new WebSocket(target, { headers } satisfies Bun.WebSocketOptions as never);
    },
  });

  type DirectoryGroup = Group & {
    managed_by?: string;
    props?: {
      team_group?: string;
      team_owners?: string[];
      hierarchy?: string[];
      managed_by_display_name?: string;
      link?: string;
    };
  };
  const chatZone = ["chatzone.o3t.ru", "chatzone.o3.ru", "chatzone.o3team.ru"].includes(
    new URL(url).hostname,
  );
  async function onVacation(id: string) {
    const response = await authenticatedRequest(url + "/api/v5/users/extended", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: [id] }),
    });
    if (!response.ok) return;
    const { users } = (await response.json()) as {
      users?: { id: string; extendedInformation?: { statusTags?: string[] } }[];
    };
    return users
      ?.find((user) => user.id === id)
      ?.extendedInformation?.statusTags?.includes("VACATION_TAG");
  }

  async function directoryGroup(name: string): Promise<DirectoryGroup | undefined> {
    const response = await authenticatedRequest(url + "/api/v5/groups/names", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ names: [name] }),
    });
    if (!response.ok) return;
    const data = (await response.json()) as { groups?: DirectoryGroup[] };
    return data.groups?.find((group) => group.name.toLowerCase() === name.toLowerCase());
  }

  const me = await client.getMe();
  if (typeof me?.id !== "string" || !me.id)
    throw new Error("Mattermost could not verify this session.");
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
  const toMentionUser = async (user: UserProfile): Promise<MentionUser> => ({
    name: fullName(user),
    username: user.username,
    avatar: await avatar(user.id),
  });
  // A direct message channel is named after both user ids; it shows as the other user.
  const otherUser = (name: string) => name.split("__").find((userId) => userId !== me.id) ?? me.id;
  const describe = async ({ type, name, display_name }: ServerChannel) => {
    if (type !== "D") return { channel: display_name?.trim() || name };
    const other = otherUser(name);
    return { channel: await username(other), avatar: await avatar(other) };
  };
  const channel = cached((id) => client.getChannel(id));
  const owner = JSON.stringify([url, me.id]);
  const store = database.account(owner);
  const channelOf = cached(async (id) => describe(await channel(id)));
  const { forName: emojiImage, forPost: emojis, forPicker: reactionEmojis } = customEmojis(client);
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
  const quotedIn = new Map<string, Set<string>>();
  const linked = cached((id) => client.getPost(id));
  const loadQuote = async (id: string): Promise<Quote> => {
    const quoted = await linked(id).catch((error: unknown) => {
      if (error instanceof ClientError && error.status_code === 403) return "forbidden";
      if (
        (error instanceof ClientError && error.status_code === 404) ||
        (error instanceof GatewaySessionError && error.status === 404)
      )
        return "not-found";
      throw error;
    });
    if (typeof quoted === "string") return { id, origin: url, unavailable: quoted };
    if (quoted.delete_at) return { id, origin: url, unavailable: "not-found" };
    const author = await userById(quoted.user_id);
    return {
      id,
      origin: url,
      channelId: quoted.channel_id,
      user: fullName(author),
      username: author.username,
      avatar: await avatar(quoted.user_id),
      text: postText(quoted),
      emojis: await emojis(quoted),
      channel: (await channelOf(quoted.channel_id)).channel,
    };
  };
  const quotes = async (post: Post) => {
    const found = await Promise.all(
      permalinks(postText(post), url).map((id) => {
        const locations = quotedIn.get(id) ?? new Set<string>();
        locations.add(post.channel_id);
        locations.add(post.root_id || post.id);
        quotedIn.set(id, locations);
        return loadQuote(id).catch((error) => {
          log.error("mattermost", "quote", { error });
          return undefined;
        });
      }),
    );
    return found.filter((quote) => quote !== undefined);
  };
  const statusOf = async (user: UserProfile) => {
    const shown = customStatus(user.props?.customStatus);
    return shown && { ...shown, emojiSrc: shown.emoji ? await emojiImage(shown.emoji) : undefined };
  };
  const toProfile = async (
    user: UserProfile,
    { status, dnd_end_time }: UserStatus,
    includeAvatar = true,
  ): Promise<Profile> => {
    const [avatarSrc, shown] = await Promise.all([
      includeAvatar ? avatar(user.id) : undefined,
      statusOf(user),
    ]);
    return {
      id: user.id,
      name: fullName(user),
      username: user.username,
      position: user.position || undefined,
      email: user.is_bot ? undefined : user.email || undefined,
      timeZone: timeZone(user.timezone),
      avatar: avatarSrc,
      status: status as Status,
      dndUntil: status === "dnd" && dnd_end_time ? dnd_end_time * 1000 : undefined,
      customStatus: shown,
    };
  };
  // Fetched afresh each time: the status changes on the server, by other clients and by itself.
  const profile = async () =>
    toProfile(...(await Promise.all([client.getMe(), client.getStatus(me.id)])));
  // The channel to post replies in, by id of every thread listed so far.
  const channels = new Map<string, string>();
  // Ids of the channels whose posts show by channel: direct and group messages listed, and any opened.
  const direct = new Set<string>();
  const shownRoots = new Set<string>();
  const postLocations = new Map<string, string[]>();
  // Direct message channels show up under every team.
  const myChannels = async () => {
    const lists = await Promise.all(teams.map((team) => client.getMyChannels(team.id)));
    return [...new Map(lists.flat().map((c) => [c.id, c])).values()];
  };
  let searchMembership: { expires: number; channels: Promise<ServerChannel[]> } | undefined;
  const joinedChannels = () => {
    if (searchMembership && Date.now() < searchMembership.expires) return searchMembership.channels;
    const request = client.getAllTeamsChannels();
    searchMembership = { expires: Date.now() + 30_000, channels: request };
    request.catch(() => {
      if (searchMembership?.channels === request) searchMembership = undefined;
    });
    return request;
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

  const toMessage = async (post: Post): Promise<Message> => {
    const author = await userById(post.user_id);
    postLocations.set(post.id, [post.channel_id, post.root_id || post.id]);
    const type = post.props?.type || post.type;
    const meeting =
      type === "meeting" || type === "custom_jitsi" || type === "custom_meetzone_call"
        ? (parseMeetingLink(post.props?.meeting_link) ?? parseMeetingLink(post.props?.meeting_url))
        : undefined;
    const title = [post.props?.meeting_topic, post.props?.default_meeting_topic]
      .find((value): value is string => typeof value === "string" && value.trim() !== "")
      ?.trim();
    return {
      id: post.id,
      channelId: post.channel_id,
      user: fullName(author),
      username: author.username,
      customStatus: await statusOf(author).catch(() => undefined),
      avatar: await avatar(post.user_id),
      at: post.create_at,
      text: post.message,
      meeting: meeting && { ...meeting, title },
      edited: post.edit_at > 0,
      bot: post.props?.from_bot === "true" || post.props?.from_webhook === "true",
      attachments: meeting && type === "custom_meetzone_call" ? [] : postAttachments(post),
      emojis: await emojis(post),
      files: await files(post),
      reactions: await reactions(post),
      myReactions: post.metadata?.reactions
        ?.filter(({ user_id }) => user_id === me.id)
        .map(({ emoji_name }) => emoji_name),
      quotes: await quotes(post),
    };
  };

  const toThread = async (
    { id, post, reply_count, last_reply_at, last_viewed_at }: UserThreadWithPost,
    { space, settled, unread }: Place & { unread: boolean },
  ): Promise<Thread> => {
    channels.set(id, post.channel_id);
    return {
      id,
      space,
      settled,
      unread,
      lastViewedAt: last_viewed_at,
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
    mention: thread.unread_mentions > 0 ? { channelId: thread.post.channel_id } : undefined,
  });
  const teamIds = teams.map((team) => team.id);

  const drain = async (
    teamId: string,
    filter: { since?: number; unread?: boolean; deleted?: boolean },
  ) => {
    const found: UserThreadWithPost[] = [];
    for (let before: string | undefined; ;) {
      // oxlint-disable-next-line no-await-in-loop -- each page starts where the last one ended
      const { threads } = await client.getUserThreads(me.id, teamId, {
        ...filter,
        before,
        perPage: pageSize,
      });
      found.push(...threads);
      if (threads.length < pageSize) return found;
      before = threads.at(-1)!.id;
    }
  };
  let closed = false;
  const dialogs = botDialogs((request) => {
    if (!closed) onDialog?.(request);
  });
  let lastSync: number | undefined;
  let changedDuringSync: Set<string> | undefined;
  const current = (id: string, filed: Filed) => {
    const row = store.thread(id);
    return (
      !closed &&
      row?.data === filed.data &&
      row.space === filed.space &&
      row.settled === filed.settled
    );
  };
  const remember = (id: string) => changedDuringSync?.add(id);
  const removeThread = (id: string) => {
    remember(id);
    if (!closed && store.removeThread(id)) onSynced({ threads: [], removed: [id] });
  };
  const publishThread = async (raw: UserThreadWithPost, filed: Filed) => {
    const thread = await toThread(raw, filed);
    if (current(thread.id, filed)) onThread(thread);
  };
  const publishRows = async (rows: Map<string, Filed>, removed = new Set<string>()) => {
    const threads = await Promise.all(
      [...rows].map(async ([id, filed]) => {
        try {
          return await toThread(JSON.parse(filed.data), filed);
        } catch (error) {
          log.error("mattermost", "sync thread details", { id, error });
          return undefined;
        }
      }),
    );
    if (!closed)
      onSynced({
        threads: threads.filter(
          (thread): thread is Thread =>
            thread !== undefined && current(thread.id, rows.get(thread.id)!),
        ),
        removed: [...removed].filter((id) => !store.thread(id)),
      });
  };
  // REST pages and live events can overlap. Keep the live state of any thread touched during a scan.
  const syncThreads = async (catchUp: boolean, publish: boolean) => {
    const changed = new Set<string>();
    changedDuringSync = changed;
    const started = Date.now();
    try {
      const recent = catchUp
        ? (
            await Promise.all(
              teamIds.map((teamId) => {
                const since = lastSync ?? store.horizon(teamId)?.synced;
                // Allow for a difference between the server's clock and this machine's clock.
                return since === undefined
                  ? []
                  : drain(teamId, { since: Math.max(1, since - 600_000), deleted: true });
              }),
            )
          ).flat()
        : [];
      const unread = (
        await Promise.all(teamIds.map((teamId) => drain(teamId, { unread: true })))
      ).flat();
      if (closed) return;
      const rows = new Map<string, Filed>();
      const removed = new Set<string>();
      for (const thread of new Map([...recent, ...unread].map((t) => [t.id, t])).values()) {
        if (changed.has(thread.id)) continue;
        if (thread.post.delete_at) {
          if (store.removeThread(thread.id)) removed.add(thread.id);
        } else {
          rows.set(thread.id, store.saveThread(stored(thread)));
        }
      }
      for (const filed of store.readAllBut([...changed, ...unread.map((thread) => thread.id)])) {
        rows.set((JSON.parse(filed.data) as UserThreadWithPost).id, filed);
      }
      if (catchUp) {
        lastSync = started;
        for (const teamId of teamIds) {
          const horizon = store.horizon(teamId);
          if (horizon) store.setHorizon(teamId, { ...horizon, synced: started });
        }
      }
      if (publish) await publishRows(rows, removed);
    } finally {
      changedDuringSync = undefined;
    }
  };
  await syncThreads(true, false);

  // Bun's WebSocket takes headers, so the upgrade request passes the gateway too, with the cookie as
  // fresh as the last API request left it; the shared DOM typings hide that overload.
  let transport: WebSocket | undefined;
  const socket = new WebSocketClient({
    clientPingInterval: 15_000,
    maxWebSocketRetryTime: 15_000,
    newWebSocketFn: (socketUrl) =>
      (transport = new WebSocket(socketUrl, {
        headers: session.headers(),
      } satisfies Bun.WebSocketOptions as never)),
  });
  let connectionId = "";
  let channelRefresh: ReturnType<typeof setTimeout> | undefined;
  let unreadRefresh: ReturnType<typeof setTimeout> | undefined;
  let refreshPending = false;
  let catchUpPending = false;
  const queueSync = (catchUp = false, delay = 150) => {
    refreshPending = true;
    catchUpPending ||= catchUp;
    if (closed || changedDuringSync || unreadRefresh !== undefined) return;
    unreadRefresh = setTimeout(async () => {
      unreadRefresh = undefined;
      const recover = catchUpPending;
      refreshPending = catchUpPending = false;
      try {
        await syncThreads(recover, true);
      } catch (error) {
        log.error("mattermost", "sync threads", { error });
        queueSync(recover, 3000);
      }
      if (refreshPending) queueSync();
    }, delay);
  };
  // A mention may arrive as both a post and a thread update.
  const channelsChanged = () => {
    if (closed || channelRefresh !== undefined) return;
    channelRefresh = setTimeout(() => {
      channelRefresh = undefined;
      onChannelsChanged();
    }, 150);
  };
  let reconnecting = false;
  const resume = () => {
    if (closed) return;
    searchMembership = undefined;
    channelsChanged();
    queueSync(true);
  };
  const connected = () => {
    reconnecting = false;
    linked.clear();
    onPostsChanged();
    resume();
  };
  // Registering this listener also enables connection id tracking and sequence resets in the SDK.
  socket.addMissedMessageListener(connected);
  socket.addReconnectListener(() => {
    reconnecting = true;
    // A successful resume can replay events without a hello. A pong confirms authentication.
    socket.ping((response) => {
      if (reconnecting && response.status === "OK") connected();
    });
  });
  socket.addCloseListener(() => {
    if (closed || !(etc || antibot)) return;
    // REST can refresh a gateway cookie. A rejected WebSocket upgrade cannot.
    client.getMe().catch((error) => log.debug("mattermost", "refresh gateway session", { error }));
  });
  const delivering = new Map<string, symbol>();
  const postChanged = async (post: Post, deleted: boolean) => {
    if (closed) return;
    delivering.delete(post.id);
    linked.invalidate(post.id);
    onPostsChanged([
      ...new Set([post.channel_id, post.root_id || post.id, ...(quotedIn.get(post.id) ?? [])]),
    ]);
    if (deleted) {
      postLocations.delete(post.id);
      if (!post.root_id) {
        shownRoots.delete(post.id);
        removeThread(post.id);
      }
      queueSync();
    } else if (!post.root_id) {
      const row = store.thread(post.id);
      if (row) {
        const raw: UserThreadWithPost = JSON.parse(row.data);
        if (post.edit_at > (raw.post.edit_at ?? 0)) {
          remember(post.id);
          raw.post = post;
          await publishThread(raw, store.saveThread(stored(raw)));
        }
      }
    }
  };
  // The library's event enum is a const enum, which this build can't import; match on the wire names.
  socket.addMessageListener(async (message) => {
    if (closed) return;
    const { event, data } = message as {
      event: string;
      data: Record<string, string>;
    };
    log.debug("mattermost", event);
    try {
      if (event === "hello") {
        const first = connectionId === "";
        connectionId = data.connection_id ?? "";
        // Also cover the gap between the initial REST reads and the first socket connection.
        if (first || reconnecting) connected();
      } else if (event === "open_dialog") {
        dialogs.received(data);
      } else if (event === "ephemeral_message") {
        const post: Post = JSON.parse(data.post!);
        const shown = await toMessage(post);
        if (!closed) onMessage(post.root_id || post.channel_id, { ...shown, ephemeral: true });
      } else if (event === "posted") {
        const post: Post = JSON.parse(data.post!);
        if (
          data.channel_type === "D" ||
          data.channel_type === "G" ||
          (data.mentions && (JSON.parse(data.mentions) as string[]).includes(me.id))
        )
          channelsChanged();
        const known = channels.has(post.root_id) || direct.has(post.channel_id);
        if (!known || post.type.startsWith("system_")) return;
        if (!post.root_id) shownRoots.add(post.id);
        else if (shownRoots.has(post.root_id)) onPostsChanged([post.channel_id]);
        if (post.root_id && !store.thread(post.root_id)) onPostsChanged([post.root_id]);
        const delivery = Symbol();
        delivering.set(post.id, delivery);
        try {
          const shown = await toMessage(post);
          if (!closed && delivering.get(post.id) === delivery)
            onMessage(post.root_id || post.channel_id, shown);
        } finally {
          if (delivering.get(post.id) === delivery) delivering.delete(post.id);
        }
      } else if (event === "post_edited" || event === "post_deleted") {
        await postChanged(JSON.parse(data.post!), event === "post_deleted");
      } else if (event === "reaction_added" || event === "reaction_removed") {
        const { post_id }: Reaction = JSON.parse(data.reaction!);
        const locations = postLocations.get(post_id);
        if (locations) onPostsChanged(locations);
      } else if (event === "thread_updated") {
        // Fires for followed threads only, on every reply, so it is also how new threads arrive.
        const thread: UserThreadWithPost = JSON.parse(data.thread!);
        if (thread.post.delete_at) {
          removeThread(thread.id);
          return;
        }
        remember(thread.id);
        const filed = store.saveThread(stored(thread));
        if (thread.unread_mentions || Number(data.previous_unread_mentions)) channelsChanged();
        await publishThread(thread, filed);
      } else if (event === "thread_read_changed") {
        // The user read the thread, here or in another client.
        if (!data.thread_id) {
          queueSync();
          return;
        }
        const mentions =
          data.unread_mentions === undefined ? undefined : Number(data.unread_mentions);
        remember(data.thread_id);
        const filed = store.read(data.thread_id, Number(data.timestamp), mentions);
        channelsChanged();
        if (filed) await publishThread(JSON.parse(filed.data), filed);
        else queueSync();
      } else if (
        event === "user_added" ||
        event === "user_removed" ||
        event === "channel_created" ||
        event === "channel_deleted" ||
        event === "channel_updated" ||
        event === "channel_restored" ||
        event === "direct_added" ||
        event === "group_added"
      ) {
        searchMembership = undefined;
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
  socket.initialize(`${url.replace(/^http/, "ws")}/api/v4/websocket`, token);

  const postDestination = async (id: string): Promise<ChatDestination> => {
    const post = await client.getPost(id);
    if (post.type.startsWith("system_")) throw new Error("The linked message is unavailable.");
    const { channel: name } = await channelOf(post.channel_id);
    return {
      kind: "thread",
      id: post.root_id || post.id,
      name: `~${name}`,
      messageId: post.id,
    };
  };
  const channelDestination = async (found: ServerChannel): Promise<ChatDestination> => {
    const destination = await toChannel(found);
    return {
      kind: "channel",
      id: destination.id,
      name: `${destination.direct ? "@" : "~"}${destination.name}`,
    };
  };
  const savedIds = async () =>
    ((await client.getUserPreferences(me.id)) ?? [])
      .filter(({ category }) => category === "flagged_post")
      .map(({ name }) => name);
  const teamNames = new Map(teams.map((team) => [team.id, team.display_name || team.name]));
  return {
    resume,
    asks: store.asks,
    ask: store.ask,
    ...calendar((path, options) => authenticatedRequest(url + path, options), me.email),
    meetingRoom: async (href: string) => {
      const meeting = parseMeetingLink(href);
      if (!meeting || !parseMeetingLink(`${url}/meet/${meeting.id}`))
        throw new Error("Sign in to ChatZone in Horse to connect to this meeting.");
      const response = await session.fetch(`${url}/api/v4/meetzone/auth/${meeting.id}`, {
        headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok)
        throw new Error(`ChatZone refused the meeting request (HTTP ${response.status}).`);
      const data = (await response.json().catch(() => null)) as { token?: unknown } | null;
      if (typeof data?.token !== "string" || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(data.token))
        throw new Error("ChatZone did not return a meeting token.");
      if (closed) throw new Error("The ChatZone session has changed. Rejoin the meeting.");
      return meetings.open(href, data.token);
    },
    search: (query: string) =>
      searchMattermost(client, query, { joinedChannels, person: toMentionUser, teamNames }),
    searchValues: (query: SearchValueQuery) =>
      suggestSearchValues(client, query, { joinedChannels, teamNames }),
    savedIds,
    setSaved: async ({ ids, saved }: SaveMessages) => {
      const preferences = ids.map((name) => ({
        user_id: me.id,
        category: "flagged_post",
        name,
        value: "true",
      }));
      if (saved) await client.savePreferences(me.id, preferences);
      else await client.deletePreferences(me.id, preferences);
    },
    savedMessages: async (offset: number): Promise<SavedMessagePage> => {
      // The flagged-post endpoint uses its page parameter as a row offset.
      const { order, posts } = await client.getFlaggedPosts(me.id, "", "", offset, pageSize);
      const next = offset + pageSize;
      // Permissions can shrink a page after the query. The flag count bounds the remaining offsets.
      const more = order.length === pageSize || (await savedIds()).length > next;
      const messages = await Promise.all(
        order
          .map((id) => posts[id])
          .filter((post) => post !== undefined)
          .filter((post) => !post.delete_at && !post.type.startsWith("system_"))
          .map(async (post) => {
            const [user, source, images] = await Promise.all([
              username(post.user_id).catch(() => "Unknown author"),
              channelOf(post.channel_id).catch(() => undefined),
              emojis(post),
            ]);
            return {
              id: post.id,
              user,
              at: post.create_at,
              text:
                postText(post).trim() ||
                post.metadata?.files?.map(({ name }) => name).join(", ") ||
                (post.file_ids?.length ? "Attachment" : "Message"),
              emojis: images,
              channel: source?.channel,
            };
          }),
      );
      return { messages, nextOffset: more ? next : undefined };
    },
    openSearchResult: async ({ kind, id }: SearchTarget): Promise<ChatDestination> => {
      if (kind === "person") {
        const found = await client.createDirectChannel([me.id, id]);
        searchMembership = undefined;
        channelsChanged();
        return channelDestination(found);
      }
      if (kind === "channel") {
        await client.getMyChannelMember(id);
        return channelDestination(await channel(id));
      }
      return postDestination(id);
    },
    resolveLink: async (href: string): Promise<ChatDestination> => {
      const link = parseChatLink(href, url);
      if (!link) throw new Error("Expected a link to this Mattermost server.");
      if ("postId" in link) return postDestination(link.postId);

      let found: ServerChannel | undefined;
      if (link.direct) {
        const user = link.name.startsWith("@")
          ? await client.getUserByUsername(link.name.slice(1))
          : undefined;
        found = (await myChannels()).find((candidate) =>
          user
            ? candidate.type === "D" && otherUser(candidate.name) === user.id
            : (candidate.type === "D" || candidate.type === "G") &&
              (candidate.id === link.name || candidate.name === link.name),
        );
      } else {
        found = await client.getChannelByNameAndTeamName(link.team, link.name);
      }
      if (!found) throw new Error("The linked channel is unavailable.");
      return channelDestination(found);
    },
    retryQuote: async (href: string) => {
      const link = parsePermalink(href);
      if (link?.origin !== url) throw new Error("Expected a link to a message on this server.");
      linked.invalidate(link.id);
      return loadQuote(link.id);
    },
    /** A page of the threads filed at the place, newest first. */
    threads: async (query: Place & { cursor?: string }): Promise<ThreadPage> => {
      const page = await store.threads(
        teamIds,
        query,
        async (teamId, before) => {
          const { threads } = await client.getUserThreads(me.id, teamId, {
            before,
            perPage: pageSize,
          });
          return {
            threads: threads.map(stored),
            before: threads.length === pageSize ? threads.at(-1)!.id : null,
          };
        },
        publishRows,
      );
      return {
        threads: await Promise.all(page.threads.map((t) => toThread(JSON.parse(t.data), t))),
        cursor: page.cursor,
      };
    },
    /** Marks only replies already loaded by the view read. */
    read: async (threadId: string, through: number) => {
      const unread = store.unreadThread(threadId);
      if (!unread) return null;
      const { post } = JSON.parse(unread.data) as UserThreadWithPost;
      const { team_id } = await channel(post.channel_id);
      const currentUnread = store.unreadThread(threadId);
      if (!currentUnread || closed) return null;
      const thread: UserThreadWithPost = JSON.parse(currentUnread.data);
      if (through < thread.last_reply_at) return null;
      // Direct messages belong to no team; any of the user's teams reaches them.
      const { last_viewed_at, unread_mentions } = await client.updateThreadReadForUser(
        me.id,
        team_id || teamIds[0]!,
        threadId,
        through,
      );
      remember(threadId);
      const latest = store.thread(threadId);
      if (!latest || closed) return null;
      const raw: UserThreadWithPost = JSON.parse(latest.data);
      // A WebSocket read or mark-unread can arrive while the request is in flight.
      const filed =
        raw.last_viewed_at === thread.last_viewed_at
          ? store.read(threadId, last_viewed_at, unread_mentions)
          : latest;
      if (!filed) return null;
      const updated = await toThread(JSON.parse(filed.data), filed);
      return current(threadId, filed) ? updated : null;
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
    counts: () => {
      const counts = store.counts();
      if (teamIds.every((id) => store.horizon(id)?.before === null)) return counts;
      return {
        ...counts,
        [guest]: { ...(counts[guest] ?? { open: 0, settled: 0, unread: 0 }), openPartial: true },
      };
    },
    recordThreadOpen: (id: string) => database.recordThreadOpen(owner, id),
    frequentThreads: async () => {
      const results = await Promise.allSettled(
        database.frequentThreadIds(owner).map(async (id) => {
          const row = store.thread(id);
          // Links and search can open threads outside the user's filed threads.
          const post = row ? (JSON.parse(row.data) as UserThreadWithPost).post : await linked(id);
          const { channel: name } = await channelOf(post.channel_id);
          return { id, channel: name, text: postText(post), emojis: await emojis(post) };
        }),
      );
      return results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : []));
    },
    spaceRules: (rules?: SpaceRule[]) => store.spaceRules(rules),
    spaces: (change?: SpaceChange) => store.spaces(change),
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
      const replies = store.threadMentions();
      const listed = await Promise.all(
        unique.map(async (item) => {
          const member = byChannel.get(item.id);
          return Object.assign(await toChannel(item), {
            slug: item.type === "O" || item.type === "P" ? item.name : undefined,
            kind: channelKinds[item.type],
            team: teamNames.get(item.team_id),
            header: item.header,
            purpose: item.purpose,
            lastViewedAt: member?.last_viewed_at,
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
      for (const post of page) shownRoots.add(post.id);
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
      const before = cursor ? undefined : store.thread(threadId);
      // Newest replies first; every page brings the root post along too.
      const result = await client
        .getPaginatedPostThread(threadId, {
          direction: "up",
          perPage: pageSize,
          fromPost: from?.id,
          fromCreateAt: from?.at,
        })
        .catch((error: unknown) => {
          if (error instanceof ClientError && error.status_code === 404) return undefined;
          throw error;
        });
      if (!result) {
        removeThread(threadId);
        return { messages: [] };
      }
      const { posts, order, has_next } = result;
      const root = posts[threadId];
      if (root && !cursor && !closed) {
        channels.set(threadId, root.channel_id);
        const row = store.thread(threadId);
        if (row && row.data === before?.data) {
          const raw: UserThreadWithPost = JSON.parse(row.data);
          const edited = root.edit_at > (raw.post.edit_at ?? 0);
          if (edited || root.reply_count !== raw.reply_count) {
            remember(threadId);
            if (edited) raw.post = root;
            raw.reply_count = root.reply_count;
            await publishThread(raw, store.saveThread(stored(raw)));
          }
        }
      }
      const page = order.map((id) => posts[id]!).sort((a, b) => a.create_at - b.create_at);
      const oldest = order.findLast((id) => id !== threadId);
      // Mattermost repeats the root on every page. Only show it beside its actual first reply.
      const more = has_next && oldest;
      const messages = await Promise.all(
        page
          .filter((post) => !(more && post.id === threadId) && !post.type.startsWith("system_"))
          .map(toMessage),
      );
      const filed = root && store.thread(threadId);
      return {
        messages,
        thread: root && {
          lastViewedAt: filed
            ? (JSON.parse(filed.data) as UserThreadWithPost).last_viewed_at
            : undefined,
          replies: root.reply_count,
          rootText: postText(root),
          place: filed && { space: filed.space, settled: filed.settled },
        },
        cursor: more ? JSON.stringify({ id: oldest, at: posts[oldest]!.create_at }) : undefined,
      };
    },
    canSchedule: async () => (await client.getClientConfig()).ScheduledPosts === "true",
    submitDialog: async ({ request, submission, cancelled }: DialogAnswer) => {
      const { channelId, dialog, post_id } = request;
      const team_id = (await channel(channelId)).team_id || teamIds[0] || "";
      return client.submitInteractiveDialog({
        channel_id: channelId,
        team_id,
        user_id: me.id,
        url: request.url,
        callback_id: dialog.callback_id ?? "",
        state: dialog.state ?? "",
        submission,
        cancelled,
        ...(post_id && { post_id }),
      });
    },
    postAction: async (action: PostAction) => {
      switch (action.type) {
        case "button": {
          const channelId = postLocations.get(action.id)?.[0];
          const result = await client.doPostActionWithCookie(
            action.id,
            action.actionId,
            action.cookie ?? "",
            action.selectedOption,
          );
          if (result?.trigger_id && channelId) dialogs.triggered(result.trigger_id, channelId);
          break;
        }
        case "edit": {
          const post = await client.patchPost({ id: action.id, message: action.text });
          await postChanged(post, false).catch((error) =>
            log.error("mattermost", "edited post", { error }),
          );
          break;
        }
        case "delete": {
          const post = await client.getPost(action.id);
          await client.deletePost(action.id);
          await postChanged(post, true);
          break;
        }
        case "react": {
          const react = action.active ? client.addReaction : client.removeReaction;
          await react(me.id, action.id, action.emoji);
          const locations = postLocations.get(action.id);
          if (!closed && locations) onPostsChanged(locations);
          break;
        }
      }
    },
    reactionEmojis,
    download: async (id: string) => {
      const response = await session.fetch(client.getFileUrl(encodeURIComponent(id), 0), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error(`Could not download the file (HTTP ${response.status}).`);
      return response;
    },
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
      return Promise.all([...users, ...out_of_channel].map(toMentionUser));
    },
    mention: async (handle: string): Promise<MentionTarget> => {
      const name = handle.toLowerCase();
      const user = await client.getUserByUsername(name).catch((error: unknown) => {
        if (error instanceof ClientError && error.status_code === 404) return null;
        throw error;
      });
      if (user) {
        const [status, vacation] = await Promise.all([
          client.getStatus(user.id),
          chatZone && !user.is_bot ? onVacation(user.id).catch(() => undefined) : undefined,
        ]);
        return { ...(await toProfile(user, status, false)), onVacation: vacation };
      }

      let group = chatZone ? await directoryGroup(name).catch(() => undefined) : undefined;
      if (!group) {
        const groups = await client.searchGroups({
          q: name,
          filter_allow_reference: true,
          include_member_count: true,
        });
        group = groups.find((candidate) => candidate.name.toLowerCase() === name);
      }
      if (!group) throw new Error(`Mention not found: @${handle}`);

      const { props, managed_by } = group;
      const main = props?.team_group;
      const [team, members] = await Promise.all([
        main ? directoryGroup(main).catch(() => undefined) : undefined,
        client.getProfilesInGroup(group.id, 0, 100).catch((error) => {
          log.error("mattermost", "group members", { error });
          return undefined;
        }),
      ]);
      const link = props?.link && URL.parse(props.link);
      return {
        handle: group.name,
        name: group.display_name || group.name,
        description: group.description,
        mainGroup: main ? { handle: main, name: team?.display_name } : undefined,
        managedBy:
          props?.managed_by_display_name ||
          (managed_by && managed_by.charAt(0).toUpperCase() + managed_by.slice(1)),
        managementUrl: link && link.protocol === "https:" ? link.href : undefined,
        owners: props?.team_owners,
        hierarchy: props?.hierarchy,
        memberCount: group.member_count ?? members?.length ?? 0,
        members: members?.map((member) => ({ username: member.username, name: fullName(member) })),
      };
    },
    close: () => {
      closed = true;
      meetings.close();
      clearTimeout(channelRefresh);
      clearTimeout(unreadRefresh);
      socket.close();
      if (transport) {
        transport.onclose = null;
        transport.onmessage = null;
      }
      // The SDK closes only sockets that finished opening.
      if (transport?.readyState === WebSocket.CONNECTING) transport.close();
    },
  };
}
