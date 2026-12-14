import type { Message, MessagePage, ThreadDetails } from "@domain/thread";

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
  return { ...messages, [threadId]: merge(thread, [message]) };
};

/** Keeps a post delivered during a request, including before the first page appears. */
export const receive = (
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

export type MessageState = {
  /** Messages of the threads opened so far, keyed by thread id. */
  messages: Record<string, readonly Message[]>;
  threadDetails: Record<string, ThreadDetails>;
  /** Where each loaded thread's older messages start; undefined once its root post is in. */
  older: Record<string, string | undefined>;
  channelHistory: Record<string, true>;
  fetching: Record<string, Fetch>;
};

export type MessageRequest =
  | { type: "older"; id: string }
  | { type: "refreshMessages"; id: string; retry?: boolean };

export function requestMessages(
  context: MessageState & { page: { id: string } | null },
  event: MessageRequest,
) {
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
  const channel = !!context.channelHistory[id];
  let through;
  if (refresh && loaded) {
    const oldest = loaded.find((message) => !message.ephemeral && (channel || message.id !== id));
    if (cursor === undefined) through = null;
    else if (oldest) through = { id: oldest.id, at: oldest.at, cursor };
  }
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
      channel,
      cursor: refresh ? undefined : cursor,
      through,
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
