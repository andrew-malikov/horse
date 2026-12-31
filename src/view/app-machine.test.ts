import { emptyHistory } from "@domain/notifications";
import type { RoutingEvent } from "@domain/routing";
import { describe, expect, it, vi } from "vitest";
import { createActor, fromPromise, waitFor } from "xstate";

import type { Connection, Settings } from "@domain/settings";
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
import { listKey } from "./inbox";
import { fetchConversation } from "./backend";

const chat: Question["chat"] = { threadId: "a", provider: "codex", model: "", effort: "" };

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
    canSchedule = async () => false,
    read = async ({ threadId }) => thread(threadId),
    viewChannel = async () => {},
    counts = async () => ({}),
    beforeLoad = () => {},
    routing = [],
    connect = async () => {},
    me = async () => ({ name: "Me", username: "me", status: "online" }) as Profile,
    setStatus = me,
    chime = () => {},
  }: {
    threads?: (input: Place & { cursor?: string }) => Promise<ThreadPage>;
    viewChannel?: (input: { channelId: string }) => Promise<void>;
    read?: (input: { threadId: string; through: number }) => Promise<Thread>;
    counts?: () => Promise<SpaceCounts>;
    beforeLoad?: () => void;
    routing?: RoutingEvent[];
    connect?: (connection: Connection) => Promise<void>;
    me?: () => Promise<Profile>;
    chime?: (senderId: string) => void;
    setStatus?: () => Promise<Profile>;
    messages?: (input: { threadId: string; cursor?: string }) => Promise<MessagePage>;
    posts?: (input: { channelId: string; cursor?: string }) => Promise<MessagePage>;
    channels?: () => Promise<Category[]>;
    canSchedule?: () => Promise<boolean>;
  } = {},
) =>
  createActor(
    appMachine.provide({
      actions: { chime: (_, { senderId }) => chime(senderId) },
      actors: {
        settings: fromPromise<Settings>(async () => ({
          theme: "dark",
          notificationsMuted: false,
          sounds: true,
          debug: false,
          collapsed: [],
          collapsedChannelCategories: [],
          unmutedChannelsOnly: false,
          channelOrder: [],
          hidden: [],
          settledSpaces: [],
          hideEmpty: false,
          showRecentPeople: true,
          server: "s",
          token: "t",
          session: "",
          antibot: "",
          userAgent: "",
        })),
        connect: fromPromise(async ({ input }) => {
          await connect(input);
          return input;
        }),
        load: fromPromise(async () => {
          beforeLoad();
          return {
            ...emptyHistory,
            routing,
            asks: {},
            counts: {},
            spaces: [...defaultSpaces],
            me: {
              name: "Me",
              username: "me",
              status: "online",
            } as Profile,
          };
        }),
        me: fromPromise(me),
        setStatus: fromPromise(setStatus),
        threads: fromPromise(({ input }) => threads(input)),
        messages: fromPromise(({ input, signal }) =>
          fetchConversation({ posts, messages }, input, signal),
        ),
        channels: fromPromise(() => channels()),
        canSchedule: fromPromise(() => canSchedule()),
        place: fromPromise(async ({ input: { threadId, ...place } }) => thread(threadId, place)),
        read: fromPromise(({ input }) => read(input)),
        viewChannel: fromPromise(({ input }) => viewChannel(input)),
        counts: fromPromise(() => counts()),
        reply: fromPromise(({ input }) => reply(input)),
        ask: fromPromise(async ({ input }) => ({ answer: await ask(input) })),
      },
    }),
  ).start();

const noReply = async () => ({ id: "m", user: "me", username: "me", at: 0, text: "" });

