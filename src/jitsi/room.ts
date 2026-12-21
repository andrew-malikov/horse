import { parseMeetingLink, type MeetingRoom } from "@domain/meeting";
type Load = (url: string, options: RequestInit) => Promise<Response>;
function roomId(url: string, href: string) {
  const meeting = parseMeetingLink(href);
  if (!meeting || !parseMeetingLink(url + "/meet/" + meeting.id))
    throw new Error("Sign in to ChatZone in Horse to connect to this meeting.");
  return meeting.id;
}

export async function openRoom(
  url: string,
  href: string,
  request: Load,
  gateway: Load,
): Promise<MeetingRoom> {
  const id = roomId(url, href);
  const token = await meetingToken(url, id, request);
  const config = await gateway(url + "/api/v5/meeting/" + id, {
    headers: { Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(8000),
  })
    .then((r) => (r.ok ? r.json() : null))
    .catch(() => null);
  const source = config?.messageSource;
  const permissions = config?.permissionSettings;
  const claims = JSON.parse(Buffer.from(token.split(".")[1]!, "base64url").toString("utf8"));
  return {
    server: url,
    token,
    moderator: claims.moderator === true || claims.moderator === "true",
    chat: source?.channel_id
      ? { channel: source.channel_id, thread: source.thread_id || undefined }
      : undefined,
    guestsUntil: permissions?.allowExtUsers
      ? Number.MAX_SAFE_INTEGER
      : expiry(permissions?.guestsEnabledDuration),
  };
}

async function meetingToken(url: string, id: string, request: Load) {
  const response = await request(`${url}/api/v4/meetzone/auth/${id}`, {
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

function expiry(seconds: unknown) {
  if (typeof seconds === "number" && seconds > 0) return Date.now() + seconds * 1000;
}

export async function enableGuests(url: string, href: string, token: string, gateway: Load) {
  const id = roomId(url, href);
  const response = await gateway(url + "/api/v5/meeting/" + id + "/guests/enable", {
    method: "POST",
    headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
    body: "{}",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("ChatZone declined guest access.");
  const guestsUntil = expiry((await response.json()).guestsEnabledDuration);
  if (!guestsUntil) throw new Error("Guest access was not confirmed.");
  return { guestsUntil };
}
