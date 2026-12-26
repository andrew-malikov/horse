import { routingHistory, type RoutingEvent } from "@domain/routing";
import { it, expect } from "bun:test";
import { connectMattermost } from "../mattermost/connect";
import { openStore } from "./store";
import { destinations, type Classify } from "../mattermost/routing";
import type { Thread } from "@domain/thread";

it("tags a group reply, honors direct mentions and channel rules, and routes only unmatched Guest mentions", async () => {
  const post = { id: "root", channel_id: "ops", message: "Shift", user_id: "other", create_at: 10 };
  const thread = {
    id: "root",
    post,
    reply_count: 2,
    last_viewed_at: 10,
    last_reply_at: 30,
    unread_mentions: 1,
  };
  const settledReplies = { direct: "@me help", group: "@duty help", broadcast: "@channel news" };
  const settledThread = (id: string) => ({
    ...thread,
    id,
    post: { ...post, id },
    unread_mentions: 2,
  });
  const threads = [
    ...Object.keys(settledReplies).map(settledThread),
    thread,
    {
      ...thread,
      id: "ruled",
      post: { ...post, id: "ruled", channel_id: "rule", message: "@me @duty" },
      reply_count: 0,
    },
  ];
  const json = (value: unknown) =>
    Response.json(value, { headers: { "Content-Type": "application/json" } });
  const fixture = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname;
      if (path.endsWith("/users/me")) return json({ id: "me", username: "me" });
      if (path.endsWith("/teams")) return json([{ id: "team" }]);
      if (path.endsWith("/threads")) return json({ threads });
      if (path.endsWith("/groups")) return json([{ name: "duty" }]);
      for (const [id, message] of Object.entries(settledReplies)) {
        if (path.endsWith("/" + id + "/thread"))
          return json({
            posts: {
              old: { ...post, id: "old", message: "@me earlier", create_at: 20 },
              reply: { ...post, id: "reply", message, create_at: 30 },
            },
          });
      }
      if (path.endsWith("/root/thread") && !new URL(request.url).searchParams.has("fromPost"))
        return json({
          has_next: true,
          posts: {
            mine: { ...post, id: "mine", user_id: "me", message: "@me", create_at: 30 },
            deleted: { ...post, id: "deleted", message: "@me", delete_at: 31, create_at: 29 },
            other: { ...post, id: "other", message: "@someone else", create_at: 28 },
          },
        });
      if (path.endsWith("/thread"))
        return json({
          posts: {
            root: post,
            reply: { ...post, id: "reply", message: "@duty @someone help", create_at: 20 },
          },
        });
      if (path.includes("/channels/")) return json({ type: "O", name: "ops" });
      return new Response(null, { status: 404 });
    },
  });
  const database = openStore(":memory:");
  const server = fixture.url.origin;
  const store = database.account(JSON.stringify([server, "me"]));
  for (const id of Object.keys(settledReplies)) {
    store.saveThread({
      id,
      lastAt: 20,
      data: JSON.stringify({ ...thread, id, last_reply_at: 20 }),
    });
    store.place(id, { space: "imbox", settled: true });
  }
  store.spaces({ type: "describe", id: "imbox", description: "On call", aiEnabled: true });
  const [other] = store.spaces({ type: "add", name: "Other" });
  store.spaces({
    type: "describe",
    id: other!.id,
    description: "private description",
    aiEnabled: false,
  });
  store.spaceRules([{ channelIds: ["rule"], spaceId: other!.id }]);
  database.setPreferences({
    autoSettle: false,
    aiRouting: true,
    aiProvider: "codex",
    aiModels: { codex: "mini" },
    aiEfforts: { codex: "low" },
    codexHome: "~/work",
    codexPath: "/opt/bin/codex",
  });
  const calls: Parameters<Classify>[] = [];
  const events: RoutingEvent[] = [];
  const routed = Promise.withResolvers<Thread>();
  const noop = () => {};
  let close: (() => void) | undefined;
  try {
    const connection = await connectMattermost(
      {
        socket: (url) => new WebSocket(url),
        escapeHTML: Bun.escapeHTML,
        classify: async (...args) => {
          calls.push(args);
          return "imbox";
        },
      },
      { server, token: "fixture", antibot: "", userAgent: "", session: "" },
      database,
      (t) => {
        if (t.id === "root" && t.space === "imbox") routed.resolve(t);
      },
      noop,
      noop,
      noop,
      noop,
      noop,
      noop,
      noop,
      noop,
      noop,
      (event) => events.push(event),
    );
    close = connection.close;
    expect((await routed.promise).tags).toEqual(["@duty"]);
    expect(store.thread("direct")?.settled).toBe(false);
    expect(store.thread("group")?.settled).toBe(false);
    expect(store.thread("broadcast")?.settled).toBe(true);
    expect(events.filter((e) => e.threadId === "root").map((e) => e.status)).toEqual([
      "queued",
      "running",
      "moved",
    ]);
    const history = events.reduce<RoutingEvent[]>(routingHistory, []);
    expect(history).toHaveLength(2);
    expect(connection.routingHistory()).toEqual(history);
    expect(history).toContainEqual(
      expect.objectContaining({ threadId: "ruled", status: "rule", space: other!.id }),
    );
    expect(history).toContainEqual(
      expect.objectContaining({ threadId: "root", status: "moved", space: "imbox" }),
    );
    expect(calls).toHaveLength(1);
    expect(calls[0]![0]).toMatchObject({
      aiProvider: "codex",
      aiModel: "mini",
      aiEffort: "low",
      codexHome: "~/work",
      codexPath: "/opt/bin/codex",
    });
    expect(calls[0]![1]).toContain("@duty @someone help");
    expect(calls[0]![1]).not.toContain("private description");
    expect(store.thread("ruled")?.space).toBe(other!.id);
    expect(store.thread("ruled")?.tags ?? []).toEqual([]);
  } finally {
    close?.();
    void fixture.stop(true);
  }
});

it("has no AI destinations without a described, opted-in space outside Guest", () => {
  expect(
    destinations([
      { id: "guest", name: "Guest", description: "Fallback", aiEnabled: true },
      { id: "draft", name: "Draft", description: "  ", aiEnabled: true },
      { id: "private", name: "Private", description: "Personal" },
    ]),
  ).toEqual([]);
});

it("keeps in-flight routing visible while older decisions roll off", () => {
  const job = { threadId: "root", title: "Shift", id: "job", at: 0, status: "running" } as const;
  let history: RoutingEvent[] = [job];
  for (let id = 1; id <= 1010; id++)
    history = routingHistory(history, { ...job, id: String(id), status: "none" });
  expect(history).toHaveLength(1001);
  expect(history[0]).toEqual(job);
  expect(history.at(-1)?.id).toBe("11");
  history = routingHistory(history, { ...job, status: "failed" });
  expect(history).toHaveLength(1000);
  expect(history[0]?.status).toBe("failed");
});
