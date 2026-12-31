import type { AgentReply, AgentStep } from "@domain/agent";
import type { AppCall, AppRef, AppView } from "@shared/agent-app";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { RoutingEvent } from "@domain/routing";
import type { MenuCommand } from "@shared/rpc";
import type { ScheduledList, ScheduleChange } from "@domain/scheduled";
import type { MRApproval, MRPreview } from "@domain/gitlab";
import type { GitLabSettings, Reviews } from "@domain/reviews";
import type { Inbox, InboxRequest, MailBody } from "@domain/mail";
import { type HistoryRequest, type NotificationHistory } from "@domain/notifications";
import type { MeetingAction, MeetingResult, MeetingRoom } from "@domain/meeting";
import type { BotDialog, DialogAnswer, DialogResult } from "@domain/bot";
import { createContext, useContext } from "react";

import type {
  CalendarDetails,
  CalendarEvent,
  CalendarItem,
  CalendarRange,
  CalendarReply,
  Guest,
  GuestSearch,
  MeetingChange,
  MeetingDraft,
} from "@domain/calendar";
import type { Connection, Preferences, RoutingOptions, Settings } from "@domain/settings";
import type {
  SearchResponse,
  SearchPage,
  SearchSuggestion,
  SearchTarget,
  SearchValueQuery,
} from "@domain/search";
import type {
  Ask,
  CustomEmojiPreview,
  DraftRequest,
  DraftSummary,
  FrequentThread,
  FileDownload,
  MentionTarget,
  MentionUser,
  Message,
  MessageNotification,
  MessagePage,
  Place,
  ThreadPlacement,
  PostAction,
  CustomStatusChange,
  Profile,
  Quote,
  Reply,
  ReplyResult,
  UploadProgress,
  SaveMessages,
  SavedMessagePage,
  SavedDraft,
  Status,
  Question,
  Space,
  SpaceRule,
  SpaceChange,
  SpaceCounts,
  Thread,
  ThreadPage,
  Category,
  ChannelMute,
  ChatDestination,
} from "@domain/thread";

