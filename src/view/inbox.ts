import type { Category, ChatDestination, SpaceCounts, Thread, ThreadDetails } from "@domain/thread";
import type { Fetch } from "./messages";

type List = {
  settled: boolean;
  threads: Thread[];
  /** Where the next page starts; undefined once all are listed. */
  cursor: string | undefined;
  /** The child loading the next page; results of any other are stale. */
  listing: string | null;
  failed?: boolean;
};
/** Keep the open list at the space id. Settled pages load independently on expansion. */
export const listKey = (space: string, settled = false) => (settled ? `settled:${space}` : space);
export type Lists = Record<string, List>;
export type Anchor = { messageId: string; offset: number; at?: number };
export type Page =
  | {
      kind: "thread" | "channel";
      id: string;
      name?: string;
      link?: ChatDestination;
      space?: string;
      /** Undefined before positioning, null when pinned to the latest message. */
      anchor?: Anchor | null;
    }
  | {
      kind: "meeting" | "calendar" | "mail";
      id: string;
      name: string;
      link?: never;
      space?: never;
      mailId?: string;
      appointment?: { id: string; start: number };
    };
export type PageHistory = Record<"back" | "forward", readonly Page[]>;
export const emptyPageHistory: PageHistory = { back: [], forward: [] };

export function isConversation(
  page: Page | null | undefined,
): page is Extract<Page, { kind: "thread" | "channel" }> {
  return page?.kind === "thread" || page?.kind === "channel";
}

/** The open thread, from whichever list holds it. */
export function selectedThread({ lists, page }: { lists: Lists; page: Page | null }) {
  if (page?.kind !== "thread") return;
  return Object.values(lists)
    .flatMap((list) => list.threads)
    .find((t) => t.id === page.id);
}

export const threadPage = (thread: Thread): Page => ({
  kind: "thread",
  id: thread.id,
  name: `~${thread.channel}`,
  space: thread.space,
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
export const atLatest = (page: Extract<Page, { kind: "thread" | "channel" }>) =>
  page.anchor === undefined ? page.link?.kind !== "thread" : page.anchor === null;

const messageTarget = (page?: Page | null) =>
  page?.link?.kind === "thread" ? page.link.messageId : undefined;

export const samePage = (a: Page | null | undefined, b: Page | null) =>
  a?.kind === b?.kind &&
  a?.id === b?.id &&
  a?.space === b?.space &&
  messageTarget(a) === messageTarget(b);

export function visitPage(
  context: { page: Page | null; pageHistory: PageHistory },
  page: Page | null,
) {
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
export const listing = (lists: Lists, actorId: string) =>
  Object.entries(lists).find(([, list]) => list.listing === actorId);

/** Shows a changed thread in the list it belongs to and takes it out of any other. */
export function fileThread(
  context: {
    lists: Lists;
    page: Page | null;
    pageHistory: PageHistory;
    threadDetails: Record<string, ThreadDetails>;
    fetching: Record<string, Fetch>;
  },
  thread: Thread,
  manual = false,
) {
  const { id, replies, space, settled, text } = thread;
  const { lists, page } = updateLists(context.lists, context.page, thread, manual);
  const changes = {
    lists,
    ...visitPage(context, page),
    ...(context.page && !page && { emptySpace: context.page.space }),
  };
  const open = context.page?.kind === "thread" && context.page.id === id;
  if (!open && !context.threadDetails[id] && !context.fetching[id]) return changes;
  return {
    ...changes,
    threadDetails: {
      ...context.threadDetails,
      [id]: {
        replies,
        lastViewedAt: thread.lastViewedAt,
        rootAuthorId: thread.rootAuthorId,
        rootText: text,
        place: { space, settled, keepOpen: thread.keepOpen, pinned: thread.pinned },
      },
    },
  };
}

function updateLists(current: Lists, page: Page | null, thread: Thread, manual: boolean) {
  const lists = { ...current };
  for (const [space, list] of Object.entries(current)) {
    if (space === listKey(thread.space, thread.settled)) {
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
  return { lists, page };
}

export const newestFirst = (a: Thread, b: Thread) =>
  Number(!!b.pinned) - Number(!!a.pinned) || b.lastAt - a.lastAt;
function upsert(threads: Thread[], thread: Thread) {
  const index = threads.findIndex((t) => t.id === thread.id);
  if (index >= 0 && newestFirst(threads[index]!, thread) === 0) return threads.with(index, thread);
  const next = threads.slice();
  if (index >= 0) next.splice(index, 1);
  const position = next.findIndex((t) => newestFirst(thread, t) <= 0);
  next.splice(position < 0 ? next.length : position, 0, thread);
  return next;
}

export function removeThreads(
  context: { lists: Lists; page: Page | null; pageHistory: PageHistory },
  ids: readonly string[],
) {
  const removed = new Set(ids);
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
    ...(context.page && !page && { emptySpace: context.page.space }),
    pageHistory: {
      back: keep(context.pageHistory.back),
      forward: keep(context.pageHistory.forward),
    },
  };
}

export function spaceActivity(counts: SpaceCounts) {
  let unread = 0;
  let mentions = 0;
  for (const count of Object.values(counts)) {
    if (!count) continue;
    unread += count.unread;
    mentions += count.mentions ?? 0;
  }
  return { unread, mentions };
}

export function channelActivity(categories: readonly Category[] = []) {
  let unread = 0;
  let mentions = 0;
  for (const { channels } of categories) {
    for (const channel of channels) {
      if (channel.mentions || (channel.unread && !channel.muted)) unread++;
      mentions += channel.mentions;
    }
  }
  return { unread, mentions };
}

export function recentChannels(categories: readonly Category[] = [], showPeople = true) {
  return categories
    .flatMap((category) => category.channels)
    .filter(
      (channel) =>
        !channel.muted && channel.lastAt > 0 && (showPeople || channel.kind !== "Direct message"),
    )
    .sort((a, b) => b.lastAt - a.lastAt);
}
