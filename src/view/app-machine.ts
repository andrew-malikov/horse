import { appendStep, type AgentReply } from "@domain/agent";
import { routingHistory } from "@domain/routing";
import type { CalendarEvent } from "@domain/calendar";
import {
  addNotice,
  emptyHistory,
  type MailNotice,
  type Notice,
  recentHistory,
} from "@domain/notifications";
import { type Connection, isConfigured, type Preferences, type Settings } from "@domain/settings";
import type { SearchTarget } from "@domain/search";
import {
  type Ask,
  type Category,
  type ChannelMute,
  type ChatDestination,
  type MessagePage,
  type Place,
  type ThreadPlacement,
  type CustomStatusChange,
  type Profile,
  type Reply,
  type ReplyResult,
  type UploadProgress,
  type Status,
  type Question,
  guest,
  type Space,
  type SpaceChange,
  type SpaceCounts,
  type Thread,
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

import {
  type Anchor,
  type Page,
  type PageHistory,
  atLatest,
  fileThread,
  isConversation,
  listing,
  listKey,
  newestFirst,
  pageName,
  removeThreads,
  samePage,
  selectedThread,
  threadPage,
  visitPage,
} from "./inbox";
import {
  type MessageRequest,
  requestMessages,
  loadedMessages,
  missingLinkedReply,
  receive,
  trimHistory,
} from "./messages";
import {
  type Account,
  type Loaded,
  defaults,
  emptyAccount,
  loadedAccount,
  loggedOutAccount,
  connectedAccount,
  connectionFailed,
} from "./account";

type ReplyEvent = { type: "reply"; threadId?: string; onSent?: () => void } & Omit<
  Reply,
  "threadId"
>;

// Child id per chat, so concurrent asks route their results back by id.
const askPrefix = "ask.";
// Child id per thread whose messages are loading.
const messagesPrefix = "messages.";
// Child id per page of threads requested; only the latest one is listed.
const listPrefix = "list.";
// Child id per thread being filed.
const placePrefix = "place.";
// Child id per thread being marked read.
const readPrefix = "read.";
const profilePoll = "profile.poll";
const profileRead = "profile.read";
const profileWrite = "profile.write";
// Child id per change to the spaces.
const spacesPrefix = "spaces.";
// Child id per count of unread threads requested.
const countsId = "counts";

const appSetup = setup({
  types: {
    context: {} as Account & {
      focused: boolean;
      pending: { reply: Reply; progress?: UploadProgress; onSent?: () => void } | null;
      error: string | null;
    },
    events: {} as
      | { type: "meetingScheduled"; event: CalendarEvent }
      | { type: "expireNotifications" }
      | { type: "clearNotifications" }
      | { type: "restoreNotifications"; notices: readonly Notice[] }
      | { type: "routingSeen" }
      | { type: "notificationsSeen" }
      | { type: "resumePage" }
      | { type: "emptySpace"; space: string }
      | {
          type: "select";
          threadId: string;
          space?: string;
          anchor?: Anchor | null;
          name?: string;
          link?: ChatDestination;
        }
      | {
          type: "selectChannel";
          channelId: string;
          space?: string;
          anchor?: Anchor | null;
          link?: ChatDestination;
        }
      | { type: "openCalendar"; appointment?: Pick<CalendarEvent, "id" | "start"> }
      | { type: "openMail"; mailId?: string }
      | { type: "mailReceived"; notices: MailNotice[] }
      | { type: "leaveWorkspace" }
      | { type: "openMeeting"; id: string; name: string }
      | { type: "closeMeeting"; id: string }
      | { type: "go"; direction: keyof PageHistory }
      | { type: "openLink"; href: string }
      | { type: "openSearchResult"; result: SearchTarget }
      | { type: "more"; space: string; settled?: boolean }
      | { type: "spaces"; change?: SpaceChange }
      | { type: "settled"; space: string }
      | { type: "place"; threadId: string; place: Place; follow?: boolean }
      | { type: "reorderCategories"; names: string[] }
      | { type: "channels" }
      | ({ type: "setChannelMuted" } & ChannelMute)
      | { type: "viewChannel"; channelId: string }
      | { type: "readThread"; threadId: string }
      | { type: "focusChanged"; focused: boolean }
      | { type: "position"; id: string; anchor: Anchor | null }
      | { type: "pollProfile" }
      | { type: "status"; status: Status; dndUntil?: number }
      | ({ type: "setCustomStatus" } & CustomStatusChange)
      | { type: "logout" }
      | { type: "historyMounted"; id: string; channel?: boolean }
      | { type: "historyClosed"; id: string }
      | MessageRequest
      | ReplyEvent
      | ({ type: "ask" } & Question)
      | { type: "adapters"; adapters: Settings["adapters"] }
      | { type: "preferences"; preferences: Partial<Preferences> }
      | { type: "connect"; connection: Connection }
      | Update
      | {
          type: `xstate.done.actor.ask.${string}`;
          actorId: string;
          output: AgentReply;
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
      | { type: "xstate.done.actor.reorderCategories"; actorId: string }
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
    chime: (_args, _params: { senderId: string }) => {},
    saveNotifications: (_args, _params: undefined) => {},
    recordThreadOpen: (_args, _params: { id: string }) => {},
    selectPage: assign(({ context, event }) => {
      assertEvent(event, ["select", "selectChannel"]);
      const link = event.link;
      const page: Page =
        event.type === "select"
          ? { kind: "thread", id: event.threadId, name: event.name, link }
          : { kind: "channel", id: event.channelId, link };
      page.space =
        event.space ??
        (page.kind === "thread"
          ? selectedThread({ lists: context.lists, page })?.space
          : undefined);
      page.anchor = event.anchor;
      page.name = pageName(context, page);
      if (samePage(context.page, page) && !link && !context.page?.link) return {};
      return { ...visitPage(context, page), emptySpace: page.space };
    }),
    /** Loads the open thread's messages, then marks only the history on screen read. */
    open: enqueueActions(({ context, enqueue }) => {
      const page = context.page;
      if (page?.kind !== "thread") return;
      const threadId = page.id;
      const messages = context.messages[threadId];
      if (
        !messages ||
        (context.older[threadId] !== undefined && missingLinkedReply(page, messages))
      )
        enqueue.raise({ type: "older", id: threadId });
      else if (atLatest(page) && selectedThread(context)?.unread)
        enqueue.raise({ type: "readThread", threadId });
    }),
    list: enqueueActions(({ context, enqueue }) => {
      const { hidden, settledSpaces } = context.settings;
      for (const { id: space } of context.spaces) {
        if (hidden.includes(space)) continue;
        if (!context.lists[space]) enqueue.raise({ type: "more", space });
        if (settledSpaces.includes(space) && !context.lists[listKey(space, true)])
          enqueue.raise({ type: "more", space, settled: true });
      }
    }),
    count: enqueueActions(({ enqueue }) => {
      enqueue.stopChild(countsId);
      enqueue.spawnChild("counts", { id: countsId });
    }),
    refreshDirtyChannels: enqueueActions(({ context, enqueue }) => {
      if (!context.channelsDirty) return;
      enqueue.assign({ channelsDirty: false });
      enqueue.spawnChild("channels", { id: "channels" });
    }),
    stopAccountRequests: enqueueActions(({ enqueue, self }) => {
      enqueue.stopChild("resolveDestination");
      enqueue.stopChild("reorderCategories");
      enqueue.stopChild("channels");
      enqueue.stopChild(countsId);
      enqueue.stopChild(profilePoll);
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
      const request = requestMessages(context, event);
      if (!request) return;
      enqueue.assign({ fetching: request.fetching });
      if (request.input)
        enqueue.spawnChild("messages", {
          id: messagesPrefix + event.id,
          input: request.input,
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
    canSchedule: fromPromise<boolean, boolean>(async () => false),
    threads: fromPromise<ThreadPage, Place & { cursor?: string }>(async () => ({
      threads: [],
    })),
    place: fromPromise<Thread, ThreadPlacement>(async () => {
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
    setCustomStatus: fromPromise<Profile, CustomStatusChange>(async () => {
      throw new Error("No backend");
    }),
    logout: fromPromise<void>(async () => {}),
    channels: fromPromise<Category[]>(async () => []),
    reorderCategories: fromPromise<void, string[]>(async () => {}),
    setChannelMuted: fromPromise<void, ChannelMute>(async () => {}),
    viewChannel: fromPromise<void, { channelId: string }>(async () => {}),
    resolveDestination: fromPromise<ChatDestination, string | SearchTarget>(async () => {
      throw new Error("No backend");
    }),
    messages: fromPromise<MessagePage, ConversationQuery>(async () => ({
      messages: [],
    })),
    /** Sends an event whenever the server changes a thread or posts in one. */
    profileTimer: fromCallback(({ sendBack }) => {
      const timer = setInterval(() => sendBack({ type: "pollProfile" }), 60_000);
      return () => clearInterval(timer);
    }),
    updates: fromCallback<Update>(() => () => {}),
    reply: fromPromise<ReplyResult, Reply>(async () => {
      throw new Error("No backend");
    }),
    ask: fromPromise<AgentReply, Question>(async () => {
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
  if (!isConversation(page)) return;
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

const loadAccount = (failure: "offline" | "offline.paused") =>
  appSetup.createStateConfig({
    invoke: {
      src: "load",
      input: ({ context }) => context.settings.server,
      onDone: {
        target: "#app.ready",
        actions: [
          assign(({ context, event }) => loadedAccount(event.output, context.routing)),
          "list",
          raise({ type: "channels" }),
          raise({ type: "resumePage" }),
        ],
      },
      onError: {
        target: failure,
        actions: assign(({ event }) => connectionFailed(event.error)),
      },
    },
  });

export const appMachine = appSetup.createMachine({
  id: "app",
  context: {
    settings: defaults,
    ...emptyAccount,
    focused: true,
    pending: null,
    error: null,
  },
  initial: "booting",
  invoke: { src: "updates" },
  on: {
    resumePage: { actions: openPage },
    emptySpace: {
      actions: assign(({ context, event }) => ({
        ...visitPage(context, null),
        emptySpace: event.space,
      })),
    },
    select: { actions: [trackOpen, "selectPage", openPage] },
    selectChannel: { actions: ["selectPage", openPage] },
    openCalendar: {
      actions: [
        assign(({ context, event }) =>
          visitPage(context, {
            kind: "calendar",
            id: "calendar",
            name: "Calendar",
            appointment: event.appointment,
          }),
        ),
        openPage,
      ],
    },
    openMail: {
      actions: [
        assign(({ context, event }) =>
          visitPage(context, { kind: "mail", id: "mail", name: "Email", mailId: event.mailId }),
        ),
        openPage,
      ],
    },
    leaveWorkspace: {
      guard: ({ context }) =>
        context.page?.kind === "calendar" ||
        context.page?.kind === "mail" ||
        context.page?.kind === "meeting",
      actions: enqueueActions(({ context, enqueue }) => {
        const back = context.pageHistory.back;
        const index = back.findLastIndex(isConversation);
        if (index < 0) enqueue.assign({ page: null });
        else {
          enqueue.assign({
            pageHistory: { ...context.pageHistory, back: back.slice(0, index + 1) },
          });
          enqueue.raise({ type: "go", direction: "back" });
        }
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
      actions: enqueueActions(({ context, event: { space }, enqueue }) => {
        const { settledSpaces } = context.settings;
        const selected = selectedThread(context);
        const closing = settledSpaces.includes(space);
        const cached = context.lists[listKey(space, true)]?.threads[0];
        if (!closing && !context.page && context.emptySpace === space && cached) {
          enqueue.raise({ type: "select", threadId: cached.id, space });
        }
        if (closing && selected?.space === space && selected.settled) {
          const first = context.lists[space]?.threads[0];
          enqueue.raise(
            first ? { type: "select", threadId: first.id, space } : { type: "emptySpace", space },
          );
        }
        enqueue.raise({
          type: "preferences",
          preferences: {
            settledSpaces: closing
              ? settledSpaces.filter((id) => id !== space)
              : [...settledSpaces, space],
          },
        });
      }),
    },
    more: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const { space, settled = false } = event;
        const key = listKey(space, settled);
        const list = context.lists[key];
        if (list && (list.listing !== null || (list.cursor === undefined && !list.failed))) return;
        const id = listPrefix + crypto.randomUUID();
        enqueue.assign({
          lists: {
            ...context.lists,
            [key]: { settled, threads: [], cursor: undefined, ...list, listing: id },
          },
        });
        enqueue.spawnChild("threads", { id, input: { space, settled, cursor: list?.cursor } });
      }),
    },
    "xstate.done.actor.list.*": {
      actions: [
        enqueueActions(({ context, event, enqueue }) => {
          if (context.counts[guest]?.openPartial && context.lists[guest]?.listing === event.actorId)
            enqueue("count");
        }),
        assign(({ context, event }) => {
          const [space, list] = listing(context.lists, event.actorId) ?? [];
          if (!space || !list) return {};
          const known = new Set(
            Object.values(context.lists).flatMap((l) => l.threads.map((t) => t.id)),
          );
          const lists = {
            ...context.lists,
            [space]: {
              settled: list.settled,
              // Threads that arrived over the websocket meanwhile are listed already.
              threads: [
                ...list.threads,
                ...event.output.threads.filter((t) => !known.has(t.id)),
              ].sort(newestFirst),
              cursor: event.output.cursor,
              listing: null,
            },
          };
          // Once the user has picked a space, a late list must not take them elsewhere.
          function firstIn(id: string) {
            const open = lists[id];
            if (!open || open.listing) return;
            return (
              open.threads[0] ??
              (context.settings.settledSpaces.includes(id)
                ? lists[listKey(id, true)]?.threads[0]
                : undefined)
            );
          }
          const first = context.emptySpace
            ? firstIn(context.emptySpace)
            : context.spaces.map((s) => firstIn(s.id)).find(Boolean);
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
          input: { threadId: event.threadId, follow: event.follow, ...event.place },
        });
      }),
    },
    "xstate.done.actor.place.*": {
      actions: [
        assign(({ context, event }) => fileThread(context, event.output, true)),
        "open",
        "count",
      ],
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
      actions: enqueueActions(({ context: { page, messages }, event: { id, anchor }, enqueue }) => {
        if (!isConversation(page) || page.id !== id) return;
        if (!anchor && atLatest(page)) return;
        if (anchor) {
          const at = messages[id]?.find((m) => m.id === anchor.messageId)?.at;
          enqueue.assign({ page: { ...page, anchor: { ...anchor, at } } });
          return;
        }
        enqueue.assign({ page: { ...page, anchor: null } });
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
        enqueue.assign(fileThread(context, event.output));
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
        enqueue.stopChild(profilePoll);
        enqueue.stopChild(profileRead);
        enqueue.spawnChild("me", { id: profileRead });
      }),
    },
    status: {
      actions: enqueueActions(({ event, enqueue }) => {
        enqueue.stopChild(profilePoll);
        enqueue.stopChild(profileRead);
        enqueue.stopChild(profileWrite);
        enqueue.spawnChild("setStatus", {
          id: profileWrite,
          input: { status: event.status, dndUntil: event.dndUntil },
        });
      }),
    },
    setCustomStatus: {
      actions: enqueueActions(({ event, enqueue }) => {
        enqueue.stopChild(profilePoll);
        enqueue.stopChild(profileRead);
        enqueue.stopChild(profileWrite);
        enqueue.spawnChild("setCustomStatus", {
          id: profileWrite,
          input: { status: event.status, availability: event.availability },
        });
      }),
    },
    "xstate.done.actor.profile.*": {
      actions: [
        stopChild(({ event }) => event.actorId),
        assign({ me: ({ event }) => event.output }),
      ],
    },
    "xstate.error.actor.profile.poll": { actions: stopChild(profilePoll) },
    "xstate.error.actor.profile.*": {
      actions: [
        stopChild(({ event }) => event.actorId),
        assign({ error: ({ event }) => String(event.error) }),
      ],
    },
    spacesChanged: { actions: enqueueActions(({ enqueue }) => enqueue.raise({ type: "spaces" })) },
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
          const gone = context.spaces
            .filter(({ id }) => !spaces.some((s) => s.id === id))
            .map((s) => s.id);
          // A deleted space's threads moved to the guest space, so that one lists again too.
          for (const id of gone.length > 0 ? [...gone, guest] : []) {
            delete lists[id];
            delete lists[listKey(id, true)];
          }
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
    historyMounted: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const { id } = event;
        enqueue.assign({
          mounted: [...context.mounted, id],
          inactive: context.inactive.filter((entry) => entry !== id),
        });
        // Widening the window may bring back a pane whose history was evicted.
        if (id !== context.page?.id && !context.messages[id] && !context.fetching[id]) {
          if (event.channel)
            enqueue.assign({ channelHistory: { ...context.channelHistory, [id]: true } });
          enqueue.raise({ type: "older", id });
        }
      }),
    },
    historyClosed: {
      actions: assign(({ context, event }) => {
        const index = context.mounted.indexOf(event.id);
        if (index < 0) return {};
        const mounted = context.mounted.toSpliced(index, 1);
        return { mounted, ...trimHistory({ ...context, mounted }) };
      }),
    },
    older: { actions: "fetchMessages" },
    refreshMessages: { actions: "fetchMessages" },
    "xstate.done.actor.messages.*": {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const id = event.actorId.slice(messagesPrefix.length);
        const result = loadedMessages(context, id, event.output);
        if (!result) return;
        const { fetch, loaded, messages, changes } = result;
        enqueue.assign(changes);
        enqueue.assign(({ context: updated }) => trimHistory(updated));
        if (fetch.invalidated) enqueue.raise({ type: "refreshMessages", id });
        const page = context.page?.id === id ? context.page : null;
        if (!fetch.invalidated && !loaded && page?.kind === "channel")
          enqueue.raise({ type: "viewChannel", channelId: id });
        if (page?.kind === "thread") {
          if (
            !fetch.invalidated &&
            event.output.cursor === undefined &&
            missingLinkedReply(page, messages)
          )
            enqueue.assign({ error: "The linked message is unavailable." });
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
        if (!context.me) return;
        // A busy server can invalidate the list faster than it loads. Show the
        // current result, then cover all changes during that request in one pass.
        if (running(self, "channels")) enqueue.assign({ channelsDirty: true });
        else if (context.channels) enqueue.spawnChild("channels", { id: "channels" });
      }),
    },
    "xstate.done.actor.channels": {
      actions: [assign({ channels: ({ event }) => event.output }), "refreshDirtyChannels"],
    },
    "xstate.error.actor.channels": {
      actions: [assign({ error: ({ event }) => String(event.error) }), "refreshDirtyChannels"],
    },
    reorderCategories: {
      actions: enqueueActions(({ event, enqueue, self }) => {
        if (running(self, "reorderCategories")) return;
        enqueue.spawnChild("reorderCategories", { id: "reorderCategories", input: event.names });
      }),
    },
    "xstate.done.actor.reorderCategories": {
      actions: enqueueActions(({ enqueue }) => enqueue.raise({ type: "channelsChanged" })),
    },
    "xstate.error.actor.reorderCategories": {
      actions: [
        assign({ error: ({ event }) => String(event.error) }),
        enqueueActions(({ enqueue }) => enqueue.raise({ type: "channelsChanged" })),
      ],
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
      actions: [assign(({ context, event }) => fileThread(context, event.thread)), "open", "count"],
    },
    routingSeen: { actions: assign({ routingErrorUnread: false }) },
    routing: {
      actions: assign({
        routingErrorUnread: ({ context, event }) =>
          context.routingErrorUnread ||
          event.event.status === "failed" ||
          event.event.status === "invalid",
        routing: ({ context, event }) => routingHistory(context.routing, event.event),
      }),
    },
    typing: { actions: assign({ typing: ({ event }) => event.typing }) },
    presence: { actions: assign({ presence: ({ event }) => event.statuses }) },
    online: {
      actions: assign(({ event, context }) =>
        event.online
          ? { online: true, error: connectionError(context.error) ? null : context.error }
          : { online: false, typing: {} },
      ),
    },
    expireNotifications: {
      actions: enqueueActions(({ context, enqueue }) => {
        const { notices, notificationsUnread } = recentHistory(context);
        if (notices === context.notices) return;
        enqueue.assign({ notices, notificationsUnread });
        enqueue("saveNotifications");
      }),
    },
    clearNotifications: { actions: [assign(emptyHistory), "saveNotifications"] },
    restoreNotifications: {
      guard: ({ context }) => context.notices.length === 0,
      actions: [
        assign(({ event }) =>
          recentHistory({ notices: event.notices, notificationsUnread: false }),
        ),
        "saveNotifications",
      ],
    },
    notificationsSeen: {
      guard: ({ context }) => context.notificationsUnread,
      actions: [assign({ notificationsUnread: false }), "saveNotifications"],
    },
    mailReceived: {
      guard: ({ context }) => !context.settings.notificationsMuted,
      actions: enqueueActions(({ context, event, enqueue }) => {
        const notices = event.notices.reduceRight(
          (items, item) => addNotice(items, item),
          context.notices,
        );
        if (notices === context.notices) return;
        enqueue.assign({ notices, notificationsUnread: true });
        enqueue("saveNotifications");
      }),
    },
    meetingScheduled: {
      guard: ({ context }) => !context.settings.notificationsMuted,
      actions: enqueueActions(({ context, event, enqueue }) => {
        const notices = addNotice(context.notices, {
          kind: "meeting",
          event: event.event,
          at: Date.now(),
        });
        if (notices === context.notices) return;
        enqueue.assign({ notices, notificationsUnread: true });
        enqueue("saveNotifications");
      }),
    },
    notification: {
      guard: ({ context }) => !!context.me && !context.settings.notificationsMuted,
      actions: enqueueActions(({ context, event: { notification }, enqueue }) => {
        const { settings, me, focused, page, notices } = context;
        const next = addNotice(notices, notification);
        if (next === notices) return;
        enqueue.assign({ notices: next, notificationsUnread: true });
        enqueue("saveNotifications");
        if (
          settings.sounds &&
          me?.status !== "dnd" &&
          !(
            focused &&
            isConversation(page) &&
            atLatest(page) &&
            (page.id === notification.conversationId || page.id === notification.postId)
          )
        )
          enqueue({ type: "chime", params: { senderId: notification.senderId } });
      }),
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
        if (me && isConversation(page)) enqueue.raise({ type: "refreshMessages", id: page.id });
      }),
    },
    postsChanged: {
      actions: enqueueActions(({ context, event, enqueue }) => {
        const open = isConversation(context.page) ? context.page.id : undefined;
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
        for (const thread of event.threads)
          enqueue.assign((args) => fileThread(args.context, thread));
        if (event.removed.length)
          enqueue.assign(({ context }) => removeThreads(context, event.removed));
        enqueue("count");
        enqueue.raise({ type: "channelsChanged" });
        enqueue("open");
      }),
    },
    adapters: {
      actions: assign(({ context, event }) => ({
        settings: { ...context.settings, adapters: event.adapters },
      })),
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
    chatTitle: {
      actions: assign({
        asks: ({ context, event }) => {
          const turns = context.asks[event.id];
          if (!turns?.[0]) return context.asks;
          return {
            ...context.asks,
            [event.id]: turns.with(0, { ...turns[0], title: event.title }),
          };
        },
      }),
    },
    agentChunk: {
      actions: assign({
        asks: ({ context, event }) => {
          const last = context.asks[event.id]?.at(-1);
          if (!last?.work || !isPending(context.asks[event.id])) return context.asks;
          return settle(context.asks, askPrefix + event.id, {
            work: { ...last.work, steps: appendStep(last.work.steps, event.step) },
          });
        },
      }),
    },
    ask: {
      guard: ({ context, event }) =>
        isConversation(context.page) &&
        event.text.trim() !== "" &&
        !isPending(context.asks[event.messageId]),
      actions: enqueueActions(({ context, event, enqueue }) => {
        const text = event.text.trim();
        const conversation = [
          ...(context.asks[event.messageId] ?? []),
          { question: text, chat: event.chat, work: { startedAt: Date.now(), steps: [] } },
        ];
        enqueue.assign({
          asks: { ...context.asks, [event.messageId]: conversation },
        });
        enqueue.spawnChild("ask", {
          id: askPrefix + event.messageId,
          input: { chat: event.chat, messageId: event.messageId, text },
        });
      }),
    },
    "xstate.done.actor.ask.*": {
      actions: assign({
        asks: ({ context, event }) => settle(context.asks, event.actorId, event.output),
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
            target: "opening",
            actions: assign({ settings: ({ event }) => event.output }),
          },
          {
            target: "ready",
            actions: assign({ settings: ({ event }) => event.output }),
          },
        ],
        onError: {
          target: "opening",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },
    opening: {
      initial: "loading",
      on: { connect: "connecting" },
      states: {
        loading: loadAccount("offline"),
        retrying: loadAccount("offline.paused"),
        offline: {
          initial: "waiting",
          on: { resume: "loading", logout: "#app.loggingOut" },
          states: {
            // Retry once while focused. After that only a resume starts a fresh attempt.
            waiting: { after: { 10_000: "#app.opening.retrying" } },
            paused: {},
          },
        },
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
          target: "opening",
          actions: [
            "stopAccountRequests",
            assign(({ context, event }) => connectedAccount(context.settings, event.output)),
          ],
        },
        onError: {
          target: "ready",
          actions: assign(({ event }) => connectionFailed(event.error)),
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
            assign(({ context }) => loggedOutAccount(context.settings)),
          ],
        },
        onError: {
          target: "ready",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },
    ready: {
      invoke: [
        { src: "profileTimer" },
        {
          src: "canSchedule",
          input: ({ context }) => !!context.me,
          onDone: { actions: assign({ canSchedule: ({ event }) => event.output }) },
        },
      ],
      on: {
        pollProfile: {
          actions: enqueueActions(({ context, self, enqueue }) => {
            const { children } = self.getSnapshot();
            if (
              !context.me ||
              children[profileRead] ||
              children[profileWrite] ||
              children[profilePoll]
            )
              return;
            enqueue.spawnChild("me", { id: profilePoll });
          }),
        },
      },
      initial: "idle",
      states: {
        idle: {
          on: {
            connect: "#app.connecting",
            logout: "#app.loggingOut",
            reply: {
              // Files alone make a post too.
              guard: ({ context, event }) =>
                isConversation(context.page) &&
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
                    uploadId: event.files?.length ? crypto.randomUUID() : undefined,
                    scheduledAt: event.scheduledAt,
                    priority: event.priority,
                  },
                  onSent: event.onSent,
                }),
                error: null,
              }),
            },
          },
        },
        sending: {
          on: {
            upload: {
              guard: ({ context, event }) => context.pending?.reply.uploadId === event.id,
              actions: assign({
                pending: ({ context, event }) => ({
                  ...context.pending!,
                  progress: event.progress,
                }),
              }),
            },
          },
          invoke: {
            src: "reply",
            input: ({ context }) => context.pending!.reply,
            onDone: {
              target: "idle",
              // The reply belongs to the thread it was sent from, even if the user moved on.
              actions: [
                ({ context, event }) => {
                  if (event.output !== "cancelled") context.pending!.onSent?.();
                },
                assign(({ context, event }) => ({
                  ...(event.output &&
                    event.output !== "cancelled" &&
                    receive(context, context.pending!.reply.threadId, event.output)),
                  pending: null,
                })),
              ],
            },
            onError: {
              target: "idle",
              actions: assign({
                replyErrors: ({ context, event }) => {
                  const { threadId, scheduledAt } = context.pending!.reply;
                  return {
                    ...context.replyErrors,
                    [threadId]: {
                      message:
                        event.error instanceof Error ? event.error.message : String(event.error),
                      scheduledAt,
                      uploadFailed: typeof context.pending!.progress === "object",
                    },
                  };
                },
                pending: null,
              }),
            },
          },
        },
      },
    },
  },
});

export function connectionError(error: string | null) {
  return error &&
    /ENOTFOUND|EAI_AGAIN|ECONN(?:RESET|REFUSED)|ETIMEDOUT|network request failed|failed to fetch|fetch failed/i.test(
      error,
    )
    ? error
    : null;
}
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
    [messageId]: [
      ...conversation.slice(0, -1),
      {
        question: last.question,
        chat: last.chat,
        ...(last.title && { title: last.title }),
        ...result,
      },
    ],
  };
}