describe("appMachine", () => {
  it("merges live routing with saved decisions without flagging old errors as unread", async () => {
    const old = { id: "old", threadId: "t", title: "Shift", at: 1, status: "failed" } as const;
    const recent = { ...old, id: "recent", at: 2, status: "none" } as const;
    const active = { ...old, id: "active", at: 3, status: "running" } as const;
    const actor = start(noReply, undefined, { routing: [recent, old] });
    actor.send({ type: "routing", event: recent });
    actor.send({ type: "routing", event: active });
    await waitFor(actor, (s) => s.matches("ready"));
    expect(actor.getSnapshot().context.routing).toEqual([active, recent, old]);
    expect(actor.getSnapshot().context.routingErrorUnread).toBe(false);
    actor.stop();
  });

  it("moves a thread to the top of its space on a reply without switching the open thread", async () => {
    const inSpace = (id: string, lastAt: number) => thread(id, { space: "imbox", lastAt });
    const actor = start(noReply, undefined, {
      threads: async ({ space }) => ({
        threads: space === "imbox" ? [inSpace("a", 20), inSpace("b", 10)] : [],
      }),
    });
    await waitFor(actor, (s) => s.context.page?.id === "a");
    actor.send({ type: "thread", thread: inSpace("b", 30) });
    const { lists, page } = actor.getSnapshot().context;
    expect(lists.imbox?.threads.map((t) => t.id)).toEqual(["b", "a"]);
    expect(page?.id).toBe("a");
    actor.stop();
  });

  it("plays the sender's chime only when the conversation needs attention", async () => {
    const chime = vi.fn<(senderId: string) => void>();
    const actor = start(noReply, undefined, {
      chime,
      setStatus: async () => ({ name: "Me", username: "me", status: "dnd" }),
    });
    await waitFor(actor, (s) => s.context.page?.id === "a");
    let sequence = 0;
    const notify = (conversationId: string) =>
      actor.send({
        type: "notification",
        notification: {
          senderId: "kim",
          sender: "Kim",
          kind: "mention",
          text: "Hi",
          at: Date.now(),
          conversationId,
          postId: String(++sequence),
        },
      });
    actor.send({ type: "focusChanged", focused: true });
    notify("a");
    expect(chime).not.toHaveBeenCalled();
    notify("b");
    expect(chime).toHaveBeenCalledWith("kim");
    actor.send({ type: "focusChanged", focused: false });
    notify("a");
    expect(chime).toHaveBeenCalledTimes(2);
    actor.send({ type: "preferences", preferences: { sounds: false } });
    notify("b");
    actor.send({ type: "preferences", preferences: { sounds: true } });
    actor.send({ type: "status", status: "dnd" });
    await waitFor(actor, (s) => s.context.me?.status === "dnd");
    notify("b");
    expect(chime).toHaveBeenCalledTimes(2);
    expect(actor.getSnapshot().context.notices).toHaveLength(5);
    actor.send({ type: "clearNotifications" });
    expect(actor.getSnapshot().context.notices).toHaveLength(0);
    actor.stop();
  });

  it("keeps history but skips new messages, mail and meetings while muted", async () => {
    const chime = vi.fn<(senderId: string) => void>();
    const actor = start(noReply, undefined, { chime });
    await waitFor(actor, (s) => s.context.page?.id === "a");
    const at = Date.now();
    const mail = { kind: "mail" as const, id: "first", sender: "Kim", subject: "Hello", at };
    actor.send({ type: "mailReceived", notices: [mail] });
    actor.send({ type: "notificationsSeen" });
    actor.send({ type: "preferences", preferences: { notificationsMuted: true } });
    actor.send({ type: "mailReceived", notices: [{ ...mail, id: "second" }] });
    actor.send({
      type: "meetingScheduled",
      event: { id: "review", title: "Review", start: at, end: at + 60_000 },
    });
    const notification = {
      kind: "mention" as const,
      sender: "Kim",
      senderId: "kim",
      conversationId: "b",
      postId: "post",
      text: "Hi",
      at,
    };
    actor.send({ type: "notification", notification });
    expect(actor.getSnapshot().context.notices).toEqual([mail]);
    expect(actor.getSnapshot().context.notificationsUnread).toBe(false);
    expect(chime).not.toHaveBeenCalled();

    actor.send({ type: "preferences", preferences: { notificationsMuted: false } });
    actor.send({ type: "notification", notification: { ...notification, postId: "next" } });
    expect(actor.getSnapshot().context.notificationsUnread).toBe(true);
    expect(chime).toHaveBeenCalledWith("kim");
    actor.stop();
  });

  it("picks up status changes from another client after a missed refresh", async () => {
    vi.useFakeTimers();
    const profile = { name: "Me", username: "me" };
    const actor = start(noReply, undefined, {
      setStatus: async () => ({ ...profile, status: "away" }),
      me: vi
        .fn<() => Promise<Profile>>()
        .mockRejectedValueOnce(new Error("Offline"))
        .mockResolvedValue({ ...profile, status: "dnd" }),
    });
    try {
      await vi.advanceTimersByTimeAsync(0);
      actor.send({ type: "status", status: "away" });
      await vi.advanceTimersByTimeAsync(60_000);
      expect(actor.getSnapshot().context.me?.status).toBe("away");
      expect(actor.getSnapshot().context.error).toBeNull();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(actor.getSnapshot().context.me?.status).toBe("dnd");
    } finally {
      actor.stop();
      vi.useRealTimers();
    }
  });

  it("keeps a status change when an earlier profile lookup finishes late", async () => {
    const lookup = Promise.withResolvers<Profile>();
    const change = Promise.withResolvers<Profile>();
    const actor = start(noReply, undefined, {
      me: () => lookup.promise,
      setStatus: () => change.promise,
    });
    await waitFor(actor, (s) => s.matches("ready"));
    actor.send({ type: "profile" });
    actor.send({ type: "status", status: "away" });
    actor.send({ type: "profile" });
    change.resolve({ name: "Me", username: "me", status: "away" });
    await waitFor(actor, (s) => s.context.me?.status === "away");
    lookup.resolve({ name: "Me", username: "me", status: "online" });
    await new Promise((resolve) => setTimeout(resolve));
    expect(actor.getSnapshot().context.me?.status).toBe("away");
    actor.stop();
  });

  it("ignores a late failure after a newer profile lookup succeeds", async () => {
    const first = Promise.withResolvers<Profile>();
    let calls = 0;
    const actor = start(noReply, undefined, {
      me: async () =>
        ++calls === 1 ? first.promise : { name: "Updated", username: "me", status: "away" },
    });
    await waitFor(actor, (s) => s.matches("ready"));
    actor.send({ type: "profile" });
    actor.send({ type: "profile" });
    await waitFor(actor, (s) => s.context.me?.name === "Updated");
    first.reject(new Error("Stale"));
    await new Promise((resolve) => setTimeout(resolve));
    expect(actor.getSnapshot().context.error).toBeNull();
    actor.stop();
  });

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

  it("retries a failed startup once, then waits for the next resume", async () => {
    vi.useFakeTimers();
    let attempts = 0;
    const actor = start(noReply, undefined, {
      beforeLoad: () => {
        if (++attempts < 3) throw new Error("Network unavailable");
      },
    });
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(attempts).toBe(1);
      await vi.advanceTimersByTimeAsync(10_000);
      expect(attempts).toBe(2);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(attempts).toBe(2);
      actor.send({ type: "resume" });
      await vi.advanceTimersByTimeAsync(0);
      expect(actor.getSnapshot().context.me?.username).toBe("me");
    } finally {
      actor.stop();
      vi.useRealTimers();
    }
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

  it("retries a failed refresh once and preserves the conversation if the retry fails", async () => {
    vi.useFakeTimers();
    const saved = await noReply();
    const messages = vi
      .fn<() => Promise<MessagePage>>()
      .mockResolvedValueOnce({ messages: [saved] })
      .mockRejectedValue(new Error("offline"));
    const actor = start(noReply, undefined, { messages });
    try {
      await vi.advanceTimersByTimeAsync(0);
      actor.send({ type: "resume" });
      await vi.advanceTimersByTimeAsync(0);
      expect(actor.getSnapshot().context.error).toBeNull();
      await vi.advanceTimersByTimeAsync(10_000);
      expect(messages).toHaveBeenCalledTimes(3);
      expect(actor.getSnapshot().context.error).toContain("offline");
      expect(actor.getSnapshot().context.messages.a).toEqual([saved]);
    } finally {
      actor.stop();
      vi.useRealTimers();
    }
  });

  it("immediately fetches newer posts when an outdated request fails", async () => {
    const first = Promise.withResolvers<MessagePage>();
    const latest = await noReply();
    const messages = vi
      .fn<() => Promise<MessagePage>>()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValue({ messages: [latest] });
    const actor = start(noReply, undefined, { messages });
    await waitFor(actor, (s) => !!s.context.fetching.a);
    actor.send({ type: "postsChanged", ids: ["a"] });
    first.reject(new Error("stale"));
    const result = await waitFor(actor, (s) => !!s.context.messages.a);
    expect(result.context.messages.a).toEqual([latest]);
    expect(result.context.error).toBeNull();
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
    await waitFor(actor, (s) => s.context.pending === null && s.context.messages.b !== undefined);

    // Assert
    const { a, b } = actor.getSnapshot().context.messages;
    expect(a?.map((m) => m.text)).toEqual(["hi"]);
    expect(b).toEqual([]);
  });

  it("keeps a delayed failure with its destination and accepts only one retry", async () => {
    const first = Promise.withResolvers<Message>();
    const attempts: string[] = [];
    const actor = start(async ({ threadId }) => {
      attempts.push(threadId);
      return attempts.length === 1
        ? first.promise
        : { id: "sent", user: "me", username: "me", at: 1, text: "hi" };
    });
    await waitFor(actor, (s) => s.context.messages.a !== undefined);

    actor.send({ type: "reply", text: "hi" });
    actor.send({ type: "select", threadId: "b" });
    first.reject(new Error("offline"));
    await waitFor(actor, (s) => s.context.pending === null);
    const { replyErrors, error } = actor.getSnapshot().context;
    expect(error).toBeNull();
    expect(replyErrors.a?.message).toContain("offline");
    expect(replyErrors.b).toBeUndefined();

    actor.send({ type: "select", threadId: "a" });
    actor.send({ type: "reply", text: "hi" });
    actor.send({ type: "reply", text: "hi" });
    await waitFor(actor, (s) => s.context.pending === null);
    expect(attempts).toEqual(["a", "a"]);
    expect(actor.getSnapshot().context.replyErrors.a).toBeUndefined();
    actor.stop();
  });

  it("keeps concurrent answers in their own private chats", async () => {
    // Arrange
    const answers = new Map<string, (answer: string) => void>();
    const actor = start(
      async () => ({ id: "m", user: "me", username: "me", at: 0, text: "" }),
      (q) => new Promise((r) => answers.set(q.messageId, r)),
    );
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "ask", chat, messageId: "m1", text: "first?" });
    actor.send({ type: "ask", chat, messageId: "m2", text: "second?" });
    actor.send({ type: "agentChunk", id: "m1", step: { kind: "message", text: "One" } });
    answers.get("m2")!("two");
    await waitFor(actor, (s) => s.context.asks.m2?.[0]?.answer !== undefined);

    // Assert
    expect(actor.getSnapshot().context.asks).toMatchObject({
      m1: [{ chat, question: "first?", work: { steps: [{ text: "One" }] } }],
      m2: [{ chat, question: "second?", answer: "two" }],
    });
  });

  it("reports a failed ask in its chat", async () => {
    // Arrange
    const actor = start(
      async () => ({ id: "m", user: "me", username: "me", at: 0, text: "" }),
      async () => {
        throw new Error("agent crashed");
      },
    );
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "ask", chat, messageId: "m1", text: "why?" });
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
    actor.send({ type: "ask", chat, messageId: "m1", text: "why?" });
    await waitFor(actor, (s) => s.context.asks.m1?.[0]?.answer !== undefined);

    // Act
    actor.send({ type: "ask", chat, messageId: "m1", text: "and then?" });
    await waitFor(actor, (s) => s.context.asks.m1?.[1]?.answer !== undefined);

    // Assert
    expect(actor.getSnapshot().context.asks.m1).toEqual([
      { chat, question: "why?", answer: "re: why?" },
      { chat, question: "and then?", answer: "re: and then?" },
    ]);
  });
});

