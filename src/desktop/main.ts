import { homedir } from "node:os";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { BrowserView } from "electrobun/main/browser-view";
import { BrowserWindow } from "electrobun/main/browser-window";
import * as ContextMenu from "electrobun/main/context-menu";
import { Updater } from "electrobun/main/updater";
import { type ElectrobunEvent, electrobunEventEmitter } from "electrobun/main/events";
import { openExternal, paths, quit, screenCapture } from "electrobun/main/utils";

import { reviewRequest, type Reviews } from "@domain/reviews";
import { isConfigured, type ModelChoice, type Provider } from "@domain/settings";
import type { Question, Reply, ReplyResult } from "@domain/thread";
import type { HorseRPC } from "@shared/rpc";

import {
  classify,
  createChatSessions,
  installAdapter,
  installedAdapters,
  routingOptions,
} from "../agent/acp";
import { callAgentApp, createAgentApps, openAgentApp } from "../agent/apps";
import { registerHtmlTools } from "../agent/html";
import { channelServer, serveChannels, spaceTools, statusTools, reviewTools } from "../agent/mcp";
import { agentPrompt, chatTitle } from "../agent/thread";
import { saveDownload } from "../files/download";
import { setMRApproval, mergeRequestTitle, previewMR } from "../gitlab/merge-requests";
import { log, openLog, setDebug } from "../log";
import { mailbox } from "../mail/exchange";
import { connections } from "../mattermost/connection";
import { connectMattermost } from "../mattermost/host";
import { verifyBrowserLogin } from "../mattermost/session";
import { signIn } from "../mattermost/sign-in";
import { openStore } from "../storage/store";
import { installApplicationMenu } from "./menu";
import { configureWindows, playVideo, startWindowDrag, videoPoster } from "./windows";

const channel = await Updater.localInfo.channel();
openLog(paths.userLogs, { echo: channel === "dev" });
log.info("main", "Starting", {
  channel,
  version: await Updater.localInfo.version(),
});

mkdirSync(paths.userData, { recursive: true });
const store = openStore(join(paths.userData, "horse.sqlite"));

const settings = await store.settings();
setDebug(settings.debug);
const {
  current: mattermost,
  connect,
  logout,
  resume,
} = connections(settings, store.setConnection, (connection, refresh, active) =>
  connectMattermost(
    connection,
    store,
    (thread) => active() && rpc.send.thread(thread),
    (threadId, message) => active() && rpc.send.message({ threadId, message }),
    (ids) => active() && rpc.send.postsChanged(ids),
    (update) => active() && rpc.send.synced(update),
    () => active() && rpc.send.channelsChanged(undefined),
    refresh,
    (request) => active() && rpc.send.botDialog(request),
    (notification) => active() && rpc.send.notification(notification),
    (online) => active() && rpc.send.online(online),
    (typing) => active() && rpc.send.typing(typing),
    (event) => active() && rpc.send.routing(event),
    (statuses) => active() && rpc.send.presence(statuses),
  ),
);

const reviews: Reviews = async (request) => {
  const { owner } = await mattermost();
  const server = store.gitlabServer();
  return reviewRequest(
    request,
    store.reviewPresets(owner),
    (next) => store.saveReviews(owner, next),
    server,
    async (mr) => mergeRequestTitle(server, mr, await store.gitlabToken(server)),
  );
};

const mcpDirectory = join(homedir(), ".horse", channel);
let stopMcp: (() => void) | undefined;
const mcpKeys = ["channelMcp", "statusMcp", "spaceMcp", "reviewMcp"] as const;
const enabledMcp = new Set<(typeof mcpKeys)[number]>();
function enableMcp() {
  stopMcp?.();
  stopMcp = undefined;
  if (!enabledMcp.size) return;
  const channels = enabledMcp.has("channelMcp") ? mattermost : undefined;
  stopMcp = serveChannels(mcpDirectory, () => {
    const server = channelServer(channels);
    if (enabledMcp.has("statusMcp"))
      statusTools(server, mattermost, () => rpc.send.profileChanged(undefined));
    if (enabledMcp.has("spaceMcp"))
      spaceTools(server, mattermost, () => rpc.send.spacesChanged(undefined));
    if (enabledMcp.has("reviewMcp")) reviewTools(server, reviews);
    return server;
  });
}
function updateMcp(preferences: Partial<typeof settings>) {
  const updates = mcpKeys.filter((key) => preferences[key] !== undefined);
  if (!updates.length) return;
  for (const key of updates) {
    if (preferences[key]) enabledMcp.add(key);
    else enabledMcp.delete(key);
  }
  enableMcp();
}
updateMcp(settings);

