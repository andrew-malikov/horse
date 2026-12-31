import { expect, it } from "bun:test";
import type { Message, ThreadChat } from "@domain/thread";
import { openStore } from "../storage/store";
import { agentPrompt, chatTitle } from "./thread";

const chat: ThreadChat = { threadId: "root", provider: "claude", model: "sonnet", effort: "high" };
const question = { messageId: "first", text: "Who took it?", chat };

it("restores chat settings and only supplies completed turns from the same private conversation", async () => {
  const db = openStore(":memory:");
  const me = db.account("me");
  const work = {
    startedAt: 100,
    finishedAt: 500,
    steps: [{ kind: "message", text: "Checking the thread." }],
  } as const;
  await me.ask(question, async () => ({ answer: "Alice", work }));
  expect(me.asks().first?.[0]?.work).toEqual(work);
  await me.ask({ ...question, messageId: "second" }, async () => ({ answer: "Other chat" }));
  await db.account("other").ask(question, async () => ({ answer: "Other account" }));
  await expect(
    me.ask(question, async () => {
      throw new Error("Stopped");
    }),
  ).rejects.toThrow("Stopped");
  const followup = { ...question, chat: { ...chat, model: "opus" }, text: "When?" };
  await me.ask(followup, async (_, history) => {
    expect(history).toEqual([{ question: question.text, answer: "Alice" }]);
    return { answer: "Friday" };
  });
  expect(me.asks().first?.at(-1)).toMatchObject({ chat: followup.chat, answer: "Friday" });
});

it("includes earlier replies in order, omitting private ephemeral messages and image data", async () => {
  const post = (id: string): Message => ({
    id,
    username: "alice",
    user: "Alice",
    text: id,
    at: 1,
    avatar: "private-image",
  });
  const { prompt: render, imageIds } = await agentPrompt(
    question,
    [],
    async (id, cursor) => {
      expect(id).toBe("root");
      return cursor
        ? { messages: [post("first-post"), post("overlap")] }
        : {
            messages: [
              post("overlap"),
              {
                ...post("ephemeral"),
                ephemeral: true,
                files: [{ id: "hidden", name: "hidden.png", src: "private-image" }],
              },
              {
                ...post("last-post"),
                files: [
                  { id: "photo", name: "map.png", src: "private-image" },
                  { id: "video", name: "clip.mp4", src: "private-video", kind: "video" },
                ],
              },
            ],
            cursor: "older",
          };
    },
    new AbortController().signal,
  );
  const prompt = render();
  expect(prompt.indexOf("first-post")).toBeGreaterThan(-1);
  expect(prompt.indexOf("first-post")).toBeLessThan(prompt.indexOf("last-post"));
  expect(prompt).not.toContain("private-image");
  expect(prompt).not.toContain("ephemeral");
  expect([...imageIds]).toEqual(["photo"]);
  expect(prompt).toContain('"imageId":"photo"');
  expect(prompt.match(/"id":"overlap"/g)).toHaveLength(1);
});

it("sends just the follow-up or new posts in a warm session and restores edits", async () => {
  const build = (...texts: string[]) =>
    agentPrompt(
      question,
      [],
      async () => ({
        messages: texts.map((text, index) => ({
          text,
          at: index,
          id: String(index),
          user: "Alice",
          username: "a",
        })),
      }),
      new AbortController().signal,
    );
  const first = await build("Original");
  expect(first.prompt(first.snapshot, true)).toBe(question.text);
  const next = await build("Original", "New reply");
  expect(next.prompt(first.snapshot, true)).toContain("New reply");
  expect(next.prompt(first.snapshot, true)).not.toContain("Original");
  const edited = await build("Edited", "New reply");
  expect(edited.prompt(next.snapshot, true)).toContain("Edited");
});

it("keeps oversized threads out of tool-enabled prompts and restores recent chat context", async () => {
  const input = await agentPrompt(
    question,
    [
      { question: "old", answer: "x".repeat(50000) },
      { question: "latest", answer: "Friday" },
    ],
    async () => ({
      messages: [
        {
          id: "root",
          user: "Alice",
          username: "a",
          at: 1,
          text: "before" + ".".repeat(20000) + "after",
        },
      ],
    }),
    new AbortController().signal,
  );
  const prompt = input.prompt(undefined, true);
  expect(prompt).toContain("Friday");
  expect(prompt.length).toBeLessThan(5000);
  expect(input.snapshot).toContain("after");
  expect(input.prompt()).toContain("after");
});

it("titles only the intended chat and keeps executable content out of title requests", async () => {
  const db = openStore(":memory:");
  const me = db.account("me");
  const other = db.account("other");
  const answer = "Alice will ship.\n\n```artifact\n<script>private()</script>\n```";
  await me.ask(question, async () => ({ answer }));
  await other.ask(question, async () => ({ answer: "Elsewhere" }));
  const runtime = { aiProvider: "claude" as const, aiModel: "sonnet" };
  const title = await chatTitle(
    async (_, prompt) => {
      expect(prompt).toContain("Alice will ship");
      expect(prompt).not.toContain("private()");
      return "“Release owner”";
    },
    runtime,
    question.text,
    answer,
  );
  me.setChatTitle(question.messageId, title!);
  expect(me.asks().first?.[0]?.title).toBe("Release owner");
  expect(other.asks().first?.[0]?.title).toBeUndefined();
  expect(
    await chatTitle(async () => "Title\nAnother line", runtime, question.text, answer),
  ).toBeUndefined();
});
