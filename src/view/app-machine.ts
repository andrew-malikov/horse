import { type Connection, isConfigured, type Preferences, type Settings } from "@domain/settings";
import type {
  Ask,
  Category,
  Message,
  MessagePage,
  Place,
  Question,
  Thread,
  ThreadPage,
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

type Reply = { threadId: string; text: string };
type Loaded = { page: ThreadPage; asks: Record<string, Ask[]> };

const defaults: Settings = {
  theme: "dark",
  debug: false,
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
// The list the app opens on: new threads nobody filed yet.
const guest: Place = { space: "guest", settled: false };

export const appMachine = setup({
  types: {
    context: {} as {
      settings: Settings;
      /** Which threads the list shows. */
      place: Place;
      threads: Thread[];
      /** Where the next page of threads starts; undefined once all are listed. */
      cursor: string | undefined;
      /** The child loading the list's next page; results of any other are stale. */
      listing: string | null;
      /** Every channel the user is in; undefined until the list is first shown. */
      channels: Category[] | undefined;
      /** Messages of the threads opened so far, keyed by thread id. */
      messages: Record<string, readonly Message[]>;
      /** Where each loaded thread's older messages start; undefined once its root post is in. */
      older: Record<string, string | undefined>;
      selectedId: string | null;
      pending: Reply | null;
      error: string | null;
      /** The user's private conversation with the agent about each message, keyed by message id. */
      asks: Record<string, readonly Ask[]>;
    },
    events: {} as
      | { type: "select"; threadId: string }
      | { type: "more" }
      | { type: "show"; place: Place }
      | { type: "place"; threadId: string; place: Place }
      | { type: "channels" }
      | { type: "older" }
      | { type: "reply"; text: string }
      | { type: "ask"; messageId: string; text: string }
      | { type: "preferences"; preferences: Partial<Preferences> }
      | { type: "connect"; connection: Connection }
      | Update
      | { type: `xstate.done.actor.ask.${string}`; actorId: string; output: string }
      | { type: `xstate.done.actor.messages.${string}`; actorId: string; output: MessagePage }
      | { type: `xstate.done.actor.list.${string}`; actorId: string; output: ThreadPage }
      | { type: `xstate.done.actor.place.${string}`; actorId: string; output: Thread }
      | { type: "xstate.done.actor.channels"; actorId: string; output: Category[] }
      | { type: `xstate.error.actor.${string}`; actorId: string; error: unknown },
  },
  actions: {
    rememberConnection: assign(({ context, event }) => {
      assertEvent(event, "connect");
      return { settings: { ...context.settings, ...event.connection }, error: null };
    }),
    /** Loads the open thread's messages unless they are here or on the way. */
    loadMessages: enqueueActions(({ context, enqueue, self }) => {
      const threadId = context.selectedId;
      if (threadId === null || context.messages[threadId]) return;
      const id = messagesPrefix + threadId;
      if (running(self, id)) return;
      enqueue.spawnChild("messages", { id, input: { threadId } });
    }),
  },
  actors: {
    // Replaced via `.provide` with the host backend.
    settings: fromPromise<Settings>(async () => defaults),
    setPreferences: fromPromise<void, Partial<Preferences>>(async () => {}),
    connect: fromPromise<void, Connection>(async () => {}),
    load: fromPromise<Loaded, Place>(async () => ({ page: { threads: [] }, asks: {} })),
    threads: fromPromise<ThreadPage, Place & { cursor?: string }>(async () => ({ threads: [] })),
    place: fromPromise<Thread, Place & { threadId: string }>(async () => {
      throw new Error("No backend");
    }),
    channels: fromPromise<Category[]>(async () => []),
    messages: fromPromise<MessagePage, { threadId: string; cursor?: string }>(async () => ({
      messages: [],
    })),
    /** Sends an event whenever the server changes a thread or posts in one. */
    updates: fromCallback<Update>(() => () => {}),
    reply: fromPromise<Message, Reply>(async () => {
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
    place: guest,
    threads: [],
    cursor: undefined,
    listing: null,
    channels: undefined,
    messages: {},
    older: {},
    selectedId: null,
    pending: null,
    error: null,
    asks: {},
  },
  initial: "booting",
  invoke: { src: "updates" },
  on: {
    select: { actions: [assign({ selectedId: ({ event }) => event.threadId }), "loadMessages"] },
    show: {
      actions: enqueueActions(({ event, enqueue }) => {
        const id = listPrefix + crypto.randomUUID();
        enqueue.assign({ place: event.place, threads: [], cursor: undefined, listing: id });
        enqueue.spawnChild("threads", { id, input: event.place });
      }),
    },
    more: {
      actions: enqueueActions(({ context, enqueue }) => {
        if (context.cursor === undefined || context.listing !== null) return;
        const id = listPrefix + crypto.randomUUID();
        enqueue.assign({ listing: id });
        enqueue.spawnChild("threads", { id, input: { ...context.place, cursor: context.cursor } });
      }),
    },
    "xstate.done.actor.list.*": {
      guard: ({ context, event }) => event.actorId === context.listing,
      actions: assign(({ context, event }) => ({
        // Threads that arrived over the websocket meanwhile are listed already.
        threads: [
          ...context.threads,
          ...event.output.threads.filter((t) => !context.threads.some((c) => c.id === t.id)),
        ],
        cursor: event.output.cursor,
        listing: null,
      })),
    },
    "xstate.error.actor.list.*": {
      guard: ({ context, event }) => event.actorId === context.listing,
      actions: assign({ error: ({ event }) => String(event.error), listing: null }),
    },
    place: {
      actions: enqueueActions(({ event, enqueue, self }) => {
        const id = placePrefix + event.threadId;
        if (running(self, id)) return;
        enqueue.spawnChild("place", { id, input: { threadId: event.threadId, ...event.place } });
      }),
    },
    "xstate.done.actor.place.*": {
      actions: [assign(({ context, event }) => file(context, event.output)), "loadMessages"],
    },
    "xstate.error.actor.place.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    older: {
      actions: enqueueActions(({ context, enqueue, self }) => {
        const threadId = context.selectedId;
        const cursor = threadId === null ? undefined : context.older[threadId];
        const id = messagesPrefix + threadId;
        if (cursor === undefined || running(self, id)) return;
        enqueue.spawnChild("messages", { id, input: { threadId: threadId!, cursor } });
      }),
    },
    "xstate.done.actor.messages.*": {
      actions: assign(({ context, event }) => {
        const threadId = event.actorId.slice(messagesPrefix.length);
        return {
          messages: {
            ...context.messages,
            [threadId]: merge(context.messages[threadId] ?? [], event.output.messages),
          },
          older: { ...context.older, [threadId]: event.output.cursor },
        };
      }),
    },
    channels: {
      actions: enqueueActions(({ context, enqueue, self }) => {
        if (context.channels !== undefined || running(self, "channels")) return;
        enqueue.spawnChild("channels", { id: "channels" });
      }),
    },
    "xstate.done.actor.channels": {
      actions: assign({ channels: ({ event }) => event.output }),
    },
    "xstate.error.actor.channels": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    "xstate.error.actor.messages.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    thread: {
      actions: [assign(({ context, event }) => file(context, event.thread)), "loadMessages"],
    },
    message: {
      actions: assign({
        messages: ({ context, event }) => append(context.messages, event.threadId, event.message),
      }),
    },
    preferences: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        enqueue.assign({ settings: { ...context.settings, ...event.preferences } });
        enqueue.spawnChild("setPreferences", {
          id: `preferences.${crypto.randomUUID()}`,
          input: event.preferences,
        });
      }),
    },
    "xstate.error.actor.preferences.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    ask: {
      guard: ({ context, event }) =>
        context.selectedId !== null &&
        event.text.trim() !== "" &&
        !isPending(context.asks[event.messageId]),
      actions: enqueueActions(({ context, event, enqueue }) => {
        const text = event.text.trim();
        const conversation = [...(context.asks[event.messageId] ?? []), { question: text }];
        enqueue.assign({ asks: { ...context.asks, [event.messageId]: conversation } });
        enqueue.spawnChild("ask", {
          id: askPrefix + event.messageId,
          input: { threadId: context.selectedId!, messageId: event.messageId, text },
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
          { target: "ready", actions: assign({ settings: ({ event }) => event.output }) },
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
        input: ({ context }) => context.place,
        onDone: {
          target: "ready",
          actions: [
            assign({
              threads: ({ event }) => [...event.output.page.threads],
              cursor: ({ event }) => event.output.page.cursor,
              listing: null,
              messages: {},
              older: {},
              // Another server may have other channels; the list loads them again when shown.
              channels: undefined,
              asks: ({ event }) => event.output.asks,
              // Keep the open thread across reconnects when the server still has it.
              selectedId: ({ context, event }) =>
                event.output.page.threads.some((t) => t.id === context.selectedId)
                  ? context.selectedId
                  : (event.output.page.threads[0]?.id ?? null),
              error: null,
            }),
            "loadMessages",
          ],
        },
        onError: {
          target: "ready",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },
    connecting: {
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
        reply: {
          guard: ({ context, event }) => context.selectedId !== null && event.text.trim() !== "",
          target: "sending",
          actions: assign({
            pending: ({ context, event }) => ({
              threadId: context.selectedId!,
              text: event.text.trim(),
            }),
            error: null,
          }),
        },
      },
    },
    sending: {
      invoke: {
        src: "reply",
        input: ({ context }) => context.pending!,
        onDone: {
          target: "ready",
          // The reply belongs to the thread it was sent from, even if the user moved on.
          actions: assign({
            messages: ({ context, event }) =>
              append(context.messages, context.pending!.threadId, event.output),
            pending: null,
          }),
        },
        onError: {
          target: "ready",
          actions: assign({ error: ({ event }) => String(event.error), pending: null }),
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

/** Shows a changed thread where the list shows it, or takes it out of a list it no longer belongs to. */
function file(
  context: { place: Place; threads: Thread[]; selectedId: string | null },
  thread: Thread,
) {
  if (thread.space === context.place.space && thread.settled === context.place.settled)
    return { threads: upsert(context.threads, thread) };
  const index = context.threads.findIndex((t) => t.id === thread.id);
  if (index < 0) return {};
  const threads = context.threads.toSpliced(index, 1);
  // Filing the open thread moves on to the next one, like an inbox.
  const next = threads[index] ?? threads[index - 1];
  return {
    threads,
    selectedId: context.selectedId === thread.id ? (next?.id ?? null) : context.selectedId,
  };
}

/** Replaces the thread with the same id, or adds a new one on top. */
const upsert = (threads: Thread[], thread: Thread) =>
  threads.some((t) => t.id === thread.id)
    ? threads.map((t) => (t.id === thread.id ? thread : t))
    : [thread, ...threads];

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
  return { ...asks, [messageId]: [...conversation.slice(0, -1), { ...last, ...result }] };
}
