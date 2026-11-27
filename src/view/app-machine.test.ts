import { describe, expect, it } from "vitest";
import { createActor, fromPromise, waitFor } from "xstate";

import type { Message, Question, Thread } from "@domain/thread";
import { appMachine } from "./app-machine";

const thread = (id: string): Thread => ({ id, channel: "c", messages: [] });

const start = (
  reply: (input: { threadId: string; text: string }) => Promise<Message>,
  ask: (question: Question) => Promise<string> = async () => "",
) =>
  createActor(
    appMachine.provide({
      actors: {
        threads: fromPromise(async () => [thread("a"), thread("b")]),
        reply: fromPromise(({ input }) => reply(input)),
        ask: fromPromise(({ input }) => ask(input)),
      },
    }),
  ).start();

describe("appMachine", () => {
  it("adds a reply to the thread it was sent from after the user switches threads", async () => {
    // Arrange
    let resolve!: (m: Message) => void;
    const actor = start(() => new Promise((r) => (resolve = r)));
    await waitFor(actor, (s) => s.matches("ready"));

    // Act
    actor.send({ type: "reply", text: "hi" });
    actor.send({ type: "select", threadId: "b" });
    resolve({ id: "m", user: "me", at: 0, text: "hi" });
    await waitFor(actor, (s) => s.matches("ready"));

    // Assert
    const [a, b] = actor.getSnapshot().context.threads;
    expect(a?.messages.map((m) => m.text)).toEqual(["hi"]);
    expect(b?.messages).toEqual([]);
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
