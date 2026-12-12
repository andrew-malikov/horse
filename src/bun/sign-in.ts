import { BrowserView } from "electrobun/main/browser-view";
import { BrowserWindow } from "electrobun/main/browser-window";
import { Session } from "electrobun/main/native";

import type { Connection } from "@domain/settings";
import { browserConnection, loginOrigin } from "../mattermost/cookie";

// Mattermost owns the OIDC redirect and callback. Wait for its session, never the IdP's.
export async function signIn(address: string): Promise<Connection | null> {
  const server = loginOrigin(address);
  const partition = crypto.randomUUID();
  const session = Session.fromPartition(partition);
  // Capture the native renderer's actual User-Agent before the gateway binds cookies to it.
  let userAgent = "";
  const start = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/" + partition)
        return new Response(null, { status: 404 });
      userAgent = request.headers.get("user-agent") ?? "";
      return Response.redirect(server, 302);
    },
  });
  const login = new BrowserWindow({
    title: "Sign in to " + new URL(server).host,
    frame: { width: 900, height: 720 },
    renderer: "native",
    sandbox: true,
    url: "about:blank",
  });
  const result = Promise.withResolvers<Connection | null>();
  let dismissed = false;
  login.on("close", () => {
    dismissed = true;
    result.resolve(null);
  });
  const timeout = setTimeout(
    () => result.reject(new Error("Sign-in timed out. Please try again.")),
    10 * 60_000,
  );
  const poll = setInterval(() => {
    if (!userAgent) return;
    try {
      const cookies = session.cookies.get({ url: server + "/api/v4/users/me" });
      const connection = browserConnection(server, userAgent, cookies);
      if (connection) result.resolve(connection);
    } catch (error) {
      result.reject(error);
    }
  }, 500);
  try {
    // BrowserWindow's default view cannot take a partition. Overlay an ephemeral one.
    new BrowserView({
      windowId: login.id,
      frame: { x: 0, y: 0, width: 900, height: 720 },
      partition,
      renderer: "native",
      sandbox: true,
      allowedProtocols: { views: false, appData: false },
      url: start.url.href + partition,
    });
    return await result.promise;
  } finally {
    clearTimeout(timeout);
    clearInterval(poll);
    start.stop(true);
    session.clearStorageData();
    if (!dismissed) login.close();
  }
}
