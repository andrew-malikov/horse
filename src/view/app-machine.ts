import { type Connection, isConfigured, type Preferences, type Settings } from "@domain/settings";
import {
  type Ask,
  type Category,
  type ChannelMute,
  type Counts,
  type Message,
  type MessagePage,
  type Place,
  type Profile,
  type Reply,
  type Status,
  type Question,
  guest,
  type Space,
  type SpaceChange,
  type Thread,
  type ThreadPage,
} from "@domain/thread";
import { createActorContext } from "@xstate/react";
import type { Update } from "./backend";
import {
  type AnyActorRef,
  assertEvent,
  assign,
  enqueueActions,
  fromCallback,
  fromPromise,
  setup,
} from "xstate";

type Loaded = {
  asks: Record<string, Ask[]>;
  counts: Counts;
  me: Profile;
  spaces: Space[];
  canSchedule: boolean;
};
type ReplyEvent = { type: "reply"; onSent?: () => void } & Omit<Reply, "threadId">;
type List = {
  threads: Thread[];
  /** Where the next page starts; undefined once all are listed. */
  cursor: string | undefined;
  /** The child loading the next page; results of any other are stale. */
  listing: string | null;
};
/** The threads listed per space id; a space gets its list once first expanded. */
type Lists = Record<string, List>;

const defaults: Settings = {
  theme: "dark",
  debug: false,
  collapsed: [],
  collapsedChannelCategories: [],
  hidden: [],
  hideEmpty: false,
  server: "",
  token: "",
  session: "",
  antibot: "",
  userAgent: "",
};

// Child id per message, so concurrent asks route their results back by id.
const askPrefix = "ask.";
// Child id per thread whose messages are loading.
const messagesPrefix = "messages.";
// Child id per page of threads requested; only the latest one is listed.
const listPrefix = "list.";
// Child id per thread being filed.
const placePrefix = "place.";
// Child id per thread being marked read.
const readPrefix = "read.";
// Child id per profile fetch or change.
const profilePrefix = "profile.";
// Child id per change to the spaces.
const spacesPrefix = "spaces.";
// Child id per count of unread threads requested.
const countsPrefix = "counts.";

