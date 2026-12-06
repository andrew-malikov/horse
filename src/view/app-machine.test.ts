import { describe, expect, it } from "vitest";
import { createActor, fromPromise, waitFor } from "xstate";

import type { Settings } from "@domain/settings";
import type {
  Category,
  Message,
  MessagePage,
  Place,
  Question,
  Thread,
  ThreadPage,
} from "@domain/thread";
import { appMachine } from "./app-machine";

const thread = (id: string, place: Place = { space: "guest", settled: false }): Thread => ({
  id,
  channel: "c",
  text: "",
  replies: 0,
  lastAt: 0,
  ...place,
});

const start = (
  reply: (input: { threadId: string; text: string }) => Promise<Message>,
  ask: (question: Question) => Promise<string> = async () => "",
  {
    threads = async () => ({ threads: [] }),
    messages = async () => ({ messages: [] }),
    channels = async () => [],
  }: {
    threads?: (input: Place & { cursor?: string }) => Promise<ThreadPage>;
    messages?: (input: { threadId: string; cursor?: string }) => Promise<MessagePage>;
    channels?: () => Promise<Category[]>;
  } = {},
) =>
  createActor(
    appMachine.provide({
      actors: {
        settings: fromPromise<Settings>(async () => ({
          theme: "dark",
          debug: false,
          server: "s",
          token: "t",
          session: "",
          antibot: "",
          userAgent: "",
        })),
        load: fromPromise(async () => ({
          page: { threads: [thread("a"), thread("b")], cursor: "next" } as ThreadPage,
          asks: {},
        })),
        threads: fromPromise(({ input }) => threads(input)),
        messages: fromPromise(({ input }) => messages(input)),
        channels: fromPromise(() => channels()),
        place: fromPromise(async ({ input: { threadId, ...place } }) => thread(threadId, place)),
        reply: fromPromise(({ input }) => reply(input)),
        ask: fromPromise(({ input }) => ask(input)),
      },
    }),
  ).start();

const noReply = async () => ({ id: "m", user: "me", at: 0, text: "" });

describe("appMachine", () => {
  it("adds a reply to the thread it was sent from after the user switches threads", async () => {
    // Arrange
    let resolve!: (m: Message) => void;
    const actor = start(() => new Promise((r) => (resolve = r)));
    await waitFor(actor, (s) => s.context.messages.a !== undefined);

    // Act
    actor.send({ type: "reply", text: "hi" });
    actor.send({ type: "select", threadId: "b" });
    resolve({ id: "m", user: "me", at: 0, text: "hi" });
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
      async () => ({ id: "m", user: "me", at: 0, text: "" }),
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
      async () => ({ id: "m", user: "me", at: 0, text: "" }),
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
      async () => ({ id: "m", user: "me", at: 0, text: "" }),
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
    const actor = start(noReply, undefined, { channels: async () => servers.shift()! });
    await waitFor(actor, (s) => s.matches("ready"));
    actor.send({ type: "channels" });
    await waitFor(actor, (s) => s.context.channels !== undefined);

    // Act
    actor.send({
      type: "connect",
      connection: { server: "s2", token: "t", session: "", antibot: "", userAgent: "" },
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
  it("does not repeat a reply the server already pushed", async () => {
    // Arrange
    let resolve!: (m: Message) => void;
    const actor = start(() => new Promise((r) => (resolve = r)));
    await waitFor(actor, (s) => s.context.messages.a !== undefined);
    const posted = { id: "m", user: "me", at: 0, text: "hi" };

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
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "thread", thread: thread("c") });

    // Assert
    const { threads, selectedId } = actor.getSnapshot().context;
    expect(threads.map((t) => t.id)).toEqual(["c", "a", "b"]);
    expect(selectedId).toBe("a");
  });

  it("lists the next page once, without the threads the server pushed meanwhile", async () => {
    // Arrange
    const cursors: (string | undefined)[] = [];
    let resolve!: (page: ThreadPage) => void;
    const actor = start(noReply, undefined, {
      threads: ({ cursor }) => {
        cursors.push(cursor);
        return new Promise((r) => (resolve = r));
      },
    });
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "more" });
    actor.send({ type: "more" });
    actor.send({ type: "thread", thread: thread("c") });
    resolve({ threads: [thread("c"), thread("d")] });
    await waitFor(actor, (s) => s.context.cursor === undefined);
    actor.send({ type: "more" });

    // Assert
    expect(cursors).toEqual(["next"]);
    expect(actor.getSnapshot().context.threads.map((t) => t.id)).toEqual(["c", "a", "b", "d"]);
  });

  it("files the open thread away and opens the next one", async () => {
    // Arrange
    const actor = start(noReply);
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "place", threadId: "a", place: { space: "guest", settled: true } });
    await waitFor(actor, (s) => s.context.threads.length === 1);

    // Assert
    const { threads, selectedId } = actor.getSnapshot().context;
    expect(threads.map((t) => t.id)).toEqual(["b"]);
    expect(selectedId).toBe("b");
  });

  it("shows only the list asked for last, dropping a page still on the way from the one before", async () => {
    // Arrange
    const pending: ((page: ThreadPage) => void)[] = [];
    const actor = start(noReply, undefined, {
      threads: () => new Promise((r) => pending.push(r)),
    });
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "more" });
    actor.send({ type: "show", place: { space: "duty", settled: false } });
    pending[1]!({ threads: [thread("d", { space: "duty", settled: false })] });
    pending[0]!({ threads: [thread("c")] });
    await waitFor(actor, (s) => s.context.listing === null);
    await new Promise((r) => setTimeout(r));

    // Assert
    expect(actor.getSnapshot().context.threads.map((t) => t.id)).toEqual(["d"]);
  });
});