const chats = createChatSessions({ createAgentApps, registerHtmlTools });
const runs = new Map<string, AbortController>();
function closeChats() {
  const closing = chats.close();
  for (const run of runs.values()) run.abort(new Error("Stopped"));
  runs.clear();
  return closing;
}

function requireProvider(provider: Provider) {
  if (!store.providerEnabled(provider))
    throw new Error("Provider disabled in Settings → Providers");
}

function chatRuntime({ provider, model, effort }: ModelChoice) {
  return { ...store.routing(provider), aiModel: model, aiEffort: effort };
}

function startChatRun({ messageId, chat }: Question) {
  if (shutdown !== "running") throw new Error("Stopped");
  requireProvider(chat.provider);
  if (runs.has(messageId)) throw new Error("This chat is already running.");
  const controller = new AbortController();
  runs.set(messageId, controller);
  return controller;
}

async function nameChat(
  { messageId, chat, text }: Question,
  answer: string,
  save: (messageId: string, title: string) => void,
) {
  const model = store.titleModelFor(chat);
  if (!model) return;
  const title = await chatTitle(classify, chatRuntime(model), text, answer);
  if (!title || shutdown !== "running") return;
  save(messageId, title);
  rpc.send.chatTitle({ id: messageId, title });
}

async function ask(question: Question) {
  const startedAt = Date.now();
  const { messageId, chat } = question;
  const controller = startChatRun(question);
  try {
    const connection = await mattermost();
    controller.signal.throwIfAborted();
    let first = false;
    const reply = await connection.ask(question, async (q, history) => {
      first = history.length === 0;
      const input = await agentPrompt(q, history, connection.messages, controller.signal);
      return chats.answer(
        { owner: connection.owner, chatId: messageId, threadId: chat.threadId },
        chatRuntime(chat),
        input,
        {
          signal: controller.signal,
          images: { ids: input.imageIds, download: connection.download },
          startedAt,
          onStep: (step) => rpc.send.agentChunk({ id: messageId, step }),
        },
      );
    });
    if (first && !controller.signal.aborted)
      void nameChat(question, reply.answer, connection.setChatTitle).catch(() =>
        log.info("agent", "Could not generate chat title"),
      );
    return reply;
  } finally {
    if (runs.get(messageId) === controller) runs.delete(messageId);
  }
}

const uploads = new Map<string, AbortController>();

async function sendReply(params: Reply): Promise<ReplyResult> {
  const id = params.uploadId;
  if (!id) return (await mattermost()).reply(params);
  const controller = new AbortController();
  uploads.set(id, controller);
  try {
    const client = await mattermost();
    return await client.reply(params, {
      signal: controller.signal,
      progress(progress) {
        if (progress === "posting") uploads.delete(id);
        rpc.send.upload({ id, progress });
      },
    });
  } catch (error) {
    if (controller.signal.aborted) return "cancelled";
    throw error;
  } finally {
    uploads.delete(id);
  }
}

// The view shows a failed request's message only; the log keeps the whole error.
const logged = <T extends Record<string, (...args: never[]) => unknown>>(handlers: T): T =>
  Object.fromEntries(
    Object.entries(handlers).map(([name, handler]) => [
      name,
      async (...args: never[]) => {
        try {
          const started = performance.now();
          const result = await handler(...args);
          log.debug("rpc", name, {
            ms: Math.round(performance.now() - started),
          });
          return result;
        } catch (error) {
          log.error("rpc", name, { error });
          throw error;
        }
      },
    ]),
  ) as T;

