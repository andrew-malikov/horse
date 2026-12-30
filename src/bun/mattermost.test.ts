import { expect, it } from "bun:test";

import { Client4 } from "@mattermost/client";
import { directory } from "../mattermost/directory";
import type { MessageNotification, Thread, UploadProgress } from "@domain/thread";
import { connections } from "./connection";
import { verifyBrowserLogin } from "../mattermost/session";
import { connectMattermost } from "./mattermost";
import { openStore } from "./store";

it("pages saved posts in server order and resolves links only to joined direct conversations", async () => {
  const user = { id: "me", username: "me" };
  const old = {
    id: "old",
    create_at: 10,
    channel_id: "chat",
    user_id: user.id,
    type: "",
    message: "Old",
  };
  const reply = { ...old, id: "reply", root_id: "root", create_at: 20, message: "Saved reply" };
  let hasFlags = true;
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Content-Type": "application/json" } });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      switch (pathname) {
        case "/api/v4/users/me":
          return json(user);
        case "/api/v4/users/me/teams":
          return json([{ id: "team" }]);
        case "/api/v4/users/me/teams/team/threads":
          return json({ threads: [] });
        case "/api/v4/users/me/teams/team/channels":
          return json([
            { id: "chat", type: "O", name: "chat" },
            { id: "dm", type: "D", name: "me__alice" },
            { id: "group", type: "G", name: "group-name", display_name: "Friends" },
          ]);
        case "/api/v4/users/username/alice":
        case "/api/v4/users/alice":
          return json({ id: "alice", username: "alice" });
        case "/api/v4/channels/chat":
          return json({ id: "chat", name: "chat", display_name: "Team Chat", type: "O" });
        case "/api/v4/users/me/preferences":
          return json(
            hasFlags ? Array.from({ length: 31 }, () => ({ category: "flagged_post" })) : null,
          );
        case "/api/v4/posts/reply":
          return json(reply);
        case "/api/v4/users/me/posts/flagged":
          expect(searchParams.get("per_page")).toBe("30");
          switch (searchParams.get("page")) {
            case "0":
              return json(
                hasFlags
                  ? { order: ["reply", "old"], posts: { old, reply } }
                  : { order: [], posts: {} },
              );
            case "30":
              return json({ order: [], posts: {} });
          }
      }
      return json({ status_code: 404 }, 404);
    },
  });
  const noop = () => {};
  let close: (() => void) | undefined;
  try {
    const client = await connectMattermost(
      {
        server: server.url.origin,
        token: "local-fixture",
        session: "",
        antibot: "",
        userAgent: "",
      },
      openStore(":memory:"),
      noop,
      noop,
      noop,
      noop,
      noop,
      noop,
    );
    close = client.close;
    const page = await client.savedMessages(0);
    expect(page.messages.map(({ id }) => id)).toEqual(["reply", "old"]);
    expect(page.messages[0]).toMatchObject({ channel: "Team Chat", text: "Saved reply" });
    expect(page.nextOffset).toBe(30);
    expect(await client.savedMessages(page.nextOffset!)).toEqual({
      messages: [],
      nextOffset: undefined,
    });
    expect(await client.openSearchResult({ kind: "message", id: "reply" })).toMatchObject({
      kind: "thread",
      id: "root",
      messageId: "reply",
    });
    expect(await client.resolveLink("/team/messages/@alice")).toMatchObject({
      id: "dm",
      name: "@alice",
    });
    expect(await client.resolveLink("/team/messages/group")).toMatchObject({
      id: "group",
      name: "@Friends",
    });
    await expect(client.resolveLink("/team/messages/chat")).rejects.toThrow("unavailable");
    hasFlags = false;
    expect(await client.savedMessages(0)).toEqual({ messages: [], nextOffset: undefined });
  } finally {
    close?.();
    void server.stop(true);
  }
});

