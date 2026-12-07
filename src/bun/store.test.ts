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

const tempStore = () =>
  openStore(`${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`);
const guest = { space: "guest", settled: false } as const;

it("lists guest threads newest first across teams, fetching older ones only as the list reaches them", async () => {
  // Arrange
  const store = tempStore();
  const server = Object.fromEntries(
    ["a", "b"].map((team, offset) => [
      team,
      Array.from({ length: 45 }, (_, i) => ({
        id: `${team}${i}`,
        lastAt: 1000 - 2 * i - offset,
        data: JSON.stringify(`${team}${i}`),
      })),
    ]),
  );
  const fetched: string[] = [];
  const older = async (teamId: string, before: string | undefined) => {
    fetched.push(`${teamId}:${before}`);
    const all = server[teamId]!;
    const from = before ? all.findIndex((t) => t.id === before) + 1 : 0;
    const threads = all.slice(from, from + 30);
    return { threads, before: threads.length === 30 ? threads.at(-1)!.id : null };
  };

  // Act
  const first = await store.threads("s", ["a", "b"], guest, older);
  const fetchedFirst = fetched.length;
  const ids = first.threads.map((t) => JSON.parse(t.data));
  for (let cursor = first.cursor; cursor;) {
    // oxlint-disable-next-line no-await-in-loop -- each page starts where the last one ended
    const page = await store.threads("s", ["a", "b"], { ...guest, cursor }, older);
    ids.push(...page.threads.map((t) => JSON.parse(t.data)));
    cursor = page.cursor;
  }

  // Assert
  expect(fetchedFirst).toBe(2);
  expect(fetched).toEqual(["a:undefined", "b:undefined", "a:a29", "b:b29"]);
  expect(ids).toEqual(
    Object.values(server)
      .flat()
      .sort((x, y) => y.lastAt - x.lastAt)
      .map((t) => t.id),
  );
});

it("keeps a filed thread where it was put, unsettling it when a new message arrives", () => {
  // Arrange
  const store = tempStore();
  store.saveThread("s", { id: "t", lastAt: 1, data: "{}" });
  store.place("t", { space: "duty", settled: true });

  // Act
  const resaved = store.saveThread("s", { id: "t", lastAt: 1, data: "{}" });
  const replied = store.saveThread("s", { id: "t", lastAt: 2, data: "{}" });

  // Assert
  expect(resaved).toMatchObject({ space: "duty", settled: true });
  expect(replied).toMatchObject({ space: "duty", settled: false });
});

it("counts unread threads per space, leaving out settled ones and ones read elsewhere", () => {
  // Arrange
  const store = tempStore();
  const thread = (id: string, viewedAt: number) => ({
    id,
    lastAt: 2,
    data: JSON.stringify({ last_viewed_at: viewedAt }),
  });
  for (const id of ["opened", "settled", "filed", "elsewhere"])
    store.saveThread("s", thread(id, 1));
  store.saveThread("s", thread("seen", 2));
  store.place("settled", { space: "guest", settled: true });
  store.place("filed", { space: "duty", settled: false });

  // Act
  store.readAllBut("s", ["opened", "settled", "filed"]);
  const opened = store.read("opened", 2);

  // Assert
  expect(opened).toMatchObject({ unread: false });
  expect(store.counts("s")).toEqual({ duty: 1 });
});

it("deletes a space, sending its threads to the guest space", async () => {
  // Arrange
  const store = tempStore();
  const [added] = store.spaces({ type: "add", name: "Later" });
  store.saveThread("s", { id: "t", lastAt: 1, data: "{}" });
  store.place("t", { space: added!.id, settled: true });

  // Act
  const spaces = store.spaces({ type: "delete", id: added!.id });

  // Assert
  expect(spaces.map((s) => s.name)).not.toContain("Later");
  const { threads } = await store.threads("s", [], { space: "guest", settled: true }, async () => ({
    threads: [],
    before: null,
  }));
  expect(threads).toHaveLength(1);
  expect(() => store.spaces({ type: "delete", id: "guest" })).toThrow(
    "Guest, People and Bots stay",
  );
});
