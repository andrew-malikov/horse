import { meetingDates, type Recurrence } from "@domain/recurrence";
import type { ScheduledList, ScheduleChange } from "@domain/scheduled";
import {
  gitlabServer,
  reviewRequest,
  type GitLabSettings,
  type ReviewPreset,
  type ReviewRequest,
} from "@domain/reviews";
import type { InboxRequest } from "@domain/mail";
import { originalPreview } from "@domain/file";
import {
  emptyHistory,
  recentHistory,
  type HistoryRequest,
  type NotificationHistory,
} from "@domain/notifications";
import type {
  CalendarEvent,
  CalendarRange,
  GuestSearch,
  MeetingChange,
  MeetingDraft,
} from "@domain/calendar";
import type { Connection, Preferences, Settings } from "@domain/settings";
import { parseMeetingLink } from "@domain/meeting";
import {
  searchQuery,
  type SearchResponse,
  type SearchResult,
  type SearchTarget,
  type SearchValueQuery,
} from "@domain/search";
import {
  type Category,
  type Channel,
  type ChannelMute,
  type ChatDestination,
  type DraftRequest,
  type FileDownload,
  type MentionTarget,
  type Message,
  type MessagePage,
  type Place,
  type ThreadPlacement,
  type PostAction,
  type CustomStatusChange,
  type Profile,
  type SaveMessages,
  type SavedMessagePage,
  type SavedDraft,
  type Status,
  type Question,
  type Space,
  type SpaceRule,
  type SpaceChange,
  type SpaceCounts,
  type Thread,
  type ThreadPage,
  type Upload,
  defaultSpaces,
  moveSpace,
  guest,
  parseChatLink,
  quoteForLink,
} from "@domain/thread";

const minutes = (n: number) => Date.now() - n * 60_000;
const message = (user: string, ago: number, text: string, extra?: Partial<Message>): Message => ({
  id: crypto.randomUUID(),
  user,
  username: user,
  customStatus: team.find((person) => person.username === user)?.customStatus,
  at: minutes(ago),
  text,
  ...extra,
});
const chart =
  "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='320' height='120'><rect width='100%25' height='100%25' fill='%23888'/></svg>";
const customReaction = { name: "ship_it", src: chart };

const team: Pick<
  Profile,
  "name" | "username" | "avatar" | "position" | "customStatus" | "email" | "timeZone" | "onVacation"
>[] = [
  { name: "Alice Liddell", username: "alice", avatar: chart },
  { name: "Bob Builder", username: "bob" },
  {
    name: "Carol Danvers",
    username: "carol",
    position: "Acme | QA Engineer",
    email: "carol@example.com",
    onVacation: true,
    timeZone: "Europe/Minsk",
    customStatus: {
      emoji: "pepe-dance",
      emojiSrc: chart,
      text: "Holidays December 7-13th",
      until: Date.now() + 86_400_000,
    },
  },
  { name: "Me Myself", username: "me" },
];

/** Uploaded files already have local data URLs. */
const uploaded = (files: readonly Upload[] = []) =>
  files.map(({ name, data }) => {
    const kind = originalPreview(name, data.slice(5, data.indexOf(",")));
    return {
      id: crypto.randomUUID(),
      name,
      kind,
      src: kind || data.startsWith("data:image/") ? data : undefined,
    };
  });

type Mocked = {
  id: string;
  channel: string;
  messages: Message[];
  unread?: boolean;
  replyMentions?: number;
};

function summary({ id, channel, messages, unread = false }: Mocked, place: Place): Thread {
  const root = messages[0];
  const last = messages.at(-1);
  return {
    id,
    channel,
    ...place,
    unread,
    lastViewedAt: (unread ? root : last)?.at,
    rootAuthorId: root?.username,
    text: root?.text ?? "",
    replies: messages.length - 1,
    lastAt: last?.at ?? 0,
  };
}