it("reports unavailable previews and resolves links on the connected server", async () => {
  const forbidden = "a".repeat(26);
  const missing = "b".repeat(26);
  const longer = "c".repeat(27);
  const requested: string[] = [];
  let scheduled: unknown;
  let available = false;
  let followed = false;
  const socket =
    Promise.withResolvers<(event: string, post?: unknown, data?: Record<string, string>) => void>();
  const typing = Promise.withResolvers<Record<string, string[]>>();
  const notifications: MessageNotification[] = [];
  const notified = Promise.withResolvers<void>();
  const delivered = Promise.withResolvers<import("@domain/thread").Message>();
  let changed = Promise.withResolvers<string[]>();
  const colleague = { id: "someone", username: "someone", first_name: "Sam" };
  const user = { id: "me", username: "me" };
  const meeting = "https://chatzone.o3t.ru/meet/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
  const reply = {
    id: longer,
    root_id: "root",
    channel_id: "chat",
    user_id: user.id,
    type: "",
    message: "Available now",
    create_at: 10,
  };
  const addition = {
    ...reply,
    id: "added",
    type: "system_add_to_channel",
    user_id: "unavailable",
    message: "@me added to the channel by @alex.",
    create_at: 11,
  };
  const departure = {
    ...addition,
    id: "left",
    root_id: "",
    type: "system_leave_channel",
    message: "@alex left the channel.",
  };
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Content-Type": "application/json" } });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request, listener) {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/websocket") && listener.upgrade(request)) return;
      if (url.pathname.startsWith("/api/v4/posts/"))
        requested.push(url.pathname.split("/").at(-1)!);
      switch (url.pathname) {
        case "/api/v4/users/someone":
          return json(colleague);
        case "/api/v4/users/me":
          return json(user);
        case "/api/v4/users/me/teams":
          return json([]);
        case "/api/v4/channels/team/members/me":
        case "/api/v4/channels/direct/members/me":
          return json({ notify_props: { mark_unread: "all" } });
        case "/api/v4/channels/group/members/me":
          return json({ notify_props: { mark_unread: "mention" } });
        case "/api/v4/users/autocomplete": {
          const person = { id: "me", first_name: "Ada", last_name: "Lee" };
          return json({
            users:
              url.searchParams.get("name") === "Ada Lee"
                ? [person]
                : [
                    { ...person, first_name: "Sam" },
                    { ...person, id: "other", first_name: "Sam" },
                  ],
          });
        }
        case "/api/v4/users/me/image":
          return new Response("", { headers: { "Content-Type": "image/png" } });
        case "/api/v4/channels/chat":
        case "/api/v4/teams/name/team/channels/name/chat":
          return json({ id: "chat", name: "chat", type: "O", team_id: "team" });
        case "/api/v4/users/me/teams/team/threads/root/following":
          followed = request.method === "PUT";
          return json({ status: "OK" });
        case "/api/v4/users/me/teams/team/threads/root":
          if (!followed) return json({}, 404);
          return json({
            id: "root",
            reply_count: 8,
            last_reply_at: 11,
            last_viewed_at: 11,
            unread_mentions: 0,
            post: {
              ...reply,
              user_id: colleague.id,
              id: "root",
              root_id: "",
              create_at: 1,
              message: "The original post",
            },
          });
        case "/api/v4/posts/schedule":
          return request.json().then((body) => {
            scheduled = body;
            return json({ ...(body as object), id: "scheduled" });
          });
        case "/api/v4/channels/source/posts":
          return json({
            order: ["left", "quote", "meeting"],
            posts: {
              left: departure,
              quote: {
                id: "quote",
                channel_id: "source",
                user_id: user.id,
                type: "",
                message: `See ${url.origin}/team/pl/${forbidden}, ${url.origin}/team/pl/${missing} or ${url.origin}/team/pl/${longer}`,
              },
              meeting: {
                id: "meeting",
                channel_id: "chat",
                user_id: user.id,
                type: "meeting",
                message: "",
                props: { meeting_url: meeting, meeting_topic: " Release planning " },
              },
            },
          });
        case `/api/v4/posts/${forbidden}`:
          return json({ status_code: 403 }, 403);
        case `/api/v4/posts/${longer}/patch`:
          reply.message = "Edited here";
          return json(reply);
        case `/api/v4/posts/${longer}`:
          return available ? json(reply) : new Response("<h1>Not found</h1>", { status: 404 });
        case "/api/v4/posts/root/thread":
          return json({
            order: ["added", longer, "root"],
            posts: {
              added: addition,
              root: {
                ...reply,
                id: "root",
                root_id: "",
                create_at: 1,
                reply_count: 8,
                user_id: colleague.id,
                message: "The original post",
              },
              [longer]: reply,
            },
            has_next: true,
          });
        default:
          return json({ status_code: 404 }, 404);
      }
    },
    websocket: {
      open(ws) {
        let seq = 0;
        ws.send(JSON.stringify({ event: "hello", seq: seq++, data: { connection_id: "fixture" } }));
        socket.resolve((event, post = reply, data = {}) => {
          ws.send(
            JSON.stringify({ event, seq: seq++, data: { ...data, post: JSON.stringify(post) } }),
          );
        });
      },
      message() {},
    },
  });
  const database = openStore(":memory:");
  const origin = server.url.origin;
  const noop = () => {};
  let close: (() => void) | undefined;
  try {
    const client = await connectMattermost(
      { server: origin, token: "local-fixture", session: "", antibot: "", userAgent: "" },
      database,
      noop,
      (_, message) => delivered.resolve(message),
      (ids) => {
        if (ids) changed.resolve(ids);
      },
      noop,
      noop,
      noop,
      undefined,
      (notice) => {
        notifications.push(notice);
        if (notifications.length === 2) notified.resolve();
      },
      undefined,
      (names) => {
        if (names.root) typing.resolve(names);
      },
    );
    close = client.close;
    const { messages } = await client.posts("source");
    expect(messages.find((m) => m.id === "left")).toMatchObject({
      user: "System",
      text: departure.message,
      systemType: departure.type,
    });
    expect(requested.sort()).toEqual([forbidden, missing, longer]);
    expect(messages.find(({ id }) => id === "meeting")?.meeting).toEqual({
      href: meeting,
      id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      title: "Release planning",
    });
    const root = messages.find(({ id }) => id === "quote");
    expect(root?.channelId).toBe("source");
    expect(root?.quotes).toEqual([
      { id: forbidden, origin, unavailable: "forbidden" },
      { id: missing, origin, unavailable: "not-found" },
      { id: longer, origin, unavailable: "not-found" },
    ]);

    const href = `${origin}/team/pl/${longer}?from=thread#reply`;
    expect(await client.retryQuote(href)).toEqual({ id: longer, origin, unavailable: "not-found" });
    available = true;
    expect(await client.retryQuote(href)).toMatchObject({
      id: longer,
      origin,
      channelId: "chat",
      text: "Available now",
    });
    const { avatar } = await client.meetingAction({ type: "avatar", name: "Ada Lee" });
    expect((await fetch(avatar!)).headers.get("content-type")).toBe("image/png");
    expect(
      (await client.meetingAction({ type: "avatar", name: "Sam Lee" })).avatar,
    ).toBeUndefined();
    const standalone = await client.meetingAction({ type: "quotes", text: href });
    expect(standalone.quotes).toMatchObject([{ text: "Available now", username: "me" }]);
    const chat = await client.meetingAction({ type: "chat", channel: "source" });
    expect(chat.messages?.find((m) => m.id === "quote")).toMatchObject({
      username: "me",
      avatar,
      quotes: expect.arrayContaining([expect.objectContaining({ text: "Available now" })]),
    });
    await expect(
      client.retryQuote(href.replace(origin, "https://other.example.com")),
    ).rejects.toThrow("Expected a link to a message on this server");
    expect(await client.resolveLink(`${origin}/team/channels/chat`)).toEqual({
      kind: "channel",
      id: "chat",
      name: "~chat",
    });
    expect(await client.resolveLink(href)).toEqual({
      kind: "thread",
      id: "root",
      name: "~chat",
      messageId: longer,
    });
    expect(await client.latestReply("root")).toBe(addition.message);
    const page = await client.messages("root");
    expect(page.messages.map(({ id }) => id)).toEqual([longer, "added"]);
    expect(page.messages[1]).toMatchObject({ user: "System", text: addition.message });
    expect(page.thread?.replies).toBe(8);
    expect(page.thread?.rootAuthorId).toBe(colleague.id);
    expect(page.thread?.rootText).toBe("The original post");
    expect(page.thread?.place).toBeUndefined();
    expect(followed).toBe(false);
    const destination = { space: "imbox", settled: false };
    await client.place({ threadId: "root", follow: true, ...destination });
    expect((await client.messages("root")).thread?.place).toMatchObject(destination);
    expect((await client.threads(destination)).threads).toMatchObject([
      { id: "root", rootAuthorId: colleague.id, text: "The original post", replies: 8 },
    ]);
    await expect(
      client.resolveLink(href.replace(origin, "https://other.example.com")),
    ).rejects.toThrow("Expected a link to this Mattermost server");
    const preview = async () =>
      (await client.posts("source")).messages
        .find((m) => m.id === "quote")
        ?.quotes?.find((q) => q.id === longer);
    const notify = await socket.promise;
    expect(await preview()).toMatchObject({ text: "Available now" });
    const scheduledAt = Date.now() + 3600000;
    expect(
      await client.reply({
        threadId: "source",
        text: "Report",
        scheduledAt,
        priority: "important",
      }),
    ).toBeNull();
    expect(scheduled).toMatchObject({
      channel_id: "source",
      root_id: "",
      message: "Report",
      scheduled_at: scheduledAt,
      priority: { priority: "important" },
    });
    await client.postAction({ type: "edit", id: longer, text: "Edited here" });
    expect(await changed.promise).toContain("source");
    expect(await preview()).toMatchObject({ text: "Edited here" });

    changed = Promise.withResolvers();
    notify("reaction_added", reply, { reaction: JSON.stringify({ post_id: longer }) });
    expect(await changed.promise).toContain("root");

    changed = Promise.withResolvers();
    reply.message = "Edited elsewhere";
    notify("post_edited");
    expect(await changed.promise).toContain("quote");
    expect(await preview()).toMatchObject({ text: "Edited elsewhere" });

    changed = Promise.withResolvers();
    available = false;
    notify("post_deleted");
    expect(await changed.promise).toContain("source");
    expect(await preview()).toMatchObject({ unavailable: "not-found" });

    notify("typing", undefined, { parent_id: "root", user_id: "me" });
    notify("typing", undefined, { parent_id: "root", user_id: "someone" });
    expect(await typing.promise).toEqual({ root: ["Sam"] });
    colleague.first_name = "Alex";
    notify("user_updated", undefined, { user: JSON.stringify(colleague) });
    const incoming = { ...reply, user_id: "someone", root_id: "", create_at: 30 };
    notify("posted", { ...incoming, id: "noise", channel_id: "public" });
    notify("posted", { ...incoming, id: "mention", channel_id: "team" }, { mentions: '["me"]' });
    notify("posted", { ...incoming, id: "dm", channel_id: "direct" }, { channel_type: "D" });
    notify("posted", { ...incoming, id: "group", channel_id: "group" }, { channel_type: "G" });
    notify("posted", { ...reply, id: "mine", root_id: "unopened", channel_id: "other" });
    notify("posted", { ...addition, id: "live" }, { mentions: '["me"]' });
    expect(await delivered.promise).toMatchObject({
      id: "live",
      user: "System",
      text: addition.message,
    });
    await notified.promise;
    expect(notifications.sort((a, b) => a.kind.localeCompare(b.kind))).toMatchObject([
      { kind: "direct", conversationId: "direct", sender: "Alex" },
      { kind: "mention", conversationId: "team", sender: "Alex" },
    ]);
    const account = database.account(JSON.stringify([origin, user.id]));
    expect(Object.fromEntries(account.channelInteractions())).toEqual({
      public: 30,
      team: 30,
      direct: 30,
      group: 30,
      other: 10,
    });
  } finally {
    close?.();
    void server.stop(true);
  }
});

