import type { Message, Question, Thread } from "@domain/thread";

/** What the view needs from the host; Electrobun in the app, Playwright in tests. */
export type Backend = {
  readonly threads: () => Promise<Thread[]>;
  readonly reply: (params: { threadId: string; text: string }) => Promise<Message>;
  /** Resolves with the agent's answer, which may take minutes. */
  readonly ask: (question: Question) => Promise<string>;
};
