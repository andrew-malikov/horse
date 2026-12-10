const roomId = "[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
const chatRoom = new RegExp(`^/(?:meet|meetzone)/(${roomId})/?$`, "i");
const standaloneRoom = new RegExp(`^/(?:_auth/)?(${roomId})/?$`, "i");

export type Meeting = {
  readonly id: string;
  readonly href: string;
  readonly title?: string;
};

export function parseMeetingLink(href: unknown): Meeting | undefined {
  if (typeof href !== "string") return undefined;
  const url = URL.parse(href);
  if (!url || url.protocol !== "https:" || url.username || url.password || url.port) return;

  let route: RegExp;
  switch (url.hostname) {
    case "chatzone.o3t.ru":
    case "chatzone.o3.ru":
      route = chatRoom;
      break;
    case "meetzone.o3.ru":
    case "meetzone.o3team.ru":
      route = standaloneRoom;
      break;
    default:
      return;
  }
  const id = route.exec(url.pathname)?.[1];
  if (id) return { id: id.toLowerCase(), href: url.href };
}
