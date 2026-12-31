import { connectContextMenu, selectContextMenu } from "./components/ui/context-menu";
import "./index.css";

import { Electroview } from "electrobun/view";
import { lazy } from "react";
import { createRoot } from "react-dom/client";

import { leaveMeetings } from "../jitsi/conference";
import type { HorseRPC, PipRPC } from "@shared/rpc";
import type { Update } from "./backend";
import { MeetingPip } from "./modules/meetings/MeetingPip";

const isPip = location.hash === "#pip";
const App = lazy(async () => ({ default: (await import("./App")).App }));

let pipVisible: ((visible: boolean) => void) | undefined;
const listeners = new Set<(update: Update) => void>();
const notify = (update: Update) => listeners.forEach((listener) => listener(update));

const rpc = Electroview.defineRPC<HorseRPC>({
  handlers: {
    requests: { leaveMeetings },
    messages: {
      contextMenuSelected: selectContextMenu,
      menuCommand: (command) => notify({ type: "menu", command }),
      pipVisible: (visible) => pipVisible?.(visible),
      chatTitle: (update) => notify({ type: "chatTitle", ...update }),
      agentChunk: (chunk) => notify({ type: "agentChunk", ...chunk }),
      thread: (thread) => notify({ type: "thread", thread }),
      botDialog: (request) => notify({ type: "botDialog", request }),
      message: ({ threadId, message }) => notify({ type: "message", threadId, message }),
      postsChanged: (ids) => notify({ type: "postsChanged", ids }),
      synced: (update) => notify({ type: "synced", ...update }),
      routing: (event) => notify({ type: "routing", event }),
      upload: (upload) => notify({ type: "upload", ...upload }),
      typing: (typing) => notify({ type: "typing", typing }),
      presence: (statuses) => notify({ type: "presence", statuses }),
      online: (online) => notify({ type: "online", online }),
      notification: (notification) => notify({ type: "notification", notification }),
      profileChanged: () => notify({ type: "profile" }),
      spacesChanged: () => notify({ type: "spacesChanged" }),
      channelsChanged: () => notify({ type: "channelsChanged" }),
    },
  },
  // Agent asks run for minutes; the 1s default would fail them.
  maxRequestTime: Infinity,
});

const root = createRoot(document.getElementById("root")!);
if (isPip) {
  const preview = Electroview.defineRPC<PipRPC>({ handlers: { requests: {}, messages: {} } });
  new Electroview({ rpc: preview });
  root.render(
    <MeetingPip
      onBack={() => preview.send.activateWindow(undefined)}
      onClose={() => preview.send.dismiss(undefined)}
    />,
  );
} else {
  connectContextMenu((items) => rpc.send.showContextMenu(items));
  new Electroview({ rpc });
  window.addEventListener("pagehide", leaveMeetings);
  let lastCheck = Date.now();
  let lastResume = 0;
  const resume = () => {
    const now = Date.now();
    if (now - lastResume < 2000) return;
    lastResume = now;
    rpc.send.resume(undefined);
    notify({ type: "resume" });
  };
  window.addEventListener("focus", resume);
  window.addEventListener("online", resume);
  // Sleep can leave the window focused. Check the clock locally without polling the server.
  setInterval(() => {
    const now = Date.now();
    if (now - lastCheck > 30_000) resume();
    lastCheck = now;
  }, 10_000);
}

// Batch mounted avatars across panes and repeated posts into one presence subscription.
const authors = new Map<string, number>();
let pendingAuthors: ReturnType<typeof setTimeout> | undefined;
function syncAuthors() {
  clearTimeout(pendingAuthors);
  pendingAuthors = setTimeout(() => {
    void rpc.request.trackAuthors([...authors.keys()]).catch(console.error);
  }, 100);
}