it("reconciles cross-client reads after both a fresh socket and a resume without hello", async () => {
  const me = { id: "me", username: "me", first_name: "", last_name: "" };
  const raw = {
    id: "root",
    reply_count: 1,
    last_reply_at: 20,
    last_viewed_at: 10,
    unread_mentions: 1,
    post: { id: "root", channel_id: "chat", message: "first", create_at: 10 },
  };
  let current = raw;
  let connection = 0;
  let drop = () => {};
  let readElsewhere = () => {};
  let channelReads = 0;
  const resumes: string[] = [];
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Content-Type": "application/json" } });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request, listener) {
      const url = new URL(request.url);
      if (url.pathname.endsWith("/websocket")) {
        resumes.push(url.searchParams.get("connection_id") ?? "");
        if (listener.upgrade(request, { data: ++connection })) return;
      }
      if (url.pathname.endsWith("/threads/root/read/30")) {
        current = { ...current, last_viewed_at: 30, unread_mentions: 0 };
        return json(current);
      }
      if (url.pathname.endsWith("/threads")) {
        const unreadOnly = url.searchParams.get("unread") === "true";
        const unread = current.last_viewed_at < current.last_reply_at;
        // Simulate a bulk read that only changes the unread listing.
        return json({ threads: unread || (!unreadOnly && current === raw) ? [current] : [] });
      }
      if (url.pathname.endsWith("/users/me")) return json(me);
      if (url.pathname.endsWith("/teams")) return json([{ id: "team" }]);
      if (url.pathname.endsWith("/channels/chat")) return json({ name: "chat", type: "O" });
      return json({ message: "unused" }, 404);
    },
    websocket: {
      data: 0 as number,
      open(ws) {
        drop = () => ws.close(1012, "test disconnect");
        readElsewhere = () => {
          ws.send(
            JSON.stringify({
              event: "thread_read_changed",
              seq: 1,
              data: { thread_id: raw.id, timestamp: current.last_reply_at, unread_mentions: 0 },
            }),
          );
          ws.send(
            JSON.stringify({ event: "channel_viewed", seq: 2, data: { channel_id: "chat" } }),
          );
        };
        // The second connection lost its replay window. The third resumes without a hello.
        if (ws.data < 3)
          ws.send(
            JSON.stringify({ event: "hello", seq: 0, data: { connection_id: `s${ws.data}` } }),
          );
      },
      message(ws, message) {
        const { action, seq } = JSON.parse(String(message));
        if (action === "ping") ws.send(JSON.stringify({ status: "OK", seq_reply: seq }));
      },
    },
  });

  const database = openStore(":memory:");
  database.setPreferences({ autoSettle: false });
  const serverUrl = server.url.origin;
  const store = database.account(JSON.stringify([serverUrl, me.id]));
  const changes: Thread[] = [];
  let invalidations = 0;
  const connectivity: boolean[] = [];
  const until = async (condition: () => boolean) => {
    const deadline = Date.now() + 6000;
    while (!condition() && Date.now() < deadline) {
      // oxlint-disable-next-line no-await-in-loop -- wait for the async socket and REST round trips
      await Bun.sleep(20);
    }
    expect(condition()).toBe(true);
  };
  let close: (() => void) | undefined;
  try {
    const client = await connectMattermost(
      { server: serverUrl, token: "local-fixture", session: "", antibot: "", userAgent: "" },
      database,
      () => {},
      () => {},
      () => invalidations++,
      ({ threads }) => changes.push(...threads),
      () => channelReads++,
      () => {},
      undefined,
      undefined,
      (online) => connectivity.push(online),
    );
    close = client.close;
    await until(() => invalidations === 1 && changes.length === 1);
    expect(store.threadMentions()).toEqual({ chat: 1 });

    drop();
    current = { ...raw, last_viewed_at: 20, unread_mentions: 0 };
    await until(() => changes.at(-1)?.unread === false);
    expect(invalidations).toBe(2);
    expect(store.counts().guest).toEqual({ open: 1, settled: 0, unread: 0 });
    expect(store.threadMentions()).toEqual({});

    client.spaceRules([{ channelIds: ["chat"], spaceId: "imbox" }]);
    drop();
    current = { ...raw, last_reply_at: 30, reply_count: 2 };
    await until(() => changes.at(-1)?.replies === 2);
    expect(invalidations).toBe(3);
    expect(resumes).toEqual(["", "s1", "s2"]);
    expect(connectivity).toEqual([true, false, true, false, true]);
    expect(client.online()).toBe(true);
    expect(changes.at(-1)?.space).toBe("imbox");
    expect(store.counts().imbox).toEqual({ open: 1, settled: 0, unread: 1, mentions: 1 });
    expect(store.threadMentions()).toEqual({ chat: 1 });

    expect(await client.read(raw.id, 20)).toBeNull();
    expect(store.threadMentions()).toEqual({ chat: 1 });
    expect(await client.read(raw.id, 30)).toMatchObject({ id: raw.id, unread: false });
    expect(store.threadMentions()).toEqual({});
    expect(await client.read(raw.id, 30)).toBeNull();

    // Another device received a reply during sleep, but the socket stayed open.
    current = { ...raw, last_reply_at: 40, reply_count: 3 };
    client.resume();
    await until(() => changes.at(-1)?.replies === 3);
    expect(connection).toBe(3);

    const beforeRead = channelReads;
    readElsewhere();
    await until(() => !store.unreadThread(raw.id) && channelReads > beforeRead);
    expect(store.threadMentions()).toEqual({});
  } finally {
    close?.();
    void server.stop(true);
  }
}, 16_000);

