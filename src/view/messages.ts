import type { Message, MessagePage, ThreadDetails } from "@domain/thread";
import { isConversation, type Page } from "./inbox";

export type Fetch = {
  refresh: boolean;
  arrivals: readonly Message[];
  threadDetails?: ThreadDetails;
  invalidated?: boolean;
  loadOlder?: boolean;
  retry?: boolean;
};

function mergePage(loaded: readonly Message[] | undefined, fetch: Fetch, page: readonly Message[]) {
  return merge(
    fetch.refresh
      ? [...(loaded?.filter((m) => m.ephemeral) ?? []), ...fetch.arrivals]
      : (loaded ?? fetch.arrivals),
    page,
  );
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
  const latest = thread.at(-1);
  if (!latest || latest.at <= message.at) return { ...messages, [threadId]: [...thread, message] };
  const index = thread.findIndex((post) => post.at > message.at);
  return { ...messages, [threadId]: thread.toSpliced(index, 0, message) };
};

/** Keeps a post delivered during a request, including before the first page appears. */
export function receive(context: HistoryContext, id: string, message: Message) {
  const { fetching } = context;
  const active = fetching[id];
  const messages = append(context.messages, id, message);
  return {
    messages,
    fetching: active
      ? { ...fetching, [id]: { ...active, arrivals: merge(active.arrivals, [message]) } }
      : fetching,
    ...(context.inactive.includes(id) && trimHistory({ ...context, messages })),
  };
}

/** Joins a page into the messages loaded so far, each once, oldest first; pages may overlap. */
const merge = (loaded: readonly Message[], page: readonly Message[]) =>
  [...new Map([...loaded, ...page].map((m) => [m.id, m])).values()].sort((a, b) => a.at - b.at);

export type MessageState = {
  mounted: readonly string[];
  /** Most recently closed first. Background refreshes do not count as visits. */
  inactive: readonly string[];
  messages: Record<string, readonly Message[]>;
  threadDetails: Record<string, ThreadDetails>;
  /** Where each loaded thread's older messages start; undefined once its root post is in. */
  older: Record<string, string | undefined>;
  channelHistory: Record<string, true>;
  fetching: Record<string, Fetch>;
};

type HistoryContext = MessageState & { page: Page | null };

export type MessageRequest =
  | { type: "older"; id: string }
  | { type: "refreshMessages"; id: string; retry?: boolean };

export function missingLinkedReply(page: Page, messages: readonly Message[]) {
  const { link } = page;
  return (
    link?.kind === "thread" && link.id === page.id && !messages.some((m) => m.id === link.messageId)
  );
}

// Restore a visit through its scroll anchor. A refresh instead replaces the
// range already in memory, stopping before the next page of older messages.
function historyBoundary(context: HistoryContext, id: string, refresh: boolean) {
  const { page } = context;
  const loaded = context.messages[id];
  if (!loaded) {
    if (isConversation(page) && page.id === id && page.anchor?.at !== undefined)
      return { id: page.anchor.messageId, at: page.anchor.at };
    return;
  }
  if (!refresh) return;
  const cursor = context.older[id];
  if (cursor === undefined) return null;
  const oldest = loaded.find(
    (message) => !message.ephemeral && (context.channelHistory[id] || message.id !== id),
  );
  if (oldest) return { id: oldest.id, at: oldest.at, cursor };
}

export function requestMessages(context: HistoryContext, event: MessageRequest) {
  const { id } = event;
  const refresh = event.type === "refreshMessages";
  const loaded = context.messages[id];
  const active = context.fetching[id];
  const cursor = context.older[id];
  if (active) {
    if (!refresh && !active.refresh) return;
    return {
      fetching: {
        ...context.fetching,
        [id]: {
          ...active,
          invalidated: active.invalidated || refresh,
          loadOlder: active.loadOlder || !refresh,
        },
      },
    };
  }
  if (refresh && event.retry && !loaded && id !== context.page?.id) return;
  if (!refresh && loaded && cursor === undefined) return;
  return {
    fetching: {
      ...context.fetching,
      [id]: {
        refresh,
        arrivals: [],
        threadDetails: context.threadDetails[id],
        retry: refresh && event.retry,
      },
    },
    input: {
      id,
      channel: !!context.channelHistory[id],
      cursor: refresh ? undefined : cursor,
      through: historyBoundary(context, id, refresh),
    },
  };
}

export function loadedMessages(context: MessageState, id: string, page: MessagePage) {
  const { [id]: fetch, ...fetching } = context.fetching;
  if (!fetch) return;
  const loaded = context.messages[id];
  const messages = mergePage(loaded, fetch, page.messages);
  return {
    fetch,
    loaded,
    messages,
    changes: {
      fetching,
      messages: { ...context.messages, [id]: messages },
      older: { ...context.older, [id]: page.cursor },
      // A thread update can arrive while its messages are loading.
      ...(page.thread && fetch.threadDetails === context.threadDetails[id]
        ? { threadDetails: { ...context.threadDetails, [id]: page.thread } }
        : {}),
    },
  };
}

// Keep mounted panes and in-flight requests intact. A single deep history
// should not consume the entire cache after the reader leaves it.
export function trimHistory(context: HistoryContext) {
  const { mounted, fetching, page } = context;
  const inactive = [...context.inactive];
  for (const id of Object.keys(context.messages)) {
    if (!mounted.includes(id) && !inactive.includes(id)) inactive.unshift(id);
  }
  let remaining = 2000;
  const expired = inactive.filter((id, index) => {
    if (id === page?.id || fetching[id]) return false;
    const count = context.messages[id]?.length ?? 0;
    if (index >= 12 || count > remaining) return true;
    remaining -= count;
    return false;
  });
  if (!expired.length) return { inactive };
  const messages = { ...context.messages };
  const older = { ...context.older };
  const channelHistory = { ...context.channelHistory };
  const threadDetails = { ...context.threadDetails };
  for (const id of expired) {
    delete messages[id];
    delete older[id];
    delete channelHistory[id];
    delete threadDetails[id];
  }
  return {
    messages,
    older,
    channelHistory,
    threadDetails,
    inactive: inactive.filter((id) => !expired.includes(id)),
  };
}
