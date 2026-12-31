import { connectContextMenu, selectContextMenu } from "@view/components/ui/context-menu";
import type { NativeMenuItem } from "@shared/rpc";
import "@view/index.css";

import { createRoot } from "react-dom/client";

import { leaveMeetings } from "../../src/jitsi/conference";
import { App } from "@view/App";
import { MeetingPip } from "@view/modules/meetings/MeetingPip";

import type { Backend, Update } from "@view/backend";

window.leaveMeetings = leaveMeetings;

// Stand in for the OS menu. Only the serialized items reach the host.
connectContextMenu((items) => {
  window.horseMenu = structuredClone(items);
});
window.horseSelectMenu = (path) => {
  let items = window.horseMenu;
  for (const label of path) {
    const item = items.find((entry) => entry.type !== "divider" && entry.label === label);
    if (!item || item.type === "divider" || item.enabled === false)
      throw new Error("Unavailable menu item: " + label);
    if (item.action) {
      window.horseMenu = [];
      selectContextMenu(item.action);
      return;
    }
    items = item.submenu ?? [];
  }
  throw new Error("Expected a menu action");
};

type Host = Omit<Backend, "subscribe">;

// Playwright exposes the mock host through `page.exposeFunction`, one `horse<Name>` per call.
declare global {
  interface Window {
    horseMenu: NativeMenuItem[];
    horseSelectMenu: (path: string[]) => void;
    leaveMeetings: typeof leaveMeetings;
    horseSettings: Host["settings"];
    horseSetPreferences: Host["setPreferences"];
    horseSignIn: Host["signIn"];
    horseConnect: Host["connect"];
    horseThreads: Host["threads"];
    horsePlace: Host["place"];
    horseRead: Host["read"];
    horseMe: Host["me"];
    horseSetStatus: Host["setStatus"];
    horseSetCustomStatus: Host["setCustomStatus"];
    horseLogout: Host["logout"];
    horseRoutingOptions: NonNullable<Host["routingOptions"]>;
    horseGitlab: Host["gitlab"];
    horseSetMRApproval: Host["setMRApproval"];
    horsePreviewMR: Host["previewMR"];
    horseReviews: Host["reviews"];
    horseSpaceRules: Host["spaceRules"];
    horseRoutingHistory: Host["routingHistory"];
    horseSpaces: Host["spaces"];
    horseCounts: Host["counts"];
    horseChannels: Host["channels"];
    horseReorderCategories: Host["reorderCategories"];
    horseSetChannelMuted: Host["setChannelMuted"];
    horseRecordThreadOpen: Host["recordThreadOpen"];
    horseFrequentThreads: Host["frequentThreads"];
    horseRecentlySettled: Host["recentlySettled"];
    horseViewChannel: Host["viewChannel"];
    horsePosts: Host["posts"];
    horseInbox: Host["inbox"];
    horseMarkMailRead: Host["markMailRead"];
    horseMailPreview: Host["mailPreview"];
    horseCalendarEvents: Host["calendarEvents"];
    horseCalendarDetails: Host["calendarDetails"];
    horseRespondToEvent: Host["respondToEvent"];
    horseCalendarGuests: Host["calendarGuests"];
    horseRescheduleMeeting: Host["rescheduleMeeting"];
    horseScheduleMeeting: Host["scheduleMeeting"];
    horseSavedIds: Host["savedIds"];
    horseSetSaved: Host["setSaved"];
    horseSavedMessages: Host["savedMessages"];
    horseLatestReply: Host["latestReply"];
    horseMessages: Host["messages"];
    horseResolveLink: Host["resolveLink"];
    horseRequestScreenAccess: Host["requestScreenAccess"];
    horseMeetingAction: Host["meetingAction"];
    horseMeetingRoom: Host["meetingRoom"];
    horseSearch: Host["search"];
    horseSearchValues: Host["searchValues"];
    horseOpenSearchResult: Host["openSearchResult"];
    horseRetryQuote: Host["retryQuote"];
    horseAsks: Host["asks"];
    horseScheduled: Host["scheduled"];
    horseChangeSchedule: Host["changeSchedule"];
    horseCanSchedule: Host["canSchedule"];
    horseReply: Host["reply"];
    horseCancelUpload: Host["cancelUpload"];
    horseSubmitDialog: Host["submitDialog"];
    horsePostAction: Host["postAction"];
    horseEmojiImage: Host["emojiImage"];
    horseReactionEmojis: Host["reactionEmojis"];
    horseDownload: Host["download"];
    horseNotificationHistory: Host["notificationHistory"];
    horseListDrafts: Host["listDrafts"];
    horseDraft: Host["draft"];
    horseAsk: Host["ask"];
    horseOpenAgentApp: Host["openAgentApp"];
    horseCallAgentApp: Host["callAgentApp"];
    horseUsers: Host["users"];
    horseMentionPeople: Host["mentionPeople"];
    horseMention: Host["mention"];
  }
}

