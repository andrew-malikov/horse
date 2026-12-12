import { type Connection, isConfigured, type Preferences, type Settings } from "@domain/settings";
import type { SearchTarget } from "@domain/search";
import {
  type Ask,
  type Category,
  type ChannelMute,
  type ChatDestination,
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
  type SpaceCounts,
  type Thread,
  type ThreadDetails,
  type ThreadPage,
} from "@domain/thread";
import { createActorContext } from "@xstate/react";
import type { ConversationQuery, Update } from "./backend";
import {
  type AnyActorRef,
  assertEvent,
  assign,
  stopChild,
  enqueueActions,
  fromCallback,
  fromPromise,
  raise,
  setup,
} from "xstate";

type Loaded = {
  page?: Page | null;
  asks: Record<string, Ask[]>;
  counts: SpaceCounts;
  me: Profile;
  spaces: Space[];
  canSchedule: boolean;
};
type ReplyEvent = { type: "reply"; threadId?: string; onSent?: () => void } & Omit<
  Reply,
  "threadId"
>;
type List = {
  threads: Thread[];
  /** Where the next page starts; undefined once all are listed. */
  cursor: string | undefined;
  /** The child loading the next page; results of any other are stale. */
  listing: string | null;
  failed?: boolean;
};
/** The threads listed per space id; a space gets its list once first expanded. */
type Lists = Record<string, List>;
type Fetch = {
  refresh: boolean;
  arrivals: readonly Message[];
  threadDetails?: ThreadDetails;
  invalidated?: boolean;
  loadOlder?: boolean;
  retry?: boolean;
};
type Anchor = { messageId: string; offset: number };
export type Page =
  | {
      kind: "thread" | "channel";
      id: string;
      name?: string;
      link?: ChatDestination;
      /** Undefined before positioning, null when pinned to the latest message. */
      anchor?: Anchor | null;
    }
  | {
      kind: "meeting" | "calendar";
      id: string;
      name: string;
      link?: never;
    };
type PageHistory = Record<"back" | "forward", readonly Page[]>;
const emptyPageHistory: PageHistory = { back: [], forward: [] };