it("routes a private bot menu and its dialog back through the originating DM", async () => {
  const message = Promise.withResolvers<import("@domain/thread").Message>();
  const opened = Promise.withResolvers<import("@domain/bot").BotDialog>();
  const post = {
    id: "private",
    channel_id: "dm",
    user_id: "bot",
    type: "system_ephemeral",
    message: "Choose",
    create_at: 100,
    props: {
      attachments: [
        {
          actions: [
            {
              id: "group",
              type: "select",
              name: "Group",
              cookie: "signed",
              options: [{ text: "Support", value: "g1" }],
            },
          ],
        },
      ],
    },
  };
  let openDialog = () => {};
  let selection: unknown, answer: unknown;
  const json = (data: unknown) =>
    Response.json(data, { headers: { "Content-Type": "application/json" } });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request, listener) {
      const path = new URL(request.url).pathname;
      if (path.endsWith("/websocket") && listener.upgrade(request)) return;
      if (path.endsWith("/users/me")) return json({ id: "me", username: "me" });
      if (path.endsWith("/teams")) return json([{ id: "team" }]);
      if (path.endsWith("/threads")) return json({ threads: [] });
      if (path.endsWith("/users/bot")) return json({ id: "bot", username: "helper" });
      if (path.endsWith("/channels/dm")) return json({ id: "dm", team_id: "", type: "D" });
      if (path.endsWith("/posts/private/actions/group")) {
        selection = await request.json();
        openDialog();
        return json({ trigger_id: "trigger" });
      }
      if (path.endsWith("/actions/dialogs/submit")) {
        answer = await request.json();
        return json({ errors: { name: "Already exists" } });
      }
      return json({});
    },
    websocket: {
      open(ws) {
        ws.send(JSON.stringify({ event: "hello", seq: 0, data: { connection_id: "session" } }));
        ws.send(
          JSON.stringify({
            event: "ephemeral_message",
            seq: 1,
            data: { post: JSON.stringify(post) },
          }),
        );
        openDialog = () =>
          ws.send(
            JSON.stringify({
              event: "open_dialog",
              seq: 2,
              data: {
                post_id: "private",
                dialog: JSON.stringify({
                  trigger_id: "trigger",
                  url: "callback",
                  dialog: { title: "Search", callback_id: "find", state: "state" },
                }),
              },
            }),
          );
      },
      message() {},
    },
  });
  const noop = () => {};
  const client = await connectMattermost(
    { server: server.url.origin, token: "fixture", session: "", antibot: "", userAgent: "" },
    openStore(":memory:"),
    noop,
    (_, m) => message.resolve(m),
    noop,
    noop,
    noop,
    noop,
    opened.resolve,
  );
  try {
    const m = await message.promise;
    expect(m.ephemeral).toBe(true);
    const menu = m.attachments![0]!.actions![0]!;
    await client.postAction({
      type: "button",
      id: m.id,
      actionId: menu.id,
      cookie: menu.cookie,
      selectedOption: menu.options![0]!.value,
    });
    expect(selection).toEqual({ cookie: "signed", selected_option: "g1" });
    const result = await client.submitDialog({
      request: await opened.promise,
      submission: { name: "Support" },
      cancelled: false,
    });
    expect(answer).toMatchObject({
      channel_id: "dm",
      team_id: "team",
      post_id: "private",
      callback_id: "find",
      state: "state",
      url: "callback",
      submission: { name: "Support" },
    });
    expect(result.errors?.name).toBe("Already exists");
  } finally {
    client.close();
    void server.stop(true);
  }
});

