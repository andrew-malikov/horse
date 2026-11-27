import type { Message, Question, Thread } from "@domain/thread";

const minutes = (n: number) => Date.now() - n * 60_000;
const message = (user: string, ago: number, text: string): Message => ({
  id: crypto.randomUUID(),
  user,
  at: minutes(ago),
  text,
});

// shortcut: in-memory threads, replace with the Mattermost REST API when wiring a server.
export function mockBackend() {
  const threads: Thread[] = [
    {
      id: "t1",
      channel: "town-square",
      messages: [
        message("alice", 50, "Anyone looked at why the nightly build is flaky?"),
        message("bob", 42, "Looks like the integration tests race on the db fixture."),
        message(
          "carol",
          41,
          "I checked the last 10 runs: 7 failures, all in `fixtures/db.ts` setup. The teardown isn't awaited.",
        ),
        message("alice", 32, "Nice, can you open a PR?"),
      ],
    },
    {
      id: "t2",
      channel: "design",
      messages: [
        message("carol", 1500, "Thread list on the right, messages on the left. Thoughts?"),
        message("dave", 1440, "Feels odd at first, but the reading area gets the prime spot."),
      ],
    },
    {
      id: "t3",
      channel: "agents",
      messages: [
        message("bob", 5000, "Who's writing the release notes for this week?"),
        message("dave", 4990, "On it, 14 PRs merged so far."),
      ],
    },
  ];

  return {
    threads: async () => threads,
    reply: async ({ threadId, text }: { threadId: string; text: string }) => {
      const index = threads.findIndex((t) => t.id === threadId);
      const thread = threads[index];
      if (!thread) throw new Error(`No thread ${threadId}`);
      const posted = message("me", 0, text);
      threads[index] = { ...thread, messages: [...thread.messages, posted] };
      return posted;
    },
    ask: async ({ threadId, messageId, text }: Question) => {
      const asked = threads
        .find((t) => t.id === threadId)
        ?.messages.find((m) => m.id === messageId);
      if (!asked) throw new Error(`No message ${messageId}`);
      await new Promise((r) => setTimeout(r, 1500));
      return `You asked "${text}" about ${asked.user}'s message. A real agent would answer here.`;
    },
  };
}
