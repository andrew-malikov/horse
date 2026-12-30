import { restoreRoutingHistory, type RoutingEvent } from "@domain/routing";
import { emptyHistory, type NotificationHistory } from "@domain/notifications";
import type { Connection, Settings } from "@domain/settings";
import type { Ask, Category, Profile, Space, SpaceCounts, Status } from "@domain/thread";
import { emptyPageHistory, type Lists, type Page, type PageHistory } from "./inbox";
import type { MessageState } from "./messages";

export type Loaded = NotificationHistory & {
  routing: RoutingEvent[];
  page?: Page | null;
  asks: Record<string, Ask[]>;
  counts: SpaceCounts;
  me: Profile;
  spaces: Space[];
  canSchedule: boolean;
};

export type Account = MessageState &
  NotificationHistory & {
    online: boolean;
    routing: RoutingEvent[];
    routingErrorUnread: boolean;
    typing: Record<string, string[]>;
    presence: Record<string, Status>;
    settings: Settings;
    /** The connected user; null until loaded. */
    me: Profile | null;
    /** The user's spaces, in order. */
    spaces: Space[];
    lists: Lists;
    counts: SpaceCounts;
    /** Every channel the user is in; undefined until the list is first shown. */
    channels: Category[] | undefined;
    channelsDirty: boolean;
    page: Page | null;
    emptySpace?: string;
    pageHistory: PageHistory;
    replyErrors: Record<
      string,
      { message: string; scheduledAt?: number; uploadFailed: boolean } | undefined
    >;
    canSchedule: boolean;
    connectionError: string | null;
    /** Private conversations keyed by post id or thread chat UUID. */
    asks: Record<string, readonly Ask[]>;
  };

export const defaults: Settings = {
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
};

const emptyInbox = {
  connectionError: null,
  lists: {},
  channels: undefined,
  channelsDirty: false,
  page: null,
  emptySpace: undefined,
  pageHistory: emptyPageHistory,
  messages: {},
  inactive: [],
  mounted: [],
  threadDetails: {},
  older: {},
  channelHistory: {},
  fetching: {},
};

export const emptyAccount = {
  ...emptyInbox,
  online: false,
  typing: {},
  presence: {},
  routing: [],
  routingErrorUnread: false,
  ...emptyHistory,
  replyErrors: {},
  me: null,
  canSchedule: false,
  spaces: [],
  counts: {},
  asks: {},
};

export function loadedAccount(loaded: Loaded, liveRoutes: RoutingEvent[]) {
  return {
    ...emptyInbox,
    notices: loaded.notices,
    routing: restoreRoutingHistory(loaded.routing, liveRoutes),
    notificationsUnread: loaded.notificationsUnread,
    counts: loaded.counts,
    spaces: loaded.spaces,
    me: loaded.me,
    canSchedule: loaded.canSchedule,
    page: loaded.page ?? null,
    asks: loaded.asks,
    error: null,
  };
}

export function connectedAccount(settings: Settings, connection: Connection) {
  return {
    ...emptyAccount,
    settings: { ...settings, ...connection },
    error: null,
  };
}

export function loggedOutAccount(settings: Settings) {
  return {
    ...emptyAccount,
    settings: { ...settings, token: "", session: "", antibot: "" },
    error: null,
  };
}

export function connectionFailed(error: unknown) {
  return { error: String(error), connectionError: String(error) };
}
