import { expect, it } from "bun:test";

import { meetingChatPrefix } from "../jitsi/chatzone-meet";
import { createMeetingRooms } from "./meeting-room";

const chatZone = "https://chatzone.o3t.ru";
const modernRoom = "/meet/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";

it("loads and posts meeting chat through the account relay", async () => {
  const requests: unknown[] = [];
  const meetings = createMeetingRooms(chatZone, {
    async request(url, { method, headers, body }) {
      requests.push([url, method, new Headers(headers).get("Authorization")]);
      if (method === "GET") return Response.json({ username: "alice" });
      const post = await new Response(body).json();
      return Response.json(post, { status: 201 });
    },
    connect: () => {
      throw new Error("An HTTP request cannot open the chat socket.");
    },
  });
  try {
    const view = new URL(meetings.open(chatZone + modernRoom, "room.token.fixture"));
    const base = view.origin + meetingChatPrefix + view.searchParams.get("view");
    const me = await fetch(base + "/api/v4/users/me");
    expect(await me.json()).toEqual({ username: "alice" });

    const message = { message: "Hello from Horse", root_id: "meeting-thread" };
    const post = await fetch(base + "/api/v4/posts", {
      method: "POST",
      headers: { Authorization: "Bearer room.token.fixture" },
      body: JSON.stringify(message),
    });
    expect(post.status).toBe(201);
    expect(await post.json()).toEqual(message);
    expect((await fetch(base + "/api/v4/users/me/tokens")).status).toBe(404);
    expect((await fetch(view.origin + meetingChatPrefix + "wrong/api/v4/users/me")).status).toBe(
      404,
    );
    expect(requests).toEqual([
      [chatZone + "/api/v4/users/me", "GET", null],
      [chatZone + "/api/v4/posts", "POST", null],
    ]);
  } finally {
    meetings.close();
  }
});
