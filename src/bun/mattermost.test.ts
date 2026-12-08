import { expect, it } from "bun:test";

import type { Thread } from "@domain/thread";
import { connectMattermost } from "./mattermost";
import { openStore } from "./store";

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

  const store = openStore(":memory:");
  const serverUrl = server.url.origin;
  const changes: Thread[] = [];
  let invalidations = 0;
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
    ({ close } = await connectMattermost(
      { server: serverUrl, token: "local-fixture", session: "", antibot: "", userAgent: "" },
      store,
      () => {},
      () => {},
      () => invalidations++,
      ({ threads }) => changes.push(...threads),
      () => channelReads++,
      () => {},
    ));
    await until(() => invalidations === 1 && changes.length === 1);
    expect(store.threadMentions(serverUrl)).toEqual({ chat: 1 });

    drop();
    current = { ...raw, last_viewed_at: 20, unread_mentions: 0 };
    await until(() => changes.at(-1)?.unread === false);
    expect(invalidations).toBe(2);
    expect(store.counts(serverUrl)).toEqual({});
    expect(store.threadMentions(serverUrl)).toEqual({});

    drop();
    current = { ...raw, last_reply_at: 30, reply_count: 2 };
    await until(() => changes.at(-1)?.replies === 2);
    expect(invalidations).toBe(3);
    expect(resumes).toEqual(["", "s1", "s2"]);
    expect(store.counts(serverUrl)).toEqual({ guest: 1 });
    expect(store.threadMentions(serverUrl)).toEqual({ chat: 1 });

    const beforeRead = channelReads;
    readElsewhere();
    await until(() => !store.unreadThread(raw.id, serverUrl) && channelReads > beforeRead);
    expect(store.threadMentions(serverUrl)).toEqual({});
  } finally {
    close?.();
    void server.stop(true);
  }
}, 16_000);
