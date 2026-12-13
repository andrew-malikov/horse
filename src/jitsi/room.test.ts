import { expect, it } from "vitest";
import { openRoom, enableGuests } from "./room";

const server = "https://chatzone.o3t.ru";
const id = "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
const href = server + "/meet/" + id;
const token =
  "test." + Buffer.from(JSON.stringify({ moderator: true })).toString("base64url") + ".fixture";

it("joins a legacy link with a room token and discovers its linked ChatZone thread", async () => {
  const room = await openRoom(
    server,
    href.replace("/meet/", "/meetzone/"),
    async (url) => {
      expect(url).toBe(server + "/api/v4/meetzone/auth/" + id);
      return Response.json({ token });
    },
    async (url, init) => {
      if (
        url !== server + "/api/v5/meeting/" + id ||
        new Headers(init.headers).get("Authorization") !== "Bearer " + token
      )
        return new Response(null, { status: 403 });
      return Response.json({ messageSource: { channel_id: "team", thread_id: "post" } });
    },
  );
  expect(room.chat).toEqual({ channel: "team", thread: "post" });
  expect(room.moderator).toBe(true);
});
it("does not request meeting credentials from an unrelated Mattermost server", async () => {
  let sent = false;
  const request = async () => {
    sent = true;
    return Response.json({ token });
  };
  await expect(openRoom("https://unrelated.example", href, request, request)).rejects.toThrow(
    "Sign in",
  );
  expect(sent).toBe(false);
});
it("only shows guest access after the server confirms its duration", async () => {
  const before = Date.now();
  const result = await enableGuests(server, href, token, async (url, options) => {
    expect(url).toBe(server + "/api/v5/meeting/" + id + "/guests/enable");
    expect(options.method).toBe("POST");
    return Response.json({ guestsEnabledDuration: 60 });
  });
  expect(result.guestsUntil).toBeGreaterThanOrEqual(before + 60000);
  await expect(enableGuests(server, href, token, async () => Response.json({}))).rejects.toThrow(
    "not confirmed",
  );
});
