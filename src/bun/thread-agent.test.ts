import { expect, it } from "bun:test";
import type { Message, ThreadChat } from "@domain/thread";
import { openStore } from "./store";
import { agentPrompt } from "./thread-agent";

const chat: ThreadChat = { threadId: "root", provider: "claude", model: "sonnet", effort: "high" };
const question = { messageId: "first", text: "Who took it?", chat };

it("restores chat settings and only supplies completed turns from the same private conversation", async () => {
  const db = openStore(":memory:");
  const me = db.account("me");
  await me.ask(question, async () => "Alice");
  await me.ask({ ...question, messageId: "second" }, async () => "Other chat");
  await db.account("other").ask(question, async () => "Other account");
  await expect(
    me.ask(question, async () => {
      throw new Error("Stopped");
    }),
  ).rejects.toThrow("Stopped");
  const followup = { ...question, chat: { ...chat, model: "opus" }, text: "When?" };
  await me.ask(followup, async (_, history) => {
    expect(history).toEqual([{ question: question.text, answer: "Alice" }]);
    return "Friday";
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
  const { prompt, imageIds } = await agentPrompt(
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
  expect(prompt.indexOf("first-post")).toBeGreaterThan(-1);
  expect(prompt.indexOf("first-post")).toBeLessThan(prompt.indexOf("last-post"));
  expect(prompt).not.toContain("private-image");
  expect(prompt).not.toContain("ephemeral");
  expect([...imageIds]).toEqual(["photo"]);
  expect(prompt).toContain('"imageId":"photo"');
  expect(prompt.match(/"id":"overlap"/g)).toHaveLength(1);
});