const rpc = BrowserView.defineRPC<HorseRPC>({
  handlers: {
    requests: logged({
      openAgentApp: async (ref) => openAgentApp((await mattermost()).owner, ref),
      callAgentApp: async (call) => callAgentApp((await mattermost()).owner, call),
      installAdapter,
      routingOptions: ({ model, provider }) => {
        const runtime = store.routing(provider);
        requireProvider(runtime.aiProvider);
        return routingOptions({ ...runtime, aiModel: model });
      },
      settings: async () => ({
        mcpPath: join(mcpDirectory, "mcp.sock"),
        ...(await store.settings()),
        adapters: installedAdapters(),
      }),
      setPreferences: (preferences) => {
        store.setPreferences(preferences);
        updateMcp(preferences);
        if (preferences.debug !== undefined) setDebug(preferences.debug);
      },
      signIn: async (server) => {
        const login = await signIn(server);
        return login && verifyBrowserLogin(login);
      },
      connect: async (next) => {
        await connect(next);
        await closeChats();
      },
      threads: async (query) => (await mattermost()).threads(query),
      place: async (params) => (await mattermost()).place(params),
      read: async ({ threadId, through }) => (await mattermost()).read(threadId, through),
      me: async () => {
        const client = await mattermost();
        // The socket can open before the new account becomes active.
        rpc.send.online(client.online());
        return client.me();
      },
      setStatus: async (params) => (await mattermost()).setStatus(params),
      setCustomStatus: async (p) => (await mattermost()).setCustomStatus(p),
      // Forgets the login here only: it is the browser's, so revoking it would sign that out too.
      logout: async () => {
        await logout();
        await closeChats();
      },
      gitlab: store.gitlab,
      setMRApproval: async (params) => {
        const server = store.gitlabServer();
        return setMRApproval(server, params, await store.gitlabToken(server));
      },
      previewMR: async (href) => {
        const server = store.gitlabServer();
        return previewMR(server, href, await store.gitlabToken(server));
      },
      reviews,
      spaceRules: async (rules) => (await mattermost()).spaceRules(rules),
      routingHistory: async () => (await mattermost()).routingHistory(),
      spaces: async (change) => (await mattermost()).spaces(change),
      counts: async () => (await mattermost()).counts(),
      channels: async () => (await mattermost()).channels(),
      reorderCategories: async (names) => (await mattermost()).reorderCategories(names),
      setChannelMuted: async (params) => (await mattermost()).setChannelMuted(params),
      recordThreadOpen: async (id) => (await mattermost()).recordThreadOpen(id),
      frequentThreads: async () => (await mattermost()).frequentThreads(),
      recentlySettled: async (space) => (await mattermost()).recentlySettled(space),
      viewChannel: async ({ channelId }) => (await mattermost()).viewChannel(channelId),
      posts: async ({ channelId, cursor }) => (await mattermost()).posts(channelId, cursor),
      inbox: async (params) => mailbox((await mattermost()).mailOwner).inbox(params),
      markMailRead: async (id) => mailbox((await mattermost()).mailOwner).markRead(id),
      mailPreview: async (id) => mailbox((await mattermost()).mailOwner).preview(id),
      calendarEvents: async (params) => (await mattermost()).calendarEvents(params),
      calendarDetails: async (params) => (await mattermost()).calendarDetails(params),
      respondToEvent: async (params) => (await mattermost()).respondToEvent(params),
      calendarGuests: async (params) => (await mattermost()).calendarGuests(params),
      rescheduleMeeting: async (params) => (await mattermost()).rescheduleMeeting(params),
      scheduleMeeting: async (params) => (await mattermost()).scheduleMeeting(params),
      savedIds: async () => (await mattermost()).savedIds(),
      setSaved: async (params) => (await mattermost()).setSaved(params),
      savedMessages: async ({ offset }) => (await mattermost()).savedMessages(offset),
      trackAuthors: async (ids) => (await mattermost()).trackAuthors(ids),
      latestReply: async (id) => (await mattermost()).latestReply(id),
      messages: async ({ threadId, cursor }) => (await mattermost()).messages(threadId, cursor),
      requestScreenAccess: async () => {
        if (screenCapture.hasAccess() || screenCapture.requestAccess()) return true;
        screenCapture.openSettings();
        return false;
      },
      meetingAction: async (action) => (await mattermost()).meetingAction(action),
      meetingRoom: async (href) => (await mattermost()).meetingRoom(href),
      resolveLink: async (href) => (await mattermost()).resolveLink(href),
      search: async ({ query, page }) => (await mattermost()).search(query, page),
      searchValues: async (query) => (await mattermost()).searchValues(query),
      openSearchResult: async (result) => (await mattermost()).openSearchResult(result),
      retryQuote: async (href) => (await mattermost()).retryQuote(href),
      asks: async () => (await mattermost()).asks(),
      scheduled: async () => (await mattermost()).scheduled(),
      changeSchedule: async (change) => (await mattermost()).changeSchedule(change),
      canSchedule: async () => (await mattermost()).canSchedule(),
      reply: sendReply,
      submitDialog: async (answer) => (await mattermost()).submitDialog(answer),
      postAction: async (params) => (await mattermost()).postAction(params),
      emojiImage: async (name) => (await mattermost()).emojiImage(name),
      reactionEmojis: async (term) => (await mattermost()).reactionEmojis(term),
      videoPoster: async (id) => (await mattermost()).videoPoster(id, videoPoster),
      playVideo: async ({ id, name, poster }): Promise<void> =>
        playVideo(main, (await mattermost()).videoUrl(id), name, poster),
      download: async ({ id, name }) =>
        saveDownload(paths.downloads, name, await (await mattermost()).download(id)),
      notificationHistory: store.notificationHistory,
      listDrafts: store.listDrafts,
      draft: store.draft,
      ask,
      users: async ({ term, id }) => (await mattermost()).users(term, id),
      mentionPeople: async ({ handles }) => (await mattermost()).mentionPeople(handles),
      mention: async ({ handle }) => (await mattermost()).mention(handle),
    }),
    messages: {
      cancelUpload: (id) => uploads.get(id)?.abort(),
      stopAgent: (id) => runs.get(id)?.abort(new Error("Stopped")),
      showContextMenu: (items) => ContextMenu.showContextMenu(items),
      activateWindow: () => main.activate(),
      startWindowDrag: () => startWindowDrag(main),
      meetingPip: (active) => setMeetingPip(active),
      resume,
    },
  },
});

