import { Database } from "bun:sqlite";
import { expect, it } from "vitest";

import { openStore } from "./store";

const chat = { threadId: "t", provider: "codex", model: "", effort: "" } as const;

it("keeps agent conversations across restarts, failing the ones cut off", async () => {
  // Arrange
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const store = openStore(path).account("me");
  const question = (text: string) => ({ chat, messageId: "m", text });
  const work = {
    startedAt: 100,
    finishedAt: 1200,
    steps: [{ kind: "tool", id: "image", title: "View attachment", status: "completed" }],
  } as const;
  await store.ask(question("why?"), async () => ({ answer: "because", work }));
  await expect(
    store.ask(question("and?"), async () => {
      throw new Error("agent crashed");
    }),
  ).rejects.toThrow("agent crashed");
  void store.ask(question("still there?"), () => new Promise(() => {}));

  // Act
  const asks = openStore(path).account("me").asks();

  // Assert
  expect(asks).toEqual({
    m: [
      { chat, question: "why?", answer: "because", work },
      { chat, question: "and?", error: "Error: agent crashed" },
      { chat, question: "still there?", error: "Horse quit before the agent answered" },
    ],
  });
});

const tempStore = () =>
  openStore(`${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`).account("s");
const guest = { space: "guest", settled: false } as const;

it("restores the draft for its account and preserves attachments when only its text changes", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const store = openStore(path);
  const draft = { owner: "account", id: "thread" };
  const files = [{ name: "notes.txt", data: "data:text/plain;base64,YQ==" }];
  store.draft({ ...draft, patch: { state: "initial", files } });
  store.draft({ ...draft, patch: { state: "updated" } });

  const reopened = openStore(path);
  expect(reopened.listDrafts({ owner: "account" })).toEqual([
    { id: "thread", state: "updated", filenames: ["notes.txt"] },
  ]);
  expect(reopened.listDrafts({ owner: "other" })).toEqual([]);
  expect(reopened.draft(draft)).toEqual({ state: "updated", files });
  expect(reopened.draft({ ...draft, owner: "other" })).toBeNull();
  reopened.draft({ ...draft, patch: { state: null, files: [] } });
  expect(reopened.draft(draft)).toBeNull();
  expect(reopened.listDrafts({ owner: "account" })).toEqual([]);
});

it("remembers settlements by space even when the last thread settled has older messages", async () => {
  const store = tempStore();
  for (const lastAt of [1, 2, 3, 4, 5])
    store.saveThread({ id: String(lastAt), lastAt, data: JSON.stringify(lastAt) });
  const settled = { ...guest, settled: true };
  store.place("5", { ...settled, pinned: true });
  store.place("4", settled);
  store.place("3", settled);
  await Bun.sleep(5);
  store.editThreads([{ threadId: "1", settled: true }]);
  store.place("2", { ...settled, space: "else" });
  expect(store.recentlySettled("guest")[0]?.data).toBe("1");
  expect(store.recentlySettled("guest")).toHaveLength(3);
  store.place("1", guest);
  expect(store.recentlySettled("guest").map((row) => row.data)).not.toContain("1");
  expect(store.recentlySettled("else").map((row) => row.data)).toEqual(["2"]);
});

it("includes older drafts on the first page without skipping the next activity", async () => {
  const db = openStore(":memory:");
  const store = db.account("me");
  for (const lastAt of [1, 2, 3, 4])
    store.saveThread({ id: String(lastAt), lastAt, data: JSON.stringify(lastAt) });
  db.draft({ owner: "me", id: "1", patch: { state: "draft" } });
  db.draft({ owner: "other", id: "2", patch: { state: "private" } });
  const page = (cursor?: string) =>
    store.threads([], { ...guest, limit: 1, includeDrafts: true, cursor }, async () => ({
      threads: [],
      before: null,
    }));
  const first = await page();
  expect(first.threads.map((t) => t.data)).toEqual(["4", "1"]);
  expect((await page(first.cursor)).threads.map((t) => t.data)).toEqual(["3"]);
});

