import { expect, it } from "vitest";

import { browserConnection, gatewaySession, loginOrigin } from "./cookie";

const cookies = { antibot: "", userAgent: "Chrome" };

it("sends the cookies and User-Agent the gateway checks", async () => {
  // Arrange
  let sent = new Headers();
  const session = gatewaySession(
    { session: "etc", antibot: "abt", userAgent: "Chrome" },
    () => {},
    async (_, init) => {
      sent = new Headers(init?.headers);
      return new Response("ok");
    },
  );

  // Act
  await session.fetch("https://chat.example.com/api/v4/users/me", {
    headers: { Authorization: "Bearer t" },
  });

  // Assert
  expect(sent.get("Cookie")).toBe("__Secure-ETC=etc; abt_data=abt");
  expect(sent.get("User-Agent")).toBe("Chrome");
  expect(sent.get("Authorization")).toBe("Bearer t");
});

it("takes the fresh cookie from a 307 and retries with it", async () => {
  // Arrange
  const sent: string[] = [];
  const sessions: string[] = [];
  const session = gatewaySession(
    { ...cookies, session: "stale" },
    (value) => sessions.push(value),
    async (_, init) => {
      const cookie = new Headers(init?.headers).get("Cookie")!;
      sent.push(cookie);
      return cookie === "__Secure-ETC=stale"
        ? new Response(null, {
            status: 307,
            headers: [
              ["Set-Cookie", "other=1; Path=/"],
              ["Set-Cookie", "__Secure-ETC=fresh; Path=/; Secure; HttpOnly"],
            ],
          })
        : new Response("ok");
    },
  );

  // Act
  const response = await session.fetch("https://chat.example.com/api/v4/users/me");

  // Assert
  expect(await response.text()).toBe("ok");
  expect(sent).toEqual(["__Secure-ETC=stale", "__Secure-ETC=fresh"]);
  expect(sessions).toEqual(["fresh"]);
  expect(session.headers().Cookie).toBe("__Secure-ETC=fresh");
});

it("fails with a message and keeps the pasted cookie when the gateway refuses the fresh one", async () => {
  // Arrange
  const sessions: string[] = [];
  const session = gatewaySession(
    { ...cookies, session: "pasted" },
    (value) => sessions.push(value),
    async (_, init) =>
      new Headers(init?.headers).get("Cookie") === "__Secure-ETC=pasted"
        ? new Response(null, {
            status: 307,
            headers: { "Set-Cookie": "__Secure-ETC=minted; Path=/; Secure; HttpOnly" },
          })
        : new Response("<html>Antibot Challenge Page</html>", {
            status: 403,
            headers: { "Content-Type": "text/html" },
          }),
  );

  // Act
  const request = session.fetch("https://chat.example.com/api/v4/users/me");

  // Assert
  await expect(request).rejects.toThrow("chat.example.com refused the session (HTTP 403)");
  expect(sessions).toEqual([]);
  expect(session.headers().Cookie).toBe("__Secure-ETC=pasted");
});

it("replays parallel stale requests with one accepted cookie", async () => {
  const saved: string[] = [];
  const session = gatewaySession(
    { ...cookies, session: "old" },
    (v) => saved.push(v),
    async (url, init) => {
      const cookie = new Headers(init?.headers).get("Cookie");
      if (cookie === "__Secure-ETC=old")
        return new Response(null, {
          status: 307,
          headers: { "Set-Cookie": "__Secure-ETC=" + new URL(url).pathname.slice(1) },
        });
      return new Response(cookie);
    },
  );
  const responses = await Promise.all(
    ["a", "b", "c"].map((id) => session.fetch("https://chat.example.com/" + id)),
  );
  expect(saved).toHaveLength(1);
  expect(await Promise.all(responses.map((r) => r.text()))).toEqual(
    Array(3).fill("__Secure-ETC=" + saved[0]),
  );
});

it("retries a reset read once and never repeats a write", async () => {
  const reset = Object.assign(new TypeError("socket closed"), { code: "ECONNRESET" });
  let calls = 0;
  const session = gatewaySession(
    { ...cookies, session: "" },
    () => {},
    async () => {
      calls++;
      if (calls !== 2) throw reset;
      return new Response("ok");
    },
  );
  const url = "https://chat.example.com/posts";
  expect(await (await session.fetch(url)).text()).toBe("ok");
  await expect(session.fetch(url, { method: "POST" })).rejects.toBe(reset);
  expect(calls).toBe(3);
});

it("waits for Mattermost and ignores cookies from the identity provider and unrelated domains", () => {
  const server = loginOrigin("https://chat.example.com/login?redirect_to=/team");
  const browserCookies = [
    { domain: "id.example.com", name: "MMAUTHTOKEN", value: "idp" },
    { domain: ".ample.com", name: "MMAUTHTOKEN", value: "wrong" },
    { domain: ".example.com", name: "__Secure-ETC", value: "gateway" },
    { domain: "chat.example.com", name: "abt_data", value: "pass" },
  ];
  expect(browserConnection(server, "WebKit", browserCookies)).toBeNull();
  expect(
    browserConnection(server, "WebKit", [
      ...browserCookies,
      { domain: "chat.example.com", name: "MMAUTHTOKEN", value: "mattermost" },
    ]),
  ).toEqual({
    server: "https://chat.example.com",
    userAgent: "WebKit",
    session: "gateway",
    antibot: "pass",
    token: "mattermost",
  });
});

it("rejects insecure and credential-bearing sign-in URLs", () => {
  expect(() => loginOrigin("http://chat.example.com")).toThrow(/HTTPS/);
  expect(() => loginOrigin("https://user@chat.example.com")).toThrow(/HTTPS/);
});