describe("appMachine reconnecting", () => {
  it("keeps the current account on failed login and clears its questions on logout", async () => {
    const actor = start(noReply, async () => "answer", {
      connect: async () => {
        throw new Error("login refused");
      },
    });
    await waitFor(actor, (s) => s.matches("ready"));
    actor.send({ type: "ask", chat, messageId: "m", text: "private" });
    await waitFor(actor, (s) => s.context.asks.m?.[0]?.answer === "answer");
    actor.send({
      type: "connect",
      connection: { server: "other", token: "bad", session: "", antibot: "", userAgent: "" },
    });
    const failure = await waitFor(actor, (s) => s.matches("ready") && s.context.error !== null);
    expect(failure.context.settings).toMatchObject({ server: "s", token: "t" });
    expect(failure.context.asks.m?.[0]?.question).toBe("private");
    actor.send({ type: "logout" });
    const loggedOut = await waitFor(actor, (s) => s.matches("ready") && s.context.me === null);
    expect(loggedOut.context.asks).toEqual({});
  });

  it("opens conversations while scheduling availability is still unknown", async () => {
    const availability = Promise.withResolvers<boolean>();
    const actor = start(noReply, undefined, { canSchedule: () => availability.promise });
    await waitFor(actor, (s) => !!s.context.messages.a);
    expect(actor.getSnapshot().context.canSchedule).toBe(false);
    availability.resolve(true);
    await waitFor(actor, (s) => s.context.canSchedule);
    actor.stop();
  });

  it("shows the first channel list during a burst of changes, then refreshes it once", async () => {
    const initial = Promise.withResolvers<Category[]>();
    const updated = Promise.withResolvers<Category[]>();
    const channels = vi
      .fn<() => Promise<Category[]>>()
      .mockReturnValueOnce(initial.promise)
      .mockReturnValue(updated.promise);
    const actor = start(noReply, undefined, { channels });
    await waitFor(actor, (s) => s.matches("ready"));
    actor.send({ type: "channelsChanged" });
    actor.send({ type: "channelsChanged" });
    expect(channels).toHaveBeenCalledTimes(1);

    initial.resolve([{ name: "First", channels: [] }]);
    await waitFor(actor, (s) => s.context.channels?.[0]?.name === "First");
    updated.resolve([{ name: "Updated", channels: [] }]);
    await waitFor(actor, (s) => s.context.channels?.[0]?.name === "Updated");
    expect(channels).toHaveBeenCalledTimes(2);
    actor.stop();
  });

  it("lists the new server's channels, not the old one's", async () => {
    // Arrange
    const servers = [["old"], ["new"]].map((names) =>
      names.map((name): Category => ({ name, channels: [] })),
    );
    const actor = start(noReply, undefined, {
      channels: async () => servers.shift()!,
    });
    await waitFor(actor, (s) => s.matches("ready"));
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
    await waitFor(actor, (s) => s.context.channels?.[0]?.name === "new");

    // Assert
    expect(actor.getSnapshot().context.channels?.map((c) => c.name)).toEqual(["new"]);
  });
});

