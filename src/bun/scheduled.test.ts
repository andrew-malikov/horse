import { expect, it } from "bun:test";
import { Client4 } from "@mattermost/client";
import { chatZoneSchedules, schedules } from "../mattermost/scheduled";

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

it("allows ChatZone scheduling unless the user's feature flag disables it", async () => {
  let flags = {};
  const scheduler = chatZoneSchedules(async (path) =>
    path === "/api/v5/features/access/me/check"
      ? Response.json({ featureToIsAvailable: flags })
      : new Response(null, { status: 404 }),
  );
  expect(await scheduler.canSchedule()).toBe(true);
  flags = { disable_schedule: true };
  expect(await scheduler.canSchedule()).toBe(false);
});

it("schedules ChatZone replies and channel posts without requiring a Mattermost post id", async () => {
  const bodies: unknown[] = [];
  const scheduler = chatZoneSchedules(async (path, init) => {
    if (path !== "/api/v5/scheduled" || init.method !== "POST")
      return new Response(null, { status: 404 });
    bodies.push(JSON.parse(String(init.body)));
    return Response.json({});
  });
  const post = { channel_id: "channel", root_id: "thread", message: "later", file_ids: ["file"] };
  const at = "2030-01-01T09:00:00.000Z";
  await scheduler.create(post, Date.parse(at), "urgent");
  await scheduler.create({ ...post, root_id: "" }, Date.parse(at));
  expect(bodies[0]).toMatchObject({
    channelId: "channel",
    rootId: "thread",
    message: "later",
    attachedFilesIds: ["file"],
    scheduleTime: { at },
    priority: { kind: "urgent" },
  });
  expect(bodies[1]).not.toHaveProperty("rootId");
});

it("does not report a rejected ChatZone schedule as sent", async () => {
  const scheduler = chatZoneSchedules(async () => new Response(null, { status: 403 }));
  await expect(
    scheduler.create(
      { channel_id: "channel", root_id: "", message: "later", file_ids: [] },
      Date.now() + 60000,
    ),
  ).rejects.toThrow("403");
});
