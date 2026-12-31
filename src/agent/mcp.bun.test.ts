import { expect, it } from "bun:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client4 } from "@mattermost/client";
import { organizer } from "../mattermost/organize";
import type { ReviewRequest } from "@domain/reviews";
import { channelServer, reviewTools, serveChannels, spaceTools, statusTools } from "./mcp";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { mkdtempSync, rmSync } from "node:fs";
import { connectMattermost } from "../mattermost/connect";
import { openStore } from "../storage/store";

it("organizes the signed-in sidebar through MCP without changing unrelated channels", async () => {
  let categories = [{ id: "old", display_name: "Old", type: "custom", channel_ids: ["a", "b"] }];
  const json = (data: unknown) =>
    Response.json(data, { headers: { "Content-Type": "application/json" } });
  const fixture = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      if (new URL(request.url).pathname.endsWith("/channels"))
        return json([{ id: "a" }, { id: "b" }]);
      if (request.method === "POST") {
        const created = { ...(await request.json()), id: "new" };
        categories.push(created);
        return json(created);
      }
      if (request.method === "PUT") {
        categories = await request.json();
        return json(categories);
      }
      return json({ categories, order: categories.map((c) => c.id) });
    },
  });
  const api = new Client4();
  api.setUrl(fixture.url.origin);
  const account = organizer(api, "me", [{ id: "team", display_name: "Team" }], () => {});
  const server = channelServer(async () => ({ organizer: account }));
  const [agent, horse] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "fixture", version: "1" });
  try {
    await server.connect(horse);
    await client.connect(agent);
    const create = await client.callTool({
      name: "create_category",
      arguments: { teamId: "team", name: "Ops" },
    });
    expect(create.isError).toBeFalsy();
    const assign = (channelIds: string[]) =>
      client.callTool({
        name: "assign_channels",
        arguments: { teamId: "team", categoryId: "new", channelIds },
      });
    expect((await assign(["a", "outside"])).isError).toBe(true);
    expect((await assign(["a", "a"])).isError).toBeFalsy();
    const list = await client.callTool({ name: "list_channels_and_categories" });
    const [item] = list.content as { text: string }[];
    expect(JSON.parse(item!.text)).toMatchObject([
      {
        teamId: "team",
        categories: [
          { id: "old", channelIds: ["b"] },
          { id: "new", name: "Ops", channelIds: ["a"] },
        ],
      },
    ]);
  } finally {
    await client.close();
    await server.close();
    void fixture.stop(true);
  }
});

