import type { Connection } from "@domain/settings";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export class GatewaySessionError extends Error {
  constructor(
    host: string,
    readonly status: number,
  ) {
    super(`${host} refused the session (HTTP ${status}). Sign in again in Mattermost settings.`);
  }
}

/**
 * chatzone's gateway answers a session it does not accept with an HTML page: a 307 with no fresh
 * cookie, or an antibot challenge. Client4 turns those into errors without a message.
 */
const refused = (response: Response) =>
  !response.ok && !response.headers.get("Content-Type")?.includes("json");

async function sendRead(send: Fetch, input: string, options: RequestInit) {
  try {
    const response = await send(input, options);
    if (![502, 503, 504].includes(response.status) || response.headers.has("Retry-After"))
      return response;
    await response.body?.cancel();
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    if (!["ECONNRESET", "ETIMEDOUT", "EPIPE", "ECONNREFUSED", "EAI_AGAIN"].includes(String(code)))
      throw error;
  }
  await new Promise((resolve) => setTimeout(resolve, 250));
  options.signal?.throwIfAborted();
  return send(input, options);
}

/**
 * Sends the gateway's `__Secure-ETC` and `abt_data` cookies with the browser's User-Agent; the
 * gateway checks all three. A stale `__Secure-ETC` is answered with a 307 that issues a fresh one:
 * send the request again with it, and keep it, reporting it through `onSession`, once the gateway
 * accepts it.
 */
export function gatewaySession(
  { session, antibot, userAgent }: Pick<Connection, "session" | "antibot" | "userAgent">,
  onSession: (session: string) => void,
  send: Fetch,
) {
  const headers = (value = session) => {
    const cookies = Object.entries({ "__Secure-ETC": value, abt_data: antibot })
      .filter(([, v]) => v)
      .map(([k, v]) => `${k}=${v}`);
    return { "User-Agent": userAgent, ...(cookies.length > 0 && { Cookie: cookies.join("; ") }) };
  };
  const request = async (value: string, input: string, init?: RequestInit) => {
    const merged = new Headers(init?.headers);
    for (const [k, v] of Object.entries(headers(value))) merged.set(k, v);
    const options = { ...init, headers: merged, redirect: "manual" as const };
    if (!["GET", "HEAD"].includes((init?.method ?? "GET").toUpperCase()))
      return send(input, options);
    return sendRead(send, input, options);
  };
  let rotation: Promise<Response> | undefined;
  return {
    headers: () => headers(),
    fetch: async (input: string, init?: RequestInit) => {
      if (rotation) await rotation;
      const sent = session;
      let response = await request(sent, input, init);
      const fresh =
        response.status === 307 &&
        response.headers
          .getSetCookie()
          .map((header) => header.match(/^__Secure-ETC=([^;]*)/)?.[1])
          .find(Boolean);
      if (fresh) {
        // Only the first stale request validates a replacement. Late redirects use the winner.
        if (rotation || sent !== session) {
          if (rotation) await rotation;
          response = await request(session, input, init);
        } else {
          rotation = request(fresh, input, init).then((result) => {
            if (refused(result)) throw new GatewaySessionError(new URL(input).host, result.status);
            session = fresh;
            onSession(fresh);
            return result;
          });
          try {
            response = await rotation;
          } finally {
            rotation = undefined;
          }
        }
      }
      if (refused(response)) throw new GatewaySessionError(new URL(input).host, response.status);
      return response;
    },
  };
}

export function loginOrigin(address: string) {
  const url = new URL(address);
  if (url.protocol !== "https:" || url.username || url.password)
    throw new Error("Enter an HTTPS server address without credentials.");
  return url.origin;
}

export function browserConnection(
  server: string,
  userAgent: string,
  cookies: readonly { name: string; value: string; domain?: string; path?: string }[],
): Connection | null {
  const host = new URL(server).hostname;
  const cookie = (name: string) =>
    cookies.find((c) => {
      if (c.name !== name || !c.domain || (c.path && c.path !== "/")) return false;
      return c.domain === host || (c.domain.startsWith(".") && ("." + host).endsWith(c.domain));
    })?.value ?? "";
  const token = cookie("MMAUTHTOKEN");
  return token
    ? { server, userAgent, token, session: cookie("__Secure-ETC"), antibot: cookie("abt_data") }
    : null;
}