/** What the view needs from the host; Electrobun in the app, Playwright in tests. */
export type Backend = {
  readonly stopAgent?: (id: string) => void;
  readonly routingOptions?: (
    model: string,
    provider?: "codex" | "claude",
  ) => Promise<RoutingOptions>;
  readonly installAdapter?: (provider: "codex" | "claude") => Promise<void>;
  readonly settings: () => Promise<Settings>;
  readonly setPreferences: (preferences: Partial<Preferences>) => Promise<void>;
  readonly signIn: (server: string) => Promise<Connection | null>;
  readonly connect: (connection: Connection) => Promise<void>;
  readonly threads: (params: Place & { cursor?: string }) => Promise<ThreadPage>;
  readonly place: (params: ThreadPlacement) => Promise<Thread>;
  readonly read: (params: { threadId: string; through: number }) => Promise<Thread | null>;
  readonly me: () => Promise<Profile>;
  readonly setStatus: (params: { status: Status; dndUntil?: number }) => Promise<Profile>;
  readonly setCustomStatus: (params: CustomStatusChange) => Promise<Profile>;
  readonly logout: () => Promise<void>;
  readonly gitlab: (params: GitLabSettings) => Promise<void>;
  readonly setMRApproval: (params: MRApproval) => Promise<void>;
  readonly previewMR: (href: string) => Promise<MRPreview>;
  readonly reviews: Reviews;
  readonly spaceRules: (rules?: SpaceRule[]) => Promise<SpaceRule[]>;
  readonly routingHistory: () => Promise<RoutingEvent[]>;
  readonly spaces: (change?: SpaceChange) => Promise<Space[]>;
  readonly counts: () => Promise<SpaceCounts>;
  readonly channels: () => Promise<Category[]>;
  readonly reorderCategories: (names: string[]) => Promise<void>;
  readonly setChannelMuted: (params: ChannelMute) => Promise<void>;
  readonly recordThreadOpen: (id: string) => Promise<void>;
  readonly frequentThreads: () => Promise<FrequentThread[]>;
  readonly recentlySettled: (space: string) => Promise<Thread[]>;
  readonly viewChannel: (params: { channelId: string }) => Promise<void>;
  readonly posts: (params: { channelId: string; cursor?: string }) => Promise<MessagePage>;
  readonly inbox: (params: InboxRequest) => Promise<Inbox | null>;
  readonly markMailRead: (id: string) => Promise<void>;
  readonly mailPreview: (id: string) => Promise<MailBody>;
  readonly calendarEvents: (params: CalendarRange) => Promise<CalendarEvent[]>;
  readonly calendarDetails: (params: CalendarItem) => Promise<CalendarDetails>;
  readonly respondToEvent: (params: CalendarReply) => Promise<void>;
  readonly calendarGuests: (params: GuestSearch) => Promise<Guest[]>;
  readonly rescheduleMeeting: (params: MeetingChange) => Promise<void>;
  readonly scheduleMeeting: (params: MeetingDraft) => Promise<void>;
  readonly savedIds: () => Promise<string[]>;
  readonly setSaved: (params: SaveMessages) => Promise<void>;
  readonly savedMessages: (offset: number) => Promise<SavedMessagePage>;
  readonly watchAuthor: (id: string) => () => void;
  readonly latestReply: (id: string) => Promise<string>;
  readonly messages: (params: { threadId: string; cursor?: string }) => Promise<MessagePage>;
  readonly resolveLink: (href: string) => Promise<ChatDestination>;
  readonly startWindowDrag?: () => void;
  readonly activateWindow?: () => void;
  readonly meetingPip?: (onVisibility: (visible: boolean) => void) => () => void;
  readonly meetingRoom: (href: string) => Promise<MeetingRoom>;
  readonly requestScreenAccess: () => Promise<boolean>;
  readonly meetingAction: (action: MeetingAction) => Promise<MeetingResult>;
  readonly search: (query: string, page?: SearchPage) => Promise<SearchResponse>;
  readonly searchValues: (query: SearchValueQuery) => Promise<SearchSuggestion[]>;
  readonly openSearchResult: (result: SearchTarget) => Promise<ChatDestination>;
  readonly retryQuote: (href: string) => Promise<Quote>;
  readonly asks: () => Promise<Record<string, Ask[]>>;
  readonly scheduled: () => Promise<ScheduledList>;
  readonly changeSchedule: (change: ScheduleChange) => Promise<void>;
  readonly canSchedule: () => Promise<boolean>;
  /** Returns the posted message, or null when Mattermost accepted it for later. */
  readonly reply: (params: Reply) => Promise<ReplyResult>;
  readonly cancelUpload?: (id: string) => void;
  readonly submitDialog: (answer: DialogAnswer) => Promise<DialogResult>;
  readonly postAction: (params: PostAction) => Promise<void>;
  readonly emojiImage: (name: string) => Promise<string | undefined>;
  readonly reactionEmojis: (term: string) => Promise<CustomEmojiPreview[]>;
  readonly videoPoster?: (id: string) => Promise<string | null>;
  readonly playVideo?: (params: { id: string; name: string; poster: string }) => Promise<void>;
  readonly download: (params: FileDownload) => Promise<string>;
  readonly notificationHistory: (params: HistoryRequest) => Promise<NotificationHistory>;
  readonly listDrafts: (owner: string) => Promise<DraftSummary[]>;
  readonly draft: (params: DraftRequest) => Promise<SavedDraft | null>;
  /** Resolves with the agent's answer, which may take minutes. */
  readonly ask: (question: Question) => Promise<AgentReply>;
  readonly openAgentApp?: (ref: AppRef) => Promise<AppView | undefined>;
  readonly callAgentApp?: (call: AppCall) => Promise<CallToolResult | undefined>;
  /** Users whose name or username starts with the term, for @mentions; members of the channel of conversation `id` first. */
  readonly users: (term: string, id: string) => Promise<MentionUser[]>;
  readonly mentionPeople: (handles: string[]) => Promise<MentionUser[]>;
  /** Current details for a person or group by @handle. */
  readonly mention: (handle: string) => Promise<MentionTarget>;
  /** Hears threads and posts changing on the server; returns the unsubscribe. */
  readonly subscribe: (listener: (update: Update) => void) => () => void;
};