describe("appMachine with a live server", () => {
  it.each([false, true])(
    "restores an evicted channel without fetching beyond the saved position (deleted: %s)",
    async (deleted) => {
      let returning = false;
      const post = (at: number) => ({
        id: String(at),
        at,
        text: "post",
        user: "me",
        username: "me",
      });
      const actor = start(noReply, undefined, {
        posts: async ({ cursor }) => {
          if (!cursor) return { messages: [post(2000)], cursor: "older" };
          if (cursor !== "older") throw new Error("Read past the saved position");
          const messages = Array.from({ length: 2000 }, (_, i) => post(i));
          return {
            messages: returning && deleted ? messages.filter((m) => m.id !== "5") : messages,
            cursor: "before",
          };
        },
      });
      await waitFor(actor, (s) => !!s.context.messages.a);
      actor.send({ type: "selectChannel", channelId: "chat" });
      actor.send({ type: "historyMounted", id: "chat" });
      await waitFor(actor, (s) => !!s.context.messages.chat);
      actor.send({ type: "older", id: "chat" });
      await waitFor(actor, (s) => s.context.messages.chat?.length === 2001);
      actor.send({ type: "position", id: "chat", anchor: { messageId: "5", offset: 10 } });
      actor.send({ type: "select", threadId: "b" });
      await waitFor(actor, (s) => !!s.context.messages.b);
      expect(actor.getSnapshot().context.messages.chat).toHaveLength(2001);
      actor.send({ type: "historyClosed", id: "chat" });
      expect(actor.getSnapshot().context.messages.chat).toBeUndefined();
      returning = true;
      actor.send({ type: "go", direction: "back" });
      const restored = await waitFor(actor, (s) => !s.context.fetching.chat);
      expect(restored.context.messages.chat?.[0]?.id).toBe("0");
      expect(restored.context.messages.chat?.some((m) => m.id === "5")).toBe(!deleted);
      expect(restored.context.older.chat).toBe("before");
      actor.stop();
    },
  );

  it("keeps out-of-order deliveries chronological and stable across timestamp ties", async () => {
    const actor = start(noReply);
    await waitFor(actor, (s) => !!s.context.messages.a);
    for (const [id, at] of [
      ["last", 3],
      ["first", 1],
      ["same", 1],
      ["middle", 2],
    ] as const)
      actor.send({
        type: "message",
        threadId: "a",
        message: { id, at, text: id, user: "me", username: "me" },
      });
    expect(actor.getSnapshot().context.messages.a?.map((m) => m.id)).toEqual([
      "first",
      "same",
      "middle",
      "last",
    ]);
    actor.stop();
  });

  it("keeps unchanged channel history bounded across repeated resumes", async () => {
    const actor = start(noReply, undefined, {
      posts: async ({ cursor }) => {
        const at = Number(cursor ?? 100);
        return {
          messages: [{ id: String(at), at, text: "post", user: "me", username: "me" }],
          cursor: at > 1 ? String(at - 1) : undefined,
        };
      },
    });
    await waitFor(actor, (s) => guest(s)?.length === 2);
    actor.send({ type: "selectChannel", channelId: "chat" });
    await waitFor(actor, (s) => !!s.context.messages.chat);
    for (let i = 0; i < 20; i++) {
      actor.send({ type: "resume" });
      // oxlint-disable-next-line no-await-in-loop -- each resume follows a completed refresh
      await waitFor(actor, (s) => !s.context.fetching.chat);
    }
    expect(actor.getSnapshot().context.messages.chat).toHaveLength(1);
    expect(actor.getSnapshot().context.older.chat).toBe("99");
    actor.stop();
  });

  it("keeps older replies behind the cursor when new replies shift a page", async () => {
    const reply = (id: string, at: number) => ({ id, at, text: id, user: "me", username: "me" });
    const before = reply("before", 1);
    const first = reply("first", 2);
    const second = reply("second", 2);
    const newest = reply("new", 3);
    let resumed = false;
    const actor = start(noReply, undefined, {
      messages: async ({ cursor }) => {
        if (cursor === "first") return { messages: [before] };
        if (cursor === "second") return { messages: [before, first] };
        return resumed
          ? { messages: [second, newest], cursor: "second" }
          : { messages: [first, second], cursor: "first" };
      },
    });
    await waitFor(actor, (s) => !!s.context.messages.a);
    resumed = true;
    actor.send({ type: "resume" });
    const refreshed = await waitFor(actor, (s) => !s.context.fetching.a);
    expect(refreshed.context.messages.a).toEqual([first, second, newest]);
    actor.send({ type: "older", id: "a" });
    const older = await waitFor(actor, (s) => !s.context.fetching.a);
    expect(older.context.messages.a).toContainEqual(before);
    actor.stop();
  });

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

  it("removes deleted threads from the inbox and skips them when navigating back", async () => {
    const actor = start(noReply);
    await waitFor(actor, (s) => guest(s)?.length === 2);
    actor.send({ type: "select", threadId: "b" });
    actor.send({ type: "selectChannel", channelId: "chat" });
    actor.send({ type: "synced", threads: [], removed: ["b"] });
    expect(guest(actor.getSnapshot())).toEqual(["a"]);
    actor.send({ type: "go", direction: "back" });
    expect(actor.getSnapshot().context.page?.id).toBe("a");

    actor.send({ type: "synced", threads: [], removed: ["a"] });
    expect(actor.getSnapshot().context.page).toBeNull();
    actor.send({ type: "go", direction: "forward" });
    expect(actor.getSnapshot().context.page?.id).toBe("chat");
    actor.stop();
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

  it("keeps another space's loaded pages and filters live updates by destination", async () => {
    const actor = start(noReply, undefined, {
      threads: async ({ space, cursor }) => {
        if (space !== "guest") return { threads: [] };
        return cursor ? { threads: [thread("b")] } : { threads: [thread("a")], cursor: "next" };
      },
    });
    await waitFor(actor, (s) => s.context.lists.guest?.cursor === "next");
    actor.send({ type: "more", space: "guest" });
    await waitFor(actor, (s) => guest(s)?.length === 2);

    actor.send({ type: "settled", space: "imbox" });
    await waitFor(actor, (s) => s.context.lists[listKey("imbox", true)]?.listing === null);
    actor.send({ type: "thread", thread: thread("c", { space: "imbox", settled: true }) });
    actor.send({ type: "thread", thread: thread("d", { space: "imbox" }) });
    actor.send({ type: "thread", thread: thread("e") });

    const snapshot = actor.getSnapshot();
    expect(snapshot.context.page?.id).toBe("a");
    expect(guest(snapshot)).toEqual(["e", "a", "b"]);
    expect(snapshot.context.lists.imbox?.threads.map((t) => t.id)).toEqual(["d"]);
    expect(snapshot.context.lists[listKey("imbox", true)]?.threads.map((t) => t.id)).toEqual(["c"]);
    actor.stop();
  });

  it("keeps the active thread and both pages when settled threads expand during pagination", async () => {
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
    actor.send({ type: "settled", space: "guest" });
    pending[1]!({ threads: [thread("s", { settled: true })] });
    pending[0]!({ threads: [thread("c")] });
    const key = listKey("guest", true);
    const snapshot = await waitFor(
      actor,
      (s) => s.context.lists.guest?.listing === null && s.context.lists[key]?.listing === null,
    );

    expect(guest(snapshot)).toEqual(["a", "b", "c"]);
    expect(snapshot.context.lists[key]?.threads.map((t) => t.id)).toEqual(["s"]);
    expect(snapshot.context.page?.id).toBe("a");
    actor.stop();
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

  it("waits for the newest reply after returning to history or following a link", async () => {
    const reads: string[] = [];
    const actor = start(noReply, undefined, {
      messages: async () => ({ messages: [await noReply()] }),
      read: async ({ threadId }) => {
        reads.push(threadId);
        return thread(threadId);
      },
    });
    await waitFor(actor, (s) => !!s.context.messages.a);
    actor.send({ type: "position", id: "a", anchor: { messageId: "m", offset: -20 } });
    actor.send({
      type: "select",
      threadId: "b",
      link: { kind: "thread", id: "b", name: "b", messageId: "m" },
    });
    actor.send({ type: "thread", thread: thread("b", { unread: true }) });
    await waitFor(actor, (s) => !!s.context.messages.b);
    actor.send({ type: "thread", thread: thread("a", { unread: true }) });
    actor.send({ type: "go", direction: "back" });
    actor.send({ type: "focusChanged", focused: false });
    actor.send({ type: "focusChanged", focused: true });
    expect(reads).toEqual([]);
    actor.send({ type: "position", id: "a", anchor: null });
    await waitFor(actor, (s) => !s.context.lists.guest?.threads.find((t) => t.id === "a")?.unread);
    expect(reads).toEqual(["a"]);
    actor.stop();
  });

  it("only views a restored channel at the bottom in a focused window", async () => {
    const views: string[] = [];
    const actor = start(noReply, undefined, {
      posts: async () => ({ messages: [await noReply()] }),
      viewChannel: async ({ channelId }) => {
        views.push(channelId);
      },
    });
    await waitFor(actor, (s) => !!s.context.messages.a);
    actor.send({ type: "focusChanged", focused: false });
    actor.send({ type: "selectChannel", channelId: "c" });
    await waitFor(actor, (s) => !!s.context.messages.c);
    actor.send({ type: "position", id: "c", anchor: { messageId: "m", offset: -10 } });
    actor.send({ type: "select", threadId: "a" });
    actor.send({ type: "focusChanged", focused: true });
    actor.send({ type: "go", direction: "back" });
    expect(views).toEqual([]);
    actor.send({ type: "position", id: "c", anchor: null });
    expect(views).toEqual(["c"]);
    actor.stop();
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
