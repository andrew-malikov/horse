import type { Connection, Preferences, Settings } from "@domain/settings";
import type {
  Ask,
  Counts,
  Message,
  MessagePage,
  Place,
  Profile,
  Status,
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
      /** The threads filed at the place, newest first, or the ones after `cursor`. */
      threads: { params: Place & { cursor?: string }; response: ThreadPage };
      /** Files the thread at the place; answers with the thread as filed. */
      place: { params: Place & { threadId: string }; response: Thread };
      /** Marks the thread read; answers with the thread as it now is. */
      read: { params: { threadId: string }; response: Thread };
      /** The connected user. */
      me: { params: void; response: Profile };
      /** Answers with the profile as it now is. */
      setStatus: {
        params: { status: Status; dndUntil?: number };
        response: Profile;
      };
      clearCustomStatus: { params: void; response: Profile };
      /** Forgets the login and disconnects. */
      logout: { params: void; response: void };
      /** Unread threads per space, across every thread stored. */
      counts: { params: void; response: Counts };
      /** Every channel the user is in, by category, all at once. */
      channels: { params: void; response: Category[] };
      /** The thread's newest messages, or the ones before `cursor`. */
      messages: {
        params: { threadId: string; cursor?: string };
        response: MessagePage;
      };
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
