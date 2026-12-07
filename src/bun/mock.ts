import type { Connection, Preferences, Settings } from "@domain/settings";
import {
  type Category,
  type Channel,
  type Counts,
  type Message,
  type MessagePage,
  type Place,
  type Profile,
  type Status,
  type Question,
  type Space,
  type SpaceChange,
  type Thread,
  type ThreadPage,
  type Upload,
  defaultSpaces,
  guest,
} from "@domain/thread";

const minutes = (n: number) => Date.now() - n * 60_000;
const message = (user: string, ago: number, text: string, extra?: Partial<Message>): Message => ({
  id: crypto.randomUUID(),
  user,
  username: user,
  at: minutes(ago),
  text,
  ...extra,
});
const chart =
  "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='120'><rect width='100%25' height='100%25' fill='%23888'/></svg>";

const team: Pick<
  Profile,
  "name" | "username" | "position" | "customStatus" | "email" | "timeZone"
>[] = [
  { name: "Alice Liddell", username: "alice" },
  { name: "Bob Builder", username: "bob" },
  {
    name: "Carol Danvers",
    username: "carol",
    position: "Acme | QA Engineer",
    email: "carol@example.com",
    timeZone: "Europe/Minsk",
    customStatus: { emoji: "palm_tree", text: "Holidays December 7-13th" },
  },
  { name: "Me Myself", username: "me" },
];

/** A posted message's files; images preview as themselves. */
const uploaded = (files: readonly Upload[] = []) =>
  files.map(({ name, data }) => ({
    id: crypto.randomUUID(),
    name,
    src: data.startsWith("data:image/") ? data : undefined,
  }));

type Mocked = {
  id: string;
  channel: string;
  messages: Message[];
  unread?: boolean;
};

const summary = ({ id, channel, messages, unread = false }: Mocked, place: Place) =>
  ({
    id,
    channel,
    ...place,
    unread,
    text: messages[0]?.text ?? "",
    replies: messages.length - 1,
    lastAt: messages.at(-1)?.at ?? 0,
  }) satisfies Thread;

