import type { Connection, Preferences, Settings } from "@domain/settings";
import type {
  Ask,
  Counts,
  Message,
  MessagePage,
  Place,
  Question,
  Thread,
  ThreadPage,
  Category,
} from "@domain/thread";

/** What the view needs from the host; Electrobun in the app, Playwright in tests. */
export type Backend = {
  readonly settings: () => Promise<Settings>;
  readonly setPreferences: (preferences: Partial<Preferences>) => Promise<void>;
  readonly connect: (connection: Connection) => Promise<void>;
  readonly threads: (params: Place & { cursor?: string }) => Promise<ThreadPage>;
  readonly place: (params: Place & { threadId: string }) => Promise<Thread>;
  readonly read: (params: { threadId: string }) => Promise<Thread>;
  readonly counts: () => Promise<Counts>;
  readonly channels: () => Promise<Category[]>;
  readonly messages: (params: { threadId: string; cursor?: string }) => Promise<MessagePage>;
  readonly asks: () => Promise<Record<string, Ask[]>>;
  readonly reply: (params: { threadId: string; text: string }) => Promise<Message>;
  /** Resolves with the agent's answer, which may take minutes. */
  readonly ask: (question: Question) => Promise<string>;
  /** Hears threads and posts changing on the server; returns the unsubscribe. */
  readonly subscribe: (listener: (update: Update) => void) => () => void;
};

export type Update =
  | { type: "thread"; thread: Thread }
  | { type: "message"; threadId: string; message: Message };
