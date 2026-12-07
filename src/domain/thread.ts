export type Message = {
  readonly id: string;
  readonly user: string;
  /** The user's picture, as a data URI. */
  readonly avatar?: string;
  /** Epoch milliseconds. */
  readonly at: number;
  readonly text: string;
  /** Posted by a bot or an integration rather than a person. */
  readonly bot?: boolean;
  /** Cards bots and integrations attach to the text, each as markdown. */
  readonly attachments?: readonly string[];
  /** Images of the custom emoji the text and reactions use, as data URIs by name. */
  readonly emojis?: Readonly<Record<string, string>>;
  /** Attached files; `src` is the preview as a data URI, for files that have one. */
  readonly files?: readonly {
    readonly id: string;
    readonly name: string;
    readonly src?: string;
  }[];
  /** Who reacted with each emoji, by emoji name, in the order they were first used. */
  readonly reactions?: Readonly<Record<string, readonly string[]>>;
};

/** A private question to the agent about one message; never posted to the thread. */
export type Question = {
  readonly threadId: string;
  readonly messageId: string;
  readonly text: string;
};

/** The spaces the user files threads into, by id; new threads arrive in the guest space. */
export const spaces = {
  imbox: "Imbox",
  duty: "Duty",
  review: "Code review",
  project: "Project",
  consultation: "Consultation",
  guest: "Guest",
} as const;
export type Space = keyof typeof spaces;

/** Where a thread is filed: a space, and whether the user settled it there. Also names a thread list. */
export type Place = { readonly space: Space; readonly settled: boolean };

/** A Mattermost thread as the list shows it; its messages load when it is opened. */
export type Thread = Place & {
  readonly id: string;
  readonly channel: string;
  /** The channel's picture, as a data URI; only direct messages have one, the other user's. */
  readonly avatar?: string;
  /** The root post's text. */
  readonly text: string;
  /** Images of the custom emoji the text uses, as data URIs by name. */
  readonly emojis?: Readonly<Record<string, string>>;
  readonly replies: number;
  /** Epoch milliseconds of the latest post; 0 when the channel has none yet. */
  readonly lastAt: number;
  /** The user hasn't viewed the latest post yet, here or in another Mattermost client. */
  readonly unread: boolean;
};

/** How many unread threads each space holds, settled ones aside; a space with none is left out. */
export type Counts = Readonly<Partial<Record<Space, number>>>;

/** A section of the channel list, as the user arranged it on the server. */
export type Category = {
  readonly name: string;
  readonly channels: readonly Channel[];
};

/** One page of threads, newest first; pass `cursor` back for the next, absent on the last page. */
export type ThreadPage = {
  readonly threads: readonly Thread[];
  readonly cursor?: string;
};

/** One page of a thread's messages, oldest first; pass `cursor` back for the page before it, absent once the root post is in. */
export type MessagePage = {
  readonly messages: readonly Message[];
  readonly cursor?: string;
};

/** One question to the agent and its result; pending until answered or failed. */
export type Ask = {
  readonly question: string;
  readonly answer?: string;
  readonly error?: string;
};

/** The connected user, as their profile shows them. */
export type Profile = {
  readonly name: string;
  readonly username: string;
  /** As a data URI; absent when it fails to load. */
  readonly avatar?: string;
  readonly status: Status;
  /** Epoch milliseconds when Do Not Disturb ends; absent when it lasts until changed. */
  readonly dndUntil?: number;
  /** What the user says they are up to; absent when unset or expired. */
  readonly customStatus?: CustomStatus;
};

export type Status = "online" | "away" | "dnd" | "offline";

export type CustomStatus = {
  /** An emoji name, without colons. */
  readonly emoji: string;
  readonly text: string;
  /** Epoch milliseconds when it clears; absent when it stays until cleared. */
  readonly until?: number;
};

/** A channel the user is a member of, as the channel list shows it. */
export type Channel = {
  readonly id: string;
  readonly name: string;
  /** The channel's picture, as a data URI; only direct messages have one, the other user's. */
  readonly avatar?: string;
  /** Epoch milliseconds of the latest post. */
  readonly lastAt: number;
};
