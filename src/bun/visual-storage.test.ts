import { expect, it } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openStore } from "./store";

const chat = { threadId: "t", provider: "codex", model: "", effort: "" } as const;
const question = { chat, messageId: "private", text: "Show both" };
const visual = { title: "First", html: "<strong>Private</strong>", height: 240 };

it("restores ordered visuals only to their account and omits them from follow-up context", async () => {
  const dir = mkdtempSync(join(tmpdir(), "horse-visual-"));
  const path = join(dir, "test.db");
  try {
    const reply = {
      answer: "Summary",
      visuals: [visual, { ...visual, title: "Second", height: 100 }],
    };
    await openStore(path)
      .account("me")
      .ask(question, async () => reply);
    const db = openStore(path);
    expect(db.account("me").asks().private?.[0]).toMatchObject(reply);
    expect(db.account("other").asks()).toEqual({});
    await db.account("me").ask(question, async (_, history) => {
      expect(history).toEqual([{ question: question.text, answer: "Summary" }]);
      return { answer: "Done" };
    });
  } finally {
    rmSync(dir, { recursive: true });
  }
});

it("bounds attachment storage by account without deleting older text replies", async () => {
  const db = openStore(":memory:");
  const me = db.account("me");
  const other = db.account("other");
  const reply = { answer: "Keep", visuals: [{ ...visual, html: "x".repeat(256 * 1024) }] };
  await other.ask(question, async () => reply);
  await Promise.all(Array.from({ length: 65 }, () => me.ask(question, async () => reply)));
  const turns = me.asks().private!;
  expect(turns[0]?.visuals).toBeUndefined();
  expect(turns[0]?.answer).toBe("Keep");
  expect(turns.at(-1)?.visuals).toEqual(reply.visuals);
  expect(other.asks().private?.[0]?.visuals).toEqual(reply.visuals);
});
