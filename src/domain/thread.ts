import type { ModelChoice } from "./settings";
import type { AgentVisual, AgentWork } from "./agent";
import type { MessageFile } from "./file";
import type { Meeting } from "./meeting";

export type CustomEmojiPreview = {
  readonly name: string;
  readonly src?: string;
};

export type MessageNotification = {
  senderId: string;
  sender: string;
  kind: "mention" | "direct" | "reply";
  text: string;
  at: number;
  conversationId: string;
  postId: string;
};

export type Message = {
  readonly authorId?: string;
  readonly priority?: Reply["priority"];
  readonly id: string;
  readonly channelId?: string;
  readonly user: string;
  readonly customStatus?: CustomStatus;
  /** Who posted it, to look them up by. */
  readonly username: string;
  /** The user's picture, as a data URI. */
  readonly avatar?: string;
  /** Epoch milliseconds. */
  readonly at: number;
  readonly text: string;
  /** MeetZone room carried in a meeting post's metadata. */
  readonly meeting?: Meeting;
  readonly edited?: boolean;
  /** Posted by a bot or an integration rather than a person. */
  readonly bot?: boolean;
  readonly systemType?: string;
  readonly ephemeral?: boolean;
  /** Cards bots and integrations attach to the text, with markdown and optional actions. */
  readonly attachments?: readonly {
    text: string;
    actions?: readonly {
      id: string;
      name: string;
      cookie?: string;
      tooltip?: string;
      disabled?: boolean;
      style?: string;
      options?: readonly { text: string; value: string }[];
      defaultOption?: string;
      source?: "users" | "channels";
    }[];
  }[];
  /** Images of the custom emoji the text and reactions use, as data URIs by name. */
  readonly emojis?: Readonly<Record<string, string>>;
  readonly files?: readonly MessageFile[];
  /** Who reacted with each emoji, by emoji name, in the order they were first used. */
  readonly reactions?: Readonly<Record<string, readonly string[]>>;
  readonly myReactions?: readonly string[];
  /** How many replies it has; set only on a channel's posts, whose replies load apart. */
  readonly replies?: number;
  /** Who replied, set along with `replies`. */
  readonly participants?: readonly { readonly name: string; readonly avatar?: string }[];
  /** Previews for links to messages on the same server, in the order linked. */
  readonly quotes?: readonly Quote[];
};

/** A linked message preview, scoped to its server. */
export type Quote = {
  readonly id: string;
  readonly origin: string;
} & (
  | { readonly unavailable: "forbidden" | "not-found" }
  | (Pick<Message, "channelId" | "user" | "username" | "avatar" | "text" | "emojis"> & {
      readonly unavailable?: undefined;
      readonly channel: string;
    })
);

export const permalinkPath = String.raw`/[^/\s]+/pl/([a-zA-Z0-9]{26,})`;
const permalink = new RegExp(`^${permalinkPath}/?$`);

export function parsePermalink(href: string) {
  const url = URL.parse(href);
  if (!url) return undefined;
  const id = permalink.exec(url.pathname)?.[1];
  return id ? { id, origin: url.origin } : undefined;
}

/** Finds a preview for the actual link destination, including links with a query or fragment. */
export function quoteForLink(quotes: readonly Quote[], href: string) {
  const link = parsePermalink(href);
  return link && quotes.find((quote) => quote.id === link.id && quote.origin === link.origin);
}

const channelLink =
  /^\/([\w-]+)\/(channels|messages)\/((?:@|%40)?[\w.-]+)(?:\/([a-z\d]{26,}))?\/?$/i;
const threadLink = /^\/[\w-]+\/threads\/([a-z\d]{26,})\/?$/i;
type ChatLink = { postId: string } | { team: string; name: string; direct: boolean };

function workspaceUrl(href: string, server: string) {
  const workspace = URL.parse(server);
  if (!workspace || !/^https?:$/.test(workspace.protocol)) return undefined;
  const url = URL.parse(href.replace(/^mattermost:/i, workspace.protocol), workspace.origin);
  if (
    !url ||
    url.origin !== workspace.origin ||
    url.protocol !== workspace.protocol ||
    url.username ||
    url.password
  )
    return undefined;
  return url;
}