it("routes 100 recent Guest threads over the local socket and rejects stale batches", async () => {
  const threads = Array.from({ length: 105 }, (_, index) => {
    const id = String(105 - index);
    return {
      id,
      post: { id, channel_id: "ops", message: "Handoff " + id, create_at: Number(id) },
      last_reply_at: Number(id),
      reply_count: 0,
      last_viewed_at: 0,
    };
  });
  const json = (data: unknown) =>
    Response.json(data, { headers: { "Content-Type": "application/json" } });
  const fixture = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      const { pathname, searchParams } = new URL(req.url);
      if (pathname.endsWith("/users/me")) return json({ id: "me", username: "me" });
      if (pathname.endsWith("/teams")) return json([{ id: "team" }]);
      if (pathname.endsWith("/threads")) {
        const start = threads.findIndex((t) => t.id === searchParams.get("before")) + 1;
        return json({
          threads: searchParams.get("unread") === "true" ? [] : threads.slice(start, start + 30),
        });
      }
      if (pathname.endsWith("/channels"))
        return json([{ id: "ops", name: "ops", display_name: "Ops" }]);
      if (pathname.endsWith("/channels/ops")) return json({ type: "O", name: "ops" });
      return new Response(null, { status: 404 });
    },
  });
  const directory = mkdtempSync("/tmp/horse-mcp-");
  const database = openStore(":memory:");
  const server = fixture.url.origin;
  const store = database.account(JSON.stringify([server, "me"]));
  const noop = () => {};
  let updates = 0;
  const account = await connectMattermost(
    { socket: (url) => new WebSocket(url), escapeHTML: Bun.escapeHTML, classify: async () => "" },
    { server, token: "fixture", antibot: "", userAgent: "", session: "" },
    database,
    noop,
    noop,
    noop,
    (update) => {
      updates += update.threads.length;
    },
    noop,
    noop,
  );
  const stop = serveChannels(directory, () => {
    const mcp = channelServer();
    spaceTools(mcp, async () => account, noop);
    return mcp;
  });
  const client = new Client({ name: "test", version: "1" });
  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const response = await client.callTool({ name, arguments: args });
    const [item] = response.content as { text: string }[];
    if (response.isError) throw new Error(item!.text);
    return JSON.parse(item!.text);
  };
  try {
    await client.connect(
      new StdioClientTransport({ command: "/usr/bin/nc", args: ["-U", directory + "/mcp.sock"] }),
    );
    const { tools } = await client.listTools();
    expect(tools.some((tool) => tool.name === "assign_channels")).toBe(false);
    const page = await call("list_threads", { limit: 100 });
    expect(page.threads).toHaveLength(100);
    expect(page.threads[0]).toMatchObject({ id: "105", channel: "ops", text: "Handoff 105" });
    expect((await call("list_threads", { cursor: page.cursor })).threads).toHaveLength(5);
    const space = await call("create_space", { name: "Operations" });
    expect(space.name).toBe("Operations");
    await call("edit_space", { spaceId: space.id, tags: ["ops"], description: "Handoffs" });
    expect((await call("list_spaces"))[0]).toMatchObject({
      id: space.id,
      description: "Handoffs",
      tags: ["ops"],
    });
    const rule = { channelIds: ["ops"], spaceId: space.id };
    await call("create_space_rule", rule);
    const other = await call("create_space", { name: "Other" });
    await call("create_space_rule", { ...rule, spaceId: other.id });
    const [, second] = await call("list_space_rules");
    const reordered = await call("edit_space_rule", { ruleId: second.ruleId, position: 1 });
    expect(reordered).toMatchObject([{ ...rule, spaceId: other.id }, rule]);
    await expect(
      call("edit_space_rule", { ruleId: second.ruleId, spaceId: space.id }),
    ).rejects.toThrow("changed rule");
    await expect(
      call("edit_space_rule", { ruleId: reordered[0].ruleId, channelIds: ["outside"] }),
    ).rejects.toThrow("joined channels");
    await expect(call("create_space_rule", { ...rule, spaceId: "guest" })).rejects.toThrow("Guest");
    expect(await call("list_space_rules")).toEqual(reordered);
    await call("delete_space", { spaceId: other.id });
    expect(await call("list_space_rules")).toMatchObject([rule]);
    store.tag("105", ["@oncall"]);
    const edits = page.threads.map(({ id }: { id: string }) => ({
      threadId: id,
      fromSpaceId: "guest",
      spaceId: space.id,
      tags: ["review"],
    }));
    await expect(
      call("edit_threads", { edits: [edits[0], { threadId: "104", spaceId: "missing" }] }),
    ).rejects.toThrow("destination");
    expect(store.thread("105")?.space).toBe("guest");
    expect((await call("edit_threads", { edits })).updated).toHaveLength(100);
    expect(updates).toBe(100);
    await call("edit_threads", { edits: [{ threadId: "105", settled: true }] });
    expect(
      (await call("list_threads", { spaceId: space.id, settled: true })).threads,
    ).toMatchObject([{ id: "105", settled: true }]);
    await call("edit_threads", { edits: [{ threadId: "105", settled: false }] });
    expect(store.thread("105")?.settled).toBe(false);
    expect(store.thread("105")).toMatchObject({
      space: space.id,
      customTags: ["review"],
      tags: ["@oncall"],
    });
    await expect(call("edit_threads", { edits })).rejects.toThrow("changed source");
    expect((await call("list_threads")).threads).toHaveLength(5);
    await expect(call("delete_space", { spaceId: "guest" })).rejects.toThrow("Guest");
    await call("delete_space", { spaceId: space.id });
    expect(await call("list_spaces")).not.toContainEqual(expect.objectContaining({ id: space.id }));
    expect(store.thread("105")).toMatchObject({ space: "guest", customTags: ["review"] });
    await expect(call("delete_space", { spaceId: space.id })).rejects.toThrow("existing space");
  } finally {
    await client.close();
    stop();
    account.close();
    void fixture.stop(true);
    rmSync(directory, { recursive: true, force: true });
  }
});

