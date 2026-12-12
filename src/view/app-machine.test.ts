import { describe, expect, it } from "vitest";
import { createActor, fromPromise, waitFor } from "xstate";

import type { Settings } from "@domain/settings";
import type {
  Category,
  Message,
  MessagePage,
  Place,
  Profile,
  Question,
  SpaceCounts,
  Thread,
  ThreadPage,
} from "@domain/thread";
import { defaultSpaces } from "@domain/thread";
import { appMachine } from "./app-machine";
import { fetchConversation } from "./backend";

const thread = (id: string, extra: Partial<Thread> = {}): Thread => ({
  id,
  channel: "c",
  text: "",
  replies: 0,
  lastAt: 0,
  space: "guest",
  settled: false,
  unread: false,
  ...extra,
});

/** The guest list's thread ids, once listed. */
const guest = (s: { context: { lists: { guest?: { threads: Thread[] } } } }) =>
  s.context.lists.guest?.threads.map((t) => t.id);

const start = (
  reply: (input: { threadId: string; text: string }) => Promise<Message>,
  ask: (question: Question) => Promise<string> = async () => "",
  {
    threads = async ({ space, cursor }) =>
      space === "guest" && cursor === undefined
        ? { threads: [thread("a"), thread("b")], cursor: "next" }
        : { threads: [] },
    messages = async () => ({ messages: [] }),
    posts = async () => ({ messages: [] }),
    channels = async () => [],
    read = async ({ threadId }) => thread(threadId),
    counts = async () => ({}),
    beforeLoad = () => {},
  }: {
    threads?: (input: Place & { cursor?: string }) => Promise<ThreadPage>;
    read?: (input: { threadId: string; through: number }) => Promise<Thread>;
    counts?: () => Promise<SpaceCounts>;
    beforeLoad?: () => void;
    messages?: (input: { threadId: string; cursor?: string }) => Promise<MessagePage>;
    posts?: (input: { channelId: string; cursor?: string }) => Promise<MessagePage>;
    channels?: () => Promise<Category[]>;
  } = {},
) =>
  createActor(
    appMachine.provide({
      actors: {
        settings: fromPromise<Settings>(async () => ({
          theme: "dark",
          debug: false,
          collapsed: [],
          collapsedChannelCategories: [],
          channelOrder: [],
          hidden: [],
          hideEmpty: false,
          server: "s",
          token: "t",
          session: "",
          antibot: "",
          userAgent: "",
        })),
        load: fromPromise(async () => {
          beforeLoad();
          return {
            asks: {},
            counts: {},
            canSchedule: false as boolean,
            spaces: [...defaultSpaces],
            me: {
              name: "Me",
              username: "me",
              status: "online",
            } as Profile,
          };
        }),
        threads: fromPromise(({ input }) => threads(input)),
        messages: fromPromise(({ input, signal }) =>
          fetchConversation({ posts, messages }, input, signal),
        ),
        channels: fromPromise(() => channels()),
        place: fromPromise(async ({ input: { threadId, ...place } }) => thread(threadId, place)),
        read: fromPromise(({ input }) => read(input)),
        counts: fromPromise(() => counts()),
        reply: fromPromise(({ input }) => reply(input)),
        ask: fromPromise(({ input }) => ask(input)),
      },
    }),
  ).start();

const noReply = async () => ({ id: "m", user: "me", username: "me", at: 0, text: "" });