it("applies DND with a custom status even when the availability lookup is unavailable", async () => {
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Content-Type": "application/json" } });
  let customStatus: string | undefined;
  let allowDnd = true;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/api/v4/users/me")
        return json({ id: "self", username: "me", props: { customStatus } });
      if (pathname === "/api/v4/users/me/teams") return json([]);
      if (pathname === "/api/v4/users/me/status/custom" && request.method === "PUT") {
        customStatus = await request.text();
        return json({ status: "OK" });
      }
      if (pathname === "/api/v4/users/self/status" && request.method === "PUT") {
        if (!allowDnd) return json({ user_id: "self", status: "away" });
        const { status, dnd_end_time } = await request.json();
        return json({ user_id: "self", status, dnd_end_time: dnd_end_time || 0 });
      }
      return json({ status_code: 503 }, 503);
    },
  });
  const noop = () => {};
  const client = await connectMattermost(
    { server: server.url.origin, token: "fixture", session: "", antibot: "", userAgent: "" },
    openStore(":memory:"),
    noop,
    noop,
    noop,
    noop,
    noop,
    noop,
  );
  try {
    const until = new Date().setHours(48, 17, 0, 0);
    const status = { emoji: "palm_tree", text: "On holiday" };
    const timed = await client.setCustomStatus({
      status: { ...status, until },
      availability: "dnd",
    });
    expect(timed).toMatchObject({
      status: "dnd",
      dndUntil: until,
      customStatus: { ...status, until },
    });
    const indefinite = await client.setCustomStatus({ status, availability: "dnd" });
    expect(indefinite.status).toBe("dnd");
    expect(indefinite.dndUntil).toBeUndefined();
    expect(indefinite.customStatus?.until).toBeUndefined();
    allowDnd = false;
    await expect(client.setCustomStatus({ status, availability: "dnd" })).rejects.toThrow(
      "Do Not Disturb",
    );
  } finally {
    client.close();
    void server.stop(true);
  }
});

it("loads a mentioned user as offline when Mattermost has no status entry", async () => {
  let emptyAvatar = false;
  const json = (data: unknown, init?: ResponseInit) =>
    Response.json(data, { ...init, headers: { "Content-Type": "application/json" } });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname === "/api/v4/users//image") emptyAvatar = true;
      if (pathname === "/api/v4/users/usernames") return json([{ id: "", username: "group" }]);
      if (pathname === "/api/v4/users/me") return json({ id: "me" });
      if (pathname === "/api/v4/users/me/teams") return json([]);
      if (pathname === "/api/v4/users/username/alice") return json({ id: "a", username: "alice" });
      if (pathname === "/api/v4/users/a/status")
        return json(
          {
            id: "app.status.get.missing.app_error",
            message: "No entry for that status exists.",
            status_code: 404,
          },
          { status: 404 },
        );
      return json({ status_code: 404 }, { status: 404 });
    },
  });
  const noop = () => {};
  const client = await connectMattermost(
    { server: server.url.origin, token: "fixture", session: "", antibot: "", userAgent: "" },
    openStore(":memory:"),
    noop,
    noop,
    noop,
    noop,
    noop,
    noop,
  );
  try {
    await client.mentionPeople(["group"]);
    expect(emptyAvatar).toBe(false);
    expect(await client.mention("alice")).toMatchObject({ username: "alice", status: "offline" });
  } finally {
    client.close();
    void server.stop(true);
  }
});

