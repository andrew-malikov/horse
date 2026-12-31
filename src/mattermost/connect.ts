import { threadMutes } from "./thread-mutes";
import { inProgress, type RoutingEvent, type RoutingResult } from "@domain/routing";
import { filePreviews } from "../files/previews";
import { typingUsers } from "./typing";
import { ClientError } from "@mattermost/client";
import type { ChannelMembership, ServerChannel } from "@mattermost/types/channels";
import { PostPriority, type Post, type PostList } from "@mattermost/types/posts";
import type { Reaction } from "@mattermost/types/reactions";
import type { UserThreadWithPost } from "@mattermost/types/threads";
import { CustomStatusDuration, type UserProfile, type UserStatus } from "@mattermost/types/users";

import { parseMeetingLink, type MeetingAction, type MeetingResult } from "@domain/meeting";
import { openRoom, enableGuests } from "../jitsi/room";
import type { SearchPage, SearchTarget, SearchValueQuery } from "@domain/search";
import { isChatZone, type Connection } from "@domain/settings";
import { guest, parseChatLink, parsePermalink } from "@domain/thread";
import type {
  Category,
  Channel,
  ChannelMute,
  ChatDestination,
  MentionUser,
  Message,
  MessageNotification,
  MessagePage,
  Place,
  ThreadPlacement,
  PostAction,
  CustomStatusChange,
  Profile,
  Reply,
  Upload,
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
import { destinations, mentionReader, routingPrompt, type Classify } from "./routing";
import { organizer } from "./organize";
import { categorize, mergeCategoryOrder, teamCategoryOrder } from "./categories";
import { postText } from "./attachments";
import { chatZoneSchedules, schedules } from "./scheduled";
import { searchMattermost, suggestSearchValues } from "./search";
import { log } from "../log";
import type { Filed, openStore, Stored } from "../storage/store";

import { isSystemPost, postReader, visiblePost } from "./posts";
import { liveUpdates } from "./live-updates";
import { UploadForm, type Transfer } from "./upload";
import { createClient, plainFetch } from "./session";
import { userPresence } from "./presence";
import { directory, fullName, userProfiles, userStatus } from "./directory";

const pageSize = 30;

const isDirect = (type?: string) => type === "D" || type === "G";
const conversationId = (post: Post) => post.root_id || post.channel_id;
const chronological = ({ order, posts }: PostList) =>
  order.map((id) => posts[id]!).sort((a, b) => a.create_at - b.create_at);

function threadDetails(root: Post, filed?: Filed): MessagePage["thread"] {
  return {
    lastViewedAt: filed ? (JSON.parse(filed.data) as UserThreadWithPost).last_viewed_at : undefined,
    replies: root.reply_count,
    rootAuthorId: root.user_id,
    rootText: postText(root),
    place: filed && {
      space: filed.space,
      settled: filed.settled,
      keepOpen: filed.keepOpen,
      pinned: filed.pinned,
    },
  };
}

function postMetadata(priority: Reply["priority"]) {
  if (!priority) return;
  return {
    priority: { priority: priority === "urgent" ? PostPriority.URGENT : PostPriority.IMPORTANT },
    embeds: [],
    emojis: [],
    files: [],
    images: {},
  };
}

// Collapsed threads count top-level posts separately. Older servers only send totals.
function channelActivity(
  item: ServerChannel,
  member: ChannelMembership | undefined,
  replyMentions: number,
) {
  const posts = item.total_msg_count_root ?? item.total_msg_count;
  const read = member && (member.msg_count_root ?? member.msg_count);
  return {
    lastViewedAt: member?.last_viewed_at,
    unread: read !== undefined && posts > read,
    mentions: (member?.mention_count_root ?? member?.mention_count ?? 0) + replyMentions,
    muted: member?.notify_props?.mark_unread === "mention",
  };
}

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

type Host = {
  classify?: Classify;
  socket: (url: string, headers: HeadersInit) => WebSocket;

  escapeHTML: (text: string) => string;
};

/**
 * Lists the threads the user follows from the store, which it fills from the server and keeps
 * current over the websocket.
 */
export async function connectMattermost(
  { socket: openSocket, escapeHTML, classify }: Host,
  connection: Connection,
  database: ReturnType<typeof openStore>,
  onThread: (thread: Thread) => void,
  onMessage: (threadId: string, message: Message) => void,
  onPostsChanged: (ids?: string[]) => void,
  onSynced: (update: { threads: Thread[]; removed: string[] }) => void,
  onChannelsChanged: () => void,
  onSession: (session: string) => void,
  onDialog?: (request: BotDialog) => void,
  onNotification?: (notification: MessageNotification) => void,
  onConnection?: (online: boolean) => void,
  onTyping?: (typing: Record<string, string[]>) => void,
  onRouting?: (event: RoutingEvent) => void,
  onPresence?: (statuses: Record<string, Status>) => void,
) {
  const { token, session: etc, antibot } = connection;
  const { url, client, session, authenticatedRequest } = createClient(connection, onSession);
  const [me, teams] = await Promise.all([client.getMe(), client.getMyTeams()]);
  if (typeof me?.id !== "string" || !me.id)
    throw new Error("Mattermost could not verify this session.");
  const userById = userProfiles(client);
  userById.set(me.id, me);
  const username = cached(async (id) => fullName(await userById(id)));
  const download = (id: string, options: RequestInit = {}) =>
    authenticatedRequest(client.getFileUrl(encodeURIComponent(id), 0), options);
  const previews = filePreviews(download);
  // Only mounted images cross the network. Keep the message RPC independent of their size.
  const image = (src: string) =>
    previews.image(src, (options) => authenticatedRequest(src, options));
  const avatar = (id: string) => (id ? image(client.getProfilePictureUrl(id, 0)) : undefined);
  async function uploadFiles(channel_id: string, uploads: readonly Upload[], transfer?: Transfer) {
    if (!uploads.length) return [];
    transfer?.signal.throwIfAborted();
    const blobs = await Promise.all(
      uploads.map(async ({ data }) => (await plainFetch(data)).blob()),
    );
    const form = transfer
      ? new UploadForm(
          transfer,
          blobs.reduce((size, blob) => size + blob.size, 0),
        )
      : new FormData();
    form.append("channel_id", channel_id);
    blobs.forEach((blob, i) => form.append("files", blob, uploads[i]!.name));
    return (await client.uploadFile(form)).file_infos;
  }
  const toMentionUser = async (user: UserProfile): Promise<MentionUser> => ({
    id: user.id,
    name: fullName(user),
    username: user.username,
    avatar: avatar(user.id),
  });
  // A direct message channel is named after both user ids; it shows as the other user.
  const otherUser = (name: string) => name.split("__").find((userId) => userId !== me.id) ?? me.id;
  const describe = async ({ type, name, display_name }: ServerChannel) => {
    if (type !== "D") return { channel: display_name?.trim() || name };
    const other = otherUser(name);
    return { channel: await username(other), avatar: avatar(other) };
  };
  const channel = cached((id) => client.getChannel(id));
  const owner = JSON.stringify([url, me.id]);
  const addressedPosts = new Map<string, Post>();
  function routingReporter(raw: UserThreadWithPost) {
    const id = crypto.randomUUID();
    const title = raw.post.message?.trim().slice(0, 120) || "Thread";
    return (result: RoutingResult) => {
      if (closed) return;
      const event = { id, threadId: raw.id, title, at: Date.now(), ...result };
      if (!inProgress(event)) store.recordRouting(event);
      onRouting?.(event);
    };
  }
  let routing = Promise.resolve();
  let pending = Promise.resolve();
  const store = database.account(
    owner,
    (snapshot, unmatched, reopenAfter) => {
      const enabled = unmatched && snapshot.space === guest && database.routing().aiRouting;
      pending = pending
        .then(() => handleMention(snapshot, enabled, reopenAfter))
        .catch((error) => log.error("mattermost", "mention routing", { error }));
    },
    (row) => routingReporter(JSON.parse(row.data))({ status: "rule", space: row.space }),
  );
  const channelOf = cached(async (id) => describe(await channel(id)));
  const {
    quotes,
    toMessage,
    loadQuote,
    emojis,
    emojiImage,
    reactionEmojis,
    statusOf,
    linked,
    quotedIn,
    postLocations,
  } = postReader(client, url, me.id, {
    userById,
    username,
    avatar,
    channelOf,
    original: previews.preview,
    image,
  });
  async function sentMessage(sent: Post, uploaded: Awaited<ReturnType<typeof uploadFiles>>) {
    try {
      return await toMessage(
        uploaded.length && !sent.metadata?.files?.length
          ? { ...sent, metadata: { ...sent.metadata, files: uploaded } }
          : sent,
      );
    } catch (error) {
      // The post already exists. A failed preview or profile lookup must not prompt a resend.
      log.error("mattermost", "sent post details", { error });
      return {
        id: sent.id,
        authorId: me.id,
        user: fullName(me),
        avatar: avatar(me.id),
        username: me.username,
        text: sent.message,
        at: sent.create_at,
        files: uploaded.map(({ id, name }) => ({ id, name })),
      };
    }
  }
  const toProfile = async (
    user: UserProfile,
    { status, dnd_end_time }: UserStatus,
    includeAvatar = true,
  ): Promise<Profile> => {
    const shown = await statusOf(user);
    return {
      id: user.id,
      name: fullName(user),
      username: user.username,
      position: user.position || undefined,
      email: user.is_bot ? undefined : user.email || undefined,
      timeZone: timeZone(user.timezone),
      avatar: includeAvatar ? avatar(user.id) : undefined,
      status: status as Status,
      dndUntil: status === "dnd" && dnd_end_time ? dnd_end_time * 1000 : undefined,
      customStatus: shown,
    };
  };
  // Fetched afresh each time: the status changes on the server, by other clients and by itself.
  const profile = async () =>
    toProfile(...(await Promise.all([client.getMe(), userStatus(client, me.id)])));
  async function setStatus({ status, dndUntil }: { status: Status; dndUntil?: number }) {
    const updated = await client.updateStatus({
      user_id: me.id,
      status,
      manual: true,
      // Mattermost counts this one in seconds.
      dnd_end_time: dndUntil && Math.floor(dndUntil / 1000),
    });
    if (status === "dnd" && updated.status !== "dnd")
      throw new Error("Mattermost did not enable Do Not Disturb.");
    return toProfile(await client.getMe(), updated);
  }
  // The channel to post replies in, by id of every thread listed so far.
  const channels = new Map<string, string>();
  // Ids of the channels whose posts show by channel: direct and group messages listed, and any opened.
  const direct = new Set<string>();
  const shownRoots = new Set<string>();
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
    const directMessage = isDirect(c.type);
    if (directMessage) direct.add(c.id);
    return {
      id: c.id,
      name: shown.channel,
      avatar: shown.avatar,
      lastAt: c.last_post_at,
      direct: directMessage,
    };
  };

  const toThread = async (
    { id, post, reply_count, last_reply_at, last_viewed_at }: UserThreadWithPost,
    { space, settled, keepOpen, pinned, unread, tags, customTags }: Filed,
  ): Promise<Thread> => {
    channels.set(id, post.channel_id);
    return {
      id,
      space,
      settled,
      keepOpen,
      pinned,
      unread,
      tags: customTags ? [...new Set([...(tags ?? []), ...customTags])] : tags,
      lastViewedAt: last_viewed_at,
      ...(await channelOf(post.channel_id).catch((error: unknown) => {
        // Followed threads can outlive access to their channel.
        if (error instanceof ClientError && error.status_code === 403)
          return { channel: "Unavailable channel" };
        throw error;
      })),
      rootAuthorId: post.user_id,
      text: postText(post),
      emojis: await emojis(post),
      replies: reply_count,
      lastAt: Math.max(last_reply_at, post.create_at),
    } satisfies Thread;
  };

  const stored = (thread: UserThreadWithPost, activity = false): Stored => ({
    activityChannel: activity ? thread.post.channel_id : undefined,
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
  const chatZoneScheduler = isChatZone(url)
    ? chatZoneSchedules((path, options) => authenticatedRequest(url + path, options))
    : undefined;
  const syncMutes = isChatZone(url)
    ? threadMutes(
        store,
        me.id,
        async (id) => (await channel(id)).team_id || teamIds[0]!,
        (path, options) => authenticatedRequest(url + path, options),
        () => closed,
      )
    : () => {};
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
      JSON.stringify(row.tags) === JSON.stringify(filed.tags) &&
      JSON.stringify(row.customTags) === JSON.stringify(filed.customTags) &&
      row.pinned === filed.pinned &&
      row.keepOpen === filed.keepOpen &&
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
    if (!filed.settled) void syncMutes();
  };
  const readMention = mentionReader(client, me);
  async function handleMention(initial: Filed, enabled: boolean, reopenAfter?: number) {
    if (closed) return;
    const raw: UserThreadWithPost = JSON.parse(initial.data);
    const { id } = raw;
    const live = addressedPosts.get(id);
    addressedPosts.delete(id);
    const { tags, text, targeted } = await readMention(raw, live, reopenAfter);
    const row = store.thread(id);
    if (closed || !row) return;
    const latest: UserThreadWithPost = JSON.parse(row.data);
    const reopened =
      reopenAfter !== undefined && targeted && row.settled
        ? store.place(id, { space: row.space, settled: false })
        : undefined;
    // A newer mention owns the tags and routing, but this one can still reopen the thread.
    if (latest.unread_mentions > raw.unread_mentions) {
      if (reopened) await publishThread(latest, reopened);
      return;
    }
    store.tag(id, tags);
    if (reopened || tags.length || row.tags?.length) await publishThread(latest, store.thread(id)!);
    if (enabled && (!initial.settled || reopened)) queueRouting(raw, text);
  }
  function queueRouting(raw: UserThreadWithPost, text: string) {
    const report = routingReporter(raw);
    report({ status: "queued" });
    routing = routing
      .then(() => routeMention(raw, text, report))
      .catch((error) => {
        report({ status: "failed" });
        log.error("mattermost", "AI routing", { error });
      });
  }
  async function routeMention(
    raw: UserThreadWithPost,
    text: string,
    report: ReturnType<typeof routingReporter>,
  ) {
    const { id, post: root } = raw;
    const config = () => {
      const settings = database.routing();
      const now = store.thread(id);
      if (
        closed ||
        !settings.aiRouting ||
        now?.space !== "guest" ||
        now.settled ||
        JSON.parse(now.data).unread_mentions !== raw.unread_mentions ||
        store.spaceRules().some((r) => r.channelIds.includes(root.channel_id))
      )
        return;
      const spaces = destinations(store.spaces());
      return { ...settings, spaces };
    };
    const route = config();
    if (!route) return report({ status: "changed" });
    if (!classify || !route.spaces.length) return report({ status: "unconfigured" });
    report({ status: "running" });
    const { channel: channelName } = await channelOf(root.channel_id);
    if (JSON.stringify(config()) !== JSON.stringify(route)) return report({ status: "changed" });
    const choice = await classify(
      route,
      routingPrompt(route.spaces, channelName, root.message, text),
    );
    if (JSON.stringify(config()) !== JSON.stringify(route)) return report({ status: "changed" });
    if (!route.spaces.some((s) => s.id === choice))
      return report({ status: choice === "NONE" ? "none" : "invalid" });
    const moved = store.place(id, { space: choice, settled: false })!;
    report({ status: "moved", space: choice });
    await publishThread(JSON.parse(moved.data), moved).catch((error) =>
      log.error("mattermost", "publish routed thread", { error }),
    );
  }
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
    void syncMutes();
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
      const updates: Stored[] = [];
      const removed = new Set<string>();
      for (const thread of new Map([...recent, ...unread].map((t) => [t.id, t])).values()) {
        if (changed.has(thread.id)) continue;
        if (thread.post.delete_at) {
          if (store.removeThread(thread.id)) removed.add(thread.id);
        } else {
          updates.push(stored(thread, true));
        }
      }
      const rows = store.saveThreads(updates);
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
  store.autoSettle();
  void syncMutes();
  const delivering = new Map<string, symbol>();
  async function updateRoot(root: Post, row: Filed, source: "edit" | "page") {
    const raw: UserThreadWithPost = JSON.parse(row.data);
    const edited = root.edit_at > (raw.post.edit_at ?? 0);
    // An edit event can carry a stale reply count. Only refresh it from the thread page.
    const replies = source === "page" ? root.reply_count : raw.reply_count;
    if (!edited && replies === raw.reply_count) return;
    remember(root.id);
    if (edited) raw.post = root;
    raw.reply_count = replies;
    await publishThread(raw, store.saveThread(stored(raw)));
  }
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
      updates.queueSync();
    } else if (!post.root_id) {
      const row = store.thread(post.id);
      if (row) await updateRoot(post, row, "edit");
    }
  };

  const muted = cached(async (channelId) => {
    const member = await client.getChannelMember(channelId, me.id);
    return member.notify_props?.mark_unread === "mention";
  });

  const typing = typingUsers(username, onTyping);

  async function notify(post: Post, kind: MessageNotification["kind"], senderName?: string) {
    if (!onNotification || (await muted(post.channel_id)) || closed) return;
    const sender = await username(post.user_id).catch(() => senderName || "Someone");
    if (!closed)
      onNotification({
        sender,
        kind,
        text: postText(post).trim().slice(0, 240) || "Attachment",
        at: post.create_at,
        senderId: post.user_id,
        conversationId: conversationId(post),
        postId: post.id,
      });
  }

  async function deliver(post: Post, followed: boolean) {
    if (!channels.has(post.root_id) && !direct.has(post.channel_id)) return;
    if (!post.root_id) shownRoots.add(post.id);
    else if (shownRoots.has(post.root_id)) onPostsChanged([post.channel_id]);
    if (post.root_id && !followed) onPostsChanged([post.root_id]);
    const delivery = Symbol();
    delivering.set(post.id, delivery);
    try {
      const shown = await toMessage(post);
      if (!closed && delivering.get(post.id) === delivery) onMessage(conversationId(post), shown);
    } finally {
      if (delivering.get(post.id) === delivery) delivering.delete(post.id);
    }
  }

  function addressedToMe(post: Post, data: Record<string, string>) {
    if (isDirect(data.channel_type)) return "direct";
    if (!data.mentions || !(JSON.parse(data.mentions) as string[]).includes(me.id)) return;
    if (post.user_id !== me.id) {
      addressedPosts.set(post.root_id || post.id, post);
      if (addressedPosts.size > 100) addressedPosts.delete(addressedPosts.keys().next().value!);
    }
    return "mention";
  }

  async function posted(data: Record<string, string>) {
    const post: Post = JSON.parse(data.post!);
    typing.stop(conversationId(post), post.user_id);
    const addressed = addressedToMe(post, data);
    const authored = post.user_id && !isSystemPost(post);
    if (authored) store.recordChannelInteraction(post.channel_id, post.create_at);
    updates.channelsChanged();
    if (!visiblePost(post)) return;
    const followed = !!post.root_id && !!store.thread(post.root_id);
    const kind = addressed ?? (followed ? "reply" : undefined);
    if (authored && post.user_id !== me.id && kind)
      void notify(post, kind, data.sender_name).catch((error) =>
        log.debug("mattermost", "notification", { error }),
      );
    await deliver(post, followed);
  }

  async function threadUpdated(data: Record<string, string>) {
    // Fires for followed threads only, on every reply, so it is also how new threads arrive.
    const thread: UserThreadWithPost = JSON.parse(data.thread!);
    if (thread.post.delete_at) {
      removeThread(thread.id);
      return;
    }
    remember(thread.id);
    const filed = store.saveThread(stored(thread, true));
    if (thread.unread_mentions || Number(data.previous_unread_mentions)) updates.channelsChanged();
    await publishThread(thread, filed);
  }

  async function threadRead(data: Record<string, string>) {
    // The user read the thread, here or in another client.
    if (!data.thread_id) {
      updates.queueSync();
      return;
    }
    const mentions = data.unread_mentions === undefined ? undefined : Number(data.unread_mentions);
    remember(data.thread_id);
    const filed = store.read(data.thread_id, Number(data.timestamp), mentions);
    updates.channelsChanged();
    if (filed) await publishThread(JSON.parse(filed.data), filed);
    else updates.queueSync();
  }

  async function startedTyping(data: Record<string, string>, broadcastChannel?: string) {
    const id = data.parent_id || data.channel_id || broadcastChannel;
    if (
      id &&
      data.user_id &&
      data.user_id !== me.id &&
      (data.parent_id ? channels.has(id) : direct.has(id))
    )
      await typing.start(id, data.user_id);
  }

  let contacts = new Set<string>();
  let authors: string[] = [];
  const presence = onPresence && userPresence(client, onPresence);
  function userUpdated({ user: raw }: Record<string, unknown>) {
    if (!raw) return;
    const user: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (user && typeof user === "object" && "id" in user && typeof user.id === "string") {
      userById.invalidate(user.id);
      username.invalidate(user.id);
      if (contacts.has(user.id)) updates.channelsChanged();
    }
  }

  function reactionsChanged(id: string) {
    const locations = postLocations.get(id);
    if (locations) onPostsChanged(locations);
  }
  function reactionEvent(data: Record<string, string>) {
    const { post_id }: Reaction = JSON.parse(data.reaction!);
    reactionsChanged(post_id);
  }

  const events = new Map<
    string,
    (data: Record<string, string>, channelId?: string) => void | Promise<void>
  >([
    ["status_change", (data) => presence?.update(data.user_id, data.status)],
    ["user_updated", userUpdated],
    ["typing", startedTyping],
    ["open_dialog", dialogs.received],
    [
      "ephemeral_message",
      async (data) => {
        const post: Post = JSON.parse(data.post!);
        const shown = await toMessage(post);
        if (!closed) onMessage(conversationId(post), { ...shown, ephemeral: true });
      },
    ],
    ["posted", posted],
    ["post_edited", (data) => postChanged(JSON.parse(data.post!), false)],
    ["post_deleted", (data) => postChanged(JSON.parse(data.post!), true)],
    ["reaction_added", reactionEvent],
    ["reaction_removed", reactionEvent],
    ["thread_updated", threadUpdated],
    ["thread_read_changed", threadRead],
  ]);

  const updates = liveUpdates(url, token, {
    connect: (socketUrl) => openSocket(socketUrl, session.headers()),
    refreshSession() {
      if (!(etc || antibot)) return;
      client
        .getMe()
        .catch((error) => log.debug("mattermost", "refresh gateway session", { error }));
    },
    sync: (catchUp) => syncThreads(catchUp, true),
    onResume() {
      void presence?.refresh();
      searchMembership = undefined;
    },
    onConnection(online) {
      if (!online) typing.clear();
      onConnection?.(online);
    },
    onConnected() {
      for (const id of contacts.keys()) userById.invalidate(id);
      muted.clear();
      linked.clear();
      onPostsChanged();
    },
    onChannelsChanged,
    async onEvent(event, data, broadcastChannel) {
      const handler = events.get(event);
      if (handler) return handler(data, broadcastChannel);
      if (
        [
          "user_added",
          "user_removed",
          "channel_created",
          "channel_deleted",
          "channel_updated",
          "channel_restored",
          "direct_added",
          "group_added",
        ].includes(event)
      ) {
        searchMembership = undefined;
      } else if (
        [
          "channel_member_updated",
          "channel_viewed",
          "multiple_channels_viewed",
          "post_unread",
        ].includes(event) ||
        event.startsWith("sidebar_category_")
      ) {
        if (event === "channel_member_updated") muted.clear();
        updates.channelsChanged();
      }
    },
  });

  async function meetingAvatar(
    action: Extract<MeetingAction, { type: "avatar" }>,
  ): Promise<MeetingResult> {
    if (action.userId && /^[a-z0-9]{26}$/.test(action.userId))
      return {
        avatar: avatar(action.userId),
        username: (await userById(action.userId).catch(() => undefined))?.username,
      };
    // Standalone conferences may expose only a display name. Never pick the first fuzzy match.
    const name = action.name.trim();
    if (!name || name === "Guest") return {};
    const { users, out_of_channel = [] } = await client.autocompleteUsers(name, "", "");
    const matches = [...users, ...out_of_channel].filter((user) => fullName(user) === name);
    return matches.length === 1
      ? { avatar: avatar(matches[0]!.id), username: matches[0]!.username }
      : {};
  }

  const postDestination = async (id: string): Promise<ChatDestination> => {
    const post = await client.getPost(id);
    if (post.delete_at || post.type.startsWith("system_"))
      throw new Error("The linked message is unavailable.");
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
  const threadRows = (
    query: Place & { cursor?: string; limit?: number; includeDrafts?: boolean },
  ) =>
    store.threads(
      teamIds,
      query,
      async (teamId, before) => {
        const { threads } = await client.getUserThreads(me.id, teamId, {
          before,
          perPage: pageSize,
        });
        return {
          threads: threads.map((thread) => stored(thread)),
          before: threads.length === pageSize ? threads.at(-1)!.id : null,
        };
      },
      publishRows,
    );
  const settling = setInterval(
    () => {
      const rows = new Map(store.autoSettle().map((id) => [id, store.thread(id)!]));
      if (rows.size) void publishRows(rows);
      else void syncMutes();
    },
    5 * 60 * 1000,
  );
  const teamSlugs = new Map(teams.map((team) => [team.id, team.name]));
  const teamNames = new Map(teams.map((team) => [team.id, team.display_name || team.name]));
  return {
    owner,
    mailOwner: isChatZone(url) ? owner : undefined,
    online: () => updates.online,
    resume: updates.resume,
    asks: store.asks,
    setChatTitle: store.setChatTitle,
    routingHistory: store.routingHistory,
    ask: store.ask,
    ...calendar((path, options) => authenticatedRequest(url + path, options), me.email, escapeHTML),
    meetingRoom: async (href: string) => {
      const room = await openRoom(url, href, authenticatedRequest, session.fetch);
      if (room.chat)
        room.chat.name = await channelOf(room.chat.channel).then(
          (c) => c.channel,
          () => undefined,
        );
      if (closed) throw new Error("The ChatZone session has changed. Rejoin the meeting.");
      return room;
    },
    meetingAction: async (action: MeetingAction): Promise<MeetingResult> => {
      if (action.type === "avatar") return meetingAvatar(action);
      if (action.type === "quotes") return { quotes: await quotes(action.text) };
      if (action.type === "guests")
        return enableGuests(url, action.href, action.token, session.fetch);
      if (action.type === "invite") {
        const meeting = parseMeetingLink(action.href);
        if (!meeting) throw new Error("Invalid meeting link");
        const dm = await client.createDirectChannel([me.id, action.userId]);
        await client.createPost({ channel_id: dm.id, message: meeting.href });
        searchMembership = undefined;
        updates.channelsChanged();
        return {};
      }
      const { channel: channelId, thread, text, files = [] } = action;
      if (text || files.length) {
        const uploaded = await uploadFiles(channelId, files);
        const post = await client.createPost({
          channel_id: channelId,
          root_id: thread ?? "",
          message: text ?? "",
          file_ids: uploaded.map((file) => file.id),
        });
        return { messages: [await sentMessage(post, uploaded)] };
      }
      const page = thread
        ? await client.getPaginatedPostThread(thread, { direction: "up", perPage: 50 })
        : await client.getPosts(channelId, 0, 50);
      const posts = Object.values(page.posts)
        .filter(
          (p) =>
            p.channel_id === channelId &&
            !p.delete_at &&
            (p.message || p.metadata?.files?.length) &&
            (thread ? p.root_id === thread || p.id === thread : !p.root_id),
        )
        .sort((a, b) => a.create_at - b.create_at)
        .slice(-50);
      return { messages: await Promise.all(posts.map(toMessage)) };
    },
    search: (query: string, page?: SearchPage) =>
      searchMattermost(client, query, { joinedChannels, person: toMentionUser, teamNames }, page),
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
    openSearchResult: async ({ kind, id, join }: SearchTarget): Promise<ChatDestination> => {
      if (kind === "person") {
        const found = await client.createDirectChannel([me.id, id]);
        searchMembership = undefined;
        updates.channelsChanged();
        return channelDestination(found);
      }
      if (kind === "channel") {
        if (join) {
          const found = await client.getChannel(id);
          if (found.type !== "O" || found.delete_at || !teamNames.has(found.team_id))
            throw new Error("This public channel is unavailable.");
          await client.addToChannel(me.id, id);
          searchMembership = undefined;
          updates.channelsChanged();
          return channelDestination(found);
        }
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
        const joined = await myChannels();
        found = user
          ? joined.find((c) => c.type === "D" && otherUser(c.name) === user.id)
          : joined.find((c) => isDirect(c.type) && (c.id === link.name || c.name === link.name));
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
      const page = await threadRows({ ...query, includeDrafts: true });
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
    setStatus,
    setCustomStatus: async ({ status, availability }: CustomStatusChange) => {
      if (status) {
        await client.updateCustomStatus({
          emoji: status.emoji,
          text: status.text,
          duration: status.until
            ? CustomStatusDuration.DATE_AND_TIME
            : CustomStatusDuration.DONT_CLEAR,
          expires_at: status.until ? new Date(status.until).toISOString() : undefined,
        });
      } else {
        await client.unsetCustomStatus();
      }
      if (availability)
        return setStatus({
          status: availability,
          dndUntil: availability === "dnd" ? status?.until : undefined,
        });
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
    recentlySettled: async (space: string) =>
      Promise.all(store.recentlySettled(space).map((row) => toThread(JSON.parse(row.data), row))),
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
    joinedChannels: async () =>
      (await myChannels()).map(({ id, name, display_name }) => ({
        id,
        name,
        displayName: display_name,
      })),
    recentThreads: async (query: Place & { cursor?: string; limit: number }) => {
      const page = await threadRows(query);
      return {
        cursor: page.cursor,
        threads: await Promise.all(
          page.threads.map(async ({ data, tags, customTags, unread, space, settled }) => {
            const { id, post, reply_count, last_reply_at }: UserThreadWithPost = JSON.parse(data);
            return {
              id,
              space,
              settled,
              unread,
              channelId: post.channel_id,
              channel: (await channelOf(post.channel_id)).channel,
              text: postText(post).slice(0, 1000),
              replies: reply_count,
              lastAt: Math.max(last_reply_at, post.create_at),
              tags: customTags ?? [],
              mentionTags: tags ?? [],
            };
          }),
        ),
      };
    },
    editThreads: async (edits: Parameters<typeof store.editThreads>[0]) => {
      const rows = store.editThreads(edits);
      await publishRows(rows);
      return [...rows.keys()];
    },
    organizer: organizer(client, me.id, teams, () => updates.channelsChanged()),
    spaceRules: (rules?: SpaceRule[]) => store.spaceRules(rules),
    spaces: (change?: SpaceChange) => store.spaces(change),
    /** Files the thread at the place. */
    place: async ({ threadId, follow, ...place }: ThreadPlacement) => {
      if (follow && !store.thread(threadId)) {
        const channelId = channels.get(threadId);
        if (!channelId) throw new Error("Open the thread before following it");
        const team = (await channel(channelId)).team_id || teamIds[0]!;
        await client.updateThreadFollowForUser(me.id, team, threadId, true);
        const thread = await client.getUserThread(me.id, team, threadId);
        if (closed || thread.post.delete_at) throw new Error("Thread unavailable");
        // A live reply may already have filed a newer version during the request.
        remember(threadId);
        if (!store.thread(threadId)) store.saveThread(stored(thread));
      }
      const filed = store.place(threadId, place);
      if (!filed) throw new Error(`No thread ${threadId}`);
      void syncMutes();
      return toThread(JSON.parse(filed.data), filed);
    },
    reorderCategories: async (names: string[]) => {
      await Promise.all(
        teams.map(async ({ id }) => {
          const sidebar = await client.getChannelCategories(me.id, id);
          const order = teamCategoryOrder(sidebar, names);
          if (order.some((value, i) => value !== sidebar.order[i])) {
            await client.updateChannelCategoryOrder(me.id, id, order);
          }
        }),
      );
      if (teams.length > 1) database.setCategoryOrder(owner, names);
    },
    /** Every channel the user is in across teams, under the sidebar categories they set up. */
    channels: async (): Promise<Category[]> => {
      const [unique, sidebars, memberships] = await Promise.all([
        myChannels(),
        Promise.all(teams.map((team) => client.getChannelCategories(me.id, team.id))),
        Promise.all(teamIds.map((teamId) => client.getMyChannelMembers(teamId))),
      ]);
      contacts = new Set(unique.filter((c) => c.type === "D").map((c) => otherUser(c.name)));
      presence?.track(new Set([...contacts, ...authors]));
      const byChannel = new Map(memberships.flat().map((member) => [member.channel_id, member]));
      const replies = store.threadMentions();
      const interactions = store.channelInteractions();
      const listed = await Promise.all(
        unique.map(async (item) => {
          const member = byChannel.get(item.id);
          return Object.assign(await toChannel(item), {
            contactId: item.type === "D" ? otherUser(item.name) : undefined,
            customStatus:
              item.type === "D" ? await statusOf(await userById(otherUser(item.name))) : undefined,
            slug: item.type === "O" || item.type === "P" ? item.name : undefined,
            kind: channelKinds[item.type],
            team: teamNames.get(item.team_id),
            teamSlug: teamSlugs.get(item.team_id) ?? teams[0]?.name,
            header: item.header,
            purpose: item.purpose,
            lastAt: Math.max(item.last_post_at ?? 0, interactions.get(item.id) ?? 0),
            ...channelActivity(item, member, replies[item.id] ?? 0),
          });
        }),
      );
      const ordered = sidebars.flatMap(({ categories, order }) =>
        order.flatMap((id) => categories.filter((c) => c.id === id)),
      );
      const categories = categorize(ordered, listed);
      return teams.length > 1
        ? mergeCategoryOrder(categories, sidebars, database.categoryOrder(owner))
        : categories;
    },
    setChannelMuted: async ({ channelId, muted: silent }: ChannelMute) => {
      await client.updateChannelNotifyProps({
        channel_id: channelId,
        user_id: me.id,
        mark_unread: silent ? "mention" : "all",
      });
      muted.invalidate(channelId);
    },
    viewChannel: async (channelId: string) => {
      await client.viewMyChannel(channelId);
    },
    /** `cursor` holds the oldest post loaded so far, to continue before. */
    posts: async (channelId: string, cursor?: string): Promise<MessagePage> => {
      direct.add(channelId);
      // Collapsed threads: top-level posts only, each with its reply count.
      const result = cursor
        ? await client.getPostsBefore(channelId, cursor, 0, pageSize, false, true)
        : await client.getPosts(channelId, 0, pageSize, false, true);
      const page = chronological(result);
      for (const post of page) shownRoots.add(post.id);
      return {
        messages: await Promise.all(
          page
            .filter((post) => !post.root_id && visiblePost(post))
            .map(async (post) => {
              // Batch participants with authors and reactions in the same profile lookup.
              const [message, participants] = await Promise.all([
                toMessage(post),
                Promise.all(
                  ((post.participants ?? []) as { id: string }[]).map(async ({ id }) => ({
                    name: await username(id),
                    avatar: avatar(id),
                  })),
                ),
              ]);
              return Object.assign(message, { replies: post.reply_count, participants });
            }),
        ),
        cursor: page.length === pageSize ? page[0]!.id : undefined,
      };
    },
    trackAuthors: (ids: string[]) => {
      authors = ids;
      presence?.track(new Set([...contacts, ...authors]));
    },
    latestReply: async (id: string) => {
      const { posts } = await client.getPaginatedPostThread(id, { direction: "up", perPage: 2 });
      const last = Object.values(posts)
        .filter((post) => post.id !== id && !post.delete_at && visiblePost(post))
        .sort((a, b) => b.create_at - a.create_at)[0];
      return last ? postText(last).trim().slice(0, 300) || "Attachment" : "";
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
        // Keep a live update that arrived while the page was loading.
        if (row && row.data === before?.data) await updateRoot(root, row, "page");
      }
      // Mattermost repeats the root on every page. Only show it beside its actual first reply.
      const oldest = has_next && order.findLast((id) => id !== threadId);
      const messages = await Promise.all(
        chronological(result)
          .filter((post) => !(oldest && post.id === threadId) && visiblePost(post))
          .map(toMessage),
      );
      return {
        messages,
        thread: root && threadDetails(root, store.thread(threadId)),
        cursor: oldest ? JSON.stringify({ id: oldest, at: posts[oldest]!.create_at }) : undefined,
      };
    },
    ...schedules(
      client,
      teamNames,
      me.id,
      () => updates.connectionId,
      async (id) => ({
        channel: (await channelOf(id)).channel,
        teamId: (await channel(id)).team_id,
      }),
    ),
    ...(chatZoneScheduler && { canSchedule: chatZoneScheduler.canSchedule }),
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
          if (!closed) reactionsChanged(action.id);
          break;
        }
      }
    },
    emojiImage,
    reactionEmojis,
    videoUrl: previews.videoUrl,
    videoPoster: previews.videoPoster,
    download: async (id: string, signal?: AbortSignal) => {
      const response = await download(id, { signal });
      if (!response.ok) throw new Error(`Could not download the file (HTTP ${response.status}).`);
      return response;
    },
    reply: async (
      { threadId, text, files: uploads = [], scheduledAt, priority }: Reply,
      transfer?: Transfer,
    ) => {
      if (
        scheduledAt !== undefined &&
        !(scheduledAt > Date.now() && Number.isSafeInteger(scheduledAt))
      ) {
        throw new Error("Choose a send time in the future.");
      }
      const top = direct.has(threadId);
      const channel_id = top ? threadId : channels.get(threadId);
      if (!channel_id) throw new Error(`No thread ${threadId}`);
      const uploaded = await uploadFiles(channel_id, uploads, transfer);
      // Stop accepting cancellations before handing the post to Mattermost.
      transfer?.signal.throwIfAborted();
      transfer?.progress("posting");
      const file_ids = uploaded.map(({ id }) => id);
      const metadata = postMetadata(priority);
      const post = { channel_id, root_id: top ? "" : threadId, message: text, file_ids, metadata };
      if (scheduledAt === undefined) {
        // The websocket echo of this post reaches the view too; it skips messages it already has.
        const sent = await client.createPost(post);
        return sentMessage(sent, uploaded);
      }
      if (chatZoneScheduler) {
        await chatZoneScheduler.create(post, scheduledAt, priority);
      } else {
        const { data } = await client.createScheduledPost(
          { ...post, priority: metadata?.priority, scheduled_at: scheduledAt },
          updates.connectionId,
        );
        if (!data?.id)
          throw new Error("Scheduling not confirmed. Check Scheduled before retrying.");
      }
      return null;
    },
    users: async (term: string, id: string): Promise<MentionUser[]> => {
      // As Mattermost's own box asks: those in the channel, then everyone else.
      const channel_id = direct.has(id) ? id : channels.get(id);
      // The server wants a team with a channel; direct and group messages have none, so any of ours.
      const team_id = channel_id && ((await channel(channel_id)).team_id || teamIds[0]!);
      // The meeting invite picker has no conversation and accepts people only.
      const [people, groups] = await Promise.all([
        client
          .autocompleteUsers(term, team_id ?? "", channel_id ?? "")
          .then(({ users, out_of_channel = [] }) =>
            Promise.all([...users, ...out_of_channel].map(toMentionUser)),
          ),
        id && term
          ? client.searchGroups({ q: term, filter_allow_reference: true }).catch(() => [])
          : [],
      ]);
      return [
        ...people,
        ...groups.map(({ name, display_name }) => ({ username: name, name: display_name || name })),
      ];
    },
    mentionPeople: async (handles: string[]) => {
      const users = await client.getProfilesByUsernames(handles);
      return Promise.all(users.filter((user) => !user.is_bot).map(toMentionUser));
    },
    mention: directory(client, url, authenticatedRequest, toProfile, toMentionUser),
    close: () => {
      closed = true;
      presence?.close();
      previews.close();
      clearInterval(settling);
      typing.clear();
      updates.close();
    },
  };
}
