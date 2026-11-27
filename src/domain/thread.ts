export type Message = {
  readonly id: string;
  readonly user: string;
  /** Epoch milliseconds. */
  readonly at: number;
  readonly text: string;
};

/** A private question to the agent about one message; never posted to the thread. */
export type Question = {
  readonly threadId: string;
  readonly messageId: string;
  readonly text: string;
};

/** A Mattermost thread: the root post and its replies, oldest first. */
export type Thread = {
  readonly id: string;
  readonly channel: string;
  readonly messages: readonly Message[];
};