export const appMachine = setup({
  types: {
    context: {} as {
      settings: Settings;
      /** The connected user; null until loaded. */
      me: Profile | null;
      /** Whether the lists show the settled threads rather than the ones still to deal with. */
      settled: boolean;
      /** The user's spaces, in order. */
      spaces: Space[];
      lists: Lists;
      counts: Counts;
      /** Every channel the user is in; undefined until the list is first shown. */
      channels: Category[] | undefined;
      /** The open channel; at most one of it and `selectedId` is set. */
      channelId: string | null;
      /** Messages of the threads opened so far, keyed by thread id. */
      messages: Record<string, readonly Message[]>;
      /** Where each loaded thread's older messages start; undefined once its root post is in. */
      older: Record<string, string | undefined>;
      selectedId: string | null;
      pending: { reply: Reply; onSent?: () => void } | null;
      canSchedule: boolean;
      error: string | null;
      /** The user's private conversation with the agent about each message, keyed by message id. */
      asks: Record<string, readonly Ask[]>;
    },
    events: {} as
      | { type: "select"; threadId: string }
      | { type: "selectChannel"; channelId: string }
      | { type: "more"; space: string }
      | { type: "spaces"; change: SpaceChange }
      | { type: "settled" }
      | { type: "place"; threadId: string; place: Place }
      | { type: "channels" }
      | ({ type: "setChannelMuted" } & ChannelMute)
      | { type: "viewChannel"; channelId: string }
      | { type: "readThread"; threadId: string }
      | { type: "profile" }
      | { type: "status"; status: Status; dndUntil?: number }
      | { type: "clearCustomStatus" }
      | { type: "logout" }
      /** Loads the conversation, a thread or a channel, or its next older page. */
      | { type: "older"; id: string }
      | ReplyEvent
      | { type: "ask"; messageId: string; text: string }
      | { type: "preferences"; preferences: Partial<Preferences> }
      | { type: "connect"; connection: Connection }
      | Update
      | {
          type: `xstate.done.actor.ask.${string}`;
          actorId: string;
          output: string;
        }
      | {
          type: `xstate.done.actor.messages.${string}`;
          actorId: string;
          output: MessagePage;
        }
      | {
          type: `xstate.done.actor.list.${string}`;
          actorId: string;
          output: ThreadPage;
        }
      | {
          type: `xstate.done.actor.place.${string}`;
          actorId: string;
          output: Thread;
        }
      | {
          type: `xstate.done.actor.read.${string}`;
          actorId: string;
          output: Thread | null;
        }
      | {
          type: `xstate.done.actor.spaces.${string}`;
          actorId: string;
          output: Space[];
        }
      | {
          type: `xstate.done.actor.counts.${string}`;
          actorId: string;
          output: Counts;
        }
      | {
          type: "xstate.done.actor.channels";
          actorId: string;
          output: Category[];
        }
      | { type: `xstate.done.actor.muteChannel.${string}`; actorId: string }
      | { type: `xstate.done.actor.viewChannel.${string}`; actorId: string }
      | {
          type: `xstate.done.actor.profile.${string}`;
          actorId: string;
          output: Profile;
        }
      | {
          type: `xstate.error.actor.${string}`;
          actorId: string;
          error: unknown;
        },
  },
  actions: {
    rememberConnection: assign(({ context, event }) => {
      assertEvent(event, "connect");
      return {
        settings: { ...context.settings, ...event.connection },
        canSchedule: false,
        error: null,
      };
    }),
    /** Loads the open thread's messages unless they are here or on the way, and marks it read. */
    open: enqueueActions(({ context, enqueue, self }) => {
      const threadId = context.selectedId;
      if (threadId === null) return;
      const messages = messagesPrefix + threadId;
      if (!context.messages[threadId] && !running(self, messages))
        enqueue.spawnChild("messages", { id: messages, input: { threadId } });
      if (selectedThread(context)?.unread) enqueue.raise({ type: "readThread", threadId });
    }),
    /** Lists every expanded space not listed yet. */
    list: enqueueActions(({ context, enqueue }) => {
      const lists = { ...context.lists };
      for (const { id: space } of context.spaces) {
        const { collapsed, hidden } = context.settings;
        if (lists[space] || collapsed.includes(space) || hidden.includes(space)) continue;
        const id = listPrefix + crypto.randomUUID();
        lists[space] = { threads: [], cursor: undefined, listing: id };
        enqueue.spawnChild("threads", {
          id,
          input: { space, settled: context.settled },
        });
      }
      enqueue.assign({ lists });
    }),
    // shortcut: counts that resolve out of order may show the older one until the next change.
    count: enqueueActions(({ enqueue }) =>
      enqueue.spawnChild("counts", { id: countsPrefix + crypto.randomUUID() }),
    ),
    stopAccountRequests: enqueueActions(({ enqueue, self }) => {
      enqueue.stopChild("channels");
      for (const id of Object.keys(self.getSnapshot().children))
        if (id.startsWith(spacesPrefix)) enqueue.stopChild(id);
    }),
  },
  actors: {
    // Replaced via `.provide` with the host backend.
    settings: fromPromise<Settings>(async () => defaults),
    setPreferences: fromPromise<void, Partial<Preferences>>(async () => {}),
    connect: fromPromise<void, Connection>(async () => {}),
    load: fromPromise<Loaded>(async () => {
      throw new Error("No backend");
    }),
    threads: fromPromise<ThreadPage, Place & { cursor?: string }>(async () => ({
      threads: [],
    })),
    place: fromPromise<Thread, Place & { threadId: string }>(async () => {
      throw new Error("No backend");
    }),
    read: fromPromise<Thread | null, { threadId: string }>(async () => {
      throw new Error("No backend");
    }),
    spaces: fromPromise<Space[], SpaceChange | undefined>(async () => []),
    counts: fromPromise<Counts>(async () => ({})),
    me: fromPromise<Profile>(async () => {
      throw new Error("No backend");
    }),
    setStatus: fromPromise<Profile, { status: Status; dndUntil?: number }>(async () => {
      throw new Error("No backend");
    }),
    clearCustomStatus: fromPromise<Profile>(async () => {
      throw new Error("No backend");
    }),
    logout: fromPromise<void>(async () => {}),
    channels: fromPromise<Category[]>(async () => []),
    setChannelMuted: fromPromise<void, ChannelMute>(async () => {}),
    viewChannel: fromPromise<void, { channelId: string }>(async () => {}),
    posts: fromPromise<MessagePage, { channelId: string; cursor?: string }>(async () => ({
      messages: [],
    })),
    messages: fromPromise<MessagePage, { threadId: string; cursor?: string }>(async () => ({
      messages: [],
    })),
    /** Sends an event whenever the server changes a thread or posts in one. */
    updates: fromCallback<Update>(() => () => {}),
    reply: fromPromise<Message | null, Reply>(async () => {
      throw new Error("No backend");
    }),
    ask: fromPromise<string, Question>(async () => {
      throw new Error("No backend");
    }),
  },
}).createMachine({
  id: "app",
  context: {
    settings: defaults,
    me: null,
    settled: false,
    spaces: [],
    lists: {},
    counts: {},
    channels: undefined,
    channelId: null,
    messages: {},
    older: {},
    selectedId: null,
    pending: null,
    canSchedule: false,
    error: null,
    asks: {},
  },
  initial: "booting",
  invoke: { src: "updates" },
  on: {
    select: {
      actions: [assign({ selectedId: ({ event }) => event.threadId, channelId: null }), "open"],
    },
    selectChannel: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        enqueue.assign({ channelId: event.channelId, selectedId: null });
        if (context.messages[event.channelId])
          enqueue.raise({ type: "viewChannel", channelId: event.channelId });
        else enqueue.raise({ type: "older", id: event.channelId });
      }),
    },
    settled: {
      actions: [assign({ settled: ({ context }) => !context.settled, lists: {} }), "list"],
    },
    more: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const list = context.lists[event.space];
        if (list?.cursor === undefined || list.listing !== null) return;
        const id = listPrefix + crypto.randomUUID();
        enqueue.assign({
          lists: { ...context.lists, [event.space]: { ...list, listing: id } },
        });
        enqueue.spawnChild("threads", {
          id,
          input: {
            space: event.space,
            settled: context.settled,
            cursor: list.cursor,
          },
        });
      }),
    },
    "xstate.done.actor.list.*": {
      actions: [
        assign(({ context, event }) => {
          const [space, list] = listing(context.lists, event.actorId) ?? [];
          if (!space || !list) return {};
          const lists = {
            ...context.lists,
            [space]: {
              // Threads that arrived over the websocket meanwhile are listed already.
              threads: [
                ...list.threads,
                ...event.output.threads.filter((t) => !list.threads.some((l) => l.id === t.id)),
              ],
              cursor: event.output.cursor,
              listing: null,
            },
          };
          // With nothing open, open the newest thread of the first space listing any.
          const first = context.spaces.map((s) => lists[s.id]?.threads[0]).find(Boolean);
          const open = context.selectedId !== null || context.channelId !== null;
          return { lists, selectedId: open ? context.selectedId : (first?.id ?? null) };
        }),
        "open",
      ],
    },
    "xstate.error.actor.list.*": {
      actions: assign(({ context, event }) => {
        const [space, list] = listing(context.lists, event.actorId) ?? [];
        if (!space || !list) return {};
        return {
          lists: { ...context.lists, [space]: { ...list, listing: null } },
          error: String(event.error),
        };
      }),
    },
    place: {
      actions: enqueueActions(({ event, enqueue, self }) => {
        const id = placePrefix + event.threadId;
        if (running(self, id)) return;
        enqueue.spawnChild("place", {
          id,
          input: { threadId: event.threadId, ...event.place },
        });
      }),
    },
    "xstate.done.actor.place.*": {
      actions: [assign(({ context, event }) => file(context, event.output)), "open", "count"],
    },
    "xstate.error.actor.place.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    readThread: {
      actions: enqueueActions(({ event: { threadId }, self, enqueue }) => {
        const id = readPrefix + threadId;
        if (running(self, id)) return;
        enqueue.spawnChild("read", { id, input: { threadId } });
      }),
    },
    "xstate.done.actor.read.*": {
      actions: enqueueActions(({ context, event, enqueue }) => {
        if (!event.output) return;
        enqueue.assign(file(context, event.output));
        enqueue("count");
        enqueue.raise({ type: "channelsChanged" });
      }),
    },
    "xstate.error.actor.read.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    // shortcut: profiles that resolve out of order may show the older one until the menu reopens.
    profile: {
      actions: enqueueActions(({ enqueue }) =>
        enqueue.spawnChild("me", { id: profilePrefix + crypto.randomUUID() }),
      ),
    },
    status: {
      actions: enqueueActions(({ event, enqueue }) =>
        enqueue.spawnChild("setStatus", {
          id: profilePrefix + crypto.randomUUID(),
          input: { status: event.status, dndUntil: event.dndUntil },
        }),
      ),
    },
    clearCustomStatus: {
      actions: enqueueActions(({ enqueue }) =>
        enqueue.spawnChild("clearCustomStatus", {
          id: profilePrefix + crypto.randomUUID(),
        }),
      ),
    },
    "xstate.done.actor.profile.*": {
      actions: assign({ me: ({ event }) => event.output }),
    },
    "xstate.error.actor.profile.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    spaces: {
      actions: enqueueActions(({ event, enqueue }) =>
        enqueue.spawnChild("spaces", {
          id: spacesPrefix + crypto.randomUUID(),
          input: event.change,
        }),
      ),
    },
    "xstate.done.actor.spaces.*": {
      actions: [
        assign(({ context, event }) => {
          const spaces = event.output;
          const lists = { ...context.lists };
          const gone = Object.keys(lists).filter((id) => !spaces.some((s) => s.id === id));
          // A deleted space's threads moved to the guest space, so that one lists again too.
          for (const id of gone.length > 0 ? [...gone, guest] : []) delete lists[id];
          return { spaces, lists };
        }),
        "list",
        "count",
      ],
    },
    "xstate.error.actor.spaces.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    "xstate.done.actor.counts.*": {
      actions: assign({ counts: ({ event }) => event.output }),
    },
    "xstate.error.actor.counts.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    older: {
      actions: enqueueActions(({ context, event, enqueue, self }) => {
        const cursor = context.older[event.id];
        const id = messagesPrefix + event.id;
        const loaded = context.messages[event.id] !== undefined;
        if ((loaded && cursor === undefined) || running(self, id)) return;
        // Either way the page lands in `messages` under the conversation's id.
        if (event.id === context.channelId)
          enqueue.spawnChild("posts", { id, input: { channelId: event.id, cursor } });
        else enqueue.spawnChild("messages", { id, input: { threadId: event.id, cursor } });
      }),
    },
    "xstate.done.actor.messages.*": {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const threadId = event.actorId.slice(messagesPrefix.length);
        const firstChannelPage =
          threadId === context.channelId && context.older[threadId] === undefined;
        enqueue.assign({
          messages: {
            ...context.messages,
            [threadId]: merge(context.messages[threadId] ?? [], event.output.messages),
          },
          older: { ...context.older, [threadId]: event.output.cursor },
        });
        if (firstChannelPage) enqueue.raise({ type: "viewChannel", channelId: threadId });
      }),
    },
    channels: {
      actions: enqueueActions(({ context, enqueue, self }) => {
        if (!context.me || running(self, "channels")) return;
        enqueue.spawnChild("channels", { id: "channels" });
      }),
    },
    channelsChanged: {
      actions: enqueueActions(({ context, enqueue, self }) => {
        if (!context.me || (context.channels === undefined && !running(self, "channels"))) return;
        enqueue.stopChild("channels");
        enqueue.spawnChild("channels", { id: "channels" });
      }),
    },
    "xstate.done.actor.channels": {
      actions: assign({ channels: ({ event }) => event.output }),
    },
    "xstate.error.actor.channels": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    setChannelMuted: {
      actions: enqueueActions(({ event: { channelId, muted }, enqueue, self }) => {
        const id = `muteChannel.${channelId}`;
        if (running(self, id)) return;
        enqueue.spawnChild("setChannelMuted", { id, input: { channelId, muted } });
      }),
    },
    "xstate.done.actor.muteChannel.*": {
      actions: enqueueActions(({ enqueue }) => enqueue.raise({ type: "channelsChanged" })),
    },
    "xstate.error.actor.muteChannel.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    viewChannel: {
      actions: enqueueActions(({ event: { channelId }, enqueue, self }) => {
        const id = `viewChannel.${channelId}`;
        if (running(self, id)) return;
        enqueue.spawnChild("viewChannel", { id, input: { channelId } });
      }),
    },
    "xstate.done.actor.viewChannel.*": {
      actions: enqueueActions(({ enqueue }) => enqueue.raise({ type: "channelsChanged" })),
    },
    "xstate.error.actor.viewChannel.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    "xstate.error.actor.messages.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    thread: {
      actions: [assign(({ context, event }) => file(context, event.thread)), "open", "count"],
    },
    message: {
      actions: assign({
        messages: ({ context, event }) => append(context.messages, event.threadId, event.message),
      }),
    },
    preferences: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        enqueue.assign({
          settings: { ...context.settings, ...event.preferences },
        });
        enqueue.spawnChild("setPreferences", {
          id: `preferences.${crypto.randomUUID()}`,
          input: event.preferences,
        });
        // A space expanded for the first time gets its list.
        enqueue("list");
      }),
    },
    "xstate.error.actor.preferences.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    ask: {
      guard: ({ context, event }) =>
        conversationId(context) !== null &&
        event.text.trim() !== "" &&
        !isPending(context.asks[event.messageId]),
      actions: enqueueActions(({ context, event, enqueue }) => {
        const text = event.text.trim();
        const conversation = [...(context.asks[event.messageId] ?? []), { question: text }];
        enqueue.assign({
          asks: { ...context.asks, [event.messageId]: conversation },
        });
        enqueue.spawnChild("ask", {
          id: askPrefix + event.messageId,
          input: {
            threadId: conversationId(context)!,
            messageId: event.messageId,
            text,
          },
        });
      }),
    },
    "xstate.done.actor.ask.*": {
      actions: assign({
        asks: ({ context, event }) => settle(context.asks, event.actorId, { answer: event.output }),
      }),
    },
    "xstate.error.actor.ask.*": {
      actions: assign({
        asks: ({ context, event }) =>
          settle(context.asks, event.actorId, { error: String(event.error) }),
      }),
    },
  },
  states: {
    booting: {
      invoke: {
        src: "settings",
        // Without a server there is nothing to load; the view asks to set one up.
        onDone: [
          {
            guard: ({ event }) => isConfigured(event.output),
            target: "loading",
            actions: assign({ settings: ({ event }) => event.output }),
          },
          {
            target: "ready",
            actions: assign({ settings: ({ event }) => event.output }),
          },
        ],
        onError: {
          target: "loading",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },
    loading: {
      on: { connect: { target: "connecting", actions: "rememberConnection" } },
      invoke: {
        src: "load",
        onDone: {
          target: "ready",
          actions: [
            assign({
              lists: {},
              counts: ({ event }) => event.output.counts,
              spaces: ({ event }) => event.output.spaces,
              me: ({ event }) => event.output.me,
              canSchedule: ({ event }) => event.output.canSchedule,
              messages: {},
              older: {},
              // Another server may have other channels; the list loads them again when shown.
              channels: undefined,
              channelId: null,
              asks: ({ event }) => event.output.asks,
              error: null,
            }),
            "list",
            "open",
          ],
        },
        onError: {
          target: "ready",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },
    connecting: {
      entry: "stopAccountRequests",
      invoke: {
        src: "connect",
        input: ({ context: { settings } }) => ({
          server: settings.server,
          token: settings.token,
          session: settings.session,
          antibot: settings.antibot,
          userAgent: settings.userAgent,
        }),
        onDone: "loading",
        onError: {
          target: "ready",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },
    ready: {
      on: {
        connect: { target: "connecting", actions: "rememberConnection" },
        logout: "loggingOut",
        reply: {
          // Files alone make a post too.
          guard: ({ context, event }) =>
            conversationId(context) !== null &&
            (event.scheduledAt === undefined || context.canSchedule) &&
            (event.text.trim() !== "" || (event.files?.length ?? 0) > 0),
          target: "sending",
          actions: assign({
            pending: ({ context, event }) => ({
              reply: {
                threadId: conversationId(context)!,
                text: event.text.trim(),
                files: event.files,
                scheduledAt: event.scheduledAt,
              },
              onSent: event.onSent,
            }),
            error: null,
          }),
        },
      },
    },
    loggingOut: {
      entry: "stopAccountRequests",
      invoke: {
        src: "logout",
        // The view asks to connect again once the login is gone.
        onDone: {
          target: "ready",
          actions: assign({
            settings: ({ context }) => ({
              ...context.settings,
              token: "",
              session: "",
              antibot: "",
            }),
            me: null,
            canSchedule: false,
            spaces: [],
            lists: {},
            counts: {},
            channels: undefined,
            channelId: null,
            messages: {},
            older: {},
            selectedId: null,
            error: null,
          }),
        },
        onError: {
          target: "ready",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },
    sending: {
      invoke: {
        src: "reply",
        input: ({ context }) => context.pending!.reply,
        onDone: {
          target: "ready",
          // The reply belongs to the thread it was sent from, even if the user moved on.
          actions: [
            ({ context }) => context.pending!.onSent?.(),
            assign({
              messages: ({ context, event }) =>
                event.output
                  ? append(context.messages, context.pending!.reply.threadId, event.output)
                  : context.messages,
              pending: null,
            }),
          ],
        },
        onError: {
          target: "ready",
          actions: assign({
            error: ({ event }) => String(event.error),
            pending: null,
          }),
        },
      },
    },
  },
});

/** The running app machine; modules select what they show and send what they do. */
export const AppActor = createActorContext(appMachine);

/** Waiting on the agent; only the latest question in a conversation can be. */
export const isPending = (conversation: readonly Ask[] | undefined) => {
  const last = conversation?.at(-1);
  return last !== undefined && last.answer === undefined && last.error === undefined;
};

/** Spawned children stay listed once done, so only an active one is still on the way. */
const running = (self: AnyActorRef, id: string) =>
  self.getSnapshot().children[id]?.getSnapshot().status === "active";

/** The open thread, from whichever list holds it. */
export const selectedThread = ({
  lists,
  selectedId,
}: {
  lists: Lists;
  selectedId: string | null;
}) =>
  Object.values(lists)
    .flatMap((list) => list.threads)
    .find((t) => t.id === selectedId);

/** The open thread's or direct message channel's id: what a reply or an ask goes to. */
const conversationId = (context: { selectedId: string | null; channelId: string | null }) =>
  context.selectedId ?? context.channelId;

/** The space whose list the child is loading. */
const listing = (lists: Lists, actorId: string) =>
  Object.entries(lists).find(([, list]) => list.listing === actorId);

/** Shows a changed thread in the list it belongs to and takes it out of any other. */
function file(
  context: { settled: boolean; lists: Lists; selectedId: string | null },
  thread: Thread,
) {
  let { selectedId } = context;
  const lists = { ...context.lists };
  for (const [space, list] of Object.entries(lists) as [string, List][]) {
    if (space === thread.space && thread.settled === context.settled) {
      lists[space] = { ...list, threads: upsert(list.threads, thread) };
      continue;
    }
    const index = list.threads.findIndex((t) => t.id === thread.id);
    if (index < 0) continue;
    const threads = list.threads.toSpliced(index, 1);
    // Filing the open thread moves on to the next one in its list, like an inbox.
    if (selectedId === thread.id) selectedId = (threads[index] ?? threads[index - 1])?.id ?? null;
    lists[space] = { ...list, threads };
  }
  return { lists, selectedId };
}

/** Replaces the thread with the same id, or adds it in order of its latest post. */
function upsert(threads: Thread[], thread: Thread) {
  if (threads.some((t) => t.id === thread.id))
    return threads.map((t) => (t.id === thread.id ? thread : t));
  const index = threads.findIndex((t) => t.lastAt <= thread.lastAt);
  return index < 0 ? [...threads, thread] : threads.toSpliced(index, 0, thread);
}

/** Adds `message` to a loaded thread; the server may have pushed it already. */
const append = (
  messages: Record<string, readonly Message[]>,
  threadId: string,
  message: Message,
) => {
  const thread = messages[threadId];
  // An unloaded thread gets the message with the rest when it is opened.
  if (!thread || thread.some((m) => m.id === message.id)) return messages;
  return { ...messages, [threadId]: [...thread, message] };
};

/** Joins a page into the messages loaded so far, each once, oldest first; pages may overlap. */
const merge = (loaded: readonly Message[], page: readonly Message[]) =>
  [...new Map([...loaded, ...page].map((m) => [m.id, m])).values()].sort((a, b) => a.at - b.at);

function settle(
  asks: Record<string, readonly Ask[]>,
  actorId: string,
  result: Omit<Ask, "question">,
) {
  const messageId = actorId.slice(askPrefix.length);
  const conversation = asks[messageId];
  const last = conversation?.at(-1);
  if (!conversation || !last) return asks;
  return {
    ...asks,
    [messageId]: [...conversation.slice(0, -1), { ...last, ...result }],
  };
}
