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

it("restores the draft for its account and preserves attachments when only its text changes", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const store = openStore(path);
  const draft = { owner: "account", id: "thread" };
  const files = [{ name: "notes.txt", data: "data:text/plain;base64,YQ==" }];
  store.draft({ ...draft, patch: { state: "initial", files } });
  store.draft({ ...draft, patch: { state: "updated" } });

  const reopened = openStore(path);
  expect(reopened.draft(draft)).toEqual({ state: "updated", files });
  expect(reopened.draft({ ...draft, owner: "other" })).toBeNull();
  reopened.draft({ ...draft, patch: { state: null, files: [] } });
  expect(reopened.draft(draft)).toBeNull();
});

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
  store.place("t", { space: "imbox", settled: true });

  // Act
  const resaved = store.saveThread("s", { id: "t", lastAt: 1, data: "{}" });
  const replied = store.saveThread("s", { id: "t", lastAt: 2, data: "{}" });

  // Assert
  expect(resaved).toMatchObject({ space: "imbox", settled: true });
  expect(replied).toMatchObject({ space: "imbox", settled: false });
});

it("counts open, settled, and unread threads per space for the current server", () => {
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
  store.saveThread("other-server", thread("other", 1));
  store.place("settled", { space: "guest", settled: true });
  store.place("filed", { space: "imbox", settled: false });

  // Act
  store.readAllBut("s", ["opened", "settled", "filed"]);
  const opened = store.read("opened", 2);

  // Assert
  expect(opened).toMatchObject({ unread: false });
  expect(store.counts("s")).toEqual({
    guest: { open: 3, settled: 1, unread: 0 },
    imbox: { open: 1, settled: 0, unread: 1 },
  });
});

it("counts unread reply mentions per channel, including filed threads", () => {
  const store = openStore(":memory:");
  for (const [id, channel, unreadMentions] of [
    ["filed", "design", 2],
    ["open", "design", 1],
    ["ordinary", "design", 0],
    ["elsewhere", "ops", 1],
  ] as const) {
    store.saveThread("s", {
      id,
      lastAt: 3,
      data: JSON.stringify({
        last_viewed_at: 1,
        unread_mentions: unreadMentions,
        post: { channel_id: channel },
      }),
    });
  }
  store.place("filed", { space: "imbox", settled: true });
  expect(store.threadMentions("s")).toEqual({ design: 3, ops: 1 });

  store.read("open", 3);
  store.read("filed", 2, 1);
  store.readAllBut("s", ["filed"]);
  expect(store.threadMentions("s")).toEqual({ design: 1 });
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
  expect(() => store.spaces({ type: "delete", id: "guest" })).toThrow("Guest stays");
});

it("keeps one pin per channel and account across restarts, and clears it on space deletion", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const store = openStore(path);
  store.spaces({ type: "pin", channelId: "dm", spaceId: "guest" }, "first");
  store.spaces({ type: "pin", channelId: "dm", spaceId: "guest" }, "other");
  store.spaces({ type: "pin", channelId: "dm", spaceId: "imbox" }, "first");

  const reopened = openStore(path);
  const pinnedIn = (owner: string) =>
    reopened.spaces(undefined, owner).find((space) => space.pinnedChannelIds?.includes("dm"))?.id;
  expect(pinnedIn("first")).toBe("imbox");
  expect(pinnedIn("other")).toBe("guest");
  expect(
    reopened.spaces(undefined, "first").find((space) => space.id === "guest")?.pinnedChannelIds,
  ).toEqual([]);

  reopened.spaces({ type: "delete", id: "imbox" });
  expect(pinnedIn("first")).toBeUndefined();
  expect(pinnedIn("other")).toBe("guest");
});

it("ranks each account's thread opens over the last two weeks across restarts", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const store = openStore(path);
  const now = Date.now();
  const cutoff = now - 14 * 24 * 60 * 60 * 1000;
  store.recordThreadOpen("me", "expired", cutoff - 1);
  store.recordThreadOpen("me", "popular", cutoff);
  store.recordThreadOpen("me", "popular", cutoff + 1);
  store.recordThreadOpen("me", "older", now - 1);
  store.recordThreadOpen("me", "latest", now);
  store.recordThreadOpen("other", "private", now);

  const reopened = openStore(path);
  expect(reopened.frequentThreadIds("me", now)).toEqual(["popular", "latest", "older"]);
  expect(reopened.frequentThreadIds("me", now + 1)).toEqual(["latest", "older", "popular"]);
  expect(reopened.frequentThreadIds("other", now)).toEqual(["private"]);
});

it("routes new mentions in priority order without replaying them over manual moves", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const store = openStore(path);
  const [space] = store.spaces({ type: "add", name: "Work" });
  const work = { spaceId: space!.id, channelIds: ["one", "two"] };
  const inbox = { spaceId: "imbox", channelIds: ["two"] };
  store.spaceRules("me", [work, inbox]);
  const reopened = openStore(path);
  const arrive = (id: string, channelId: string, count: number, owner = "me", lastAt = count) =>
    reopened.saveThread("s", {
      id,
      lastAt,
      data: JSON.stringify({ unread_mentions: count }),
      mention: count ? { owner, channelId } : undefined,
    });
  expect(arrive("t", "two", 1).space).toBe(work.spaceId);
  expect(arrive("a", "one", 1).space).toBe(work.spaceId);
  expect(arrive("b", "other", 1).space).toBe("guest");
  expect(arrive("c", "two", 1, "other").space).toBe("guest");
  expect(arrive("d", "two", 0).space).toBe("guest");
  reopened.place("t", { space: "guest", settled: false });
  expect(arrive("t", "two", 1, "me", 2).space).toBe("guest");
  reopened.spaceRules("me", [inbox, work]);
  expect(arrive("t", "two", 2, "me", 3).space).toBe("imbox");
  reopened.spaces({ type: "delete", id: work.spaceId });
  expect(reopened.spaceRules("me")).toEqual([inbox]);
});