const app = (
  <App
    backend={{
      settings: () => window.horseSettings(),
      setPreferences: (preferences) => window.horseSetPreferences(preferences),
      signIn: (server) => window.horseSignIn(server),
      connect: (connection) => window.horseConnect(connection),
      threads: (p) => window.horseThreads(p),
      place: (p) => window.horsePlace(p),
      read: (p) => window.horseRead(p),
      me: () => window.horseMe(),
      setStatus: (p) => window.horseSetStatus(p),
      setCustomStatus: (p) => window.horseSetCustomStatus(p),
      logout: () => window.horseLogout(),
      routingOptions: (model, provider) => window.horseRoutingOptions(model, provider),
      gitlab: (params) => window.horseGitlab(params),
      setMRApproval: (params) => window.horseSetMRApproval(params),
      previewMR: (href) => window.horsePreviewMR(href),
      reviews: (request) => window.horseReviews(request),
      spaceRules: (rules) => window.horseSpaceRules(rules),
      routingHistory: () => window.horseRoutingHistory(),
      spaces: (change) => window.horseSpaces(change),
      counts: () => window.horseCounts(),
      channels: () => window.horseChannels(),
      reorderCategories: (names) => window.horseReorderCategories(names),
      setChannelMuted: (p) => window.horseSetChannelMuted(p),
      recordThreadOpen: (id) => window.horseRecordThreadOpen(id),
      frequentThreads: () => window.horseFrequentThreads(),
      recentlySettled: (space) => window.horseRecentlySettled(space),
      viewChannel: (p) => window.horseViewChannel(p),
      posts: (p) => window.horsePosts(p),
      inbox: (params) => window.horseInbox(params),
      markMailRead: (id) => window.horseMarkMailRead(id),
      mailPreview: (id) => window.horseMailPreview(id),
      calendarEvents: (params) => window.horseCalendarEvents(params),
      calendarDetails: (params) => window.horseCalendarDetails(params),
      respondToEvent: (params) => window.horseRespondToEvent(params),
      calendarGuests: (params) => window.horseCalendarGuests(params),
      rescheduleMeeting: (params) => window.horseRescheduleMeeting(params),
      scheduleMeeting: (params) => window.horseScheduleMeeting(params),
      savedIds: () => window.horseSavedIds(),
      setSaved: (params) => window.horseSetSaved(params),
      savedMessages: (offset) => window.horseSavedMessages(offset),
      watchAuthor: () => () => {},
      latestReply: (id) => window.horseLatestReply(id),
      messages: (p) => window.horseMessages(p),
      resolveLink: (href) => window.horseResolveLink(href),
      meetingPip: (onVisibility) => {
        const visible = (event: Event) => onVisibility((event as CustomEvent<boolean>).detail);
        window.addEventListener("horse:pip", visible);
        return () => window.removeEventListener("horse:pip", visible);
      },
      requestScreenAccess: () => window.horseRequestScreenAccess(),
      meetingAction: (action) => window.horseMeetingAction(action),
      meetingRoom: (href) => window.horseMeetingRoom(href),
      search: (query, page) => window.horseSearch(query, page),
      searchValues: (query) => window.horseSearchValues(query),
      openSearchResult: (result) => window.horseOpenSearchResult(result),
      retryQuote: (href) => window.horseRetryQuote(href),
      asks: () => window.horseAsks(),
      scheduled: () => window.horseScheduled(),
      changeSchedule: (change) => window.horseChangeSchedule(change),
      canSchedule: () => window.horseCanSchedule(),
      reply: (p) => window.horseReply(p),
      cancelUpload: window.horseCancelUpload,
      submitDialog: (answer) => window.horseSubmitDialog(answer),
      postAction: async (p) => {
        await window.horsePostAction(p);
        window.dispatchEvent(new CustomEvent("horse:update", { detail: { type: "postsChanged" } }));
      },
      emojiImage: (name) => window.horseEmojiImage(name),
      reactionEmojis: (term) => window.horseReactionEmojis(term),
      download: (p) => window.horseDownload(p),
      notificationHistory: (p) => window.horseNotificationHistory(p),
      listDrafts: (owner) => window.horseListDrafts(owner),
      draft: (p) => window.horseDraft(p),
      ask: (q) => window.horseAsk(q),
      openAgentApp: window.horseOpenAgentApp,
      callAgentApp: window.horseCallAgentApp,
      users: (term, id) => window.horseUsers(term, id),
      mentionPeople: (handles) => window.horseMentionPeople(handles),
      mention: (handle) => window.horseMention(handle),
      subscribe: (listener) => {
        const receive = (event: Event) => listener((event as CustomEvent<Update>).detail);
        window.addEventListener("horse:update", receive);
        return () => window.removeEventListener("horse:update", receive);
      },
    }}
  />
);

createRoot(document.getElementById("root")!).render(
  location.hash === "#pip" ? (
    <MeetingPip
      onBack={() => {
        window.opener.focus();
        window.opener.dispatchEvent(new CustomEvent("horse:pip", { detail: false }));
      }}
      onClose={() => window.close()}
    />
  ) : (
    app
  ),
);