it("manages review presets and returns only the unsent draft for a preview", async () => {
  const server = channelServer();
  const fields = {
    name: "Ops",
    channelId: "ops",
    mentions: ["sam"],
    template: "{{title}} {{url}}",
  };
  const preset = { ...fields, id: "p1" };
  const url = "https://gitlab.example.com/team/repo/-/merge_requests/1";
  const draft = { channelId: "ops", text: "@sam Fix " + url };
  const requests: ReviewRequest[] = [];
  reviewTools(server, async (request) => {
    requests.push(request);
    return { presets: [preset], draft: request.action === "prepare" ? draft : undefined };
  });
  const [agent, horse] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "fixture", version: "1" });
  const call = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args });
  try {
    await server.connect(horse);
    await client.connect(agent);
    expect((await call("edit_review_preset", fields)).isError).toBe(true);
    expect((await call("create_review_preset", fields)).isError).toBeFalsy();
    expect((await call("list_review_presets")).content).toEqual([
      { type: "text", text: JSON.stringify([preset]) },
    ]);
    const edited = { ...preset, name: "Team" };
    expect((await call("edit_review_preset", edited)).isError).toBeFalsy();
    const preview = await call("prepare_review", { id: preset.id, url });
    expect(preview.content).toEqual([{ type: "text", text: JSON.stringify(draft) }]);
    expect((await call("delete_review_preset", { id: preset.id })).isError).toBeFalsy();
    expect(requests).toEqual([
      { action: "save", preset: fields },
      { action: "list" },
      { action: "save", preset: edited },
      { action: "prepare", id: preset.id, url },
      { action: "delete", id: preset.id },
    ]);
  } finally {
    await client.close();
    await server.close();
  }
});

it("sets and clears custom status independently of availability over MCP", async () => {
  const server = channelServer();
  const me = { name: "Me", username: "me", status: "online" as const };
  const writes: unknown[] = [];
  let updates = 0;
  statusTools(
    server,
    async () => ({
      setStatus: async (input) => {
        writes.push(input);
        return { ...me, ...input };
      },
      setCustomStatus: async ({ status }) => {
        writes.push(status);
        return { ...me, customStatus: status };
      },
    }),
    () => {
      updates++;
    },
  );
  const [agent, horse] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "fixture", version: "1" });
  try {
    await server.connect(horse);
    await client.connect(agent);
    const custom = (args: Record<string, unknown>) =>
      client.callTool({ name: "set_custom_status", arguments: args });
    expect((await custom({})).isError).toBe(true);
    expect((await custom({ clear: true, text: "Lunch" })).isError).toBe(true);
    const start = Date.now();
    await custom({ text: "Lunch", emoji: "ramen", minutes: 30 });
    await client.callTool({ name: "set_status", arguments: { status: "away" } });
    await custom({ clear: true });
    expect(writes).toEqual([
      { text: "Lunch", emoji: "ramen", until: expect.any(Number) },
      { status: "away", dndUntil: undefined },
      undefined,
    ]);
    const { until } = writes[0] as { until: number };
    expect(until).toBeGreaterThanOrEqual(start + 1800000);
    expect(until).toBeLessThanOrEqual(Date.now() + 1800000);
    expect(updates).toBe(3);
  } finally {
    await client.close();
    await server.close();
  }
});