/** Recognizes navigation links to the workspace Horse is connected to. */
export function parseChatLink(href: string, server: string): ChatLink | undefined {
  const url = workspaceUrl(href, server);
  if (!url) return;
  const match = channelLink.exec(url.pathname);
  const postId =
    permalink.exec(url.pathname)?.[1] ?? threadLink.exec(url.pathname)?.[1] ?? match?.[4];
  if (postId) return { postId };
  if (match) {
    const [, team, route, name] = match;
    return {
      team: team!,
      name: name!.replace(/^%40/i, "@"),
      direct: route?.toLowerCase() === "messages",
    };
  }
}

export type ChatDestination = { id: string; name: string } & (
  | { kind: "channel" }
  | { kind: "thread"; messageId: string }
);

export type ThreadChat = ModelChoice & { readonly threadId: string };

/** A private question. messageId is the private chat UUID. */
export type Question = {
  readonly chat: ThreadChat;
  readonly messageId: string;
  readonly text: string;
};

/** A space the user files threads into. */
export type Space = {
  readonly id: string;
  readonly name: string;
  readonly description?: string;
  readonly tags?: readonly string[];
  readonly aiEnabled?: boolean;
};

/** Route Guest threads on new messages in these channels. First match wins. */
export type SpaceRule = { readonly channelIds: readonly string[]; readonly spaceId: string };

/** Where unmatched new threads arrive, and where a deleted space's threads go; it can't be renamed, deleted or hidden. */
export const guest = "guest";

/** An edit to the user's spaces; a new space goes on top. */
export type SpaceChange =
  | {
      type: "describe";
      id: string;
      description: string;
      aiEnabled: boolean;
      tags?: readonly string[];
    }
  | { readonly type: "move"; readonly id: string; readonly target: string }
  | ({ readonly type: "add" } & Omit<Space, "id">)
  | { readonly type: "rename"; readonly id: string; readonly name: string }
  | { readonly type: "delete"; readonly id: string };

/** Move a space into the target's position, shifting the intervening spaces. */
export function moveSpace<T extends { id: string }>(spaces: T[], id: string, target: string) {
  const from = spaces.findIndex((space) => space.id === id);
  const to = spaces.findIndex((space) => space.id === target);
  if (from < 0 || to < 0 || from === to) return;
  spaces.splice(to, 0, ...spaces.splice(from, 1));
}

/** The spaces a new install starts with, in order. */
export const defaultSpaces: readonly Space[] = [
  { id: "imbox", name: "Imbox" },
  { id: guest, name: "Guest" },
];

/** Where a thread is filed: a space, and whether the user settled it there. Also names a thread list. */
/** `space` is a space id. */
export type Place = {
  readonly space: string;
  readonly settled: boolean;
  readonly keepOpen?: boolean;
  readonly pinned?: boolean;
};

export type ThreadPlacement = Place & { threadId: string; follow?: boolean };

