import type { Connection, Preferences, Settings } from "@domain/settings";
import type {
  Ask,
  Message,
  MessagePage,
  Question,
  Thread,
  ThreadPage,
  Category,
} from "@domain/thread";

export type HorseRPC = {
  bun: {
    requests: {
      settings: { params: void; response: Settings };
      setPreferences: { params: Partial<Preferences>; response: void };
      /** Saves the connection and reconnects; rejects when the server refuses it. */
      connect: { params: Connection; response: void };
      threads: { params: { cursor?: string }; response: ThreadPage };
      /** Every channel the user is in, by category, all at once. */
      channels: { params: void; response: Category[] };
      /** The thread's newest messages, or the ones before `cursor`. */
      messages: { params: { threadId: string; cursor?: string }; response: MessagePage };
      /** The user's saved agent conversations, keyed by message id. */
      asks: { params: void; response: Record<string, Ask[]> };
      reply: { params: { threadId: string; text: string }; response: Message };
      ask: { params: Question; response: string };
    };
    messages: {};
  };
  webview: {
    requests: {};
    messages: {
      /** A thread changed or appeared on the server. */
      thread: Thread;
      /** A post arrived in a thread. */
      message: { threadId: string; message: Message };
    };
  };
};