function updatePost(post: Message, action: Exclude<PostAction, { type: "delete" }>): Message {
  if (action.type === "edit") return { ...post, edited: true, text: action.text };
  if (action.type === "button") {
    const text = action.selectedOption ? "Queued for " + action.selectedOption : "Build queued";
    return { ...post, attachments: [{ text }] };
  }

  const { emoji, active } = action;
  const reactions = { ...post.reactions };
  const users = (reactions[emoji] ?? []).filter((name) => name !== "me");
  const mine = (post.myReactions ?? []).filter((name) => name !== emoji);
  if (active) {
    users.push("me");
    mine.push(emoji);
  }
  if (users.length) reactions[emoji] = users;
  else delete reactions[emoji];
  const emojis =
    active && emoji === customReaction.name
      ? { ...post.emojis, [emoji]: customReaction.src }
      : post.emojis;
  return { ...post, reactions, myReactions: mine, emojis };
}

/** An in-memory host for feature tests; the app talks to Mattermost. */
export function mockBackend(
  initial: Partial<Connection> = {
    server: "https://mock.example.com",
    token: "mock",
  },
  { followDesign = true, threads: seed }: { followDesign?: boolean; threads?: Mocked[] } = {},
) {
  const designThreadId = "e".repeat(26);
  const designReplyId = "f".repeat(26);
  const designReply = "Feels odd at first, but the reading area gets the prime spot.";
  // All unread, so opening one leaves the other two counted.
  const threads: Mocked[] = seed ?? [
    {
      id: "t1",
      channel: "town-square",
      unread: true,
      messages: [
        message("alice", 50, "Anyone looked at why the nightly build is flaky?", {
          id: "t1",
          channelId: "town-square",
          attachments: [
            {
              text: `[Design channel](/team/channels/design) · [Design thread](/team/threads/${designThreadId})\n\n[Design reply](https://mock.example.com/team/pl/${designReplyId})`,
            },
          ],
          quotes: [
            {
              id: designReplyId,
              origin: "https://mock.example.com",
              channelId: "design",
              user: "Dave",
              username: "dave",
              text: designReply,
              channel: "design",
            },
          ],
        }),
        message("bob", 42, "Looks like the integration tests race on the db fixture."),
        message("ci-bot", 41.5, "", {
          bot: true,
          attachments: [
            {
              text: "**Nightly build failed**\n\n3 of 120 tests failed in `fixtures/db.ts`.",
              actions: [
                { id: "retry", name: ":arrows_counterclockwise: Retry build" },
                {
                  id: "target",
                  name: "Build target",
                  options: [
                    { text: "Mac", value: "darwin" },
                    { text: "Linux", value: "linux" },
                  ],
                },
              ],
            },
          ],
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
              tada: ["alice", "bob", "dave", "carol", "erin"],
              heart: ["erin"],
            },
          },
        ),
        message(
          "dave",
          33,
          "Same race as before: https://mock.example.com/team/pl/aaaaaaaaaaaaaaaaaaaaaaaaaa?from=thread\n\nAnd [the fix](https://mock.example.com/team/pl/bbbbbbbbbbbbbbbbbbbbbbbbbb)\n\nSee also https://mock.example.com/team/pl/cccccccccccccccccccccccccc?from=thread#reply or https://mock.example.com/team/pl/ddddddddddddddddddddddddddd?from=thread#reply",
          {
            quotes: [
              {
                id: "aaaaaaaaaaaaaaaaaaaaaaaaaa",
                origin: "https://mock.example.com",
                user: "Erin",
                username: "erin",
                text: "The db fixture teardown races the next suite's setup.",
                channel: "town-square",
              },
              {
                id: "bbbbbbbbbbbbbbbbbbbbbbbbbb",
                origin: "https://mock.example.com",
                user: "Bob Builder",
                username: "bob",
                text: "Fixed by awaiting teardown in `afterAll`.",
                channel: "dev",
              },
              {
                id: "cccccccccccccccccccccccccc",
                origin: "https://mock.example.com",
                unavailable: "forbidden",
              },
              {
                id: "ddddddddddddddddddddddddddd",
                origin: "https://mock.example.com",
                unavailable: "not-found",
              },
            ],
          },
        ),
        message("alice", 32, "Nice, can you open a PR? cc @carol"),
      ],
    },
    {
      id: designThreadId,
      channel: "design",
      unread: true,
      replyMentions: 1,
      messages: [
        message("carol", 1500, "Thread list on the right, messages on the left. Thoughts?", {
          id: designThreadId,
        }),
        message("dave", 1440, designReply, { id: designReplyId }),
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
        message("bob", 5000, "Who's writing the release notes for this week?", { id: "t3" }),
        message("dave", 4990, "On it, 14 PRs merged so far."),
      ],
    },
  ];

  // Direct message channels, with their top-level posts, and the replies to those by root id.
  const deploy = message("alice", 20, "Can you look at my deploy script?", {
    replies: 2,
    participants: [{ name: "me" }, { name: "alice" }],
    reactions: { eyes: ["me"] },
    myReactions: ["eyes"],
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
      channel: { id: "dm-ci", name: "ci-bot", lastAt: minutes(5) },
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
  const searchThreads = () => [
    ...threads,
    ...people.flatMap(({ channel, posts }) =>
      posts.map((post) => ({
        id: post.id,
        channel: channel.id,
        messages: replies[post.id] ?? [post],
      })),
    ),
  ];

  function searchMessages(term: string, terms: string[]) {
    const inChannel = /(?:^|\s)in:\s*([^\s]+)/.exec(term)?.[1];
    const results: SearchResult[] = [];
    for (const thread of searchThreads()) {
      if (inChannel && thread.channel !== inChannel) continue;
      for (const post of thread.messages) {
        const label = [post.text, ...(post.attachments ?? []).map(({ text }) => text)]
          .filter(Boolean)
          .join("\n\n");
        const lower = label.toLowerCase();
        if (!terms.every((word) => lower.includes(word))) continue;
        const author = team.find((user) => user.username === post.username);
        results.push({
          kind: "message",
          id: post.id,
          label,
          at: post.at,
          author: author?.name ?? post.user,
          avatar: author?.avatar ?? post.avatar,
          channel: thread.channel,
        });
      }
    }
    return results;
  }

  const pending: ScheduledList["items"] = [];
  let rules: SpaceRule[] = [];
  let presets: ReviewPreset[] = [];
  let spaces: Space[] = [...defaultSpaces];
  const viewed = new Map<string, number>();
  const interactions = new Map<string, number>();
  const places: Record<string, Place> = {};
  for (const { id } of threads) {
    if (id !== designThreadId || followDesign) places[id] = { space: guest, settled: false };
  }
  const trackedThreads = (): Mocked[] => searchThreads().filter((t) => places[t.id]);
  const channelMentions: Record<string, number> = { design: 1 };
  let categoryOrder: string[] = [];
  const mutedChannels = new Set<string>();
  const settlements = new Set<string>();
  const opens = new Map<string, number>();
  const saved = new Set(["t1", designReplyId]);
  const histories = new Map<string, NotificationHistory>();
  const drafts = new Map<string, SavedDraft>();
  const placeOf = (id: string) => places[id] ?? { space: guest, settled: false };

  let settings: Settings = {
    adapters: { codex: true, claude: true },
    theme: "dark",
    notificationsMuted: false,
    sounds: true,
    debug: false,
    collapsed: [],
    collapsedChannelCategories: [],
    unmutedChannelsOnly: false,
    channelOrder: [],
    hidden: [],
    settledSpaces: [],
    hideEmpty: false,
    showRecentPeople: true,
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

  type Event = CalendarEvent & { notes: string; guests: string[] };
  const events: Event[] = [];
  const series: (Event & { recurrence: Recurrence })[] = [];
  function calendarEvents({ start, end }: CalendarRange) {
    const result = events.filter((event) => event.start < end && event.end > start);
    for (const item of series) {
      for (const at of meetingDates(item.start, item.recurrence, Infinity, end)) {
        const until = at + (item.end - item.start);
        if (until > start) result.push({ ...item, id: item.id + ":" + at, start: at, end: until });
      }
    }
    return result;
  }
  const contacts = team.map(({ name, username }) => ({
    name,
    username,
    email: username + "@example.com",
  }));
  let email = "";
  const readMail = new Set<string>();
  return {
    inbox: async (params: InboxRequest) => {
      if (params === "disconnect") email = "";
      else if (params.login) email = params.login.email;
      if (!email) return null;
      return {
        email,
        messages: ["Planning notes", "Design review"].map((subject, index) => ({
          id: String(index),
          subject,
          sender: "Alice",
          address: "alice@ozon.ru",
          received: "2026-04-14T10:00:00Z",
          unread: !readMail.has(String(index)),
          attachments: false,
        })),
      };
    },
    markMailRead: async (id: string) => {
      readMail.add(id);
    },
    mailPreview: async (id: string) =>
      id === "0"
        ? {
            html: true,
            content:
              '<p>Here is the <strong>agenda.</strong></p><a href="https://example.org/agenda">View agenda</a>',
          }
        : { html: false, content: "Review the new designs." },
    calendarEvents: async (range: CalendarRange) => calendarEvents(range),
    calendarDetails: async ({ id }: { id: string }) => {
      const event =
        events.find((item) => item.id === id) ??
        series.find((item) => item.id === id.split(":")[0]);
      return {
        organizer: { name: profile.name, username: profile.username },
        description: event?.notes ?? "",
        recurring: event?.recurring,
        attendees: contacts.filter((contact) => event?.guests.includes(contact.email)),
      };
    },
    respondToEvent: async () => {
      throw new Error("You organize this meeting.");
    },
    calendarGuests: async ({ query }: GuestSearch) =>
      contacts.filter((person) => person.name.toLowerCase().includes(query.toLowerCase())),
    rescheduleMeeting: async ({ id, changeKey, start, end }: MeetingChange) => {
      const item = events.find((event) => event.id === id && event.changeKey === changeKey);
      if (!item?.hosting || item.cancelled) throw new Error("Meeting unavailable.");
      Object.assign(item, { start, end, changeKey: crypto.randomUUID() });
    },
    scheduleMeeting: async ({ recurrence, ...draft }: MeetingDraft) => {
      const event = { ...draft, id: crypto.randomUUID(), hosting: true, recurring: !!recurrence };
      if (recurrence) series.push({ ...event, recurrence });
      else events.push({ ...event, changeKey: crypto.randomUUID() });
    },
    savedIds: async () => [...saved],
    setSaved: async ({ ids, saved: active }: SaveMessages) => {
      for (const id of ids) {
        if (active) saved.add(id);
        else saved.delete(id);
      }
    },
    savedMessages: async (offset: number): Promise<SavedMessagePage> => {
      const messages = searchThreads()
        .flatMap((thread) =>
          thread.messages
            .filter((post) => saved.has(post.id))
            .map(({ id, user, at, text, emojis }) => ({
              id,
              user,
              at,
              text,
              emojis,
              channel: thread.channel,
            })),
        )
        .sort((a, b) => b.at - a.at);
      return {
        messages: messages.slice(offset, offset + 1),
        nextOffset: offset + 1 < messages.length ? offset + 1 : undefined,
      };
    },
    settings: async () => settings,
    setMRApproval: async () => {},
    previewMR: async (_href: string) => ({
      title: "Example merge request",
      files: "3",
      lines: { added: 28, removed: 7 },
      pipeline: "success",
      approvals: 2,
    }),
    gitlab: async ({ server }: GitLabSettings) => {
      settings = { ...settings, gitlabServer: gitlabServer(server) };
    },
    reviews: (request: ReviewRequest) =>
      reviewRequest(
        request,
        presets,
        (next) => {
          presets = next;
        },
        settings.gitlabServer ?? "",
        async () => "Example merge request",
      ),
    setPreferences: async (preferences: Partial<Preferences>) => {
      settings = { ...settings, ...preferences };
    },
    signIn: async (server: string) => ({
      server,
      token: "signed-in",
      session: "",
      antibot: "",
      userAgent: "",
    }),
    connect: async (connection: Connection) => {
      settings = { ...settings, ...connection };
    },
    // Two per page, so the third thread loads on demand.
    threads: async ({
      space,
      settled,
      cursor,
    }: Place & { cursor?: string }): Promise<ThreadPage> => {
      const filed = trackedThreads().filter(
        (t) => placeOf(t.id).space === space && placeOf(t.id).settled === settled,
      );
      filed.sort((a, b) => Number(!!placeOf(b.id).pinned) - Number(!!placeOf(a.id).pinned));
      const from = Number(cursor ?? 0);
      const next = from + 2;
      const page = filed.slice(from, next);
      if (!cursor && !settled) {
        const owner = JSON.stringify([
          URL.parse(settings.server)?.origin ?? settings.server,
          profile.id ?? profile.username,
        ]);
        for (const thread of filed.slice(next)) {
          const draft = drafts.get(JSON.stringify([owner, thread.id]));
          if (draft?.state || draft?.files.length) page.push(thread);
        }
      }
      return {
        threads: page.map((t) => summary(t, placeOf(t.id))),
        cursor: next < filed.length ? String(next) : undefined,
      };
    },
    place: async ({ threadId, space, settled, keepOpen, pinned, follow }: ThreadPlacement) => {
      const thread = searchThreads().find((t) => t.id === threadId);
      if (!thread || (!follow && !places[threadId])) throw new Error(`No thread ${threadId}`);
      if (settled) settlements.add(threadId);
      else settlements.delete(threadId);
      places[threadId] = {
        space,
        settled,
        pinned: pinned ?? placeOf(threadId).pinned,
        keepOpen: keepOpen ?? placeOf(threadId).keepOpen,
      };
      return summary(thread, places[threadId]);
    },
    read: async ({ threadId }: { threadId: string }) => {
      const thread = threads.find((t) => t.id === threadId);
      if (!thread?.unread) return null;
      thread.unread = false;
      return summary(thread, placeOf(threadId));
    },
    me: async () => profile,
    setStatus: async ({ status, dndUntil }: { status: Status; dndUntil?: number }) =>
      (profile = { ...profile, status, dndUntil }),
    setCustomStatus: async ({ status, availability }: CustomStatusChange) => {
      profile = { ...profile, customStatus: status };
      if (availability) {
        profile = {
          ...profile,
          status: availability,
          dndUntil: availability === "dnd" ? status?.until : undefined,
        };
      }
      return profile;
    },
    logout: async () => {
      settings = { ...settings, token: "", session: "", antibot: "" };
    },
    routingOptions: async () => ({
      models: [{ value: "sonnet", name: "Sonnet" }],
      efforts: [],
    }),
    routingHistory: async () => [],
    spaceRules: async (next?: SpaceRule[]) => {
      if (next) rules = next;
      return rules;
    },
    spaces: async (change?: SpaceChange) => {
      if (!change) return spaces;
      switch (change.type) {
        case "move":
          moveSpace(spaces, change.id, change.target);
          break;
        case "add":
          spaces = [
            {
              id: crypto.randomUUID(),
              name: change.name,
              description: change.description,
              tags: change.tags,
              aiEnabled: change.aiEnabled,
            },
            ...spaces,
          ];
          break;
        case "describe":
        case "rename":
          spaces = spaces.map((space) => {
            if (space.id !== change.id) return space;
            if (change.type === "rename") return { ...space, name: change.name };
            return {
              ...space,
              description: change.description,
              tags: change.tags ?? space.tags,
              aiEnabled: change.aiEnabled,
            };
          });
          break;
        case "delete":
          rules = rules.filter((rule) => rule.spaceId !== change.id);
          spaces = spaces.filter((s) => s.id !== change.id);
          for (const [id, place] of Object.entries(places))
            if (place.space === change.id) places[id] = { ...place, space: guest };
          break;
      }
      return spaces;
    },
    counts: async (): Promise<SpaceCounts> => {
      const counts: Record<
        string,
        {
          open: number;
          settled: number;
          unread: number;
          mentions: number;
        }
      > = {};
      for (const t of trackedThreads()) {
        const { space, settled } = placeOf(t.id);
        const count = (counts[space] ??= { open: 0, settled: 0, unread: 0, mentions: 0 });
        if (settled) {
          count.settled++;
          continue;
        }
        count.open++;
        if (t.unread) {
          count.unread++;
          count.mentions += t.replyMentions ?? 0;
        }
      }
      return counts;
    },
    posts: async ({ channelId }: { channelId: string; cursor?: string }): Promise<MessagePage> => {
      const person = people.find((p) => p.channel.id === channelId);
      if (person)
        return {
          messages: person.posts.map((post) => {
            const thread = replies[post.id];
            return thread ? Object.assign({}, post, { replies: thread.length - 1 }) : post;
          }),
        };
      const roots = threads
        .filter((t) => t.channel === channelId)
        .map(({ messages }) => Object.assign({}, messages[0]!, { replies: messages.length - 1 }));
      if (roots.length === 0) throw new Error(`No channel ${channelId}`);
      return { messages: roots };
    },
    trackAuthors: () => {},
    watchAuthor: () => () => {},
    latestReply: async (id: string) =>
      searchThreads()
        .find((t) => t.id === id)
        ?.messages.at(-1)?.text ?? "",
    // Three per page, newest first, so the first thread's root post loads on demand.
    messages: async ({
      threadId,
      cursor,
    }: {
      threadId: string;
      cursor?: string;
    }): Promise<MessagePage> => {
      if (replies[threadId])
        return {
          messages: replies[threadId],
          thread: {
            rootAuthorId: replies[threadId][0]?.username,
            replies: replies[threadId].length - 1,
            place: places[threadId],
          },
        };
      const thread = threads.find((t) => t.id === threadId);
      if (!thread) {
        const post = people.flatMap(({ posts }) => posts).find(({ id }) => id === threadId);
        if (post) {
          replies[threadId] = [post];
          return {
            messages: replies[threadId],
            thread: { rootAuthorId: post.username, replies: 0 },
          };
        }
        throw new Error(`No thread ${threadId}`);
      }
      const end = Number(cursor ?? thread.messages.length);
      const start = Math.max(0, end - 3);
      return {
        messages: thread.messages
          .slice(start, end)
          .map((post) => Object.assign({ channelId: thread.channel }, post)),
        cursor: start > 0 ? String(start) : undefined,
        thread: {
          rootAuthorId: thread.messages[0]?.username,
          replies: thread.messages.length - 1,
          place: places[threadId],
        },
      };
    },
    channels: async (): Promise<Category[]> =>
      [
        {
          name: "Channels",
          channels: threads.map(({ channel, messages, unread, replyMentions = 0 }) => ({
            id: channel,
            name: channel,
            header: channel === "design" ? "[Board](https://example.com/board)" : undefined,
            slug: channel === "design" ? "design-team" : channel,
            kind: "Public channel",
            teamSlug: "team",
            lastViewedAt: viewed.get(channel),
            lastAt: Math.max(messages.at(-1)?.at ?? 0, interactions.get(channel) ?? 0),
            unread: !!channelMentions[channel],
            mentions: (channelMentions[channel] ?? 0) + (unread ? replyMentions : 0),
            muted: mutedChannels.has(channel),
          })),
        },
        {
          name: "Direct Messages",
          channels: people.map(({ channel }) => ({
            ...channel,
            customStatus: team.find((user) => user.username === channel.name)?.customStatus,
            teamSlug: "team",
            lastViewedAt: viewed.get(channel.id),
            lastAt: Math.max(channel.lastAt, interactions.get(channel.id) ?? 0),
            direct: true,
            kind: "Direct message",
            mentions: 0,
            muted: mutedChannels.has(channel.id),
          })),
        },
      ].sort((a, b) => categoryOrder.indexOf(a.name) - categoryOrder.indexOf(b.name)),
    reorderCategories: async (names: string[]) => {
      categoryOrder = names;
    },
    setChannelMuted: async ({ channelId, muted }: ChannelMute) => {
      if (muted) mutedChannels.add(channelId);
      else mutedChannels.delete(channelId);
    },
    recordThreadOpen: async (id: string) => {
      const count = opens.get(id) ?? 0;
      opens.delete(id);
      opens.set(id, count + 1);
    },
    recentlySettled: async (space: string) =>
      [...settlements]
        .reverse()
        .filter((id) => placeOf(id).space === space && placeOf(id).settled)
        .slice(0, 3)
        .map((id) =>
          summary(
            searchThreads().find((t) => t.id === id)!,
            placeOf(id),
          ),
        ),
    frequentThreads: async () =>
      [...opens]
        .reverse()
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .flatMap(([id]) => threads.filter((t) => t.id === id).map((t) => summary(t, placeOf(id)))),
    viewChannel: async ({ channelId }: { channelId: string }) => {
      viewed.set(channelId, Date.now());
      delete channelMentions[channelId];
    },
    asks: async () => ({}),
    notificationHistory: async ({ owner, history }: HistoryRequest) => {
      const recent = recentHistory(history ?? histories.get(owner) ?? emptyHistory);
      histories.set(owner, recent);
      return recent;
    },
    listDrafts: async (owner: string) =>
      [...drafts].reverse().flatMap(([key, { state, files }]) => {
        const [account, id] = JSON.parse(key);
        return owner === account && (state || files.length)
          ? [{ id, state: state ?? null, filenames: files.map((file) => file.name) }]
          : [];
      }),
    draft: async ({ owner, id, patch }: DraftRequest) => {
      const key = JSON.stringify([owner, id]);
      const before = drafts.get(key);
      if (!patch) return before ?? null;
      const { state = before?.state, files = before?.files ?? [] } = patch;
      drafts.set(key, { state: state ?? undefined, files });
      return null;
    },
    submitDialog: async () => ({}),
    postAction: async (action: PostAction) => {
      const collections = [
        ...people.map(({ posts }) => posts),
        ...Object.values(replies),
        ...threads.map(({ messages }) => messages),
      ];
      for (const messages of collections) {
        const index = messages.findIndex((post) => post.id === action.id);
        const post = messages[index];
        if (!post) continue;
        if (action.type === "delete") messages.splice(index, 1);
        else messages[index] = updatePost(post, action);
      }
    },
    meetingRoom: async (href: string) => {
      const meeting = parseMeetingLink(href);
      if (!meeting) throw new Error("Invalid MeetZone link.");
      return { server: "https://chatzone.o3t.ru", token: "meeting.room.fixture", moderator: true };
    },
    requestScreenAccess: async () => true,
    meetingAction: async () => ({ messages: [] }),
    resolveLink: async (href: string): Promise<ChatDestination> => {
      const link = parseChatLink(href, settings.server);
      if (!link) throw new Error("Expected a link to this Mattermost server.");
      if ("postId" in link) {
        const thread = threads.find((t) => t.messages.some((m) => m.id === link.postId));
        if (!thread) throw new Error("The linked message is unavailable.");
        return {
          kind: "thread",
          id: thread.id,
          name: `~${thread.channel}`,
          messageId: link.postId,
        };
      }
      if (link.direct) {
        const person = people.find(
          ({ channel }) => channel.id === link.name || `@${channel.name}` === link.name,
        );
        if (person)
          return { kind: "channel", id: person.channel.id, name: `@${person.channel.name}` };
      } else if (threads.some(({ channel }) => channel === link.name)) {
        return { kind: "channel", id: link.name, name: `~${link.name}` };
      }
      throw new Error("The linked channel is unavailable.");
    },
    search: async (query: string): Promise<SearchResponse> => {
      const raw = query.trim().toLowerCase();
      const { messagesOnly, terms, scope, directoryTerm } = searchQuery(raw);
      const term = scope ? directoryTerm.replace(/^[@~]/, "") : raw;
      if (!term) return { results: [], incomplete: false };
      const results = scope ? [] : searchMessages(term, terms);
      if (messagesOnly && !scope) return { results, incomplete: false };
      if (scope !== ":user") {
        for (const name of new Set(threads.map(({ channel }) => channel))) {
          if (name.toLowerCase().includes(term))
            results.push({ kind: "channel", id: name, label: name });
        }
      }
      if (scope !== ":channel") {
        for (const { name, username, avatar } of team) {
          if ((name + " @" + username).toLowerCase().includes(term))
            results.push({
              kind: "person",
              id: username,
              label: name,
              detail: "@" + username,
              avatar,
            });
        }
      }
      return { results, incomplete: false };
    },
    searchValues: async ({ kind, term }: SearchValueQuery) => {
      const needle = term.toLowerCase().replace(/^[@~]/, "");
      if (kind === "person") {
        return team
          .filter(({ name, username }) => `${name} ${username}`.toLowerCase().includes(needle))
          .map(({ name, username }) => ({ value: username, label: name, detail: `@${username}` }));
      }
      return [...new Set(threads.map(({ channel }) => channel))]
        .filter((name) => name.includes(needle))
        .map((name) => ({ value: name, label: name }));
    },
    openSearchResult: async ({ kind, id }: SearchTarget): Promise<ChatDestination> => {
      if (kind === "person") {
        const channel = { id: `dm-${id}`, name: id, lastAt: 0 };
        if (!people.some((person) => person.channel.id === channel.id))
          people.push({ channel, posts: [] });
        return { kind: "channel", id: channel.id, name: `@${channel.name}` };
      }
      if (kind === "channel") return { kind, id, name: `~${id}` };
      const thread = searchThreads().find((t) => t.messages.some((post) => post.id === id));
      if (!thread) throw new Error("The message is unavailable.");
      return { kind: "thread", id: thread.id, name: `~${thread.channel}`, messageId: id };
    },
    retryQuote: async (href: string) => {
      for (const thread of threads) {
        for (const post of thread.messages) {
          const quote = quoteForLink(post.quotes ?? [], href);
          if (quote) return quote;
        }
      }
      throw new Error("Unknown message link");
    },
    emojiImage: async (name: string) =>
      name === customReaction.name ? customReaction.src : undefined,
    reactionEmojis: async (term: string) =>
      customReaction.name.includes(term) ? [{ name: customReaction.name }] : [],
    download: async ({ name }: FileDownload) => name,
    canSchedule: async () => false,
    scheduled: async () => ({ items: structuredClone(pending), incomplete: false }),
    changeSchedule: async (change: ScheduleChange) => {
      const index = pending.findIndex((p) => p.id === change.id);
      const item = pending[index];
      if (!item || item.version !== change.version) throw new Error("Message no longer available");
      if (change.action === "cancel") pending.splice(index, 1);
      else Object.assign(item, { text: change.text, at: change.at, version: item.version + 1 });
    },
    users: async (term: string, id?: string) =>
      (id && term
        ? team.concat({ name: "Release rotation", username: "release_duty" })
        : team
      ).filter((u) =>
        [u.username, ...u.name.split(" ")].some((part) =>
          part.toLowerCase().startsWith(term.toLowerCase()),
        ),
      ),
    mentionPeople: async (handles: string[]) =>
      team.filter((user) => handles.includes(user.username)),
    mention: async (handle: string): Promise<MentionTarget> => {
      if (handle === "release_duty")
        return {
          handle,
          name: "Release rotation",
          description: "Weekday coverage",
          mainGroup: { handle: "release_team", name: "Release Team" },
          managedBy: "Opszone",
          memberCount: 0,
          members: [],
        };
      if (handle === "release_team") {
        const members = team.slice(0, 2);
        return { handle, name: "Release Team", memberCount: members.length, members };
      }
      // Anyone posting is someone; the team just has fuller profiles.
      if (handle === profile.username) return profile;
      return {
        name: handle,
        status: "away",
        ...team.find((u) => u.username === handle),
        username: handle,
      };
    },
    reply: async ({
      threadId,
      text,
      files,
      scheduledAt,
    }: {
      scheduledAt?: number;
      threadId: string;
      text: string;
      files?: readonly Upload[];
    }) => {
      if (scheduledAt !== undefined) {
        const thread = threads.find((t) => t.id === threadId);
        const channel = thread?.channel ?? threadId;
        pending.push({
          id: crypto.randomUUID(),
          teamId: "mock",
          channelId: channel,
          channel,
          rootId: thread?.id,
          text,
          at: scheduledAt,
          version: 1,
          files: files?.length ?? 0,
        });
        return null;
      }
      const posted = message("me", 0, text, { files: uploaded(files) });
      const person = people.find((p) => p.channel.id === threadId);
      if (person) {
        interactions.set(threadId, posted.at);
        person.posts = [...person.posts, posted];
        return posted;
      }
      const inline = replies[threadId];
      if (inline) {
        const dm = people.find((p) => p.posts.some((post) => post.id === threadId));
        if (dm) interactions.set(dm.channel.id, posted.at);
        inline.push(posted);
        return posted;
      }
      const index = threads.findIndex((t) => t.id === threadId);
      const thread = threads[index];
      if (!thread) throw new Error(`No thread ${threadId}`);
      interactions.set(thread.channel, posted.at);
      threads[index] = { ...thread, messages: [...thread.messages, posted] };
      return posted;
    },
    ask: async ({ chat: { threadId } }: Question) => {
      const messages = threads.find((t) => t.id === threadId)?.messages ?? replies[threadId];
      if (!messages?.length) throw new Error("Thread unavailable");
      return {
        answer:
          "Two follow-ups.\n\n```openui\nroot = Actions(" +
          JSON.stringify([
            ["Open the PR", messages[0]!.id],
            ["Check the release", messages.at(-1)!.id],
          ]) +
          ")\n```",
      };
    },
  };
}