it("resolves a duty group's main team even when nobody is on duty", async () => {
  const json = (data: unknown, init?: ResponseInit) =>
    Response.json(data, { ...init, headers: { "Content-Type": "application/json" } });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname === "/api/v4/users/me") return json({ id: "me" });
      if (pathname === "/api/v4/users/me/teams") return json([]);
      if (pathname === "/api/v4/users/autocomplete") return json({ users: [] });
      if (pathname === "/api/v4/groups" && searchParams.get("q") === "day_duty") {
        return json([
          {
            id: "duty",
            name: "day_duty",
            display_name: "Shipping",
            description: "Weekdays",
            member_count: 0,
            managed_by: "opszone",
            props: { team_group: "shipping", link: "https://ops.example/team" },
          },
        ]);
      }
      if (pathname === "/api/v5/groups/names") {
        const { names } = (await request.json()) as { names: string[] };
        if (names[0] === "shipping")
          return json({ groups: [{ name: "shipping", display_name: "Shipping team" }] });
      }
      if (searchParams.get("in_group") === "duty") return json([]);
      return json({ status_code: 404 }, { status: 404 });
    },
  });
  const noop = () => {};
  const client = await connectMattermost(
    { server: server.url.origin, token: "fixture", session: "", antibot: "", userAgent: "" },
    openStore(":memory:"),
    noop,
    noop,
    noop,
    noop,
    noop,
    noop,
  );
  try {
    expect(await client.users("day_duty", "thread")).toEqual([
      { username: "day_duty", name: "Shipping" },
    ]);
    expect(await client.users("day_duty", "")).toEqual([]);
    expect(await client.mention("day_duty")).toMatchObject({
      description: "Weekdays",
      mainGroup: { handle: "shipping", name: "Shipping team" },
      managedBy: "Opszone",
      managementUrl: "https://ops.example/team",
      members: [],
      memberCount: 0,
    });
  } finally {
    client.close();
    void server.stop(true);
  }
});

it("only accepts a browser login verified by Mattermost and retains the refreshed gateway session", async () => {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (request.headers.get("Authorization") !== "Bearer valid")
        return new Response("<html>Sign in</html>");
      if (request.headers.get("Cookie") === "__Secure-ETC=old")
        return new Response(null, {
          status: 307,
          headers: { "Set-Cookie": "__Secure-ETC=fresh; Secure" },
        });
      return Response.json({ id: "me" });
    },
  });
  const login = {
    server: server.url.origin,
    token: "valid",
    session: "old",
    antibot: "",
    userAgent: "WebKit",
  };
  try {
    expect(await verifyBrowserLogin(login)).toEqual({ ...login, session: "fresh" });
    await expect(verifyBrowserLogin({ ...login, token: "invalid" })).rejects.toThrow(
      "could not verify",
    );
  } finally {
    server.stop(true);
  }
});

it("publishes mentions routed into an already listed space while paging Guest", async () => {
  const row = (id: string, at: number, mentions = 0) => ({
    id,
    last_reply_at: at,
    last_viewed_at: 0,
    unread_mentions: mentions,
    reply_count: 1,
    post: { id, channel_id: id === "0" ? "restricted" : "chat", message: id, create_at: at },
  });
  const json = (data: unknown) =>
    Response.json(data, { headers: { "Content-Type": "application/json" } });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const { pathname, searchParams } = new URL(request.url);
      if (pathname.endsWith("/users/me")) return json({ id: "me", username: "me" });
      if (pathname.endsWith("/teams")) return json([{ id: "team" }]);
      if (pathname.endsWith("/channels/restricted"))
        return Response.json(
          { status_code: 403, id: "api.context.permissions.app_error", message: "Forbidden" },
          { status: 403, headers: { "Content-Type": "application/json" } },
        );
      if (pathname.endsWith("/channels/chat")) return json({ name: "chat", type: "O" });
      if (pathname.endsWith("/threads")) {
        if (searchParams.get("unread") === "true") return json({ threads: [] });
        return json({
          threads: searchParams.get("before")
            ? [row("mention", 2, 1), row("plain", 1)]
            : Array.from({ length: 30 }, (_, i) => row(String(i), 40 - i)),
        });
      }
      return new Response(null, { status: 404 });
    },
  });
  const noop = () => {};
  const listed: Thread[] = [];
  let close: (() => void) | undefined;
  try {
    const client = await connectMattermost(
      {
        server: server.url.origin,
        token: "local-fixture",
        session: "",
        antibot: "",
        userAgent: "",
      },
      openStore(":memory:"),
      noop,
      noop,
      noop,
      ({ threads }) => listed.push(...threads),
      noop,
      noop,
    );
    close = client.close;
    client.spaceRules([{ channelIds: ["chat"], spaceId: "imbox" }]);
    const imbox = await client.threads({ space: "imbox", settled: false });
    expect(imbox.threads).toHaveLength(0);
    const guest = { space: "guest", settled: false };
    const first = await client.threads(guest);
    expect(first.threads).toHaveLength(30);
    expect(first.threads[0]?.channel).toBe("Unavailable channel");
    const next = await client.threads({ ...guest, cursor: first.cursor });
    expect(next.threads.map((t) => t.id)).toEqual(["plain"]);
    expect(client.counts().imbox?.open).toBe(1);
    expect(listed.map((t) => [t.space, t.id])).toEqual([["imbox", "mention"]]);
  } finally {
    close?.();
    void server.stop(true);
  }
});

it("keeps a working login and its gateway after a candidate fails, then switches accounts", async () => {
  const json = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: { "Content-Type": "application/json" } });
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const id = request.headers.get("Authorization")?.slice(7);
      const path = new URL(request.url).pathname;
      if (request.headers.get("Cookie") !== `__Secure-ETC=${id}`)
        return json({ message: "wrong gateway" }, 403);
      if (path.endsWith("/users/me")) return json({ id, username: id });
      if (path.endsWith("/teams"))
        return id === "failed" ? json({ message: "access denied" }, 403) : json([]);
      if (path.endsWith("/preferences")) return json([{ category: "flagged_post", name: id }]);
      return json({}, 404);
    },
  });
  const login = (id: string) => ({
    server: server.url.origin,
    token: id,
    session: id,
    antibot: "",
    userAgent: "",
  });
  const db = openStore(":memory:");
  const noop = () => {};
  const closed: string[] = [];
  let saved = login("a");
  const sessions = connections(
    saved,
    async (next) => {
      if (next.token === "unsaved") throw new Error("keychain unavailable");
      saved = next;
    },
    async (connection, refresh) => {
      const client = await connectMattermost(connection, db, noop, noop, noop, noop, noop, refresh);
      return {
        ...client,
        close: () => {
          closed.push(connection.token);
          client.close();
        },
      };
    },
  );
  try {
    const original = await sessions.current();
    original.spaces({ type: "rename", id: "imbox", name: "Private" });
    await expect(sessions.connect(login("failed"))).rejects.toBeDefined();
    expect(saved).toEqual(login("a"));
    expect(closed).toEqual([]);
    expect(await sessions.current()).toBe(original);
    expect(await original.savedIds()).toEqual(["a"]);
    await expect(sessions.connect(login("unsaved"))).rejects.toThrow("keychain unavailable");
    expect(closed).toEqual(["unsaved"]);
    expect(await sessions.current()).toBe(original);
    await sessions.connect(login("b"));
    expect(closed).toEqual(["unsaved", "a"]);
    expect(saved).toEqual(login("b"));
    const other = await sessions.current();
    expect(await other.savedIds()).toEqual(["b"]);
    expect(other.spaces()[0]?.name).toBe("Imbox");
    await sessions.connect(login("a"));
    expect((await sessions.current()).spaces()[0]?.name).toBe("Private");
  } finally {
    await sessions.logout();
    server.stop(true);
  }
});

