import { Database } from "bun:sqlite";
import { secrets } from "bun";

import type { Connection, Preferences, Settings, Theme } from "@domain/settings";
import type { Ask, Counts, Place, Question, Space } from "@domain/thread";

// The session cookies live in the OS keychain, never in the database file.
const cookiesKey = { service: "dev.horse.app", name: "mattermost-cookies" };
type Cookies = Pick<Connection, "token" | "session" | "antibot">;
const noCookies: Cookies = { token: "", session: "", antibot: "" };

const pageSize = 30;

/** A server thread as Horse keeps it: `data` is the server's own JSON, read back as is. */
export type Stored = { readonly id: string; readonly lastAt: number; readonly data: string };
/** A stored thread, where the user filed it, and whether they have seen its latest post. */
export type Filed = Place & { readonly data: string; readonly unread: boolean };
/**
 * How far back a team's threads are stored: every thread updated at `at` or later is.
 * `before` continues paging the server, null once all are stored; `synced` is when it was last caught up.
 */
export type Horizon = {
  readonly before: string | null;
  readonly at: number;
  readonly synced: number;
};
/** The team's next older page from the server, and where the one after it starts. */
export type Older = (
  teamId: string,
  before: string | undefined,
) => Promise<{ threads: Stored[]; before: string | null }>;

