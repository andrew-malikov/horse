import type { Message, Question, Thread } from "@domain/thread";
import { assign, enqueueActions, fromPromise, setup } from "xstate";

type Reply = { threadId: string; text: string };

/** One question to the agent and its result; pending until answered or failed. */
export type Ask = { question: string; answer?: string; error?: string };

// Child id per message, so concurrent asks route their results back by id.
const askPrefix = "ask.";

export const appMachine = setup({
  types: {
    context: {} as {
      threads: Thread[];
      selectedId: string | null;
      pending: Reply | null;
      error: string | null;
      /** The user's private conversation with the agent about each message, keyed by message id. */
      asks: Record<string, readonly Ask[]>;
    },
    events: {} as
      | { type: "select"; threadId: string }
      | { type: "reply"; text: string }
      | { type: "ask"; messageId: string; text: string }
      | { type: `xstate.done.actor.${string}`; actorId: string; output: string }
      | { type: `xstate.error.actor.${string}`; actorId: string; error: unknown },
  },
  actors: {
    // Replaced via `.provide` with the host backend.
    threads: fromPromise<Thread[]>(async () => []),
    reply: fromPromise<Message, Reply>(async () => {
      throw new Error("No backend");
    }),
    ask: fromPromise<string, Question>(async () => {
      throw new Error("No backend");
    }),
  },
}).createMachine({
  id: "app",
  context: { threads: [], selectedId: null, pending: null, error: null, asks: {} },
  initial: "loading",
  on: {
    select: { actions: assign({ selectedId: ({ event }) => event.threadId }) },
    ask: {
      guard: ({ context, event }) =>
        context.selectedId !== null &&
        event.text.trim() !== "" &&
        !isPending(context.asks[event.messageId]),
      actions: enqueueActions(({ context, event, enqueue }) => {
        const text = event.text.trim();
        const conversation = [...(context.asks[event.messageId] ?? []), { question: text }];
        enqueue.assign({ asks: { ...context.asks, [event.messageId]: conversation } });
        enqueue.spawnChild("ask", {
          id: askPrefix + event.messageId,
          input: { threadId: context.selectedId!, messageId: event.messageId, text },
        });
      }),
    },
    "xstate.done.actor.ask.*": {
      actions: assign({
        asks: ({ context, event }) => settle(context.asks, event.actorId, { answer: event.output }),
      }),
    },
    "xstate.error.actor.ask.*": {
      actions: assign({
        asks: ({ context, event }) =>
          settle(context.asks, event.actorId, { error: String(event.error) }),
      }),
    },
  },
  states: {
    loading: {
      invoke: {
        src: "threads",
        onDone: {
          target: "ready",
          actions: assign({
            threads: ({ event }) => event.output,
            selectedId: ({ event }) => event.output[0]?.id ?? null,
          }),
        },
        onError: {
          target: "ready",
          actions: assign({ error: ({ event }) => String(event.error) }),
        },
      },
    },
    ready: {
      on: {
        reply: {
          guard: ({ context, event }) => context.selectedId !== null && event.text.trim() !== "",
          target: "sending",
          actions: assign({
            pending: ({ context, event }) => ({
              threadId: context.selectedId!,
              text: event.text.trim(),
            }),
            error: null,
          }),
        },
      },
    },
    sending: {
      invoke: {
        src: "reply",
        input: ({ context }) => context.pending!,
        onDone: {
          target: "ready",
          // The reply belongs to the thread it was sent from, even if the user moved on.
          actions: assign({
            threads: ({ context, event }) =>
              context.threads.map((t) =>
                t.id === context.pending!.threadId
                  ? { ...t, messages: [...t.messages, event.output] }
                  : t,
              ),
            pending: null,
          }),
        },
        onError: {
          target: "ready",
          actions: assign({ error: ({ event }) => String(event.error), pending: null }),
        },
      },
    },
  },
});

/** Waiting on the agent; only the latest question in a conversation can be. */
export const isPending = (conversation: readonly Ask[] | undefined) => {
  const last = conversation?.at(-1);
  return last !== undefined && last.answer === undefined && last.error === undefined;
};

function settle(
  asks: Record<string, readonly Ask[]>,
  actorId: string,
  result: Omit<Ask, "question">,
) {
  const messageId = actorId.slice(askPrefix.length);
  const conversation = asks[messageId];
  const last = conversation?.at(-1);
  if (!conversation || !last) return asks;
  return { ...asks, [messageId]: [...conversation.slice(0, -1), { ...last, ...result }] };
}