describe("appMachine opening threads", () => {
  it("loads each opened thread's messages once", async () => {
    // Arrange
    const loads: string[] = [];
    const pending = new Map<string, (page: MessagePage) => void>();
    const actor = start(noReply, undefined, {
      messages: ({ threadId }) => {
        loads.push(threadId);
        return new Promise((r) => pending.set(threadId, r));
      },
    });
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "select", threadId: "b" });
    actor.send({ type: "select", threadId: "a" });
    actor.send({ type: "select", threadId: "b" });
    pending.get("b")!({ messages: [{ id: "m", user: "u", at: 0, text: "hello" }] });
    await waitFor(actor, (s) => s.context.messages.b !== undefined);
    actor.send({ type: "select", threadId: "a" });
    actor.send({ type: "select", threadId: "b" });

    // Assert
    expect(loads).toEqual(["a", "b"]);
    expect(actor.getSnapshot().context.messages.b?.map((m) => m.text)).toEqual(["hello"]);
  });

  it("loads older messages once, in order before the newer ones", async () => {
    // Arrange
    const post = (text: string, at: number) => ({ id: text, user: "u", at, text });
    const cursors: (string | undefined)[] = [];
    let resolve!: (page: MessagePage) => void;
    const actor = start(noReply, undefined, {
      messages: async ({ cursor }) => {
        cursors.push(cursor);
        if (cursor === undefined)
          return { messages: [post("root", 0), post("new", 2)], cursor: "c" };
        return new Promise((r) => (resolve = r));
      },
    });
    await waitFor(actor, (s) => s.context.older.a !== undefined);

    // Act
    actor.send({ type: "older" });
    actor.send({ type: "older" });
    resolve({ messages: [post("root", 0), post("old", 1)] });
    await waitFor(actor, (s) => s.context.messages.a?.length === 3);
    actor.send({ type: "older" });

    // Assert
    expect(cursors).toEqual([undefined, "c"]);
    expect(actor.getSnapshot().context.messages.a?.map((m) => m.text)).toEqual([
      "root",
      "old",
      "new",
    ]);
  });

  it("leaves a post for an unopened thread to load with the rest", async () => {
    // Arrange
    const actor = start(noReply);
    await waitFor(actor, (s) => s.context.messages.a !== undefined);

    // Act
    actor.send({
      type: "message",
      threadId: "b",
      message: { id: "m", user: "u", at: 0, text: "" },
    });

    // Assert
    expect(actor.getSnapshot().context.messages.b).toBeUndefined();
  });
});