export type Update =
  | { type: "chatTitle"; id: string; title: string }
  | { type: "agentChunk"; id: string; step: AgentStep }
  | { type: "menu"; command: MenuCommand }
  | { type: "resume" }
  | { type: "botDialog"; request: BotDialog }
  | { type: "thread"; thread: Thread }
  | { type: "message"; threadId: string; message: Message }
  | { type: "postsChanged"; ids?: string[] }
  | { type: "synced"; threads: Thread[]; removed: string[] }
  | { type: "routing"; event: RoutingEvent }
  | { type: "upload"; id: string; progress: UploadProgress }
  | { type: "typing"; typing: Record<string, string[]> }
  | { type: "presence"; statuses: Record<string, Status> }
  | { type: "online"; online: boolean }
  | { type: "notification"; notification: MessageNotification }
  | { type: "profile" }
  | { type: "spacesChanged" }
  | { type: "channelsChanged" };

export const ConversationServices = createContext<Pick<
  Backend,
  | "routingOptions"
  | "cancelUpload"
  | "stopAgent"
  | "openAgentApp"
  | "callAgentApp"
  | "watchAuthor"
  | "latestReply"
  | "searchValues"
  | "activateWindow"
  | "meetingPip"
  | "requestScreenAccess"
  | "meetingAction"
  | "postAction"
  | "emojiImage"
  | "reactionEmojis"
  | "videoPoster"
  | "playVideo"
  | "download"
  | "draft"
  | "listDrafts"
  | "mentionPeople"
  | "users"
  | "setMRApproval"
  | "previewMR"
  | "retryQuote"
> | null>(null);

export function useConversationServices() {
  const services = useContext(ConversationServices);
  if (!services) throw new Error("Conversation services are unavailable.");
  return services;
}

export type ConversationQuery = {
  id: string;
  channel: boolean;
  cursor?: string;
  /** Restore a visit through its anchor, refresh through a cached cursor, or reload all (null). */
  through?: { id: string; at: number; cursor?: string } | null;
};

export async function fetchConversation(
  backend: Pick<Backend, "posts" | "messages">,
  { id, channel, cursor, through }: ConversationQuery,
  signal: AbortSignal,
): Promise<MessagePage> {
  // Pages arrive newest first. Preserve chronological order even across timestamp ties.
  const pages: MessagePage["messages"][] = [];
  let thread: MessagePage["thread"];
  for (;;) {
    signal.throwIfAborted();
    // oxlint-disable-next-line no-await-in-loop -- each page starts where the last one ended
    const page = await (channel
      ? backend.posts({ channelId: id, cursor })
      : backend.messages({ threadId: id, cursor }));
    if (page.cursor !== undefined && page.cursor === cursor)
      throw new Error("Mattermost returned the same page twice.");
    thread = page.thread ?? thread;
    cursor = page.cursor;
    if (through) {
      const boundary = page.messages.findIndex((message) => message.id === through.id);
      if (boundary >= 0) {
        // A refresh can straddle a page boundary. Preserve the old pagination cursor.
        pages.push(through.cursor === undefined ? page.messages : page.messages.slice(boundary));
        cursor = through.cursor ?? cursor;
        break;
      }
    }
    pages.push(page.messages);
    if (through === undefined || cursor === undefined) break;
    // A saved post may have been deleted. Ignore the thread root when looking past it.
    if (through && page.messages.some((message) => message.id !== id && message.at < through.at))
      break;
  }
  return { messages: pages.reverse().flat(), cursor, thread };
}
