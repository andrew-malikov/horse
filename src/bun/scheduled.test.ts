import { expect, it } from "bun:test";
import { Client4 } from "@mattermost/client";
import { schedules } from "../mattermost/scheduled";

it("edits a pending thread reply without losing files, rejects stale edits and cancels once", async () => {
  const at = Date.now() + 3600000;
  const initial = {
    id: "one",
    user_id: "me",
    channel_id: "chat",
    root_id: "root",
    processed_at: 0,
    update_at: 10,
    scheduled_at: at,
    message: "report",
    file_ids: ["file"],
    props: { custom: "keep" },
    priority: { priority: "important" },
  };
  let pending: typeof initial | undefined = initial;
  let writes = 0;
  const json = (body: unknown, { status = 200 } = {}) =>
    Response.json(body, { status, headers: { "Content-Type": "application/json" } });
  using server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/api/v4/posts/scheduled/team/dev")
        return json({
          dev: [
            ...(pending ? [pending] : []),
            { ...initial, id: "processed", processed_at: 10 },
            { ...initial, id: "other", user_id: "another" },
          ],
        });
      if (
        url.pathname === "/api/v4/posts/schedule/one" &&
        req.headers.get("Connection-Id") === "socket"
      ) {
        writes++;
        if (req.method === "PUT") {
          pending = { ...((await req.json()) as typeof initial), update_at: 11 };
          return json(pending);
        }
        if (req.method === "DELETE") {
          pending = undefined;
          return json(initial);
        }
      }
      return json({ message: "disabled" }, { status: 403 });
    },
  });
  const client = new Client4();
  client.setUrl(server.url.origin);
  const service = schedules(
    client,
    new Map([
      ["dev", "Development"],
      ["disabled", "Disabled"],
    ]),
    "me",
    () => "socket",
    async () => ({ channel: "Chat", teamId: "dev" }),
  );
  const list = await service.scheduled();
  expect(list.incomplete).toBe(true);
  expect(list.items).toMatchObject([
    { id: "one", channel: "Chat · Development", rootId: "root", files: 1 },
  ]);
  const change = {
    id: "one",
    teamId: "dev",
    version: 10,
    action: "update" as const,
    text: "",
    at: at + 60000,
  };
  await service.changeSchedule(change);
  expect(pending).toEqual({
    ...initial,
    processed_at: 0,
    message: "",
    scheduled_at: change.at,
    update_at: 11,
  });
  await expect(service.changeSchedule(change)).rejects.toThrow("changed");
  const cancel = { ...change, action: "cancel" as const, version: 11 };
  await service.changeSchedule(cancel);
  expect((await service.scheduled()).items).toEqual([]);
  await expect(service.changeSchedule(cancel)).rejects.toThrow("already sent or removed");
  expect(writes).toBe(2);
});

it("checks scheduling with a read-only team request when configuration is inconclusive", async () => {
  let config: unknown = {};
  let posts: unknown = {};
  const requests: string[] = [];
  using server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(req) {
      const path = new URL(req.url).pathname;
      if (path === "/api/v4/config/client" && req.method === "GET" && config)
        return Response.json(config, { headers: { "Content-Type": "application/json" } });
      requests.push(req.method + " " + path);
      if (path === "/api/v4/posts/scheduled/team/dev" && posts) return Response.json(posts);
      return Response.json({ message: "disabled" }, { status: 403 });
    },
  });
  const client = new Client4();
  client.setUrl(server.url.origin);
  const service = schedules(
    client,
    new Map([["dev", "Development"]]),
    "me",
    () => "socket",
    async () => ({ channel: "Chat", teamId: "dev" }),
  );
  expect(await service.canSchedule()).toBe(true);
  expect(requests).toEqual(["GET /api/v4/posts/scheduled/team/dev"]);
  config = undefined;
  expect(await service.canSchedule()).toBe(true);
  posts = { message: "unavailable" };
  expect(await service.canSchedule()).toBe(false);
  posts = undefined;
  expect(await service.canSchedule()).toBe(false);

  requests.length = 0;
  config = { ScheduledPosts: "true" };
  expect(await service.canSchedule()).toBe(true);
  config = { ScheduledPosts: "false" };
  expect(await service.canSchedule()).toBe(false);
  expect(requests).toEqual([]);
});
