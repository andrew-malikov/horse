import type { AgentReply, AgentStep } from "@domain/agent";
import type { AppCall, AppRef, AppView } from "./agent-app";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { RoutingEvent } from "@domain/routing";
import type { ScheduledList, ScheduleChange } from "@domain/scheduled";
import type { MRApproval, MRPreview } from "@domain/gitlab";
import type { GitLabSettings, ReviewRequest, ReviewResult } from "@domain/reviews";
import type { Inbox, InboxRequest, MailBody } from "@domain/mail";
import { type HistoryRequest, type NotificationHistory } from "@domain/notifications";
import type { MeetingAction, MeetingResult, MeetingRoom } from "@domain/meeting";
import type { BotDialog, DialogAnswer, DialogResult } from "@domain/bot";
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

export type PipRPC = {
  bun: { requests: {}; messages: { activateWindow: undefined; dismiss: undefined } };
  webview: { requests: {}; messages: {} };
};

export type HorseRPC = {
  bun: {
    requests: {
      routingOptions: {
        params: { model: string; provider?: "codex" | "claude" };
        response: RoutingOptions;
      };
      installAdapter: { params: "codex" | "claude"; response: void };
      settings: { params: void; response: Settings };
      setPreferences: { params: Partial<Preferences>; response: void };
      signIn: { params: string; response: Connection | null };
      /** Saves the connection and reconnects; rejects when the server refuses it. */
      connect: { params: Connection; response: void };
      /** The threads filed at the place, newest first, or the ones after `cursor`. */
      threads: { params: Place & { cursor?: string }; response: ThreadPage };
      /** Files the thread at the place; answers with the thread as filed. */
      place: { params: ThreadPlacement; response: Thread };
      /** Marks an unread followed thread read and returns its updated summary. */
      read: { params: { threadId: string; through: number }; response: Thread | null };
      /** The connected user. */
      me: { params: void; response: Profile };
      /** Answers with the profile as it now is. */
      setStatus: {
        params: { status: Status; dndUntil?: number };
        response: Profile;
      };
      setCustomStatus: { params: CustomStatusChange; response: Profile };
      /** Forgets the login and disconnects. */
      logout: { params: void; response: void };
      /** Applies the change, if any; answers with every space in order. */
      gitlab: { params: GitLabSettings; response: void };
      setMRApproval: { params: MRApproval; response: void };
      previewMR: { params: string; response: MRPreview };
      reviews: { params: ReviewRequest; response: ReviewResult };
      spaceRules: { params: SpaceRule[] | undefined; response: SpaceRule[] };
      routingHistory: { params: void; response: RoutingEvent[] };
      spaces: { params: SpaceChange | undefined; response: Space[] };
      /** Unread threads per space, across every thread stored. */
      counts: { params: void; response: SpaceCounts };
      /** Every channel the user is in, by category, all at once. */
      channels: { params: void; response: Category[] };
      reorderCategories: { params: string[]; response: void };
      setChannelMuted: { params: ChannelMute; response: void };
      recordThreadOpen: { params: string; response: void };
      frequentThreads: { params: void; response: FrequentThread[] };
      recentlySettled: { params: string; response: Thread[] };
      viewChannel: { params: { channelId: string }; response: void };
      /** A channel's newest top-level posts, or the ones before `cursor`; their replies load by `messages`. */
      posts: { params: { channelId: string; cursor?: string }; response: MessagePage };
      inbox: { params: InboxRequest; response: Inbox | null };
      markMailRead: { params: string; response: void };
      mailPreview: { params: string; response: MailBody };
      calendarEvents: { params: CalendarRange; response: CalendarEvent[] };
      calendarDetails: { params: CalendarItem; response: CalendarDetails };
      respondToEvent: { params: CalendarReply; response: void };
      calendarGuests: { params: GuestSearch; response: Guest[] };
      rescheduleMeeting: { params: MeetingChange; response: void };
      scheduleMeeting: { params: MeetingDraft; response: void };
      savedIds: { params: void; response: string[] };
      setSaved: { params: SaveMessages; response: void };
      savedMessages: { params: { offset: number }; response: SavedMessagePage };
      trackAuthors: { params: string[]; response: void };
      latestReply: { params: string; response: string };
      /** The thread's newest messages, or the ones before `cursor`. */
      messages: {
        params: { threadId: string; cursor?: string };
        response: MessagePage;
      };
      resolveLink: { params: string; response: ChatDestination };
      meetingRoom: { params: string; response: MeetingRoom };
      requestScreenAccess: { params: void; response: boolean };
      meetingAction: { params: MeetingAction; response: MeetingResult };
      search: { params: { query: string; page?: SearchPage }; response: SearchResponse };
      searchValues: { params: SearchValueQuery; response: SearchSuggestion[] };
      openSearchResult: { params: SearchTarget; response: ChatDestination };
      retryQuote: { params: string; response: Quote };
      /** The user's saved agent conversations, keyed by post id or thread chat UUID. */
      asks: { params: void; response: Record<string, Ask[]> };
      openAgentApp: { params: AppRef; response: AppView | undefined };
      callAgentApp: { params: AppCall; response: CallToolResult | undefined };
      scheduled: { params: void; response: ScheduledList };
      changeSchedule: { params: ScheduleChange; response: void };
      canSchedule: { params: void; response: boolean };
      /** Null means scheduled. A cancelled upload keeps the draft. */
      reply: { params: Reply; response: ReplyResult };
      submitDialog: { params: DialogAnswer; response: DialogResult };
      postAction: { params: PostAction; response: void };
      emojiImage: { params: string; response: string | undefined };
      reactionEmojis: { params: string; response: CustomEmojiPreview[] };
      videoPoster: { params: string; response: string | null };
      playVideo: { params: { id: string; name: string; poster: string }; response: void };
      download: { params: FileDownload; response: string };
      notificationHistory: { params: HistoryRequest; response: NotificationHistory };
      listDrafts: { params: { owner: string }; response: DraftSummary[] };
      draft: { params: DraftRequest; response: SavedDraft | null };
      ask: { params: Question; response: AgentReply };
      /** Users whose name or username starts with the term, for @mentions; the conversation's channel members first. */
      users: {
        params: { term: string; id: string };
        response: MentionUser[];
      };
      mentionPeople: { params: { handles: string[] }; response: MentionUser[] };
      /** Current details for a person or group by @handle. */
      mention: { params: { handle: string }; response: MentionTarget };
    };
    messages: {
      cancelUpload: string;
      stopAgent: string;
      activateWindow: undefined;
      startWindowDrag: undefined;
      meetingPip: boolean;
      showContextMenu: NativeMenuItem[];
      resume: undefined;
    };
  };
  webview: {
    requests: { leaveMeetings: { params: void; response: void } };
    messages: {
      /** A thread changed or appeared on the server. */
      chatTitle: { id: string; title: string };
      agentChunk: { id: string; step: AgentStep };
      thread: Thread;
      /** A post arrived in a thread. */
      botDialog: BotDialog;
      message: { threadId: string; message: Message };
      postsChanged: string[] | undefined;
      synced: { threads: Thread[]; removed: string[] };
      online: boolean;
      routing: RoutingEvent;
      upload: { id: string; progress: UploadProgress };
      typing: Record<string, string[]>;
      presence: Record<string, Status>;
      notification: MessageNotification;
      profileChanged: undefined;
      spacesChanged: undefined;
      channelsChanged: undefined;
      contextMenuSelected: string;
      menuCommand: MenuCommand;
      pipVisible: boolean;
    };
  };
};

export type MenuCommand = "settings" | "commands";

export type NativeMenuItem =
  | { type: "divider" }
  | {
      type?: "normal";
      label: string;
      enabled?: boolean;
      action?: string;
      submenu?: NativeMenuItem[];
    };
