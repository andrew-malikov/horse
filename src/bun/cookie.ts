import type { Connection } from "@domain/settings";

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export class GatewaySessionError extends Error {
  constructor(
    host: string,
    readonly status: number,
  ) {
    super(
      `${host} refused the session (HTTP ${status}). Copy fresh __Secure-ETC and abt_data cookies, and that browser's User-Agent, into Settings.`,
    );
  }
}

/**
 * chatzone's gateway answers a session it does not accept with an HTML page: a 307 with no fresh
 * cookie, or an antibot challenge. Client4 turns those into errors without a message.
 */
const refused = (response: Response) =>
  !response.ok && !response.headers.get("Content-Type")?.includes("json");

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
  const request = (value: string, input: string, init?: RequestInit) => {
    const merged = new Headers(init?.headers);
    for (const [k, v] of Object.entries(headers(value))) merged.set(k, v);
    return send(input, { ...init, headers: merged, redirect: "manual" });
  };
  return {
    headers: () => headers(),
    fetch: async (input: string, init?: RequestInit) => {
      let response = await request(session, input, init);
      const fresh =
        response.status === 307 &&
        response.headers
          .getSetCookie()
          .map((header) => header.match(/^__Secure-ETC=([^;]*)/)?.[1])
          .find(Boolean);
      if (fresh) {
        response = await request(fresh, input, init);
        // A cookie the gateway then refuses must not replace the one the user pasted.
        if (!refused(response)) {
          session = fresh;
          onSession(fresh);
        }
      }
      if (refused(response)) throw new GatewaySessionError(new URL(input).host, response.status);
      return response;
    },
  };
}