it("keeps pins ahead of newer threads across restarts and page boundaries", async () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const store = openStore(path).account("me");
  for (const lastAt of [1, 2, 3])
    store.saveThread({ id: String(lastAt), lastAt, data: JSON.stringify(lastAt) });
  store.place("1", { ...guest, pinned: true });
  const reopened = openStore(path).account("me");
  const page = (cursor?: string) =>
    reopened.threads([], { ...guest, limit: 1, cursor }, async () => ({
      threads: [],
      before: null,
    }));
  const first = await page();
  expect(first.threads[0]).toMatchObject({ data: "1", pinned: true });
  expect((await page(first.cursor)).threads[0]?.data).toBe("3");
  reopened.place("1", { ...guest, pinned: false });
  expect((await page()).threads[0]?.data).toBe("3");
});

it("does not store or route a partial page when a thread fails to save", async () => {
  const routed: string[] = [];
  const store = openStore(":memory:").account("s", (row) => routed.push(row.data));
  const first = {
    id: "first",
    lastAt: 2,
    data: JSON.stringify({ unread_mentions: 1 }),
    mention: { channelId: "chat" },
  };
  const older = async () => ({
    threads: [first, { ...first, id: "broken", data: "{" }],
    before: null,
  });
  await expect(store.threads(["team"], guest, older)).rejects.toThrow(SyntaxError);
  expect(store.thread(first.id)).toBeUndefined();
  expect(store.horizon("team")).toBeUndefined();
  expect(routed).toEqual([]);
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
  const first = await store.threads(["a", "b"], guest, older);
  const fetchedFirst = fetched.length;
  const ids = first.threads.map((t) => JSON.parse(t.data));
  for (let cursor = first.cursor; cursor;) {
    // oxlint-disable-next-line no-await-in-loop -- each page starts where the last one ended
    const page = await store.threads(["a", "b"], { ...guest, cursor }, older);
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

it("keeps ordinary replies settled unless reopening on every reply is enabled", () => {
  const db = openStore(":memory:");
  const store = db.account("me");
  store.saveThread({ id: "t", lastAt: 1, data: "{}" });
  store.place("t", { space: "imbox", settled: true });

  const ordinary = store.saveThread({ id: "t", lastAt: 2, data: "{}" });
  expect(ordinary).toMatchObject({ space: "imbox", settled: true });
  db.setPreferences({ reopenOnMentionsOnly: false });
  const resaved = store.saveThread({ id: "t", lastAt: 2, data: "{}" });
  const replied = store.saveThread({ id: "t", lastAt: 3, data: "{}" });

  // Assert
  expect(resaved).toMatchObject({ space: "imbox", settled: true });
  expect(replied).toMatchObject({ space: "imbox", settled: false });
});

it("settles inactive threads per account, respecting exclusions and manual reopening", () => {
  const db = openStore(":memory:");
  const store = db.account("a");
  const other = db.account("b");
  const month = 30 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const old = { id: "old", lastAt: now - month, data: "{}" };
  store.saveThread(old);
  other.saveThread(old);
  store.saveThread({ ...old, id: "recent", lastAt: old.lastAt + 1 });
  store.saveThread({ ...old, id: "kept" });
  store.place("kept", { space: "guest", settled: false, keepOpen: true });
  store.place("kept", { space: "imbox", settled: false });
  db.setPreferences({ autoSettle: false });
  store.autoSettle(now);
  expect(store.thread("old")?.settled).toBe(false);
  db.setPreferences({ autoSettle: true });
  store.autoSettle(now);
  expect(store.thread("old")?.settled).toBe(true);
  expect(other.thread("old")?.settled).toBe(false);
  expect(store.thread("recent")?.settled).toBe(false);
  expect(store.thread("kept")?.settled).toBe(false);
  store.place("old", { space: "guest", settled: false });
  store.place("kept", { space: "imbox", settled: false, keepOpen: false });
  store.autoSettle(now + 1);
  expect(store.thread("old")?.settled).toBe(false);
  expect(store.thread("kept")?.settled).toBe(true);
  expect(store.saveThread({ ...old, id: "kept", lastAt: now })).toMatchObject({
    space: "imbox",
    settled: true,
  });
  store.autoSettle(Date.now() + month);
  expect(store.thread("old")?.settled).toBe(true);
});

it("uses the current inactivity interval without reconnecting", () => {
  const db = openStore(":memory:");
  const store = db.account("a");
  const week = 7 * 24 * 60 * 60 * 1000;
  const now = Date.now();
  store.saveThread({ id: "t", lastAt: now - week, data: "{}" });
  expect(store.autoSettle(now)).toEqual([]);
  db.setPreferences({ autoSettleDays: 7 });
  expect(store.autoSettle(now - 1)).toEqual([]);
  expect(store.autoSettle(now)).toEqual(["t"]);
});

it("counts open, settled, and unread threads per space for the current server", () => {
  // Arrange
  const database = openStore(":memory:");
  const store = database.account("s");
  const thread = (id: string, viewedAt: number) => ({
    id,
    lastAt: 2,
    data: JSON.stringify({ last_viewed_at: viewedAt }),
  });
  for (const id of ["opened", "settled", "filed", "elsewhere"]) store.saveThread(thread(id, 1));
  store.saveThread(thread("seen", 2));
  database.account("other-server").saveThread(thread("other", 1));
  store.place("settled", { space: "guest", settled: true });
  store.place("filed", { space: "imbox", settled: false });

  // Act
  store.readAllBut(["opened", "settled", "filed"]);
  const opened = store.read("opened", 2);

  // Assert
  expect(opened).toMatchObject({ unread: false });
  expect(store.counts()).toEqual({
    guest: { open: 3, settled: 1, unread: 0 },
    imbox: { open: 1, settled: 0, unread: 1 },
  });
});

it("counts unread replies by reply time even when the root was edited later", () => {
  const store = openStore(":memory:").account("s");
  const save = (lastReply: number) =>
    store.saveThread({
      id: "thread",
      lastAt: 5,
      data: JSON.stringify({
        last_viewed_at: 2,
        last_reply_at: lastReply,
        unread_mentions: 1,
        post: { channel_id: "chat" },
      }),
    });
  save(2);
  expect(store.counts().guest).toEqual({ open: 1, settled: 0, unread: 0 });
  expect(store.threadMentions()).toEqual({});

  save(3);
  expect(store.counts().guest).toEqual({ open: 1, settled: 0, unread: 1, mentions: 1 });
  expect(store.threadMentions()).toEqual({ chat: 1 });
  store.readAllBut([]);
  expect(store.counts().guest).toEqual({ open: 1, settled: 0, unread: 0 });
  expect(store.threadMentions()).toEqual({});
});

it("counts unread reply mentions per channel, including filed threads", () => {
  const store = openStore(":memory:").account("s");
  for (const [id, channel, unreadMentions] of [
    ["filed", "design", 2],
    ["open", "design", 1],
    ["ordinary", "design", 0],
    ["elsewhere", "ops", 1],
  ] as const) {
    store.saveThread({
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
  expect(store.counts().guest?.mentions).toBe(2);
  expect(store.threadMentions()).toEqual({ design: 3, ops: 1 });

  store.read("open", 3);
  store.read("filed", 2, 1);
  store.readAllBut(["filed"]);
  expect(store.threadMentions()).toEqual({ design: 1 });
});

it("stores routing details when creating a space", () => {
  const store = tempStore();
  const details = {
    name: "Release",
    description: "Deployment updates",
    tags: ["build", "deploy"],
    aiEnabled: true,
  };
  store.spaces({ type: "add", ...details });
  expect(store.spaces()[0]).toMatchObject(details);
});

it("deletes a space, sending its threads to the guest space", async () => {
  // Arrange
  const store = tempStore();
  const [added] = store.spaces({ type: "add", name: "Later" });
  store.saveThread({ id: "t", lastAt: 1, data: "{}" });
  store.place("t", { space: added!.id, settled: true });

  // Act
  const spaces = store.spaces({ type: "delete", id: added!.id });

  // Assert
  expect(spaces.map((s) => s.name)).not.toContain("Later");
  const { threads } = await store.threads([], { space: "guest", settled: true }, async () => ({
    threads: [],
    before: null,
  }));
  expect(threads).toHaveLength(1);
  expect(() => store.spaces({ type: "delete", id: "guest" })).toThrow("Guest stays");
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

it("routes new Guest messages in priority order without replaying them over manual moves", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const store = openStore(path).account("me");
  const [space] = store.spaces({ type: "add", name: "Work" });
  const work = { spaceId: space!.id, channelIds: ["one", "two"] };
  const inbox = { spaceId: "imbox", channelIds: ["two"] };
  store.spaceRules([work, inbox]);
  const database = openStore(path);
  const reopened = database.account("me");
  const arrive = (id: string, channelId: string, count: number, owner = "me", lastAt = count) =>
    database.account(owner).saveThread({
      id,
      lastAt,
      data: JSON.stringify({ unread_mentions: count }),
      activityChannel: channelId,
      mention: count ? { channelId } : undefined,
    });
  expect(arrive("t", "two", 1).space).toBe(work.spaceId);
  expect(arrive("a", "one", 1).space).toBe(work.spaceId);
  expect(arrive("b", "other", 1).space).toBe("guest");
  expect(arrive("c", "two", 1, "other").space).toBe("guest");
  expect(arrive("d", "two", 0).space).toBe("guest");
  reopened.place("t", { space: "guest", settled: false });
  expect(arrive("t", "two", 1, "me", 1).space).toBe("guest");
  expect(arrive("t", "two", 1, "me", 2).space).toBe(work.spaceId);
  expect(arrive("d", "two", 0, "me", 2).space).toBe(work.spaceId);
  reopened.place("t", { space: "guest", settled: false });
  reopened.spaceRules([inbox, work]);
  expect(arrive("t", "two", 2, "me", 3).space).toBe("imbox");
  reopened.place("t", { space: work.spaceId, settled: false });
  expect(arrive("t", "two", 3, "me", 4).space).toBe(work.spaceId);
  reopened.spaces({ type: "delete", id: work.spaceId });
  expect(reopened.spaceRules()).toEqual([inbox]);
});

it("isolates identical thread, team, space and message ids on one server across restart", async () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const database = openStore(path);
  const first = JSON.stringify(["https://chat.test", "first"]);
  const second = JSON.stringify(["https://chat.test", "second"]);
  const a = database.account(first);
  const b = database.account(second);
  const rule = { spaceId: "imbox", channelIds: ["chat"] };
  const thread = {
    id: "t",
    lastAt: 10,
    data: JSON.stringify({ last_viewed_at: 1, unread_mentions: 2, post: { channel_id: "chat" } }),
  };
  const horizon = { before: "next", at: 10, synced: 20 };
  a.saveThread(thread);
  a.place("t", { space: "imbox", settled: true });
  a.setHorizon("team", horizon);
  a.spaces({ type: "rename", id: "imbox", name: "Private" });

  a.spaceRules([rule]);
  await a.ask({ chat, messageId: "m", text: "mine" }, async () => ({ answer: "private" }));

  expect(b.horizon("team")).toBeUndefined();
  expect(b.thread("t")).toBeUndefined();
  expect(b.place("t", guest)).toBeUndefined();
  expect(b.asks()).toEqual({});
  expect(b.spaces()[0]).toEqual({ id: "imbox", name: "Imbox" });
  b.saveThread({ ...thread, lastAt: 30 });
  b.setHorizon("team", { before: null, at: 30, synced: 40 });
  b.read("t", 2);
  b.readAllBut([]);
  b.spaces({ type: "delete", id: "imbox" });
  await b.ask({ chat, messageId: "m", text: "other" }, async () => ({ answer: "second" }));

  const reopened = openStore(path);
  const original = reopened.account(first);
  const other = reopened.account(second);
  expect(original.horizon("team")).toEqual(horizon);
  expect(original.unreadThread("t")).toEqual({
    space: "imbox",
    settled: true,
    unread: true,
    data: thread.data,
  });
  expect(original.threadMentions()).toEqual({ chat: 2 });
  expect(original.spaces()[0]).toEqual({
    id: "imbox",
    name: "Private",
  });
  expect(original.spaceRules()).toEqual([rule]);
  expect(original.asks()).toEqual({ m: [{ chat, question: "mine", answer: "private" }] });
  expect(other.asks()).toEqual({ m: [{ chat, question: "other", answer: "second" }] });
  expect(other.thread("t")).toMatchObject({ ...guest, unread: false });
  expect(other.removeThread("t")).toBe(true);
  expect(original.thread("t")?.data).toBe(thread.data);
});

it("archives ambiguous legacy data and removes pins and keeps owned drafts and rules", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const legacy = new Database(path, { create: true });
  legacy.exec(`
    create table threads (id text primary key, server text, last_at integer, space text, settled integer, data text);
    insert into threads values ('t','https://chat.test',10,'private',1,'{}');
    create index threads_list on threads(server, space, settled, last_at desc, id desc);
    create table spaces (id text primary key, name text, position integer);
    insert into spaces values ('private','Secret',1);
    create table horizons (team_id text primary key, before text, at integer, synced integer);
    insert into horizons values ('team','old',10,20);
    create table asks (id integer primary key,thread_id text,message_id text,question text,answer text,error text);
    insert into asks values (1,'t','m','private',null,null);
    create table drafts (owner text,id text,state text,files text,primary key(owner,id));
    insert into drafts values ('a','t','draft','[]');
    create table channel_pins (owner text,channel_id text,space_id text,primary key(owner,channel_id));
    insert into channel_pins values ('a','chat','private');
    create table space_rules (owner text,position integer,space_id text,channels text,primary key(owner,position));
    insert into space_rules values ('a',0,'private','["chat"]');
  `);
  const newcomer = openStore(path).account("b");
  expect(legacy.query("select 1 from sqlite_master where name = 'channel_pins'").get()).toBeNull();
  expect(newcomer.thread("t")).toBeUndefined();
  expect(newcomer.horizon("team")).toBeUndefined();
  expect(newcomer.spaces().map((space) => space.id)).toEqual(["imbox", "guest"]);
  expect(newcomer.asks()).toEqual({});
  const db = openStore(path);
  const a = db.account("a");
  expect(db.draft({ owner: "a", id: "t" })).toEqual({ state: "draft", files: [] });
  expect(a.spaces().at(-1)).toEqual({
    id: "private",
    name: "Recovered space",
  });
  expect(a.spaceRules()).toEqual([{ spaceId: "private", channelIds: ["chat"] }]);
  expect(a.asks()).toEqual({});
  expect(a.thread("t")).toBeUndefined();
  expect(legacy.query("select question,error from legacy_asks").get()).toEqual({
    question: "private",
    error: null,
  });
  expect(legacy.query("select name from legacy_spaces").get()).toEqual({ name: "Secret" });
  expect(legacy.query("select space,settled from legacy_threads").get()).toEqual({
    space: "private",
    settled: 1,
  });
  expect(legacy.query("select synced from legacy_horizons").get()).toEqual({ synced: 20 });
  legacy.close();
});

it("restores and clears notification history per account", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const history = {
    notificationsUnread: true,
    notices: [
      {
        kind: "mention" as const,
        postId: "p",
        senderId: "kim",
        sender: "Kim",
        conversationId: "c",
        text: "Hi",
        at: Date.now(),
      },
    ],
  };
  openStore(path).notificationHistory({ owner: "first", history });
  const reopened = openStore(path);
  expect(reopened.notificationHistory({ owner: "first" })).toEqual(history);
  expect(reopened.notificationHistory({ owner: "other" }).notices).toHaveLength(0);
  reopened.notificationHistory({
    owner: "first",
    history: { notices: [], notificationsUnread: false },
  });
  expect(openStore(path).notificationHistory({ owner: "first" }).notices).toHaveLength(0);
});

it("moves a space across its neighbors and remembers the order per account", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const first = openStore(path).account("first");
  const [work] = first.spaces({ type: "add", name: "Work" });
  first.spaces({ type: "move", id: work!.id, target: "guest" });
  const reopened = openStore(path);
  expect(
    reopened
      .account("first")
      .spaces()
      .map((s) => s.name),
  ).toEqual(["Imbox", "Guest", "Work"]);
  expect(
    reopened
      .account("other")
      .spaces()
      .map((s) => s.name),
  ).toEqual(["Imbox", "Guest"]);
});

it("restores the last 1000 routing decisions per account in completion order", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const database = openStore(path);
  const account = database.account("me");
  const route = { threadId: "t", title: "Shift", at: 1, status: "none" } as const;
  const other = { ...route, id: "other", status: "rule", space: "imbox" } as const;
  database.account("other").recordRouting(other);
  // Fill the history in one disk transaction, then cross the limit through the store.
  using seed = new Database(path);
  const insert = seed.prepare("insert into routing_history (owner, event) values ('me', ?)");
  seed.transaction(() => {
    for (let id = 1; id <= 1000; id++) insert.run(JSON.stringify({ ...route, id: String(id) }));
  })();
  account.recordRouting({ ...route, id: "1001" });
  account.recordRouting({ ...route, id: "1002" });

  const reopened = openStore(path);
  const history = reopened.account("me").routingHistory();
  expect(history).toHaveLength(1000);
  expect(history[0]?.id).toBe("1002");
  expect(history.at(-1)?.id).toBe("3");
  expect(reopened.account("other").routingHistory()).toEqual([other]);
});

it("keeps routing preferences, descriptions and mention tags without rerouting on restart", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const database = openStore(path);
  const prefs = {
    aiRouting: true,
    aiProvider: "claude",
    aiModels: { claude: "sonnet", codex: "mini" },
  } as const;
  database.setPreferences(prefs);
  const account = database.account("me");
  account.spaces({ type: "describe", id: "imbox", description: "  On call  ", aiEnabled: true });
  const thread = {
    id: "t",
    lastAt: 10,
    data: JSON.stringify({ unread_mentions: 1 }),
    mention: { channelId: "ops" },
  };
  account.saveThread(thread);
  account.tag("t", ["@ops"]);
  const reopened = openStore(path);
  expect(reopened.routing()).toEqual({ aiRouting: true, aiProvider: "claude", aiModel: "sonnet" });
  reopened.setPreferences({ aiProvider: "codex" });
  expect(reopened.routing().aiModel).toBe("mini");
  const fresh: string[] = [];
  const mine = reopened.account("me", (row, route) => {
    if (route) fresh.push(row.space);
  });
  expect(mine.spaces()[0]).toMatchObject({ description: "On call", aiEnabled: true });
  expect(reopened.account("other").spaces()[0]?.description).toBeUndefined();
  expect(mine.saveThread(thread).tags).toEqual(["@ops"]);
  expect(fresh).toEqual([]);
  mine.saveThread({ ...thread, data: JSON.stringify({ unread_mentions: 2 }) });
  expect(fresh).toEqual(["guest"]);
});

it("keeps the latest interaction per account and channel across restarts and replays", () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const store = openStore(path);
  const me = store.account("me");
  me.recordChannelInteraction("chat", 10);
  me.recordChannelInteraction("chat", 30);
  me.recordChannelInteraction("chat", 20);
  me.recordChannelInteraction("chat", 30);
  store.account("other").recordChannelInteraction("chat", 40);
  expect(openStore(path).account("me").channelInteractions().get("chat")).toBe(30);
});

