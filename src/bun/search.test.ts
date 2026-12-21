import { mockBackend } from "./mock";
import { expect, it } from "bun:test";
import { Client4 } from "@mattermost/client";
import { searchQuery } from "@domain/search";
import { searchMattermost, suggestSearchValues } from "../mattermost/search";

it("searches across teams and keeps post results when another search endpoint fails", async () => {
  const requested: Record<string, unknown> = {};
  const root = {
    id: "root",
    type: "",
    root_id: "",
    reply_count: 1,
    message: "release plan",
    user_id: "alice",
    channel_id: "channel",
  };
  const reply = { id: "reply", type: "", root_id: root.id, message: "release approved" };
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Content-Type": "application/json" } });
  using server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { pathname, search } = new URL(request.url);
      const path = pathname + search;
      requested[path] = request.method === "GET" ? true : await request.json();
      if (pathname === "/api/v4/users/me/channels") {
        return json([
          { id: "channel", name: "releases", display_name: "Releases", team_id: "dev", type: "P" },
          { id: "archived", name: "old-releases", display_name: "Old Releases", delete_at: 100 },
        ]);
      }
      if (path === "/api/v4/users/ids") {
        return json([{ id: "alice", username: "alice" }]);
      }
      if (path === "/api/v4/posts/search") {
        return json({ order: [reply.id, root.id], posts: { root, reply } });
      }
      if (
        path === "/api/v4/users/search" &&
        (requested[path] as { term: string }).term === "alice"
      ) {
        return json([{ id: "alice", username: "alice" }]);
      }
      return json({ message: "Search disabled", status_code: 403 }, 403);
    },
  });
  const client = new Client4();
  client.setUrl(server.url.origin);

  const sources = {
    joinedChannels: () => client.getAllTeamsChannels(),
    person: async ({ username }: { username: string }) => ({
      name: username,
      username,
      avatar: "avatar",
    }),
    teamNames: new Map([["dev", "Dev"]]),
  };

  expect(await searchMattermost(client, "  release  ", sources)).toMatchObject({
    incomplete: true,
    results: [
      { kind: "message", id: "reply", label: "release approved" },
      {
        kind: "message",
        id: "root",
        label: "release plan",
        author: "alice",
        avatar: "avatar",
        channel: "Releases",
      },
      { kind: "channel", id: "channel", label: "Releases", detail: "Dev" },
    ],
  });
  expect(requested).toMatchObject({
    "/api/v4/users/me/channels": true,
    "/api/v4/users/ids": ["alice"],
    "/api/v4/users/search": { term: "release" },
    "/api/v4/posts/search": { terms: "release" },
  });

  delete requested["/api/v4/users/search"];
  const scoped = await searchMattermost(client, 'release in:"Releases"', sources);
  expect(scoped.results.map(({ kind }) => kind)).toEqual(["message", "message"]);
  expect(scoped.incomplete).toBe(false);
  expect(requested["/api/v4/users/search"]).toBeUndefined();
  expect(requested["/api/v4/posts/search"]).toMatchObject({ terms: "release in:channel" });

  expect(await suggestSearchValues(client, { kind: "channel", term: "release" }, sources)).toEqual([
    { value: "releases", label: "Releases", detail: "Dev" },
  ]);

  const botChannels = await suggestSearchValues(
    client,
    { kind: "channel", term: "release", byId: true },
    sources,
  );
  expect(botChannels[0]?.value).toBe("channel");
  delete requested["/api/v4/posts/search"];
  delete requested["/api/v4/users/me/channels"];
  const users = await searchMattermost(client, ":user alice", sources);
  expect(users.results).toMatchObject([{ kind: "person", id: "alice", avatar: "avatar" }]);
  expect(requested["/api/v4/posts/search"]).toBeUndefined();
  expect(requested["/api/v4/users/me/channels"]).toBeUndefined();

  delete requested["/api/v4/users/search"];
  const channels = await searchMattermost(client, "release :channel", sources);
  expect(channels.results).toMatchObject([{ kind: "channel", id: "channel" }]);
  expect(requested["/api/v4/posts/search"]).toBeUndefined();
  expect(requested["/api/v4/users/search"]).toBeUndefined();
});

it("ignores filters inside literal phrases and preserves text terms for snippets", () => {
  expect(searchQuery('"created in:general"')).toMatchObject({
    terms: ["created in:general"],
    messagesOnly: false,
  });
  expect(searchQuery('"someone typed :user"')).toMatchObject({
    terms: ["someone typed :user"],
    scope: undefined,
  });
  expect(searchQuery('release -IN: "Dev Chat" after: 2025-12-01')).toMatchObject({
    terms: ["release"],
    messagesOnly: true,
  });
});

it("finds mock messages across body and attachment text within the selected channel", async () => {
  const backend = mockBackend();
  const { results } = await backend.search("nightly design in:town-square");
  expect(results).toMatchObject([{ kind: "message", id: "t1", author: "Alice Liddell" }]);
  expect((await backend.search("nightly in:design")).results).toEqual([]);
});

it("limits scoped mock searches to people or channels even with a message filter", async () => {
  const backend = mockBackend();
  expect((await backend.search(":user @Alice in:design")).results).toMatchObject([
    { kind: "person", id: "alice" },
  ]);
  expect((await backend.search(":channel ~design")).results).toEqual([
    { kind: "channel", id: "design", label: "design" },
  ]);
  expect((await backend.search(":user")).results).toEqual([]);
});