it("uses root counts for collapsed channels and falls back to legacy membership totals", async () => {
  const channel = { team_id: "team", type: "O", total_msg_count: 12, last_post_at: 10 };
  const json = (data: unknown) =>
    Response.json(data, { headers: { "Content-Type": "application/json" } });
  using server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const { pathname } = new URL(request.url);
      if (pathname.endsWith("/users/me")) return json({ id: "me", username: "me" });
      if (pathname.endsWith("/teams")) return json([{ id: "team", name: "dev" }]);
      if (pathname.endsWith("/threads")) return json({ threads: [] });
      if (pathname.endsWith("/channels/categories")) return json({ categories: [], order: [] });
      if (pathname.endsWith("/channels/members"))
        return json([
          {
            channel_id: "fresh",
            msg_count: 9,
            msg_count_root: 2,
            mention_count: 3,
            mention_count_root: 0,
            notify_props: { mark_unread: "mention" },
          },
          { channel_id: "legacy", msg_count: 9, mention_count: 2 },
        ]);
      if (pathname.endsWith("/channels"))
        return json([
          { ...channel, id: "fresh", name: "fresh", total_msg_count_root: 2 },
          { ...channel, id: "legacy", name: "legacy" },
          { ...channel, id: "missing", name: "missing" },
        ]);
      return new Response(null, { status: 404 });
    },
  });
  const noop = () => {};
  const client = await connectMattermost(
    { server: server.url.origin, token: "fixture", session: "", antibot: "", userAgent: "" },
    openStore(":memory:"),
    noop,
    noop,
    noop,
    noop,
    noop,
    noop,
  );
  try {
    const channels = (await client.channels()).flatMap((category) => category.channels);
    expect(channels.find((c) => c.id === "fresh")).toMatchObject({
      unread: false,
      mentions: 0,
      muted: true,
      teamSlug: "dev",
    });
    expect(channels.find((c) => c.id === "legacy")).toMatchObject({
      unread: true,
      mentions: 2,
      muted: false,
    });
    expect(channels.find((c) => c.id === "missing")).toMatchObject({ unread: false, mentions: 0 });
  } finally {
    client.close();
  }
});

const fixtureJson = (value: unknown, init?: ResponseInit) =>
  Response.json(value, { ...init, headers: { "Content-Type": "application/json" } });

it("keeps cancelled uploads out of the channel and replays the multipart body on session renewal", async () => {
  const controller = new AbortController();
  const progress: UploadProgress[] = [];
  const posts: unknown[] = [];
  const received: string[][] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/api/v4/users/me":
          return fixtureJson({ id: "me", username: "me" });
        case "/api/v4/users/me/teams":
          return fixtureJson([]);
        case "/api/v4/channels/chat/posts":
          return fixtureJson({ posts: {}, order: [] });
        case "/api/v4/files": {
          const data = await request.formData();
          const files = data.getAll("files") as File[];
          received.push([
            String(data.get("channel_id")),
            ...(await Promise.all(files.map((f) => f.text()))),
          ]);
          if (received.length === 1) controller.abort();
          else if (!request.headers.get("Cookie")?.includes("__Secure-ETC=fresh"))
            return new Response(null, {
              status: 307,
              headers: { "Set-Cookie": "__Secure-ETC=fresh; Path=/" },
            });
          return fixtureJson({ file_infos: files.map((f) => ({ id: f.name, name: f.name })) });
        }
        case "/api/v4/posts": {
          const post = (await request.json()) as object;
          posts.push(post);
          return fixtureJson({ ...post, id: "sent", user_id: "me", type: "", create_at: 10 });
        }
        default:
          return fixtureJson({ status_code: 404 }, { status: 404 });
      }
    },
  });
  const noop = () => {};
  const client = await connectMattermost(
    { server: server.url.origin, token: "fixture", session: "", antibot: "", userAgent: "" },
    openStore(":memory:"),
    noop,
    noop,
    noop,
    noop,
    noop,
    noop,
  );
  try {
    await client.posts("chat");
    const send = (signal: AbortSignal) =>
      client.reply(
        {
          threadId: "chat",
          text: "Two files",
          files: [
            { name: "one.txt", data: "data:text/plain,one" },
            { name: "two.txt", data: "data:text/plain,two" },
          ],
        },
        { signal, progress: (value) => progress.push(value) },
      );
    await expect(send(controller.signal)).rejects.toThrow();
    expect(posts).toHaveLength(0);
    expect(progress).not.toContain("posting");
    progress.length = 0;
    await send(new AbortController().signal);
    expect(received).toHaveLength(3);
    for (const body of received) expect(body).toEqual(["chat", "one", "two"]);
    expect(progress).toContainEqual({ sent: 6, total: 6, secondsLeft: undefined });
    expect(progress.at(-1)).toBe("posting");
    expect(posts).toMatchObject([{ channel_id: "chat", file_ids: ["one.txt", "two.txt"] }]);
  } finally {
    client.close();
    server.stop(true);
  }
});