describe("appMachine", () => {
  it("loads the account on resume after startup failed without a Settings reconnect", async () => {
    let offline = true;
    const actor = start(noReply, undefined, {
      beforeLoad: () => {
        if (offline) throw new Error("Network unavailable");
      },
    });
    await waitFor(actor, (s) => s.context.error !== null);
    offline = false;
    actor.send({ type: "resume" });
    await waitFor(actor, (s) => s.context.messages.a !== undefined);
    expect(actor.getSnapshot().context.error).toBeNull();
    actor.stop();
  });

  it("refreshes only the open conversation when the app resumes", async () => {
    let resumed = false;
    const actor = start(noReply, undefined, {
      messages: async ({ threadId }) => ({
        messages: resumed ? [{ ...(await noReply()), text: threadId }] : [],
      }),
    });
    await waitFor(actor, (s) => s.context.messages.a !== undefined);
    actor.send({ type: "select", threadId: "b" });
    await waitFor(actor, (s) => s.context.messages.b !== undefined);
    resumed = true;
    actor.send({ type: "resume" });
    await waitFor(actor, (s) => s.context.messages.b?.[0]?.text === "b");
    expect(actor.getSnapshot().context.messages.a).toEqual([]);
    actor.stop();
  });

  it("adds a reply to the thread it was sent from after the user switches threads", async () => {
    // Arrange
    let resolve!: (m: Message) => void;
    const actor = start(() => new Promise((r) => (resolve = r)));
    await waitFor(actor, (s) => s.context.messages.a !== undefined);

    // Act
    actor.send({ type: "reply", text: "hi" });
    actor.send({ type: "select", threadId: "b" });
    resolve({ id: "m", user: "me", username: "me", at: 0, text: "hi" });
    await waitFor(actor, (s) => s.matches("ready") && s.context.messages.b !== undefined);

    // Assert
    const { a, b } = actor.getSnapshot().context.messages;
    expect(a?.map((m) => m.text)).toEqual(["hi"]);
    expect(b).toEqual([]);
  });

  it("reports a failed reply", async () => {
    // Arrange
    const actor = start(async () => {
      throw new Error("offline");
    });
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "reply", text: "hi" });
    await waitFor(actor, (s) => s.matches("ready") && s.context.error !== null);

    // Assert
    expect(actor.getSnapshot().context.error).toBe("Error: offline");
  });

  it("answers concurrent asks on the message each was asked about", async () => {
    // Arrange
    const answers = new Map<string, (answer: string) => void>();
    const actor = start(
      async () => ({ id: "m", user: "me", username: "me", at: 0, text: "" }),
      (q) => new Promise((r) => answers.set(q.messageId, r)),
    );
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "ask", messageId: "m1", text: "first?" });
    actor.send({ type: "ask", messageId: "m2", text: "second?" });
    answers.get("m2")!("two");
    await waitFor(actor, (s) => s.context.asks.m2?.[0]?.answer !== undefined);

    // Assert
    expect(actor.getSnapshot().context.asks).toEqual({
      m1: [{ question: "first?" }],
      m2: [{ question: "second?", answer: "two" }],
    });
  });

  it("reports a failed ask on its message", async () => {
    // Arrange
    const actor = start(
      async () => ({ id: "m", user: "me", username: "me", at: 0, text: "" }),
      async () => {
        throw new Error("agent crashed");
      },
    );
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "ask", messageId: "m1", text: "why?" });
    await waitFor(actor, (s) => s.context.asks.m1?.[0]?.error !== undefined);

    // Assert
    expect(actor.getSnapshot().context.asks.m1?.[0]?.error).toBe("Error: agent crashed");
  });

  it("keeps the conversation when asking a follow-up", async () => {
    // Arrange
    const actor = start(
      async () => ({ id: "m", user: "me", username: "me", at: 0, text: "" }),
      async (q) => `re: ${q.text}`,
    );
    await waitFor(actor, (s) => s.matches("ready"));
    actor.send({ type: "ask", messageId: "m1", text: "why?" });
    await waitFor(actor, (s) => s.context.asks.m1?.[0]?.answer !== undefined);

    // Act
    actor.send({ type: "ask", messageId: "m1", text: "and then?" });
    await waitFor(actor, (s) => s.context.asks.m1?.[1]?.answer !== undefined);

    // Assert
    expect(actor.getSnapshot().context.asks.m1).toEqual([
      { question: "why?", answer: "re: why?" },
      { question: "and then?", answer: "re: and then?" },
    ]);
  });
});

describe("appMachine reconnecting", () => {
  it("lists the new server's channels, not the old one's", async () => {
    // Arrange
    const servers = [["old"], ["new"]].map((names) =>
      names.map((name): Category => ({ name, channels: [] })),
    );
    const actor = start(noReply, undefined, {
      channels: async () => servers.shift()!,
    });
    await waitFor(actor, (s) => s.matches("ready"));
    actor.send({ type: "channels" });
    await waitFor(actor, (s) => s.context.channels !== undefined);

    // Act
    actor.send({
      type: "connect",
      connection: {
        server: "s2",
        token: "t",
        session: "",
        antibot: "",
        userAgent: "",
      },
    });
    // The channel list asks again once a reconnect drops them.
    await waitFor(actor, (s) => s.matches("ready") && s.context.channels === undefined);
    actor.send({ type: "channels" });
    await waitFor(actor, (s) => s.context.channels !== undefined);

    // Assert
    expect(actor.getSnapshot().context.channels?.map((c) => c.name)).toEqual(["new"]);
  });
});

