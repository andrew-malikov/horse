import { type Connection, isConfigured } from "@domain/settings";
import { log } from "../log";

// A candidate owns its cookies and events until startup and credential storage both succeed.
export function connections<T extends { close(): void; resume(): void }>(
  initial: Connection,
  save: (connection: Connection) => Promise<void>,
  open: (
    connection: Connection,
    refresh: (cookie: string) => void,
    active: () => boolean,
  ) => Promise<T>,
) {
  let connection = initial;
  let session: Promise<T> | undefined;
  let writes = Promise.resolve();
  const persist = (write: () => Promise<void>) => {
    const result = writes.then(write);
    writes = result.catch(() => {});
    return result;
  };
  const start = (next: Connection) => {
    const attempt = open(
      next,
      (cookie) => {
        next = { ...next, session: cookie };
        if (session !== attempt) return;
        connection = next;
        void persist(async () => {
          if (session === attempt) await save(next);
        }).catch((error) => log.error("store", "Saving the refreshed session failed", { error }));
      },
      () => session === attempt,
    );
    return { attempt, credentials: () => next };
  };
  const replace = async (candidate: ReturnType<typeof start> | undefined, next: Connection) => {
    const client = await candidate?.attempt;
    try {
      await persist(async () => {
        const credentials = candidate?.credentials() ?? next;
        await save(credentials);
        const previous = session;
        session = candidate?.attempt;
        connection = credentials;
        void previous?.then(
          (old) => old.close(),
          () => {},
        );
      });
    } catch (error) {
      client?.close();
      throw error;
    }
  };
  return {
    current: () => {
      if (!isConfigured(connection))
        throw new Error("Connect to Mattermost in Settings: press Shift twice.");
      if (session) return session;
      const { attempt } = start(connection);
      session = attempt;
      attempt.catch(() => {
        if (session === attempt) session = undefined;
      });
      return attempt;
    },
    connect: async (next: Connection) => {
      if (!isConfigured(next)) throw new Error("Enter a server and sign in.");
      await replace(start(next), next);
    },
    logout: () => replace(undefined, { ...connection, token: "", session: "", antibot: "" }),
    resume: () => {
      void session?.then(
        (client) => client.resume(),
        () => {},
      );
    },
  };
}