it("shows uploaded files even when the posted message omits file metadata", async () => {
  let previews = 0;
  const files = [
    { id: "doc", name: "notes.pdf" },
    {
      id: "pic",
      name: "map.png",
      has_preview_image: true,
      width: 40,
      height: 20,
      mime_type: "image/png",
    },
    { id: "broken", name: "missing.png", has_preview_image: true },
  ];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(request) {
      switch (new URL(request.url).pathname) {
        case "/api/v4/users/me":
          return fixtureJson({ id: "me", username: "me" });
        case "/api/v4/users/me/teams":
          return fixtureJson([]);
        case "/api/v4/files":
          return fixtureJson({ file_infos: files });
        case "/api/v4/files/pic/preview":
          previews++;
          return new Response("preview", { headers: { "Content-Type": "image/png" } });
        case "/api/v4/posts": {
          const post = (await request.json()) as { message: string };
          return fixtureJson({
            ...post,
            id: "sent",
            user_id: post.message ? "missing" : "me",
            type: "",
            create_at: 10,
          });
        }
        default:
          return fixtureJson({ status_code: 404 }, { status: 404 });
      }
    },
  });
  const noop = () => {};
  const client = await connectMattermost(
    { server: server.url.origin, token: "fixture", session: "", antibot: "", userAgent: "" },
    openStore(":memory:"),
    noop,
    noop,
    noop,
    noop,
    noop,
    noop,
  );
  try {
    const action = {
      type: "chat" as const,
      channel: "chat",
      files: files.map(({ name }) => ({ name, data: "data:text/plain,contents" })),
    };
    const result = await client.meetingAction(action);
    expect(previews).toBe(0);
    const preview = result.messages?.[0]?.files?.[1]?.src;
    expect(await (await fetch(preview!)).text()).toBe("preview");
    expect(previews).toBe(1);
    expect(result.messages?.[0]?.files).toMatchObject([
      { id: "doc", name: "notes.pdf" },
      {
        id: "pic",
        dimensions: { width: 40, height: 20 },

        originalSrc: expect.any(String),
      },
      { id: "broken", name: "missing.png" },
    ]);
    const fallback = await client.meetingAction({
      ...action,
      text: "Sent despite missing profile",
    });
    expect(fallback.messages).toMatchObject([
      { id: "sent", username: "me", files: files.map(({ id, name }) => ({ id, name })) },
    ]);
  } finally {
    client.close();
    void server.stop(true);
  }
});

it("matches vacation tags to the requested profile and tolerates unavailable directory data", async () => {
  const client = new Client4();
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      return fixtureJson(
        request.url.endsWith("/status") ? { status: "online" } : { id: "alice", username: "alice" },
      );
    },
  });
  client.setUrl(server.url.origin);
  const vacation = { statusTags: ["VACATION_TAG"] };
  let details = fixtureJson({
    users: [
      { id: "bob", extendedInformation: vacation },
      { id: "alice", extendedInformation: { statusTags: [] } },
    ],
  });
  const lookup = directory(
    client,
    "https://chatzone.o3t.ru",
    async () => details,
    async ({ username }) => ({ username, name: username, status: "online" }),
    async ({ username, id }) => ({ username, name: username, id }),
  );
  try {
    expect(await lookup("alice")).toMatchObject({ onVacation: false });
    details = fixtureJson({ users: [{ id: "alice", extendedInformation: vacation }] });
    expect(await lookup("alice")).toMatchObject({ onVacation: true });
    details = new Response(null, { status: 503 });
    expect(await lookup("alice")).toMatchObject({ username: "alice", onVacation: undefined });
  } finally {
    void server.stop(true);
  }
});

it("only joins on explicit selection and refreshes cached membership and sidebar", async () => {
  const channel = { id: "open", type: "O", team_id: "team", display_name: "Open", name: "open" };
  let joined = false;
  const refreshed = Promise.withResolvers<void>();
  const json = (body: unknown, { status = 200 } = {}) =>
    Response.json(body, { status, headers: { "Content-Type": "application/json" } });
  using server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    async fetch(req) {
      switch (new URL(req.url).pathname) {
        case "/api/v4/users/me":
          return json({ id: "me", username: "me" });
        case "/api/v4/users/me/teams":
          return json([{ id: "team", name: "team" }]);
        case "/api/v4/users/me/teams/team/threads":
          return json({ threads: [] });
        case "/api/v4/users/me/channels":
          return json(joined ? [channel] : []);
        case "/api/v4/teams/team/channels/search":
          return json([channel]);
        case "/api/v4/channels/open":
          return json(channel);
        case "/api/v4/channels/private":
          return json({ ...channel, type: "P", id: "private" });
        case "/api/v4/channels/open/members":
          joined =
            req.method === "POST" && ((await req.json()) as { user_id: string }).user_id === "me";
          return json({ channel_id: "open", user_id: "me" });
        default:
          return json({ message: "unavailable" }, { status: 404 });
      }
    },
  });
  const noop = () => {};
  const client = await connectMattermost(
    { server: server.url.origin, token: "local-fixture", session: "", antibot: "", userAgent: "" },
    openStore(":memory:"),
    noop,
    noop,
    noop,
    noop,
    () => refreshed.resolve(),
    noop,
  );
  try {
    const search = async () => (await client.search(":channel open")).results;
    expect(await search()).toMatchObject([{ id: "open", join: true }]);
    await expect(
      client.openSearchResult({ kind: "channel", id: "private", join: true }),
    ).rejects.toThrow("unavailable");
    expect(joined).toBe(false);
    expect(
      await client.openSearchResult({ kind: "channel", id: "open", join: true }),
    ).toMatchObject({ kind: "channel", id: "open", name: "~Open" });
    expect(joined).toBe(true);
    expect(await search()).toMatchObject([{ id: "open", join: false }]);
    await refreshed.promise;
  } finally {
    client.close();
  }
});
