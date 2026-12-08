import type { Connection, Preferences, Settings } from "@domain/settings";
import type {
  Ask,
  Counts,
  MentionTarget,
  MentionUser,
  Message,
  MessagePage,
  Place,
  Profile,
  Reply,
  Status,
  Question,
  Space,
  SpaceChange,
  Thread,
  ThreadPage,
  Category,
  ChannelMute,
} from "@domain/thread";

/** What the view needs from the host; Electrobun in the app, Playwright in tests. */
export type Backend = {
  readonly settings: () => Promise<Settings>;
  readonly setPreferences: (preferences: Partial<Preferences>) => Promise<void>;
  readonly connect: (connection: Connection) => Promise<void>;
  readonly threads: (params: Place & { cursor?: string }) => Promise<ThreadPage>;
  readonly place: (params: Place & { threadId: string }) => Promise<Thread>;
  readonly read: (params: { threadId: string }) => Promise<Thread | null>;
  readonly me: () => Promise<Profile>;
  readonly setStatus: (params: { status: Status; dndUntil?: number }) => Promise<Profile>;
  readonly clearCustomStatus: () => Promise<Profile>;
  readonly logout: () => Promise<void>;
  readonly spaces: (change?: SpaceChange) => Promise<Space[]>;
  readonly counts: () => Promise<Counts>;
  readonly channels: () => Promise<Category[]>;
  readonly setChannelMuted: (params: ChannelMute) => Promise<void>;
  readonly viewChannel: (params: { channelId: string }) => Promise<void>;
  readonly posts: (params: { channelId: string; cursor?: string }) => Promise<MessagePage>;
  readonly messages: (params: { threadId: string; cursor?: string }) => Promise<MessagePage>;
  readonly asks: () => Promise<Record<string, Ask[]>>;
  readonly canSchedule: () => Promise<boolean>;
  /** Returns the posted message, or null when Mattermost accepted it for later. */
  readonly reply: (params: Reply) => Promise<Message | null>;
  /** Resolves with the agent's answer, which may take minutes. */
  readonly ask: (question: Question) => Promise<string>;
  /** Users whose name or username starts with the term, for @mentions; members of the channel of conversation `id` first. */
  readonly users: (term: string, id: string) => Promise<MentionUser[]>;
  /** Current details for a person or group by @handle. */
  readonly mention: (handle: string) => Promise<MentionTarget>;
  /** Hears threads and posts changing on the server; returns the unsubscribe. */
  readonly subscribe: (listener: (update: Update) => void) => () => void;
};

export type Update =
  | { type: "thread"; thread: Thread }
  | { type: "message"; threadId: string; message: Message }
  | { type: "channelsChanged" };