describe("appMachine with a live server", () => {
  it("catches up a channel and its inline replies across pages without dropping history or a live post", async () => {
    const msg = (id: string, at: number, text = id): Message => ({
      id,
      at,
      text,
      user: "me",
      username: "me",
    });
    const root = { ...msg("root", 4), replies: 2 };
    const old = msg("old", 1);
    const edited = msg("edited", 3);
    const deleted = msg("deleted", 2);
    const live = msg("live", 8);
    const latest = msg("latest", 9);
    let reconnected = false;
    let finish!: (page: MessagePage) => void;
    const actor = start(noReply, undefined, {
      posts: async ({ cursor }) => {
        if (!reconnected)
          return cursor
            ? { messages: [old] }
            : { messages: [deleted, edited, root], cursor: "old" };
        if (cursor) return { messages: [old, { ...edited, text: "fixed" }, root] };
        return new Promise((resolve) => (finish = resolve));
      },
      messages: async ({ threadId }) => ({
        messages:
          threadId === root.id
            ? [root, msg("early reply", 5), ...(reconnected ? [msg("offline reply", 6)] : [])]
            : [],
      }),
    });
    await waitFor(actor, (s) => guest(s)?.length === 2);
    actor.send({ type: "selectChannel", channelId: "chat" });
    await waitFor(actor, (s) => s.context.messages.chat?.length === 3);
    actor.send({ type: "older", id: "chat" });
    actor.send({ type: "older", id: root.id });
    await waitFor(actor, (s) => s.context.messages.chat?.length === 4 && !!s.context.messages.root);

    reconnected = true;
    actor.send({ type: "postsChanged" });
    actor.send({ type: "synced", threads: [thread("b", { unread: true })], removed: [] });
    expect(finish).toBeTypeOf("function");
    actor.send({ type: "message", threadId: "chat", message: live });
    actor.send({ type: "message", threadId: "chat", message: latest });
    finish({ messages: [msg("offline", 7), live], cursor: "catch-up" });

    const result = await waitFor(
      actor,
      (s) =>
        s.context.messages.chat?.some((m) => m.id === "offline") === true &&
        s.context.messages.root?.length === 3,
    );
    expect(result.context.page).toMatchObject({ kind: "channel", id: "chat" });
    expect(result.context.messages.chat?.map((m) => m.text)).toEqual([
      "old",
      "fixed",
      "root",
      "offline",
      "live",
      "latest",
    ]);
    expect(result.context.lists.guest?.threads.find((t) => t.id === "b")?.unread).toBe(true);
    expect(result.context.older.chat).toBeUndefined();
    actor.stop();
  });

  it("does not repeat a reply the server already pushed", async () => {
    // Arrange
    let resolve!: (m: Message) => void;
    const actor = start(() => new Promise((r) => (resolve = r)));
    await waitFor(actor, (s) => s.context.messages.a !== undefined);
    const posted = { id: "m", user: "me", username: "me", at: 0, text: "hi" };

    // Act
    actor.send({ type: "reply", text: "hi" });
    actor.send({ type: "message", threadId: "a", message: posted });
    resolve(posted);
    await waitFor(actor, (s) => s.matches("ready"));

    // Assert
    expect(actor.getSnapshot().context.messages.a).toEqual([posted]);
  });

  it("puts a new thread on top and keeps the open one", async () => {
    // Arrange
    const actor = start(noReply);
    await waitFor(actor, (s) => guest(s)?.length === 2);

    // Act
    actor.send({ type: "thread", thread: thread("c") });

    // Assert
    expect(guest(actor.getSnapshot())).toEqual(["c", "a", "b"]);
    expect(actor.getSnapshot().context.page?.id).toBe("a");
  });

  it("lists the next page once, without the threads the server pushed meanwhile", async () => {
    // Arrange
    const cursors: string[] = [];
    let resolve!: (page: ThreadPage) => void;
    const actor = start(noReply, undefined, {
      threads: async ({ space, cursor }) => {
        if (space !== "guest") return { threads: [] };
        if (cursor === undefined) return { threads: [thread("a"), thread("b")], cursor: "next" };
        cursors.push(cursor);
        return new Promise((r) => (resolve = r));
      },
    });
    await waitFor(actor, (s) => guest(s)?.length === 2);

    // Act
    actor.send({ type: "more", space: "guest" });
    actor.send({ type: "more", space: "guest" });
    actor.send({ type: "thread", thread: thread("c") });
    resolve({ threads: [thread("c"), thread("d")] });
    await waitFor(actor, (s) => s.context.lists.guest?.cursor === undefined);
    actor.send({ type: "more", space: "guest" });

    // Assert
    expect(cursors).toEqual(["next"]);
    expect(guest(actor.getSnapshot())).toEqual(["c", "a", "b", "d"]);
  });

  it("files the open thread away and opens the next one", async () => {
    // Arrange
    const actor = start(noReply);
    await waitFor(actor, (s) => guest(s)?.length === 2);

    // Act
    actor.send({
      type: "place",
      threadId: "a",
      place: { space: "guest", settled: true },
    });
    await waitFor(actor, (s) => guest(s)?.length === 1);

    // Assert
    expect(guest(actor.getSnapshot())).toEqual(["b"]);
    expect(actor.getSnapshot().context.page?.id).toBe("b");

    actor.send({ type: "go", direction: "back" });
    expect(actor.getSnapshot().context.page).toMatchObject({ kind: "thread", id: "a", name: "~c" });
    expect(guest(actor.getSnapshot())).toEqual(["b"]);
    actor.stop();
  });

  it("drops a page still on the way when the lists switch to settled threads", async () => {
    // Arrange
    const pending: ((page: ThreadPage) => void)[] = [];
    const actor = start(noReply, undefined, {
      threads: ({ space, settled, cursor }) => {
        if (space !== "guest") return Promise.resolve({ threads: [] });
        if (!settled && cursor === undefined)
          return Promise.resolve({
            threads: [thread("a"), thread("b")],
            cursor: "next",
          });
        return new Promise((r) => pending.push(r));
      },
    });
    await waitFor(actor, (s) => guest(s)?.length === 2);

    // Act
    actor.send({ type: "more", space: "guest" });
    actor.send({ type: "settled" });
    pending[1]!({ threads: [thread("s", { settled: true })] });
    pending[0]!({ threads: [thread("c")] });
    await waitFor(actor, (s) => s.context.lists.guest?.listing === null);
    await new Promise((r) => setTimeout(r));

    // Assert
    expect(guest(actor.getSnapshot())).toEqual(["s"]);
  });

  it("marks the open thread read and counts the unread threads again", async () => {
    // Arrange
    let unread = 2;
    const actor = start(noReply, undefined, {
      threads: async ({ space }) => ({
        threads: space === "guest" ? [thread("a", { unread: true }), thread("b")] : [],
      }),
      read: async ({ threadId }) => {
        unread -= 1;
        return thread(threadId);
      },
      counts: async () => ({ guest: { open: 2, settled: 0, unread } }),
    });

    // Act
    await waitFor(actor, (s) => s.context.counts.guest?.unread === 1);

    // Assert
    expect(actor.getSnapshot().context.lists.guest?.threads[0]).toMatchObject({
      id: "a",
      unread: false,
    });
  });

  it("waits for the focused thread to catch up before marking its loaded replies read", async () => {
    const reads: number[] = [];
    let finish!: (page: MessagePage) => void;
    const root = { id: "a", user: "me", username: "me", at: 10, text: "First post" };
    const missed = { ...root, id: "missed", at: 20, text: "Offline reply" };
    let offline = false;
    const actor = start(noReply, undefined, {
      messages: async ({ threadId }) =>
        offline && threadId === "a"
          ? new Promise((resolve) => (finish = resolve))
          : { messages: [root] },
      read: async ({ threadId, through }) => {
        reads.push(through);
        return thread(threadId);
      },
    });
    await waitFor(actor, (s) => !!s.context.messages.a);
    actor.send({ type: "focusChanged", focused: false });
    offline = true;
    actor.send({ type: "postsChanged" });
    actor.send({
      type: "synced",
      threads: [thread("a", { unread: true, lastAt: 20 })],
      removed: [],
    });
    actor.send({ type: "focusChanged", focused: true });
    expect(reads).toEqual([]);
    finish({ messages: [root, missed] });
    await waitFor(actor, (s) => s.context.lists.guest?.threads[0]?.unread === false);
    expect(reads).toEqual([20]);
    actor.stop();
  });
});
