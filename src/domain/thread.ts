export type Message = {
  readonly id: string;
  readonly user: string;
  /** Epoch milliseconds. */
  readonly at: number;
  readonly text: string;
  /** Images of the custom emoji the text uses, as data URIs by name. */
  readonly emojis?: Readonly<Record<string, string>>;
};

/** A private question to the agent about one message; never posted to the thread. */
export type Question = {
  readonly threadId: string;
  readonly messageId: string;
  readonly text: string;
};

/** A Mattermost thread as the list shows it; its messages load when it is opened. */
export type Thread = {
  readonly id: string;
  readonly channel: string;
  /** The root post's text. */
  readonly text: string;
  /** Images of the custom emoji the text uses, as data URIs by name. */
  readonly emojis?: Readonly<Record<string, string>>;
  readonly replies: number;
  /** Epoch milliseconds of the latest post. */
  readonly lastAt: number;
};

/** One page of threads, newest first; pass `cursor` back for the next, absent on the last page. */
export type ThreadPage = { readonly threads: readonly Thread[]; readonly cursor?: string };

/** One question to the agent and its result; pending until answered or failed. */
export type Ask = { readonly question: string; readonly answer?: string; readonly error?: string };
