import { mkdirSync } from "node:fs";
import { join } from "node:path";

import * as ApplicationMenu from "electrobun/main/app-menu";
import { BrowserView } from "electrobun/main/browser-view";
import { BrowserWindow } from "electrobun/main/browser-window";
import { Updater } from "electrobun/main/updater";
import { type ElectrobunEvent, electrobunEventEmitter } from "electrobun/main/events";
import { openExternal, paths, quit } from "electrobun/main/utils";

import { type Connection, isConfigured } from "@domain/settings";
import type { Question } from "@domain/thread";
import { doublePress } from "@shared/double-press";
import type { HorseRPC } from "@shared/rpc";
import { saveDownload } from "./download";
import { log, openLog, setDebug } from "./log";
import { connectMattermost, verifyBrowserLogin } from "./mattermost";
import { meetingPip } from "./meeting-pip";
import { signIn } from "./sign-in";
import { openStore } from "./store";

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
let connection: Connection = settings;
let session: ReturnType<typeof connectMattermost> | undefined;

const mattermost = () => {
  if (!isConfigured(connection))
    throw new Error("Connect to Mattermost in Settings: press Shift twice.");
  if (session) return session;
  const attempt = connectMattermost(
    connection,
    store,
    (thread) => rpc.send.thread(thread),
    (threadId, message) => rpc.send.message({ threadId, message }),
    (ids) => rpc.send.postsChanged(ids),
    (update) => rpc.send.synced(update),
    () => rpc.send.channelsChanged(undefined),
    (cookie) => {
      if (session !== attempt) return;
      connection = { ...connection, session: cookie };
      log.info("mattermost", "The gateway refreshed the session cookie");
      store.setConnection(connection).catch((error) =>
        log.error("store", "Saving the refreshed session failed", {
          error,
        }),
      );
    },
    (request) => rpc.send.botDialog(request),
  );
  session = attempt;
  attempt.catch(() => {
    if (session === attempt) session = undefined;
  });
  return attempt;
};

const replaceConnection = async (next: Connection) => {
  await store.setConnection(next);
  (await session?.catch(() => null))?.close();
  session = undefined;
  connection = next;
};

// shortcut: no agent yet, it echoes the question; wire the agent harness here.
const agent = async ({ text }: Question) => `You asked "${text}". A real agent would answer here.`;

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
      settings: store.settings,
      setPreferences: (preferences) => {
        store.setPreferences(preferences);
        if (preferences.debug !== undefined) setDebug(preferences.debug);
      },
      signIn: async (server) => {
        const login = await signIn(server);
        return login && verifyBrowserLogin(login);
      },
      connect: async (next) => {
        await replaceConnection(next);
        await mattermost();
      },
      threads: async (query) => (await mattermost()).threads(query),
      place: async (params) => (await mattermost()).place(params),
      read: async ({ threadId, through }) => (await mattermost()).read(threadId, through),
      me: async () => (await mattermost()).me(),
      setStatus: async (params) => (await mattermost()).setStatus(params),
      clearCustomStatus: async () => (await mattermost()).clearCustomStatus(),
      // Forgets the login here only: it is the browser's, so revoking it would sign that out too.
      logout: async () => {
        const { server, userAgent } = await store.settings();
        const next = {
          server,
          userAgent,
          token: "",
          session: "",
          antibot: "",
        };
        await replaceConnection(next);
      },
      spaceRules: async (rules) => (await mattermost()).spaceRules(rules),
      spaces: async (change) => {
        const connected = isConfigured(connection) ? await mattermost().catch(() => null) : null;
        return connected ? connected.spaces(change) : store.spaces(change);
      },
      counts: async () => (await mattermost()).counts(),
      channels: async () => (await mattermost()).channels(),
      setChannelMuted: async (params) => (await mattermost()).setChannelMuted(params),
      recordThreadOpen: async (id) => (await mattermost()).recordThreadOpen(id),
      frequentThreads: async () => (await mattermost()).frequentThreads(),
      viewChannel: async ({ channelId }) => (await mattermost()).viewChannel(channelId),
      posts: async ({ channelId, cursor }) => (await mattermost()).posts(channelId, cursor),
      calendarEvents: async (params) => (await mattermost()).calendarEvents(params),
      calendarGuests: async (params) => (await mattermost()).calendarGuests(params),
      scheduleMeeting: async (params) => (await mattermost()).scheduleMeeting(params),
      savedIds: async () => (await mattermost()).savedIds(),
      setSaved: async (params) => (await mattermost()).setSaved(params),
      savedMessages: async ({ offset }) => (await mattermost()).savedMessages(offset),
      messages: async ({ threadId, cursor }) => (await mattermost()).messages(threadId, cursor),
      meetingRoom: async (href) => (await mattermost()).meetingRoom(href),
      resolveLink: async (href) => (await mattermost()).resolveLink(href),
      search: async (query) => (await mattermost()).search(query),
      searchValues: async (query) => (await mattermost()).searchValues(query),
      openSearchResult: async (result) => (await mattermost()).openSearchResult(result),
      retryQuote: async (href) => (await mattermost()).retryQuote(href),
      asks: store.asks,
      canSchedule: async () => (await mattermost()).canSchedule(),
      reply: async (params) => (await mattermost()).reply(params),
      submitDialog: async (answer) => (await mattermost()).submitDialog(answer),
      postAction: async (params) => (await mattermost()).postAction(params),
      reactionEmojis: async (term) => (await mattermost()).reactionEmojis(term),
      download: async ({ id, name }) =>
        saveDownload(paths.downloads, name, await (await mattermost()).download(id)),
      draft: store.draft,
      ask: (question) => store.ask(question, agent),
      users: async ({ term, id }) => (await mattermost()).users(term, id),
      mention: async ({ handle }) => (await mattermost()).mention(handle),
    }),
    messages: {
      meetingPip: (active) => setMeetingPip(active),
      resume: () => {
        void session?.then(
          (client) => client.resume(),
          () => {},
        );
      },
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

const setMeetingPip = meetingPip(main, (visible) => rpc.send.pipVisible(visible));

// The view handles workspace navigation. Other links open in the system browser.
electrobunEventEmitter.on(
  "new-window-open",
  ({ data: { detail } }: ElectrobunEvent<{ detail: string | { url: string } }, unknown>) => {
    if (typeof detail === "object") openExternal(detail.url);
  },
);

const quitPressed = doublePress(1000);
ApplicationMenu.setApplicationMenu([
  { submenu: [{ label: "Quit Horse", action: "quit", accelerator: "q" }] },
  {
    label: "Edit",
    submenu: [
      { role: "paste" },
      ...(process.platform === "darwin"
        ? [{ label: "Paste with Control", role: "paste", accelerator: "Control+V" }]
        : []),
    ],
  },
]);
ApplicationMenu.on("application-menu-clicked", (event) => {
  const { action } = (event as { data: { action: string } }).data;
  if (action === "quit" && quitPressed()) quit();
});
