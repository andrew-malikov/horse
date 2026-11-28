import { Database } from "bun:sqlite";
import { secrets } from "bun";

import type { Connection, Preferences, Settings, Theme } from "@domain/settings";
import type { Ask, Question } from "@domain/thread";

// The session cookies live in the OS keychain, never in the database file.
const cookiesKey = { service: "dev.horse.app", name: "mattermost-cookies" };
type Cookies = Pick<Connection, "token" | "session" | "antibot">;
const noCookies: Cookies = { token: "", session: "", antibot: "" };

/** What Horse keeps across restarts: settings and the user's agent conversations. Threads stay in memory. */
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
  // An agent run dies with the app; without this its question would look pending forever.
  db.run(
    "update asks set error = 'Horse quit before the agent answered' where answer is null and error is null",
  );

  const get = (key: string) =>
    db.query<{ value: string }, [string]>("select value from settings where key = ?").get(key)
      ?.value;
  const set = (key: string, value: string) =>
    db.run("insert or replace into settings (key, value) values (?, ?)", [key, value]);

  return {
    settings: async (): Promise<Settings> => ({
      theme: (get("theme") as Theme | undefined) ?? "dark",
      debug: get("debug") === "true",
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
