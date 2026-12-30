import { Client4 } from "@mattermost/client";
import { type Connection, defaultUserAgent } from "@domain/settings";
import { UploadForm } from "./upload";
import { gatewaySession } from "./cookie";

// Client4 calls global fetch with the object returned by getOptions. Associate each
// request with its own client so a candidate login never replaces a working gateway.
export const plainFetch = globalThis.fetch;
const routes = new WeakMap<RequestInit, ReturnType<typeof gatewaySession>["fetch"]>();
globalThis.fetch = Object.assign((input: Parameters<typeof fetch>[0], init?: RequestInit) => {
  const send = init && routes.get(init);
  return send && typeof input === "string" ? send(input, init) : plainFetch(input, init);
}, plainFetch);

// Verify the new browser session independently of the account currently routed through Client4.
export async function verifyBrowserLogin(connection: Connection): Promise<Connection> {
  let session = connection.session;
  const gateway = gatewaySession(
    connection,
    (fresh) => {
      session = fresh;
    },
    plainFetch,
  );
  const response = await gateway.fetch(connection.server + "/api/v4/users/me", {
    headers: { Authorization: `Bearer ${connection.token}` },
    signal: AbortSignal.timeout(15_000),
  });
  const user = response.ok ? await response.json().catch(() => null) : null;
  if (!user || typeof user.id !== "string" || !user.id)
    throw new Error("Mattermost could not verify this session. Please sign in again.");
  return { ...connection, session };
}

export function createClient(
  { server, token, session: etc, antibot, userAgent }: Connection,
  onSession: (session: string) => void,
) {
  const url = new URL(server).origin;
  const client = new Client4();
  client.setUrl(url);
  client.setToken(token);
  const session = gatewaySession(
    { session: etc, antibot, userAgent: userAgent || defaultUserAgent },
    onSession,
    (input, init) =>
      init?.body instanceof UploadForm
        ? init.body.send(plainFetch, input, init)
        : plainFetch(input, init),
  );
  const getOptions = client.getOptions.bind(client);
  client.getOptions = (options) => {
    const init = getOptions(options);
    routes.set(init, (input, request) =>
      input.startsWith(url + "/") ? session.fetch(input, request) : plainFetch(input, request),
    );
    return init;
  };
  const authenticatedRequest = (target: string, options: RequestInit) => {
    const headers = new Headers(options.headers);
    headers.set("Authorization", `Bearer ${token}`);
    return session.fetch(target, { ...options, headers });
  };
  return { url, client, session, authenticatedRequest };
}