const main = new BrowserWindow({
  title: "Horse",
  url: "views://mainview/index.html",
  rpc,
  frame: { width: 1200, height: 800 },
  titleBarStyle: "hiddenInset",
  trafficLightOffset: { x: 4, y: 4 },
});

// Overlap the saved account's initial sync with webview startup. The view
// shares this connection and handles failures through its usual retry path.
if (isConfigured(settings)) void mattermost().catch(() => {});

const setMeetingPip = configureWindows(main, (visible) => rpc.send.pipVisible(visible));

// The view handles workspace navigation. Other links open in the system browser.
electrobunEventEmitter.on(
  "new-window-open",
  ({ data: { detail } }: ElectrobunEvent<{ detail: string | { url: string } }, unknown>) => {
    if (typeof detail === "object") openExternal(detail.url);
  },
);

// Keep the renderer alive until every call leaves or the RPC times out.
let shutdown: "running" | "leaving" | "ready" = "running";
function beforeQuit(event: ElectrobunEvent<unknown, { allow: boolean }>) {
  if (shutdown === "ready") return;
  event.response = { allow: false };
  if (shutdown === "leaving") return;
  shutdown = "leaving";
  const closing = closeChats();
  stopMcp?.();
  const leaving = rpc.request.leaveMeetings(undefined, { maxRequestTime: 2500 }).catch((error) => {
    log.warn("main", "Could not finish leaving meetings", { error: String(error) });
  });
  void Promise.all([closing, leaving]).finally(() => {
    shutdown = "ready";
    quit();
  });
}
electrobunEventEmitter.on("before-quit", beforeQuit);
main.on("will-close", (event) => beforeQuit(event as ElectrobunEvent<unknown, { allow: boolean }>));

ContextMenu.on("context-menu-clicked", (event) => {
  const { action } = (event as { data: { action: string } }).data;
  rpc.send.contextMenuSelected(action);
});

installApplicationMenu((command) => {
  main.activate();
  rpc.send.menuCommand(command);
});