const app = (
  <App
    backend={{
      routingOptions: (model, provider) => rpc.request.routingOptions({ model, provider }),
      stopAgent: (id) => rpc.send.stopAgent(id),
      installAdapter: (provider) => rpc.request.installAdapter(provider),
      settings: () => rpc.request.settings(),
      setPreferences: (preferences) => rpc.request.setPreferences(preferences),
      signIn: (server) => rpc.request.signIn(server),
      connect: (connection) => rpc.request.connect(connection),
      threads: (params) => rpc.request.threads(params),
      place: (params) => rpc.request.place(params),
      read: (params) => rpc.request.read(params),
      me: () => rpc.request.me(),
      setStatus: (p) => rpc.request.setStatus(p),
      setCustomStatus: (p) => rpc.request.setCustomStatus(p),
      logout: () => rpc.request.logout(),
      gitlab: (params) => rpc.request.gitlab(params),
      setMRApproval: (params) => rpc.request.setMRApproval(params),
      previewMR: (href) => rpc.request.previewMR(href),
      reviews: (params) => rpc.request.reviews(params),
      spaceRules: (rules) => rpc.request.spaceRules(rules),
      routingHistory: () => rpc.request.routingHistory(),
      spaces: (change) => rpc.request.spaces(change),
      counts: () => rpc.request.counts(),
      channels: () => rpc.request.channels(),
      reorderCategories: (names) => rpc.request.reorderCategories(names),
      setChannelMuted: (params) => rpc.request.setChannelMuted(params),
      recordThreadOpen: (id) => rpc.request.recordThreadOpen(id),
      frequentThreads: () => rpc.request.frequentThreads(),
      recentlySettled: (space) => rpc.request.recentlySettled(space),
      viewChannel: (params) => rpc.request.viewChannel(params),
      posts: (params) => rpc.request.posts(params),
      inbox: (params) => rpc.request.inbox(params),
      markMailRead: (id) => rpc.request.markMailRead(id),
      mailPreview: (id) => rpc.request.mailPreview(id),
      calendarEvents: (params) => rpc.request.calendarEvents(params),
      calendarDetails: (params) => rpc.request.calendarDetails(params),
      respondToEvent: (params) => rpc.request.respondToEvent(params),
      calendarGuests: (params) => rpc.request.calendarGuests(params),
      rescheduleMeeting: (params) => rpc.request.rescheduleMeeting(params),
      scheduleMeeting: (params) => rpc.request.scheduleMeeting(params),
      savedIds: () => rpc.request.savedIds(),
      setSaved: (params) => rpc.request.setSaved(params),
      savedMessages: (offset) => rpc.request.savedMessages({ offset }),
      watchAuthor: (id) => {
        if (!authors.has(id)) syncAuthors();
        authors.set(id, (authors.get(id) ?? 0) + 1);
        return () => {
          const remaining = authors.get(id)! - 1;
          if (remaining) authors.set(id, remaining);
          else {
            authors.delete(id);
            syncAuthors();
          }
        };
      },
      latestReply: (id) => rpc.request.latestReply(id),
      messages: (params) => rpc.request.messages(params),
      resolveLink: (href) => rpc.request.resolveLink(href),
      startWindowDrag: () => rpc.send.startWindowDrag(undefined),
      activateWindow: () => rpc.send.activateWindow(undefined),
      meetingPip: (onVisibility) => {
        pipVisible = onVisibility;
        rpc.send.meetingPip(true);
        return () => {
          pipVisible = undefined;
          rpc.send.meetingPip(false);
        };
      },
      requestScreenAccess: () => rpc.request.requestScreenAccess(),
      meetingAction: (action) => rpc.request.meetingAction(action),
      meetingRoom: (href) => rpc.request.meetingRoom(href),
      search: (query, page) => rpc.request.search({ query, page }),
      searchValues: (query) => rpc.request.searchValues(query),
      openSearchResult: (result) => rpc.request.openSearchResult(result),
      retryQuote: (href) => rpc.request.retryQuote(href),
      asks: () => rpc.request.asks(),
      scheduled: () => rpc.request.scheduled(),
      changeSchedule: (change) => rpc.request.changeSchedule(change),
      canSchedule: () => rpc.request.canSchedule(),
      cancelUpload: (id) => rpc.send.cancelUpload(id),
      reply: (params) => rpc.request.reply(params),
      submitDialog: (answer) => rpc.request.submitDialog(answer),
      postAction: (params) => rpc.request.postAction(params),
      emojiImage: (name) => rpc.request.emojiImage(name),
      reactionEmojis: (term) => rpc.request.reactionEmojis(term),
      videoPoster: navigator.platform.startsWith("Mac")
        ? (id) => rpc.request.videoPoster(id)
        : undefined,
      playVideo: (params) => rpc.request.playVideo(params),
      download: (params) => rpc.request.download(params),
      notificationHistory: (params) => rpc.request.notificationHistory(params),
      listDrafts: (owner) => rpc.request.listDrafts({ owner }),
      draft: (params) => rpc.request.draft(params),
      ask: (question) => rpc.request.ask(question),
      openAgentApp: (ref) => rpc.request.openAgentApp(ref),
      callAgentApp: (call) => rpc.request.callAgentApp(call),
      users: (term, id) => rpc.request.users({ term, id }),
      mentionPeople: (handles) => rpc.request.mentionPeople({ handles }),
      mention: (handle) => rpc.request.mention({ handle }),
      subscribe: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    }}
  />
);

if (!isPip) root.render(app);
