import type { Message, Quote, Upload } from "./thread";

const roomId = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const chatRoom = new RegExp(`^/(?:meet|meetzone)/(${roomId})/?$`, "i");
const standaloneRoom = new RegExp(`^/(?:_auth/)?(${roomId})/?$`, "i");
const meetingRoutes = new Map([
  ["chatzone.o3t.ru", chatRoom],
  ["chatzone.o3.ru", chatRoom],
  ["meetzone.o3.ru", standaloneRoom],
  ["meetzone.o3team.ru", standaloneRoom],
]);

export type Meeting = {
  readonly id: string;
  readonly href: string;
  readonly title?: string;
};

export function parseMeetingLink(href: unknown): Meeting | undefined {
  if (typeof href !== "string") return undefined;
  const url = URL.parse(href);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port) return;

  const id = meetingRoutes.get(url.hostname)?.exec(url.pathname)?.[1];
  if (id) return { id: id.toLowerCase(), href: url.href };
}

export const meetingPreviewSize = { width: 288, height: 162 };

export type MeetingRoom = {
  server: string;
  token: string;
  chat?: { channel: string; thread?: string; name?: string };
  guestsUntil?: number;
  moderator: boolean;
};

export type MeetingAction =
  | { type: "avatar"; userId?: string; name: string }
  | { type: "quotes"; text: string }
  | { type: "guests"; href: string; token: string }
  | { type: "invite"; href: string; userId: string }
  | { type: "chat"; channel: string; thread?: string; text?: string; files?: Upload[] };

export type MeetingResult = {
  avatar?: string;
  username?: string;
  guestsUntil?: number;
  messages?: Message[];
  quotes?: Quote[];
};
