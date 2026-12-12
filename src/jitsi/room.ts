import { parseMeetingLink } from "@domain/meeting";

import {
  chatZoneMeetingEntry,
  chatZoneMeetingPage,
  legacyMeetingConnectionStats,
  meetingDisplayCapture,
  serveChatZoneMeetingModule,
} from "./chatzone-meet";

const meetZone = "https://meetzone.o3.ru";
const chatZone = "https://chatzone.o3t.ru";

export type Load = (url: string, options: RequestInit) => Promise<Response>;

export type MeetingChat = { request: Load; connect: (url: string) => WebSocket };
export type CreateMeetingRooms = (
  origin: string,
  chat: MeetingChat,
) => {
  open(href: string, token: string): string;
  close(): void;
};

export async function meetingToken(url: string, href: string, request: Load) {
  const meeting = parseMeetingLink(href);
  if (!meeting || !parseMeetingLink(`${url}/meet/${meeting.id}`))
    throw new Error("Sign in to ChatZone in Horse to connect to this meeting.");
  const response = await request(`${url}/api/v4/meetzone/auth/${meeting.id}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok)
    throw new Error(`ChatZone refused the meeting request (HTTP ${response.status}).`);
  const data = (await response.json().catch(() => null)) as { token?: unknown } | null;
  if (typeof data?.token !== "string" || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(data.token))
    throw new Error("ChatZone did not return a meeting token.");
  return data.token;
}

// ChatZone's embedded chat reads and writes these resources using the account session.
const chatPaths: Partial<Record<string, RegExp[]>> = {
  GET: [
    /^\/api\/v4\/users\/[\w-]+(?:\/(?:image|preferences|teams(?:\/members)?))?$/,
    /^\/api\/v4\/users\/[\w-]+\/teams\/[\w-]+\/channels(?:\/categories)?$/,
    /^\/api\/v4\/channels\/[\w-]+(?:\/(?:posts|members\/[\w-]+))?$/,
    /^\/api\/v4\/posts\/[\w-]+(?:\/thread)?$/,
    /^\/api\/v4\/files\/[\w-]+(?:\/(?:preview|thumbnail|info))?$/,
    /^\/api\/v4\/emoji(?:\/(?:autocomplete|[\w-]+\/image))?$/,
    /^\/api\/v4\/teams\/[\w-]+\/(?:channels\/autocomplete|commands\/autocomplete_suggestions)$/,
  ],
  POST: [
    /^\/api\/v4\/users\/(?:ids|usernames|status\/ids|[\w-]+\/posts\/threads)$/,
    /^\/api\/v4\/posts(?:\/ids|\/[\w-]+\/actions\/[\w-]+)?$/,
    /^\/api\/v4\/(?:channels\/[\w-]+\/members|teams\/[\w-]+\/channels\/names)$/,
    /^\/api\/v4\/(?:commands\/execute|reactions|files)$/,
    /^\/api\/v5\/(?:users\/extended|emoji\/names|groups\/names|search\/entities|scheduled)$/,
  ],
  PUT: [
    /^\/api\/v4\/posts\/[\w-]+(?:\/patch)?$/,
    /^\/api\/v4\/users\/[\w-]+\/(?:preferences|teams\/[\w-]+\/threads\/[\w-]+\/(?:following|read\/\d+))$/,
  ],
  DELETE: [
    /^\/api\/v4\/posts\/[\w-]+$/,
    /^\/api\/v4\/users\/[\w-]+\/posts\/[\w-]+\/reactions\/[\w-]+$/,
  ],
};

export function chatRequest(path: string, method: string) {
  return Object.hasOwn(chatPaths, method) && chatPaths[method]?.some((rule) => rule.test(path));
}

export async function serveMeetingRoom(
  request: Request,
  key: string,
  load: Load = fetch,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/api/") || meetingResource(url.pathname))
    return relayMeetingRequest(request, url, key, load);
  if (url.pathname.startsWith("/chatzone-meet/") && url.searchParams.get("view") === key)
    return serveChatZoneMeetingModule(url, load).catch(() => new Response(null, { status: 502 }));
  const room = parseMeetingLink(`${chatZone}${url.pathname}`);
  if (request.method !== "GET" || !room || url.searchParams.get("view") !== key)
    return new Response(null, { status: 404 });

  if (url.pathname.startsWith("/meet/")) {
    const origin = meetingServer(url.searchParams.get("server"));
    if (!origin) return new Response(null, { status: 404 });
    try {
      const page = await load(`${origin}/meet/${room.id}`, {
        redirect: "error",
        signal: AbortSignal.timeout(10_000),
      });
      if (page.ok) {
        const html = await page.text();
        const entry = await chatZoneMeetingEntry(html, load);
        if (entry) return meetingDocument(chatZoneMeetingPage(html, entry, origin, key));
      }
    } catch {
      // The legacy client can still join a room when the new page is unavailable.
    }
    url.pathname = `/meetzone/${room.id}`;
    return Response.redirect(url, 302);
  }

  const upstream = await load(`${meetZone}/meetzone/${room.id}`, {
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  }).catch(() => null);
  if (!upstream?.ok) return new Response(null, { status: 502 });
  const original = await upstream.text();
  // WebSocket upgrades cannot follow the redirect from MeetZone to ChatZone.
  const html = original.replace(
    /config\.websocket = mzBaseURL\.replace\(.*?\) \+ ['"]\/xmpp-websocket['"];/,
    `config.websocket = "${chatZone.replace(/^https/, "wss")}/meetzone/xmpp-websocket";`,
  );
  if (html === original) return new Response(null, { status: 502 });

  // A separate origin keeps MeetZone’s scripts out of the privileged Horse view.
  return meetingDocument(html, legacyMeetingConnectionStats);
}

function meetingDocument(html: string, script = "") {
  const document = html.replace(
    /<head(?:\s[^>]*)?>/i,
    (head) => head + meetingDisplayCapture + script,
  );
  return new Response(document, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}

export function meetingServer(value: string | null) {
  return value === chatZone || value === "https://chatzone.o3.ru" ? value : undefined;
}

function meetingResource(pathname: string) {
  return pathname === "/etcd-json" || pathname === "/static/rnnoise.wasm";
}

async function relayMeetingRequest(
  request: Request,
  url: URL,
  key: string,
  load: Load,
): Promise<Response> {
  const origin = meetingServer(request.headers.get("X-Horse-Meeting-Server"));
  const authorization = request.headers.get("Authorization");
  // The room token grants the same meeting access as in Chatzone's own client.
  if (
    !origin ||
    request.headers.get("X-Horse-Meeting") !== key ||
    !authorization ||
    !/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization) ||
    (!/^\/api\/v[45]\//.test(url.pathname) &&
      (request.method !== "GET" || !meetingResource(url.pathname)))
  )
    return new Response(null, { status: 404 });

  return relay(request, `${origin}${url.pathname}${url.search}`, load, authorization);
}

export async function relay(request: Request, url: string, load: Load, authorization?: string) {
  const headers = new Headers();
  if (authorization) headers.set("Authorization", authorization);
  for (const name of ["Content-Type", "Accept", "X-Requested-With", "Range"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  let upstream;
  try {
    upstream = await load(url, {
      method: request.method,
      body: request.body ? await request.arrayBuffer() : undefined,
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return new Response(null, { status: 502 });
  }
  if (upstream.status >= 300 && upstream.status < 400) return new Response(null, { status: 502 });

  const responseHeaders = new Headers({
    "Content-Type": upstream.headers.get("Content-Type") ?? "application/octet-stream",
    "Cache-Control": "no-store",
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "X-Content-Type-Options": "nosniff",
  });
  for (const name of ["Content-Range", "Accept-Ranges", "Content-Disposition"]) {
    const value = upstream.headers.get(name);
    if (value) responseHeaders.set(name, value);
  }
  return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
}