/** An in-memory host for feature tests; the app talks to Mattermost. */
export function mockBackend(
  initial: Partial<Connection> = {
    server: "https://mock.example.com",
    token: "mock",
  },
) {
  // All unread, so opening one leaves the other two counted.
  const threads: Mocked[] = [
    {
      id: "t1",
      channel: "town-square",
      unread: true,
      messages: [
        message("alice", 50, "Anyone looked at why the nightly build is flaky?"),
        message("bob", 42, "Looks like the integration tests race on the db fixture."),
        message("ci-bot", 41.5, "", {
          bot: true,
          attachments: ["**Nightly build failed**\n\n3 of 120 tests failed in `fixtures/db.ts`."],
        }),
        message(
          "carol",
          41,
          "I checked the last 10 runs: 7 failures, all in `fixtures/db.ts` setup. The teardown isn't awaited.",
          {
            files: [
              { id: "f1", name: "failures.png", src: chart },
              { id: "f2", name: "nightly.log" },
            ],
            reactions: {
              "+1": ["alice", "bob"],
              eyes: ["dave"],
              tada: ["alice", "bob", "dave"],
              heart: ["erin"],
            },
          },
        ),
        message(
          "dave",
          33,
          "Same race as before: https://mock.example.com/team/pl/aaaaaaaaaaaaaaaaaaaaaaaaaa and https://mock.example.com/team/pl/bbbbbbbbbbbbbbbbbbbbbbbbbb",
          {
            quotes: [
              {
                id: "aaaaaaaaaaaaaaaaaaaaaaaaaa",
                user: "erin",
                at: minutes(20_000),
                text: "The db fixture teardown races the next suite's setup.",
                channel: "town-square",
              },
              {
                id: "bbbbbbbbbbbbbbbbbbbbbbbbbb",
                user: "bob",
                at: minutes(19_000),
                text: "Fixed by awaiting teardown in `afterAll`.",
                channel: "dev",
              },
            ],
          },
        ),
        message("alice", 32, "Nice, can you open a PR? cc @carol"),
      ],
    },
    {
      id: "t2",
      channel: "design",
      unread: true,
      messages: [
        message("carol", 1500, "Thread list on the right, messages on the left. Thoughts?"),
        message("dave", 1440, "Feels odd at first, but the reading area gets the prime spot."),
        message(
          "carol",
          1430,
          `Here's the layout:\n\`\`\`ts\nconst layout = { list: "right", reading: "left", ${Array.from({ length: 12 }, (_, i) => `slot${i}: "free"`).join(", ")} };\n\`\`\``,
        ),
        message(
          "dave",
          1420,
          `Release checklist:\n${Array.from({ length: 25 }, (_, i) => `${i + 1}. Check item ${i + 1}`).join("\n")}`,
        ),
      ],
    },
    {
      id: "t3",
      channel: "agents",
      unread: true,
      messages: [
        message("bob", 5000, "Who's writing the release notes for this week?"),
        message("dave", 4990, "On it, 14 PRs merged so far."),
      ],
    },
  ];

  // Direct message channels, with their top-level posts, and the replies to those by root id.
  const deploy = message("alice", 20, "Can you look at my deploy script?", {
    replies: 2,
    participants: [{ name: "me" }, { name: "alice" }],
    reactions: { eyes: ["me"] },
  });
  const people: { channel: Channel; posts: Message[] }[] = [
    {
      channel: { id: "dm-alice", name: "alice", lastAt: minutes(18) },
      posts: [message("alice", 90, "Lunch today?"), deploy],
    },
    {
      channel: { id: "dm-bob", name: "bob", lastAt: minutes(600) },
      posts: [message("bob", 600, "Thanks for the review!")],
    },
    {
      channel: { id: "dm-ci", name: "ci-bot", lastAt: minutes(5), bot: true },
      posts: [message("ci-bot", 5, "Nightly build failed", { bot: true })],
    },
  ];
  const replies: Record<string, Message[]> = {
    [deploy.id]: [
      deploy,
      message("me", 19, "Sure, which branch?"),
      message("alice", 18, "deploy-fix"),
    ],
  };

  let spaces: Space[] = [...defaultSpaces];
  const places: Record<string, Place> = {};
  const placeOf = (id: string) => places[id] ?? { space: guest, settled: false };

  let settings: Settings = {
    theme: "dark",
    debug: false,
    collapsed: [],
    hidden: [],
    hideEmpty: false,
    server: "",
    token: "",
    session: "",
    antibot: "",
    userAgent: "",
    ...initial,
  };

  let profile: Profile = {
    name: "Me Myself",
    username: "me",
    status: "online",
    customStatus: { emoji: "palm_tree", text: "On holiday" },
  };

  return {
    settings: async () => settings,
    setPreferences: async (preferences: Partial<Preferences>) => {
      settings = { ...settings, ...preferences };
    },
    connect: async (connection: Connection) => {
      settings = { ...settings, ...connection };
    },
    // Two per page, so the third thread loads on demand.
    threads: async ({
      space,
      settled,
      cursor,
    }: Place & { cursor?: string }): Promise<ThreadPage> => {
      const filed = threads.filter(
        (t) => placeOf(t.id).space === space && placeOf(t.id).settled === settled,
      );
      const from = Number(cursor ?? 0);
      const next = from + 2;
      return {
        threads: filed.slice(from, next).map((t) => summary(t, placeOf(t.id))),
        cursor: next < filed.length ? String(next) : undefined,
      };
    },
    place: async ({ threadId, ...place }: Place & { threadId: string }) => {
      const thread = threads.find((t) => t.id === threadId);
      if (!thread) throw new Error(`No thread ${threadId}`);
      places[threadId] = place;
      return summary(thread, place);
    },
    read: async ({ threadId }: { threadId: string }) => {
      const thread = threads.find((t) => t.id === threadId);
      if (!thread) throw new Error(`No thread ${threadId}`);
      thread.unread = false;
      return summary(thread, placeOf(threadId));
    },
    me: async () => profile,
    setStatus: async ({ status, dndUntil }: { status: Status; dndUntil?: number }) =>
      (profile = { ...profile, status, dndUntil }),
    clearCustomStatus: async () => (profile = { ...profile, customStatus: undefined }),
    logout: async () => {
      settings = { ...settings, token: "", session: "", antibot: "" };
    },
    spaces: async (change?: SpaceChange) => {
      if (change?.type === "add")
        spaces = [{ id: crypto.randomUUID(), name: change.name }, ...spaces];
      if (change?.type === "rename")
        spaces = spaces.map((s) => (s.id === change.id ? { ...s, name: change.name } : s));
      if (change?.type === "delete") {
        spaces = spaces.filter((s) => s.id !== change.id);
        for (const [id, place] of Object.entries(places))
          if (place.space === change.id) places[id] = { ...place, space: guest };
      }
      return spaces;
    },
    counts: async (): Promise<Counts> => {
      const counts: Record<string, number> = {};
      for (const t of threads) {
        const { space, settled } = placeOf(t.id);
        if (t.unread && !settled) counts[space] = (counts[space] ?? 0) + 1;
      }
      return counts;
    },
    people: async () => people.map((p) => p.channel),
    posts: async ({ channelId }: { channelId: string; cursor?: string }): Promise<MessagePage> => {
      const person = people.find((p) => p.channel.id === channelId);
      if (person) return { messages: person.posts };
      // shortcut: a channel shows its threads' root posts without reply counts; add them if a test needs them.
      const roots = threads.filter((t) => t.channel === channelId).map((t) => t.messages[0]!);
      if (roots.length === 0) throw new Error(`No channel ${channelId}`);
      return { messages: roots };
    },
    // Three per page, newest first, so the first thread's root post loads on demand.
    messages: async ({
      threadId,
      cursor,
    }: {
      threadId: string;
      cursor?: string;
    }): Promise<MessagePage> => {
      if (replies[threadId]) return { messages: replies[threadId] };
      const thread = threads.find((t) => t.id === threadId);
      if (!thread) throw new Error(`No thread ${threadId}`);
      const end = Number(cursor ?? thread.messages.length);
      const start = Math.max(0, end - 3);
      return {
        messages: thread.messages.slice(start, end),
        cursor: start > 0 ? String(start) : undefined,
      };
    },
    channels: async (): Promise<Category[]> => [
      {
        name: "Channels",
        channels: threads.map(({ channel, messages }) => ({
          id: channel,
          name: channel,
          lastAt: messages.at(-1)?.at ?? 0,
        })),
      },
    ],
    asks: async () => ({}),
    users: async (term: string) =>
      team.filter((u) =>
        [u.username, ...u.name.split(" ")].some((part) =>
          part.toLowerCase().startsWith(term.toLowerCase()),
        ),
      ),
    // Anyone posting is someone; the team just has fuller profiles.
    user: async (username: string): Promise<Profile> =>
      username === profile.username
        ? profile
        : {
            name: username,
            status: "away",
            ...team.find((u) => u.username === username),
            username,
          },
    reply: async ({
      threadId,
      text,
      files,
    }: {
      threadId: string;
      text: string;
      files?: readonly Upload[];
    }) => {
      const person = people.find((p) => p.channel.id === threadId);
      if (person) {
        const posted = message("me", 0, text, { files: uploaded(files) });
        person.posts = [...person.posts, posted];
        return posted;
      }
      const index = threads.findIndex((t) => t.id === threadId);
      const thread = threads[index];
      if (!thread) throw new Error(`No thread ${threadId}`);
      const posted = message("me", 0, text, { files: uploaded(files) });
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