/** A Mattermost thread as the list shows it; its messages load when it is opened. */
export type Thread = Place & {
  readonly rootAuthorId?: string;
  readonly tags?: readonly string[];
  readonly lastViewedAt?: number;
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

export type SpaceCount = {
  readonly open: number;
  readonly settled: number;
  /** Unread threads in the open list. */
  readonly unread: number;
  readonly mentions?: number;
  /** The open count is a lower bound while older Guest threads are still on the server. */
  readonly openPartial?: boolean;
};

export type SpaceCounts = Readonly<Partial<Record<string, SpaceCount>>>;

/** A section of the channel list, as the user arranged it on the server. */
export type Category = {
  readonly name: string;
  readonly channels: readonly ListedChannel[];
};

export type ListedChannel = Channel & {
  readonly contactId?: string;
  readonly customStatus?: CustomStatus;
  readonly slug?: string;
  readonly kind?: string;
  readonly team?: string;
  readonly teamSlug?: string;
  readonly header?: string;
  readonly purpose?: string;
  readonly lastViewedAt?: number;
  readonly unread?: boolean;
  readonly mentions: number;
  readonly muted: boolean;
};

export type ChannelMute = { readonly channelId: string; readonly muted: boolean };

export type FrequentThread = Pick<Thread, "id" | "channel" | "text" | "emojis">;

/** One page of threads, newest first; pass `cursor` back for the next, absent on the last page. */
export type ThreadPage = {
  readonly threads: readonly Thread[];
  readonly cursor?: string;
};

/** One page of a thread's messages, oldest first; pass `cursor` back for the page before it, absent once the root post is in. */
export type MessagePage = {
  readonly messages: readonly Message[];
  readonly cursor?: string;
  readonly thread?: ThreadDetails;
};

export type SaveMessages = { ids: string[]; saved: boolean };

export type SavedMessage = Pick<Message, "id" | "user" | "at" | "text" | "emojis"> & {
  readonly channel?: string;
};

/** Saved messages in Mattermost's order, newest by posting time. */
export type SavedMessagePage = {
  readonly messages: readonly SavedMessage[];
  readonly nextOffset?: number;
};

export type ThreadDetails = {
  readonly rootAuthorId?: string;
  readonly lastViewedAt?: number;
  readonly replies: number;
  /** The root can arrive alongside the page before it is part of the visible message list. */
  readonly rootText?: string;
  /** Only threads Horse has filed can be settled. */
  readonly place?: Place;
};

/** One question to the agent and its result; pending until answered or failed. */
export type Ask = {
  readonly title?: string;
  readonly chat?: ThreadChat;
  readonly work?: AgentWork;
  readonly visuals?: readonly AgentVisual[];
  readonly question: string;
  readonly answer?: string;
  readonly error?: string;
};

/** A file to attach to a post, as the user picked it. */
export type Upload = {
  readonly name: string;
  /** The file's contents, as a data URI. */
  readonly data: string;
};

export type PostAction = { id: string } & (
  | { type: "edit"; text: string }
  | { type: "button"; actionId: string; cookie?: string; selectedOption?: string }
  | { type: "delete" }
  | { type: "react"; emoji: string; active: boolean }
);

export type FileDownload = Pick<NonNullable<Message["files"]>[number], "id" | "name">;

export type SavedDraft = { state?: string; files: Upload[] };
export type DraftSummary = { id: string; state: string | null; filenames: string[] };
export type DraftRequest = {
  owner: string;
  id: string;
  patch?: { state?: string | null; files?: Upload[] };
};

/** One multipart upload per reply, followed by the post or schedule request. */
export type UploadProgress = { sent: number; total: number; secondsLeft?: number } | "posting";
export type ReplyResult = Message | null | "cancelled";

/** A message destined for a thread or channel, optionally at a future Unix time in milliseconds. */
export type Reply = {
  threadId: string;
  uploadId?: string;
  text: string;
  files?: readonly Upload[];
  scheduledAt?: number;
  priority?: "important" | "urgent";
};

/** A user, as their profile shows them. */
export type Profile = {
  readonly id?: string;
  readonly name: string;
  readonly username: string;
  /** Their job title; absent when unset. */
  readonly position?: string;
  /** Absent when unset or the server hides it. */
  readonly email?: string;
  /** Where they are, as an IANA time zone like `Europe/Minsk`; absent when unset. */
  readonly timeZone?: string;
  /** As a data URI; absent when it fails to load. */
  readonly avatar?: string;
  readonly status: Status;
  /** Epoch milliseconds when Do Not Disturb ends; absent when it lasts until changed. */
  readonly dndUntil?: number;
  readonly onVacation?: boolean;
  /** What the user says they are up to; absent when unset or expired. */
  readonly customStatus?: CustomStatus;
};

export type MentionUser = Pick<Profile, "id" | "name" | "username" | "avatar">;

export type MentionTarget =
  | Profile
  | {
      readonly handle: string;
      readonly name: string;
      readonly description?: string;
      readonly mainGroup?: { handle: string; name?: string };
      readonly managedBy?: string;
      readonly managementUrl?: string;
      readonly owners?: readonly string[];
      readonly hierarchy?: readonly string[];
      readonly memberCount: number;
      readonly members?: readonly MentionUser[];
    };

export type Status = "online" | "away" | "dnd" | "offline";

export type CustomStatusChange = { status?: CustomStatus; availability?: Status };

export type CustomStatus = {
  /** An emoji name, without colons. */
  readonly emoji: string;
  /** As a data URI when the emoji is a server image. */
  readonly emojiSrc?: string;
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
  /** A direct or group message channel. */
  readonly direct?: boolean;
};
