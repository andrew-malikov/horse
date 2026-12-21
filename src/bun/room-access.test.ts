import { expect, it, vi } from "vitest";
import { openRoom } from "../jitsi/room";

const server = "https://chatzone.o3t.ru";
const href = server + "/meet/aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const authenticate = async () =>
  Response.json({
    token:
      "test." +
      Buffer.from(JSON.stringify({ moderator: "true" })).toString("base64url") +
      ".fixture",
  });

it.each([
  [new Response(null, { status: 403 }), "HTTP 403"],
  [new Response("not JSON"), "meeting token"],
  [Response.json({ token: "invalid" }), "meeting token"],
] as const)(
  "stops before contacting the meeting gateway on authentication failure (%s)",
  async (response, message) => {
    const gateway = vi.fn<typeof authenticate>(authenticate);
    await expect(openRoom(server, href, async () => response, gateway)).rejects.toThrow(message);
    expect(gateway).not.toHaveBeenCalled();
  },
);

it("keeps moderator access without assuming chat or guest access when discovery fails", async () => {
  const room = await openRoom(server, href, authenticate, async () => {
    throw new Error("offline");
  });
  expect(room.moderator).toBe(true);
  expect(room.chat).toBeUndefined();
  expect(room.guestsUntil).toBeUndefined();
});

it("opens channel chat and honors permanent guest access over a temporary duration", async () => {
  const room = await openRoom(server, href, authenticate, async () =>
    Response.json({
      messageSource: { channel_id: "team", thread_id: "" },
      permissionSettings: { allowExtUsers: true, guestsEnabledDuration: 30 },
    }),
  );
  expect(room.chat).toEqual({ channel: "team", thread: undefined });
  expect(room.guestsUntil).toBe(Number.MAX_SAFE_INTEGER);
});