function localStore(path = ":memory:") {
  const values = new Map<string, string>();
  return openStore(path, {
    get: async ({ name }) => values.get(name) ?? null,
    set: async ({ name, value }) => {
      values.set(name, value);
    },
    delete: async ({ name }) => values.delete(name),
  });
}

it("remembers private model choices without changing automatic routing", async () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  const db = localStore(path);
  db.setPreferences({
    aiProvider: "codex",
    aiModels: { codex: "mini" },
    aiEfforts: { codex: "low" },
  });
  const chatDefaults = {
    provider: "claude",
    choices: { claude: { model: "sonnet", effort: "high" }, codex: { model: "", effort: "" } },
  } as const;
  db.setPreferences({ chatDefaults });
  const reopened = localStore(path);
  expect((await reopened.settings()).chatDefaults).toEqual(chatDefaults);
  expect(reopened.routing()).toMatchObject({
    aiProvider: "codex",
    aiModel: "mini",
    aiEffort: "low",
  });
});

it("restores collapsed and re-expanded categories after restart", async () => {
  const path = `${process.env.TMPDIR ?? "/tmp"}/horse-${crypto.randomUUID()}.sqlite`;
  localStore(path).setPreferences({ collapsedChannelCategories: ["A, B", "C"] });
  const reopened = localStore(path);
  expect((await reopened.settings()).collapsedChannelCategories).toEqual(["A, B", "C"]);
  reopened.setPreferences({ collapsedChannelCategories: ["C"] });
  expect((await localStore(path).settings()).collapsedChannelCategories).toEqual(["C"]);
});
it("combines saved preferences and login cookies and clears only login on logout", async () => {
  const store = localStore();
  expect(await store.settings()).toMatchObject({
    theme: "dark",
    notificationsMuted: false,
    sounds: true,
    hidden: [],
    settledSpaces: [],
    token: "",
  });
  const preferences = {
    theme: "light" as const,
    codeTheme: "nord",
    notificationsMuted: true,
    sounds: false,
    collapsed: ["a", "b"],
    hidden: ["c"],
    settledSpaces: ["guest", "imbox"],
    collapsedChannelCategories: ["one, two"],
    unmutedChannelsOnly: true,
    channelOrder: [{ name: "one, two", ids: ["ch"] }],
  };
  store.setPreferences(preferences);
  const login = {
    server: "https://chat.test",
    userAgent: "test",
    token: "token",
    session: "session",
    antibot: "cookie",
  };
  await store.setConnection(login);
  expect(await store.settings()).toMatchObject({ ...preferences, ...login });
  await store.setConnection({ ...login, token: "", session: "", antibot: "" });
  expect(await store.settings()).toMatchObject({
    ...preferences,
    token: "",
    session: "",
    antibot: "",
  });
});