/** What Horse keeps across restarts: settings, the user's agent conversations, and the threads it filed. */
export function openStore(path: string) {
  const db = new Database(path, { create: true, strict: true });
  db.run("create table if not exists settings (key text primary key, value text not null)");
  db.run(`create table if not exists asks (
    id integer primary key,
    thread_id text not null,
    message_id text not null,
    question text not null,
    answer text,
    error text
  )`);
  db.run(`create table if not exists threads (
    id text primary key,
    server text not null,
    last_at integer not null,
    space text not null default 'guest',
    settled integer not null default 0,
    data text not null
  )`);
  db.run(
    "create index if not exists threads_list on threads (server, space, settled, last_at desc, id desc)",
  );
  db.run(`create table if not exists horizons (
    team_id text primary key,
    before text,
    at integer not null,
    synced integer not null
  )`);
  // An agent run dies with the app; without this its question would look pending forever.
  db.run(
    "update asks set error = 'Horse quit before the agent answered' where answer is null and error is null",
  );

  const get = (key: string) =>
    db.query<{ value: string }, [string]>("select value from settings where key = ?").get(key)
      ?.value;
  const set = (key: string, value: string) =>
    db.run("insert or replace into settings (key, value) values (?, ?)", [key, value]);

  // The server's own view of the thread: unread until the user views its latest post.
  const isUnread = "json_extract(data, '$.last_viewed_at') < last_at";
  const columns = `data, space, settled, ${isUnread} as unread`;
  type Row = { data: string; space: Space; settled: number; unread: number };
  const filed = ({ data, space, settled, unread }: Row): Filed => ({
    data,
    space,
    settled: settled === 1,
    unread: unread === 1,
  });

  // A thread that got a new message comes back from wherever the user settled it.
  const saveThread = (server: string, { id, lastAt, data }: Stored) =>
    filed(
      db
        .query<Row, [string, string, number, string]>(
          `insert into threads (id, server, last_at, data) values (?, ?, ?, ?)
           on conflict (id) do update set
             settled = settled and excluded.last_at <= last_at,
             last_at = excluded.last_at,
             data = excluded.data
           returning ${columns}`,
        )
        .get(id, server, lastAt, data)!,
    );
  const horizon = (teamId: string) =>
    db
      .query<Horizon, [string]>("select before, at, synced from horizons where team_id = ?")
      .get(teamId) ?? undefined;
  const setHorizon = (teamId: string, { before, at, synced }: Horizon) =>
    db.run("insert or replace into horizons (team_id, before, at, synced) values (?, ?, ?, ?)", [
      teamId,
      before,
      at,
      synced,
    ]);

  return {
    saveThread,
    horizon,
    setHorizon,
    /** Files the thread; undefined when it isn't stored. */
    place: (id: string, { space, settled }: Place) => {
      const row = db
        .query<Row, [string, number, string]>(
          `update threads set space = ?, settled = ? where id = ? returning ${columns}`,
        )
        .get(space, settled ? 1 : 0, id);
      return row ? filed(row) : undefined;
    },
    /** Notes the user viewed the thread at `at`; undefined when it isn't stored. */
    read: (id: string, at: number) => {
      const row = db
        .query<Row, [number, string]>(
          `update threads set data = json_set(data, '$.last_viewed_at', ?) where id = ? returning ${columns}`,
        )
        .get(at, id);
      return row ? filed(row) : undefined;
    },
    /** Marks read every thread of the server but the ones the server still has unread. */
    readAllBut: (server: string, unreadIds: readonly string[]) =>
      db.run(
        `update threads set data = json_set(data, '$.last_viewed_at', last_at)
         where server = ? and ${isUnread} and id not in (select value from json_each(?))`,
        [server, JSON.stringify(unreadIds)],
      ),
    counts: (server: string): Counts =>
      Object.fromEntries(
        db
          .query<{ space: Space; n: number }, [string]>(
            `select space, count(*) as n from threads
             where server = ? and settled = 0 and ${isUnread} group by space`,
          )
          .all(server)
          .map(({ space, n }) => [space, n]),
      ),
    /**
     * A page of the threads filed at `place`, newest first; pass `cursor` back for the next.
     * Threads only get placed once stored, so every space but guest is whole here. The guest
     * space holds every thread nobody filed, so it pages the server back through `older`
     * while it reaches past what is stored.
     */
    threads: async (
      server: string,
      teamIds: readonly string[],
      { space, settled, cursor }: Place & { cursor?: string },
      older: Older,
    ): Promise<{ threads: Filed[]; cursor?: string }> => {
      const after: { at: number; id: string } = cursor
        ? JSON.parse(cursor)
        : { at: Number.MAX_SAFE_INTEGER, id: "" };
      for (;;) {
        // Teams with older threads on the server; one never paged has none stored yet.
        const open =
          space === "guest" && !settled
            ? teamIds
                .map((teamId) => ({ teamId, horizon: horizon(teamId) }))
                .filter((team) => team.horizon?.before !== null)
            : [];
        // Stored threads are complete down to the newest horizon; below it a team may have more.
        const edge = open.reduce<(typeof open)[number] | undefined>(
          (top, team) =>
            !top || (team.horizon?.at ?? Infinity) > (top.horizon?.at ?? Infinity) ? team : top,
          undefined,
        );
        const floor = edge ? (edge.horizon?.at ?? Number.MAX_SAFE_INTEGER) : 0;
        const rows = db
          .query<
            Row & { id: string; last_at: number },
            [string, Space, number, number, number, string, number]
          >(
            `select id, last_at, ${columns} from threads
             where server = ? and space = ? and settled = ? and last_at >= ? and (last_at, id) < (?, ?)
             order by last_at desc, id desc limit ?`,
          )
          .all(server, space, settled ? 1 : 0, floor, after.at, after.id, pageSize);
        const last = rows.at(-1);
        if (rows.length === pageSize || !edge)
          return {
            threads: rows.map(filed),
            cursor:
              rows.length === pageSize && last
                ? JSON.stringify({ at: last.last_at, id: last.id })
                : undefined,
          };
        const synced = edge.horizon?.synced ?? Date.now();
        // oxlint-disable-next-line no-await-in-loop -- each page starts where the last one ended
        const page = await older(edge.teamId, edge.horizon?.before ?? undefined);
        for (const thread of page.threads) saveThread(server, thread);
        setHorizon(edge.teamId, {
          before: page.before,
          at: Math.min(
            edge.horizon?.at ?? Number.MAX_SAFE_INTEGER,
            ...page.threads.map((t) => t.lastAt),
          ),
          synced,
        });
      }
    },
    settings: async (): Promise<Settings> => ({
      theme: (get("theme") as Theme | undefined) ?? "dark",
      debug: get("debug") === "true",
      // Saved comma separated, as String() writes an array.
      collapsed: (get("collapsed")?.split(",").filter(Boolean) ?? []) as Space[],
      server: get("server") ?? "",
      userAgent: get("userAgent") ?? "",
      ...noCookies,
      ...JSON.parse((await secrets.get(cookiesKey)) ?? "{}"),
    }),
    setPreferences: (preferences: Partial<Preferences>) => {
      for (const [key, value] of Object.entries(preferences)) set(key, String(value));
    },
    setConnection: async ({ server, userAgent, token, session, antibot }: Connection) => {
      set("server", server);
      set("userAgent", userAgent);
      if (token || session || antibot)
        await secrets.set({ ...cookiesKey, value: JSON.stringify({ token, session, antibot }) });
      else await secrets.delete(cookiesKey);
    },
    asks: () => {
      const rows = db
        .query<
          { message_id: string; question: string; answer: string | null; error: string | null },
          []
        >("select message_id, question, answer, error from asks order by id")
        .all();
      const asks: Record<string, Ask[]> = {};
      for (const { message_id, question, answer, error } of rows)
        (asks[message_id] ??= []).push({
          question,
          ...(answer !== null && { answer }),
          ...(error !== null && { error }),
        });
      return asks;
    },
    /** Saves the question before the agent runs, then its answer or failure. */
    ask: async (question: Question, agent: (question: Question) => Promise<string>) => {
      const { lastInsertRowid: id } = db.run(
        "insert into asks (thread_id, message_id, question) values (?, ?, ?)",
        [question.threadId, question.messageId, question.text],
      );
      try {
        const answer = await agent(question);
        db.run("update asks set answer = ? where id = ?", [answer, id]);
        return answer;
      } catch (error) {
        db.run("update asks set error = ? where id = ?", [String(error), id]);
        throw error;
      }
    },
  };
}