const defaults: Settings = {
  theme: "dark",
  debug: false,
  collapsed: [],
  collapsedChannelCategories: [],
  channelOrder: [],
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
const profileRead = "profile.read";
const profileWrite = "profile.write";
// Child id per change to the spaces.
const spacesPrefix = "spaces.";
// Child id per count of unread threads requested.
const countsId = "counts";

const emptyAccount = {
  connectionError: null,
  replyErrors: {},
  me: null,
  canSchedule: false,
  spaces: [],
  lists: {},
  counts: {},
  channels: undefined,
  page: null,
  pageHistory: emptyPageHistory,
  messages: {},
  threadDetails: {},
  older: {},
  channelHistory: {},
  fetching: {},
  asks: {},
};

const appSetup = setup({
  types: {
    context: {} as {
      settings: Settings;
      /** The connected user; null until loaded. */
      me: Profile | null;
      retriedLoad: boolean;
      /** Whether the lists show the settled threads rather than the ones still to deal with. */
      settled: boolean;
      /** The user's spaces, in order. */
      spaces: Space[];
      lists: Lists;
      counts: SpaceCounts;
      /** Every channel the user is in; undefined until the list is first shown. */
      channels: Category[] | undefined;
      page: Page | null;
      pageHistory: PageHistory;
      /** Messages of the threads opened so far, keyed by thread id. */
      messages: Record<string, readonly Message[]>;
      threadDetails: Record<string, ThreadDetails>;
      /** Where each loaded thread's older messages start; undefined once its root post is in. */
      older: Record<string, string | undefined>;
      channelHistory: Record<string, true>;
      fetching: Record<string, Fetch>;
      focused: boolean;
      replyErrors: Record<string, { message: string; scheduledAt?: number } | undefined>;
      pending: { reply: Reply; onSent?: () => void } | null;
      canSchedule: boolean;
      error: string | null;
      connectionError: string | null;
      /** The user's private conversation with the agent about each message, keyed by message id. */
      asks: Record<string, readonly Ask[]>;
    },
    events: {} as
      | { type: "resumePage" }
      | { type: "select"; threadId: string; name?: string; link?: ChatDestination }
      | { type: "selectChannel"; channelId: string; link?: ChatDestination }
      | { type: "openCalendar" }
      | { type: "leaveCalendar" }
      | { type: "openMeeting"; id: string; name: string }
      | { type: "closeMeeting"; id: string }
      | { type: "go"; direction: keyof PageHistory }
      | { type: "openLink"; href: string }
      | { type: "openSearchResult"; result: SearchTarget }
      | { type: "more"; space: string }
      | { type: "spaces"; change: SpaceChange }
      | { type: "settled" }
      | { type: "place"; threadId: string; place: Place }
      | { type: "channels" }
      | ({ type: "setChannelMuted" } & ChannelMute)
      | { type: "viewChannel"; channelId: string }
      | { type: "readThread"; threadId: string }
      | { type: "focusChanged"; focused: boolean }
      | { type: "position"; id: string; anchor: Anchor | null }
      | { type: "profile" }
      | { type: "status"; status: Status; dndUntil?: number }
      | { type: "clearCustomStatus" }
      | { type: "logout" }
      /** Loads the conversation, a thread or a channel, or its next older page. */
      | { type: "older"; id: string }
      | { type: "refreshMessages"; id: string; retry?: boolean }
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
          type: "xstate.done.actor.counts";
          actorId: string;
          output: SpaceCounts;
        }
      | {
          type: "xstate.done.actor.channels";
          actorId: string;
          output: Category[];
        }
      | { type: "xstate.done.actor.resolveDestination"; actorId: string; output: ChatDestination }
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
    recordThreadOpen: (_args, _params: { id: string }) => {},
    selectPage: assign(({ context, event }) => {
      assertEvent(event, ["select", "selectChannel"]);
      const link = event.link;
      const page: Page =
        event.type === "select"
          ? { kind: "thread", id: event.threadId, name: event.name, link }
          : { kind: "channel", id: event.channelId, link };
      page.name = pageName(context, page);
      if (samePage(context.page, page) && !link && !context.page?.link) return {};
      return visitPage(context, page);
    }),
    /** Loads the open thread's messages, then marks only the history on screen read. */
    open: enqueueActions(({ context, enqueue }) => {
      const page = context.page;
      if (page?.kind !== "thread") return;
      const { id: threadId, link } = page;
      const messages = context.messages[threadId];
      const seekingReply =
        link?.kind === "thread" &&
        link.id === threadId &&
        context.older[threadId] !== undefined &&
        !messages?.some((message) => message.id === link.messageId);
      if (!messages || seekingReply) enqueue.raise({ type: "older", id: threadId });
      else if (atLatest(page) && selectedThread(context)?.unread)
        enqueue.raise({ type: "readThread", threadId });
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
    count: enqueueActions(({ enqueue }) => {
      enqueue.stopChild(countsId);
      enqueue.spawnChild("counts", { id: countsId });
    }),
    stopAccountRequests: enqueueActions(({ enqueue, self }) => {
      enqueue.stopChild("resolveDestination");
      enqueue.stopChild("channels");
      enqueue.stopChild(countsId);
      enqueue.stopChild(profileRead);
      enqueue.stopChild(profileWrite);
      for (const id of Object.keys(self.getSnapshot().children))
        if (
          id.startsWith(askPrefix) ||
          id.startsWith(listPrefix) ||
          id.startsWith(placePrefix) ||
          id.startsWith(spacesPrefix) ||
          id.startsWith(messagesPrefix) ||
          id.startsWith(readPrefix)
        )
          enqueue.stopChild(id);
      enqueue.assign({ fetching: {} });
    }),
    fetchMessages: enqueueActions(({ context, event, enqueue }) => {
      assertEvent(event, ["older", "refreshMessages"]);
      const { id } = event;
      const refresh = event.type === "refreshMessages";
      const loaded = context.messages[id];
      const active = context.fetching[id];
      const cursor = context.older[id];
      if (active) {
        if (refresh || active.refresh)
          enqueue.assign({
            fetching: {
              ...context.fetching,
              [id]: {
                ...active,
                invalidated: active.invalidated || refresh,
                loadOlder: active.loadOlder || !refresh,
              },
            },
          });
        return;
      }
      if (refresh && event.retry && !loaded && id !== context.page?.id) return;
      if (!refresh && loaded && cursor === undefined) return;
      const channel = !!context.channelHistory[id];
      const oldest = loaded?.find((message) => channel || message.id !== id);
      enqueue.assign({
        fetching: {
          ...context.fetching,
          [id]: {
            refresh,
            arrivals: [],
            threadDetails: context.threadDetails[id],
            retry: refresh && event.retry,
          },
        },
      });
      enqueue.spawnChild("messages", {
        id: messagesPrefix + id,
        input: {
          id,
          channel,
          cursor: refresh ? undefined : cursor,
          through: refresh && loaded ? (oldest?.at ?? -Infinity) : undefined,
        },
      });
    }),
  },
  actors: {
    // Replaced via `.provide` with the host backend.
    settings: fromPromise<Settings>(async () => defaults),
    setPreferences: fromPromise<void, Partial<Preferences>>(async () => {}),
    connect: fromPromise<Connection, Connection>(async ({ input }) => input),
    load: fromPromise<Loaded, string>(async () => {
      throw new Error("No backend");
    }),
    threads: fromPromise<ThreadPage, Place & { cursor?: string }>(async () => ({
      threads: [],
    })),
    place: fromPromise<Thread, Place & { threadId: string }>(async () => {
      throw new Error("No backend");
    }),
    read: fromPromise<Thread | null, { threadId: string; through: number }>(async () => {
      throw new Error("No backend");
    }),
    spaces: fromPromise<Space[], SpaceChange | undefined>(async () => []),
    counts: fromPromise<SpaceCounts>(async () => ({})),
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
    resolveDestination: fromPromise<ChatDestination, string | SearchTarget>(async () => {
      throw new Error("No backend");
    }),
    messages: fromPromise<MessagePage, ConversationQuery>(async () => ({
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
});

const trackOpen = appSetup.enqueueActions(({ context, event, enqueue }) => {
  assertEvent(event, ["select", "go"]);
  const target =
    event.type === "select"
      ? { kind: "thread", id: event.threadId }
      : context.pageHistory[event.direction].at(-1);
  if (target?.kind !== "thread") return;
  if (context.page?.kind === "thread" && context.page.id === target.id) return;
  enqueue({ type: "recordThreadOpen", params: { id: target.id } });
});

const openPage = appSetup.enqueueActions(({ context, enqueue }) => {
  const page = context.page;
  if (!page) return;
  enqueue.stopChild("resolveDestination");
  if (page.kind === "meeting" || page.kind === "calendar") return;
  const { id, link } = page;
  const messages = context.messages[id];
  if (page.kind === "channel") {
    enqueue.assign({ channelHistory: { ...context.channelHistory, [id]: true } });
    if (messages) enqueue.raise({ type: "viewChannel", channelId: id });
    else enqueue.raise({ type: "older", id });
  } else if (
    link?.kind === "thread" &&
    messages &&
    context.older[id] === undefined &&
    !messages.some((message) => message.id === link.messageId)
  ) {
    enqueue.raise({ type: "refreshMessages", id });
  } else enqueue("open");
});

const resolveDestination = appSetup.enqueueActions(({ event, enqueue }) => {
  assertEvent(event, ["openLink", "openSearchResult"]);
  enqueue.stopChild("resolveDestination");
  enqueue.assign({ error: null });
  enqueue.spawnChild("resolveDestination", {
    id: "resolveDestination",
    input: event.type === "openLink" ? event.href : event.result,
  });
});

export const appMachine = appSetup.createMachine({
  id: "app",
  context: {
    settings: defaults,
    ...emptyAccount,
    retriedLoad: false,
    settled: false,
    focused: true,
    pending: null,
    error: null,
  },
  initial: "booting",
  invoke: { src: "updates" },
  on: {
    resumePage: { actions: openPage },
    select: { actions: [trackOpen, "selectPage", openPage] },
    selectChannel: { actions: ["selectPage", openPage] },
    openCalendar: {
      actions: [
        assign(({ context }) =>
          visitPage(context, { kind: "calendar", id: "calendar", name: "Calendar" }),
        ),
        openPage,
      ],
    },
    leaveCalendar: {
      guard: ({ context }) => context.page?.kind === "calendar",
      actions: enqueueActions(({ context, enqueue }) => {
        if (context.pageHistory.back.length) enqueue.raise({ type: "go", direction: "back" });
        else enqueue.assign({ page: null });
      }),
    },
    openMeeting: {
      actions: [
        assign(({ context, event }) =>
          visitPage(context, { kind: "meeting", id: event.id, name: event.name }),
        ),
        openPage,
      ],
    },
    closeMeeting: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const keep = (page: Page) => page.kind !== "meeting" || page.id !== event.id;
        const back = context.pageHistory.back.filter(keep);
        const forward = context.pageHistory.forward.filter(keep);
        const closingPage = context.page && !keep(context.page);
        enqueue.assign({
          page: closingPage ? (back.pop() ?? null) : context.page,
          pageHistory: { back, forward },
        });
        if (closingPage) enqueue(openPage);
      }),
    },
    go: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const { direction } = event;
        const other = direction === "back" ? "forward" : "back";
        const history = context.pageHistory[direction];
        const page = history.at(-1);
        if (!page) return;
        enqueue(trackOpen);
        enqueue.assign({
          // A previously visible permalink may now have newer replies below it.
          page:
            page.kind === "thread" && page.link?.kind === "thread" && page.anchor === null
              ? { ...page, anchor: undefined }
              : page,
          pageHistory: {
            ...context.pageHistory,
            [direction]: history.slice(0, -1),
            [other]: [...context.pageHistory[other], ...(context.page ? [context.page] : [])],
          },
          error: null,
        });
        enqueue(openPage);
      }),
    },
    openLink: { actions: resolveDestination },
    openSearchResult: { actions: resolveDestination },
    "xstate.done.actor.resolveDestination": {
      actions: enqueueActions(({ event: { output: link }, enqueue }) => {
        enqueue.raise(
          link.kind === "thread"
            ? { type: "select", threadId: link.id, link }
            : { type: "selectChannel", channelId: link.id, link },
        );
      }),
    },
    "xstate.error.actor.resolveDestination": {
      actions: assign({
        error: ({ event }) => `Could not open conversation. ${String(event.error)}`,
      }),
    },
    settled: {
      actions: [assign({ settled: ({ context }) => !context.settled, lists: {} }), "list"],
    },
    more: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const list = context.lists[event.space];
        if (!list || list.listing !== null || (list.cursor === undefined && !list.failed)) return;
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
        enqueueActions(({ context, event, enqueue }) => {
          if (
            !context.settled &&
            context.counts[guest]?.openPartial &&
            context.lists[guest]?.listing === event.actorId
          )
            enqueue("count");
        }),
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
          return {
            lists,
            ...(!context.page && first && visitPage(context, threadPage(first))),
          };
        }),
        "open",
      ],
    },
    "xstate.error.actor.list.*": {
      actions: assign(({ context, event }) => {
        const [space, list] = listing(context.lists, event.actorId) ?? [];
        if (!space || !list) return {};
        return {
          lists: { ...context.lists, [space]: { ...list, listing: null, failed: true } },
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
      actions: [assign(({ context, event }) => file(context, event.output, true)), "open", "count"],
    },
    "xstate.error.actor.place.*": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    readThread: {
      actions: enqueueActions(({ context, event: { threadId }, self, enqueue }) => {
        const id = readPrefix + threadId;
        const messages = context.messages[threadId];
        if (!context.focused || !messages || context.fetching[threadId] || running(self, id))
          return;
        enqueue.spawnChild("read", { id, input: { threadId, through: messages.at(-1)?.at ?? 0 } });
      }),
    },
    position: {
      actions: enqueueActions(({ context: { page }, event: { id, anchor }, enqueue }) => {
        if (!page || page.id !== id || (page.kind !== "thread" && page.kind !== "channel")) return;
        if (!anchor && atLatest(page)) return;
        enqueue.assign({ page: { ...page, anchor } });
        if (anchor) return;
        if (page.kind === "channel") enqueue.raise({ type: "viewChannel", channelId: id });
        else enqueue("open");
      }),
    },
    focusChanged: {
      actions: [
        assign({ focused: ({ event }) => event.focused }),
        "open",
        enqueueActions(({ context: { page }, event, enqueue }) => {
          if (event.focused && page?.kind === "channel")
            enqueue.raise({ type: "viewChannel", channelId: page.id });
        }),
      ],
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
    profile: {
      actions: enqueueActions(({ enqueue, self }) => {
        // A pending change already returns a fresh profile.
        if (self.getSnapshot().children[profileWrite]) return;
        enqueue.stopChild(profileRead);
        enqueue.spawnChild("me", { id: profileRead });
      }),
    },
    status: {
      actions: enqueueActions(({ event, enqueue }) => {
        enqueue.stopChild(profileRead);
        enqueue.stopChild(profileWrite);
        enqueue.spawnChild("setStatus", {
          id: profileWrite,
          input: { status: event.status, dndUntil: event.dndUntil },
        });
      }),
    },
    clearCustomStatus: {
      actions: enqueueActions(({ enqueue }) => {
        enqueue.stopChild(profileRead);
        enqueue.stopChild(profileWrite);
        enqueue.spawnChild("clearCustomStatus", { id: profileWrite });
      }),
    },
    "xstate.done.actor.profile.*": {
      actions: [
        stopChild(({ event }) => event.actorId),
        assign({ me: ({ event }) => event.output }),
      ],
    },
    "xstate.error.actor.profile.*": {
      actions: [
        stopChild(({ event }) => event.actorId),
        assign({ error: ({ event }) => String(event.error) }),
      ],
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
    "xstate.done.actor.counts": {
      actions: assign({ counts: ({ event }) => event.output }),
    },
    "xstate.error.actor.counts": {
      actions: assign({ error: ({ event }) => String(event.error) }),
    },
    older: { actions: "fetchMessages" },
    refreshMessages: { actions: "fetchMessages" },
    "xstate.done.actor.messages.*": {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const id = event.actorId.slice(messagesPrefix.length);
        const { [id]: fetch, ...fetching } = context.fetching;
        if (!fetch) return;
        const loaded = context.messages[id];
        const messages = merge(
          fetch.refresh
            ? [...(loaded?.filter((m) => m.ephemeral) ?? []), ...fetch.arrivals]
            : (loaded ?? fetch.arrivals),
          event.output.messages,
        );
        enqueue.assign({
          fetching,
          messages: { ...context.messages, [id]: messages },
          older: { ...context.older, [id]: event.output.cursor },
          // A thread update can arrive while its messages are loading.
          ...(event.output.thread && fetch.threadDetails === context.threadDetails[id]
            ? { threadDetails: { ...context.threadDetails, [id]: event.output.thread } }
            : {}),
        });
        if (fetch.invalidated) enqueue.raise({ type: "refreshMessages", id });
        else if (!loaded && id === context.page?.id && context.page.kind === "channel")
          enqueue.raise({ type: "viewChannel", channelId: id });
        if (id === context.page?.id && context.page.kind === "thread") {
          const { link } = context.page;
          if (
            link?.kind === "thread" &&
            link.id === id &&
            !fetch.invalidated &&
            event.output.cursor === undefined &&
            !messages.some((message) => message.id === link.messageId)
          ) {
            enqueue.assign({ error: "The linked message is unavailable." });
          }
          enqueue("open");
        }
        if (fetch.loadOlder) enqueue.raise({ type: "older", id });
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
      actions: enqueueActions(({ context, event: { channelId }, enqueue, self }) => {
        const { page } = context;
        if (
          !context.focused ||
          page?.kind !== "channel" ||
          page.id !== channelId ||
          !atLatest(page) ||
          !context.messages[channelId]
        )
          return;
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
      actions: enqueueActions(({ context, event, enqueue }) => {
        const id = event.actorId.slice(messagesPrefix.length);
        const { [id]: fetch, ...fetching } = context.fetching;
        if (!fetch) return;
        enqueue.assign({ fetching });
        if (fetch.invalidated) enqueue.raise({ type: "refreshMessages", id });
        else if (fetch.refresh && !fetch.retry)
          enqueue.raise({ type: "refreshMessages", id, retry: true }, { delay: 1500 });
        else enqueue.assign({ error: String(event.error) });
        if (fetch.loadOlder) enqueue.raise({ type: "older", id });
      }),
    },
    thread: {
      actions: [assign(({ context, event }) => file(context, event.thread)), "open", "count"],
    },
    message: {
      actions: [
        assign(({ context, event }) => receive(context, event.threadId, event.message)),
        enqueueActions(({ context, event, enqueue }) => {
          if (context.page?.id === event.threadId) enqueue("open");
        }),
      ],
    },
    resume: {
      actions: enqueueActions(({ context: { page, me }, enqueue }) => {
        if (me && (page?.kind === "channel" || page?.kind === "thread"))
          enqueue.raise({ type: "refreshMessages", id: page.id });
      }),
    },
    postsChanged: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const open =
          context.page?.kind === "channel" || context.page?.kind === "thread"
            ? context.page.id
            : undefined;
        const ids =
          event.ids ??
          new Set([open, ...Object.keys(context.messages), ...Object.keys(context.fetching)]);
        for (const id of ids)
          if (id && (id === open || context.messages[id] || context.fetching[id]))
            enqueue.raise({ type: "refreshMessages", id });
      }),
    },
    synced: {
      actions: enqueueActions(({ event, enqueue }) => {
        for (const thread of event.threads) enqueue.assign((args) => file(args.context, thread));
        if (event.removed.length) {
          const removed = new Set(event.removed);
          enqueue.assign(({ context }) => {
            const available = (page: Page) => page.kind !== "thread" || !removed.has(page.id);
            const page = context.page && available(context.page) ? context.page : null;
            const keep = (entries: readonly Page[]) =>
              entries
                .filter(available)
                .filter((entry, index, pages) => !samePage(entry, pages[index + 1] ?? page));
            return {
              lists: Object.fromEntries(
                Object.entries(context.lists).map(([space, list]) => [
                  space,
                  { ...list, threads: list.threads.filter((thread) => !removed.has(thread.id)) },
                ]),
              ),
              page,
              pageHistory: {
                back: keep(context.pageHistory.back),
                forward: keep(context.pageHistory.forward),
              },
            };
          });
        }
        enqueue("count");
        enqueue.raise({ type: "channelsChanged" });
        enqueue("open");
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
        context.page !== null &&
        context.page.kind !== "meeting" &&
        context.page.kind !== "calendar" &&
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
            threadId: context.page!.id,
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
      on: { connect: "connecting" },
      invoke: {
        src: "load",
        input: ({ context }) => context.settings.server,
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
              threadDetails: {},
              older: {},
              channelHistory: {},
              fetching: {},
              // Another server may have other channels; the list loads them again when shown.
              channels: undefined,
              page: ({ event }) => event.output.page ?? null,
              pageHistory: emptyPageHistory,
              asks: ({ event }) => event.output.asks,
              connectionError: null,
              error: null,
            }),
            "list",
            raise({ type: "resumePage" }),
          ],
        },
        onError: {
          target: "offline",
          actions: assign(({ event }) => ({
            error: String(event.error),
            connectionError: String(event.error),
          })),
        },
      },
    },
    offline: {
      // One delayed attempt covers a brief outage while the app stays focused.
      after: {
        10_000: {
          guard: ({ context }) => !context.retriedLoad,
          target: "loading",
          actions: assign({ retriedLoad: true }),
        },
      },
      on: {
        resume: { target: "loading", actions: assign({ retriedLoad: false }) },
        connect: "connecting",
        logout: "loggingOut",
      },
    },
    connecting: {
      invoke: {
        src: "connect",
        input: ({ event }) => {
          assertEvent(event, "connect");
          return event.connection;
        },
        onDone: {
          target: "loading",
          actions: [
            "stopAccountRequests",
            assign({
              settings: ({ context, event }) => ({ ...context.settings, ...event.output }),
              retriedLoad: false,
              error: null,
              ...emptyAccount,
            }),
          ],
        },
        onError: {
          target: "ready",
          actions: assign(({ event }) => ({
            error: String(event.error),
            connectionError: String(event.error),
          })),
        },
      },
    },
    ready: {
      on: {
        connect: "connecting",
        logout: "loggingOut",
        reply: {
          // Files alone make a post too.
          guard: ({ context, event }) =>
            context.page !== null &&
            context.page.kind !== "meeting" &&
            context.page.kind !== "calendar" &&
            (event.scheduledAt === undefined || context.canSchedule) &&
            (event.text.trim() !== "" || (event.files?.length ?? 0) > 0),
          target: "sending",
          actions: assign({
            replyErrors: ({ context, event }) => ({
              ...context.replyErrors,
              [event.threadId ?? context.page!.id]: undefined,
            }),
            pending: ({ context, event }) => ({
              reply: {
                threadId: event.threadId ?? context.page!.id,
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
      invoke: {
        src: "logout",
        // The view asks to connect again once the login is gone.
        onDone: {
          target: "ready",
          actions: [
            "stopAccountRequests",
            assign({
              settings: ({ context }) => ({
                ...context.settings,
                token: "",
                session: "",
                antibot: "",
              }),
              ...emptyAccount,
              error: null,
            }),
          ],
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
            assign(({ context, event }) => ({
              ...(event.output && receive(context, context.pending!.reply.threadId, event.output)),
              pending: null,
            })),
          ],
        },
        onError: {
          target: "ready",
          actions: assign({
            replyErrors: ({ context, event }) => {
              const { threadId, scheduledAt } = context.pending!.reply;
              return {
                ...context.replyErrors,
                [threadId]: { message: String(event.error), scheduledAt },
              };
            },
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
export function selectedThread({ lists, page }: { lists: Lists; page: Page | null }) {
  if (page?.kind !== "thread") return;
  return Object.values(lists)
    .flatMap((list) => list.threads)
    .find((t) => t.id === page.id);
}

const threadPage = (thread: Thread): Page => ({
  kind: "thread",
  id: thread.id,
  name: `~${thread.channel}`,
});

export function pageName(
  { lists, channels }: { lists: Lists; channels: Category[] | undefined },
  page: Page | null,
) {
  if (!page) return;
  const thread = selectedThread({ lists, page });
  if (thread) return `~${thread.channel}`;
  if (page.kind === "channel") {
    const channel = channels?.flatMap((c) => c.channels).find((c) => c.id === page.id);
    if (channel) return `${channel.direct ? "@" : "~"}${channel.name}`;
  }
  return page.name ?? page.link?.name;
}

// A permalink must finish positioning before it can acknowledge the newest reply.
const atLatest = (page: Extract<Page, { kind: "thread" | "channel" }>) =>
  page.anchor === undefined ? page.link?.kind !== "thread" : page.anchor === null;

const messageTarget = (page?: Page | null) =>
  page?.link?.kind === "thread" ? page.link.messageId : undefined;

const samePage = (a: Page | null | undefined, b: Page | null) =>
  a?.kind === b?.kind && a?.id === b?.id && messageTarget(a) === messageTarget(b);

function visitPage(context: { page: Page | null; pageHistory: PageHistory }, page: Page | null) {
  if (samePage(context.page, page)) return { page };
  const back = context.page
    ? [...context.pageHistory.back, context.page]
    : context.pageHistory.back;
  return {
    page,
    pageHistory: {
      back: samePage(back.at(-1), page) ? back.slice(0, -1) : back,
      forward: [],
    },
  };
}

/** The space whose list the child is loading. */
const listing = (lists: Lists, actorId: string) =>
  Object.entries(lists).find(([, list]) => list.listing === actorId);

/** Shows a changed thread in the list it belongs to and takes it out of any other. */
function file(
  context: {
    settled: boolean;
    lists: Lists;
    page: Page | null;
    pageHistory: PageHistory;
    threadDetails: Record<string, ThreadDetails>;
    fetching: Record<string, Fetch>;
  },
  thread: Thread,
  manual = false,
) {
  let { page } = context;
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
    if (manual && page?.kind === "thread" && page.id === thread.id) {
      const next = threads[index] ?? threads[index - 1];
      page = next ? threadPage(next) : null;
    }
    lists[space] = { ...list, threads };
  }
  const { id, replies, space, settled, text } = thread;
  return {
    lists,
    ...visitPage(context, page),
    ...((context.threadDetails[id] ||
      context.fetching[id] ||
      (context.page?.kind === "thread" && context.page.id === id)) && {
      threadDetails: {
        ...context.threadDetails,
        [id]: {
          replies,
          lastViewedAt: thread.lastViewedAt,
          rootText: text,
          place: { space, settled },
        },
      },
    }),
  };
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
  return { ...messages, [threadId]: merge(thread, [message]) };
};

/** Keeps a post delivered during a request, including before the first page appears. */
const receive = (
  {
    messages,
    fetching,
  }: {
    messages: Record<string, readonly Message[]>;
    fetching: Record<string, Fetch>;
  },
  id: string,
  message: Message,
) => {
  const active = fetching[id];
  return {
    messages: append(messages, id, message),
    fetching: active
      ? { ...fetching, [id]: { ...active, arrivals: merge(active.arrivals, [message]) } }
      : fetching,
  };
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
