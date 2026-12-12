import { parseMeetingLink } from "@domain/meeting";

import { meetingChatPrefix } from "../jitsi/chatzone-meet";
import {
  type Load,
  type MeetingChat,
  chatRequest,
  meetingServer,
  relay,
  serveMeetingRoom,
} from "../jitsi/room";

type ChatSocket = { url: string; upstream?: WebSocket };

export function createMeetingRooms(origin: string, chat: MeetingChat, load: Load = fetch) {
  const key = crypto.randomUUID();
  const chatPath = meetingChatPrefix + key;
  let roomServer: Bun.Server<ChatSocket> | undefined;

  return {
    open(href: string, token: string) {
      const meeting = parseMeetingLink(href);
      if (!meeting || !meetingServer(origin)) throw new Error("Invalid MeetZone link.");
      roomServer ??= Bun.serve<ChatSocket>({
        hostname: "127.0.0.1",
        port: 0,
        fetch(request, server) {
          const url = new URL(request.url);
          if (!url.pathname.startsWith(chatPath + "/")) return serveMeetingRoom(request, key, load);

          const path = url.pathname.slice(chatPath.length);
          const target = `${origin}${path}${url.search}`;
          if (path === "/api/v5/websocket") {
            if (
              request.headers.get("Origin") === server.url.origin &&
              server.upgrade(request, { data: { url: target.replace(/^https:/, "wss:") } })
            )
              return;
            return new Response(null, { status: 404 });
          }
          if (!chatRequest(path, request.method)) return new Response(null, { status: 404 });
          return relay(request, target, chat.request);
        },
        websocket: {
          open(socket) {
            try {
              const upstream = chat.connect(socket.data.url);
              socket.data.upstream = upstream;
              upstream.onmessage = ({ data }) => {
                if (typeof data === "string") socket.sendText(data);
              };
              upstream.onclose = () => socket.close();
              upstream.onerror = () => socket.close(1011, "Chat connection failed");
            } catch {
              socket.close(1011, "Chat connection failed");
            }
          },
          message(socket, message) {
            const upstream = socket.data.upstream;
            if (typeof message === "string" && upstream?.readyState === WebSocket.OPEN)
              upstream.send(message);
          },
          close(socket) {
            socket.data.upstream?.close();
          },
        },
      });
      const url = new URL(`/meet/${meeting.id}`, roomServer.url);
      url.searchParams.set("view", key);
      url.searchParams.set("jwt", token);
      url.searchParams.set("server", origin);
      return url.href;
    },
    close() {
      roomServer?.stop(true);
      roomServer = undefined;
    },
  };
}
