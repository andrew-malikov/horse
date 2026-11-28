import { expect, it } from "vitest";

import { openStore } from "./store";

it("keeps agent conversations across restarts, failing the ones cut off", async () => {
  // Arrange
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const store = openStore(path);
  const question = (text: string) => ({ threadId: "t", messageId: "m", text });
  await store.ask(question("why?"), async () => "because");
  await expect(
    store.ask(question("and?"), async () => {
      throw new Error("agent crashed");
    }),
  ).rejects.toThrow("agent crashed");
  void store.ask(question("still there?"), () => new Promise(() => {}));

  // Act
  const asks = openStore(path).asks();

  // Assert
  expect(asks).toEqual({
    m: [
      { question: "why?", answer: "because" },
      { question: "and?", error: "Error: agent crashed" },
      { question: "still there?", error: "Horse quit before the agent answered" },
    ],
  });
});
