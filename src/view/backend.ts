import type { Connection, Preferences, Settings } from "@domain/settings";
import type {
  Ask,
  Counts,
  MentionUser,
  Message,
  MessagePage,
  Place,
  Profile,
  Status,
  Question,
  Space,
  SpaceChange,
  Thread,
  ThreadPage,
  Upload,
  Category,
  Channel,
} from "@domain/thread";

/** What the view needs from the host; Electrobun in the app, Playwright in tests. */
export type Backend = {
  readonly settings: () => Promise<Settings>;
  readonly setPreferences: (preferences: Partial<Preferences>) => Promise<void>;
  readonly connect: (connection: Connection) => Promise<void>;
  readonly threads: (params: Place & { cursor?: string }) => Promise<ThreadPage>;
  readonly place: (params: Place & { threadId: string }) => Promise<Thread>;
  readonly read: (params: { threadId: string }) => Promise<Thread>;
  readonly me: () => Promise<Profile>;
  readonly setStatus: (params: { status: Status; dndUntil?: number }) => Promise<Profile>;
  readonly clearCustomStatus: () => Promise<Profile>;
  readonly logout: () => Promise<void>;
  readonly spaces: (change?: SpaceChange) => Promise<Space[]>;
  readonly counts: () => Promise<Counts>;
  readonly channels: () => Promise<Category[]>;
  readonly people: () => Promise<Channel[]>;
  readonly posts: (params: { channelId: string; cursor?: string }) => Promise<MessagePage>;
  readonly messages: (params: { threadId: string; cursor?: string }) => Promise<MessagePage>;
  readonly asks: () => Promise<Record<string, Ask[]>>;
  /** `threadId` may be a direct message channel's, to post in the channel itself. */
  readonly reply: (params: {
    threadId: string;
    text: string;
    files?: readonly Upload[];
  }) => Promise<Message>;
  /** Resolves with the agent's answer, which may take minutes. */
  readonly ask: (question: Question) => Promise<string>;
  /** Users whose name or username starts with the term, for @mentions; members of the channel of conversation `id` first. */
  readonly users: (term: string, id: string) => Promise<MentionUser[]>;
  /** The user's profile as it now is, status included. */
  readonly user: (username: string) => Promise<Profile>;
  /** Hears threads and posts changing on the server; returns the unsubscribe. */
  readonly subscribe: (listener: (update: Update) => void) => () => void;
};

export type Update =
  | { type: "thread"; thread: Thread }
  | { type: "message"; threadId: string; message: Message };
