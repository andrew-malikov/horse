import type { Message, Question, Thread } from "@domain/thread";

export type HorseRPC = {
  bun: {
    requests: {
      threads: { params: void; response: Thread[] };
      reply: { params: { threadId: string; text: string }; response: Message };
      ask: { params: Question; response: string };
    };
    messages: {};
  };
  webview: { requests: {}; messages: {} };
};