it("retains an omitted GitLab token only for the same normalized server", async () => {
  const store = localStore();
  const server = "https://git.test";
  await store.gitlab({ server, token: " token " });
  await store.gitlab({ server: server + "/" });
  expect(await store.gitlabToken(server)).toBe("token");
  const other = "https://other.test";
  expect(await store.gitlabToken(other)).toBe("");
  await store.gitlab({ server: other });
  expect(await store.gitlabToken(server)).toBe("");
  await store.gitlab({ server: other, token: "replacement" });
  await store.gitlab({ server: other, token: " " });
  expect(await store.gitlabToken(other)).toBe("");
});

it("disabling a provider pauses its routing without losing the independent title choice", async () => {
  const db = localStore();
  expect(db.titleModelFor(chat)).toEqual(chat);
  const titleModel = { provider: "claude", model: "sonnet", effort: "low" } as const;
  db.setPreferences({
    aiRouting: true,
    aiProvider: "codex",
    titleModel,
    disabledProviders: ["codex"],
  });
  expect(db.routing().aiRouting).toBe(false);
  expect(db.providerEnabled("claude")).toBe(true);
  expect(db.titleModelFor(chat)).toEqual(titleModel);
  db.setPreferences({ disabledProviders: ["claude"] });
  expect(db.titleModelFor(chat)).toBeUndefined();
  expect((await db.settings()).titleModel).toEqual(titleModel);
  db.setPreferences({ disabledProviders: [], titleModel: "off" });
  expect(db.routing().aiRouting).toBe(true);
  expect(db.titleModelFor(chat)).toBeUndefined();
  expect((await db.settings()).titleModel).toBe("off");
});
