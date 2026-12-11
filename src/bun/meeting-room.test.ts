import { expect, it } from "bun:test";

import { meetingChatPrefix } from "./chatzone-meet";
import { createMeetingRooms, serveMeetingRoom } from "./meeting-room";

const chatZone = "https://chatzone.o3t.ru";
const cdn = "https://st.ozone.ru/s3/chatzone-webapp-bucket/release-fixture";
const room = "/meetzone/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const modernRoom = room.replace("/meetzone/", "/meet/");
const key = "view-fixture";
const page = `<script>
const mzBaseURL = 'https://meetzone.o3.ru';
config.websocket = mzBaseURL.replace(/^http/, 'ws') + '/xmpp-websocket';
</script>`;

it("loads Chatzone Meet by default using the release named by the server", async () => {
  const request = new Request(
    `http://127.0.0.1${modernRoom}?view=${key}&jwt=room.token.fixture&server=${chatZone}`,
  );
  const response = await serveMeetingRoom(request, key, async (url) => {
    if (url === `${chatZone}${modernRoom}`)
      return new Response(
        `<head><script type="module" src="${cdn}/root.fixture.js"></script></head>`,
      );
    expect(url).toBe(`${cdn}/root.fixture.js`);
    return new Response('import("./meet-app.fixture.js")');
  });

  expect(response.status).toBe(200);
  const html = await response.text();
  expect(html).toContain('type="importmap"');
  expect(html).toContain(
    `"${cdn}/meet-app.fixture.js":"/chatzone-meet/s3/chatzone-webapp-bucket/release-fixture/meet-app.fixture.js?view=${key}"`,
  );
  const capture = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  const requests: DisplayMediaStreamOptions[] = [];
  const mediaDevices = {
    getDisplayMedia(options: DisplayMediaStreamOptions) {
      requests.push(options);
      return Promise.resolve("capturing");
    },
  };
  new Function("navigator", capture!)({ mediaDevices });
  const pending = mediaDevices.getDisplayMedia({
    video: { width: 99999, height: 99999, frameRate: { max: 5 } },
    audio: true,
  });
  expect(requests).toEqual([
    { video: { width: { max: 1920 }, height: { max: 1080 }, frameRate: { max: 5 } }, audio: false },
  ]);
  expect(await pending).toBe("capturing");
});

it("returns to the legacy client when the new bootstrap cannot load", async () => {
  const request = new Request(
    `http://127.0.0.1${modernRoom}?view=${key}&jwt=room.token.fixture&server=${chatZone}`,
  );
  const response = await serveMeetingRoom(
    request,
    key,
    async () => new Response(null, { status: 503 }),
  );
  expect(response.status).toBe(302);
  const target = new URL(response.headers.get("Location")!);
  expect(target.pathname).toBe(room);
  expect(target.searchParams.get("jwt")).toBe("room.token.fixture");
});

it("only relays signed meeting requests to the allowed ChatZone servers", async () => {
  const path = "/api/v4/user-config";
  const headers = {
    "X-Horse-Meeting": key,
    "X-Horse-Meeting-Server": chatZone,
    Authorization: "Bearer room.token.fixture",
    Cookie: "another.cookie",
  };
  const request = new Request(`http://127.0.0.1${path}`, { headers });
  const response = await serveMeetingRoom(request, key, async (url, options) => {
    expect(url).toBe(`${chatZone}${path}`);
    const forwarded = new Headers(options.headers);
    expect(forwarded.get("Authorization")).toBe(headers.Authorization);
    expect(forwarded.get("Cookie")).toBeNull();
    return Response.json({});
  });
  expect(response.status).toBe(200);

  const invalid = new Request(request, {
    headers: { ...headers, "X-Horse-Meeting-Server": "https://unrelated.example" },
  });
  expect(
    (
      await serveMeetingRoom(invalid, key, async () => {
        throw new Error("Must stay local");
      })
    ).status,
  ).toBe(404);
});

it("serves MeetZone with the direct signaling endpoint and keeps the room token local", async () => {
  const request = new Request(`http://127.0.0.1${room}?view=${key}&jwt=room.token.fixture`);
  const response = await serveMeetingRoom(request, key, async (url, options) => {
    expect(url).toBe(`https://meetzone.o3.ru${room}`);
    expect(options.redirect).toBe("error");
    return new Response(page);
  });

  expect(response.status).toBe(200);
  expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(await response.text()).toContain(
    'config.websocket = "wss://chatzone.o3t.ru/meetzone/xmpp-websocket";',
  );
});

it("forwards local connection measurements from a legacy MeetZone call", async () => {
  const request = new Request(`http://127.0.0.1${room}?view=${key}&jwt=room.token.fixture`);
  const response = await serveMeetingRoom(
    request,
    key,
    async () => new Response(`<head></head>${page}`),
  );
  const html = await response.text();
  const listeners = new Map<string, (stats: unknown) => void>();
  const received: unknown[] = [];
  const window = {
    APP: {
      API: { notifyConferenceJoined: (name: string) => name },
      conference: { _room: { on: listeners.set.bind(listeners) } },
    },
  };
  const document = new EventTarget();
  const parent = { postMessage: (message: string) => received.push(JSON.parse(message)) };
  const location = { hash: "#jitsi_meet_external_api_id=3" };
  const scripts = html.slice(0, html.indexOf("</head>")).matchAll(/<script>([\s\S]*?)<\/script>/g);
  for (const [, source] of scripts) {
    new Function("window", "document", "parent", "location", "navigator", source!)(
      window,
      document,
      parent,
      location,
      {},
    );
  }
  document.dispatchEvent(new Event("DOMContentLoaded"));
  expect(window.APP.API.notifyConferenceJoined("Meeting")).toBe("Meeting");
  listeners.get("cq.local_stats_updated")?.({
    connectionQuality: 95,
    transport: [{ rtt: 24.5, ip: "192.0.2.1" }],
    packetLoss: { total: 0 },
    bitrate: { download: 640, upload: 128 },
  });
  expect(received).toEqual([
    {
      postis: true,
      scope: "jitsi_meet_external_api_3",
      method: "message",
      params: {
        type: "event",
        data: {
          name: "connection-stats",
          quality: 95,
          latencyMs: 24.5,
          packetLossPercent: 0,
          downloadKbps: 640,
          uploadKbps: 128,
        },
      },
    },
  ]);
});

it("serves the meeting document only with the local view key", async () => {
  const response = await serveMeetingRoom(new Request(`http://127.0.0.1${room}`), key, async () => {
    throw new Error("An unauthorized request must never reach MeetZone.");
  });
  expect(response.status).toBe(404);
});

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
