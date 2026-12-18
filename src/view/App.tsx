import { ChevronLeft, ChevronRight } from "lucide-react";
import { type CSSProperties, useEffect, useState } from "react";
import { fromCallback, fromPromise } from "xstate";

import { isChatZone } from "@domain/settings";
import { parseChatLink } from "@domain/thread";

import { Alert, AlertDescription } from "./components/ui/alert";
import { Button } from "./components/ui/button";
import { SidebarProvider } from "./components/ui/sidebar";
import { WindowDragSpace } from "./WindowDragSpace";
import { BottomBar } from "./BottomBar";
import { chime, enableAudio } from "./chime";
import { pageName } from "./inbox";
import { AppActor, appMachine } from "./app-machine";
import { type Backend, ConversationServices, fetchConversation } from "./backend";
import { accountKey, lastPage, remember } from "./preferences";
import { BotPrompt, useBotForm } from "./modules/threads/BotDialogs";
import { TodayMeetings } from "./modules/calendar/TodayMeetings";
import { MailView } from "./modules/MailView";
import { Calendar } from "./modules/calendar/Calendar";
import { CommandPalette } from "./modules/palette/CommandPalette";
import { CustomStatusButton, ProfileMenu } from "./modules/profile/ProfileMenu";
import { ConnectPrompt } from "./modules/settings/ConnectPrompt";
import { type SettingsSection, SettingsDialog } from "./modules/settings/SettingsDialog";
import { useSignIn } from "./modules/settings/useSignIn";
import { useTheme } from "./modules/settings/theme";
import { ThreadHeader } from "./modules/threads/ThreadHeader";
import { ConversationStrip, useConversationColumns } from "./modules/threads/ConversationStrip";
import { PreparedDraft, type DraftInsertion } from "./modules/threads/PreparedDraft";
import {
  MeetingHeaderControls,
  MeetingHeaderStatus,
  MeetingProvider,
  MeetingSurfaces,
} from "./modules/threads/Meeting";
import { SavedPostsProvider } from "./modules/threads/SavedPosts";
import { Sidebar } from "./modules/threads/ThreadList";
import { LookUpMention } from "./modules/threads/QuickLook";

export function App({ backend }: { backend: Backend }) {
  return (
    <AppActor.Provider
      logic={appMachine.provide({
        actions: {
          chime: (_, { senderId }) => chime(senderId),
          saveNotifications: ({ context }) => {
            const { me, settings, notices, notificationsUnread } = context;
            if (me)
              void backend
                .notificationHistory({
                  owner: accountKey(settings.server, me),
                  history: { notices, notificationsUnread },
                })
                .catch(console.error);
          },
          recordThreadOpen: (_, { id }) => {
            void backend.recordThreadOpen(id).catch(() => {});
          },
        },
        actors: {
          settings: fromPromise(() => backend.settings()),
          setPreferences: fromPromise(({ input }) => backend.setPreferences(input)),
          connect: fromPromise(async ({ input }) => {
            await backend.connect(input);
            return input;
          }),
          load: fromPromise(async ({ input: server }) => {
            const [asks, counts, me, spaces, canSchedule] = await Promise.all([
              backend.asks(),
              backend.counts(),
              backend.me(),
              backend.spaces(),
              backend.canSchedule().catch(() => false),
            ]);
            const owner = accountKey(server, me);
            return {
              ...(await backend.notificationHistory({ owner })),
              asks,
              counts,
              me,
              spaces,
              canSchedule,
              page: lastPage(owner),
            };
          }),
          threads: fromPromise(({ input }) => backend.threads(input)),
          place: fromPromise(({ input }) => backend.place(input)),
          read: fromPromise(({ input }) => backend.read(input)),
          spaces: fromPromise(({ input }) => backend.spaces(input)),
          counts: fromPromise(() => backend.counts()),
          me: fromPromise(() => backend.me()),
          setStatus: fromPromise(({ input }) => backend.setStatus(input)),
          setCustomStatus: fromPromise(({ input }) => backend.setCustomStatus(input)),
          logout: fromPromise(() => backend.logout()),
          channels: fromPromise(() => backend.channels()),
          reorderCategories: fromPromise(({ input }) => backend.reorderCategories(input)),
          setChannelMuted: fromPromise(({ input }) => backend.setChannelMuted(input)),
          viewChannel: fromPromise(({ input }) => backend.viewChannel(input)),
          resolveDestination: fromPromise(({ input }) =>
            typeof input === "string"
              ? backend.resolveLink(input)
              : backend.openSearchResult(input),
          ),
          messages: fromPromise(({ input, signal }) => fetchConversation(backend, input, signal)),
          updates: fromCallback(({ sendBack }) => {
            const focus = () => sendBack({ type: "focusChanged", focused: document.hasFocus() });
            const cleanupAudio = enableAudio();
            const unsubscribe = backend.subscribe(sendBack);
            window.addEventListener("focus", focus);
            window.addEventListener("blur", focus);
            focus();
            return () => {
              cleanupAudio();
              unsubscribe();
              window.removeEventListener("focus", focus);
              window.removeEventListener("blur", focus);
            };
          }),
          reply: fromPromise(({ input }) => backend.reply(input)),
          ask: fromPromise(({ input }) => backend.ask(input)),
        },
      })}
    >
      <LookUpMention.Provider value={backend.mention}>
        <ConversationServices.Provider value={backend}>
          <Layout backend={backend} />
        </ConversationServices.Provider>
      </LookUpMention.Provider>
    </AppActor.Provider>
  );
}

function Layout({ backend }: { backend: Backend }) {
  const { meetingRoom } = backend;
  const [meetingHeader, setMeetingHeader] = useState<HTMLDivElement | null>(null);
  const [calendarHeader, setCalendarHeader] = useState<HTMLDivElement | null>(null);
  const [workspaceSidebar, setWorkspaceSidebar] = useState<HTMLDivElement | null>(null);
  const actor = AppActor.useActorRef();
  const [insertion, setInsertion] = useState<DraftInsertion | null>(null);
  const page = AppActor.useSelector((s) => s.context.page);
  const account = AppActor.useSelector((s) =>
    s.matches("ready") && s.context.me ? accountKey(s.context.settings.server, s.context.me) : null,
  );
  const calendarPage = page?.kind === "calendar";
  const hasMail = AppActor.useSelector((s) => isChatZone(s.context.settings.server));
  const mailPage = page?.kind === "mail";
  const meetingPage = page?.kind === "meeting";
  const conversation = AppActor.useSelector(({ context }) =>
    context.page && context.page.kind !== "thread" && context.page.kind !== "channel"
      ? context.pageHistory.back.findLast(
          (entry) => entry.kind === "thread" || entry.kind === "channel",
        )
      : context.page,
  );
  const conversationName = AppActor.useSelector(({ context }) =>
    pageName(context, conversation ?? null),
  );
  const [columns, measureWorkspace] = useConversationColumns();
  const channelId = AppActor.useSelector(({ context }) =>
    page?.kind === "thread"
      ? context.messages[page.id]?.find((message) => message.channelId)?.channelId
      : undefined,
  );
  const bot = useBotForm(backend, account, page?.kind === "channel" ? page.id : channelId);
  const showConversation = !calendarPage && !meetingPage && !mailPage;
  const showWindowTitle = !showConversation || !page || columns === 1;
  const name = !showConversation ? page.name : conversationName;
  useEffect(() => {
    if (!account || page?.kind === "meeting" || mailPage) return;
    remember(
      "horse.page." + account,
      page ? JSON.stringify({ kind: page.kind, id: page.id, name }) : null,
    );
  }, [account, page, name, mailPage]);
  const signIn = useSignIn(backend.signIn);
  const showConnectPrompt = AppActor.useSelector(
    (s) =>
      !s.context.me &&
      (s.matches("ready") || s.matches({ opening: "offline" }) || !!s.context.error),
  );
  const appError = AppActor.useSelector((s) => s.context.error);
  const error = signIn.error || appError;
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  useTheme(AppActor.useSelector((s) => s.context.settings.theme));

  return (
    <SidebarProvider
      className="relative h-screen flex-col"
      style={{ "--sidebar-width": "320px" } as CSSProperties}
      onKeyDown={(event) => {
        // macOS maps Ctrl+A to the start of the line.
        if (
          event.defaultPrevented ||
          !event.ctrlKey ||
          event.metaKey ||
          event.altKey ||
          event.shiftKey ||
          event.nativeEvent.isComposing ||
          event.key.toLowerCase() !== "a" ||
          !navigator.platform.startsWith("Mac")
        )
          return;
        const field = event.target;
        if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
          field.select();
        } else if (field instanceof HTMLElement && field.isContentEditable) {
          field.ownerDocument.getSelection()?.selectAllChildren(field);
        } else return;
        event.preventDefault();
      }}
      onClick={(event) => {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.altKey ||
          event.shiftKey
        )
          return;
        if (!(event.target instanceof Element)) return;
        const href = event.target.closest("a[href]:not([download])")?.getAttribute("href");
        const state = actor.getSnapshot();
        if (!state.matches("ready") || !href || !parseChatLink(href, state.context.settings.server))
          return;
        event.preventDefault();
        actor.send({ type: "openLink", href });
      }}
    >
      {bot.modal}
      <SavedPostsProvider backend={backend} account={account}>
        <MeetingProvider key={String(showConnectPrompt)} meetingRoom={meetingRoom}>
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            <main ref={measureWorkspace} className="relative flex min-w-0 flex-1 flex-col">
              {/* Titlebar: macOS draws the window buttons over the left padding. */}
              <header
                className={`@container relative flex shrink-0 items-center pl-20 text-sm font-semibold select-none ${meetingPage ? "min-h-10 flex-wrap" : "h-10"}`}
              >
                <div className="electrobun-webkit-app-region-drag absolute top-0 left-0 h-10 w-20" />
                {!showConnectPrompt && (
                  <div className="electrobun-webkit-app-region-no-drag mr-2 flex shrink-0 items-center">
                    <PageHistoryButtons />
                    {meetingPage && <MeetingHeaderControls id={page.id} />}
                  </div>
                )}
                {showWindowTitle &&
                  (page?.kind === "thread" && name ? (
                    <ThreadHeader chat={page} name={name} />
                  ) : (
                    <span
                      className={
                        calendarPage
                          ? "truncate @max-[34rem]:sr-only"
                          : meetingPage
                            ? "truncate max-w-[calc(100cqw-35rem)] @max-[40rem]:sr-only"
                            : "truncate"
                      }
                    >
                      {name ?? "Horse"}
                    </span>
                  ))}
                {meetingPage && (
                  <div
                    ref={setMeetingHeader}
                    role="group"
                    aria-label="Call actions"
                    className="electrobun-webkit-app-region-no-drag mx-2 flex shrink-0 flex-wrap items-center gap-1 @max-[40rem]:order-last @max-[40rem]:mx-0 @max-[40rem]:basis-full @max-[40rem]:justify-center"
                  />
                )}
                {calendarPage ? (
                  <div ref={setCalendarHeader} className="min-w-0 flex-1" />
                ) : (
                  <WindowDragSpace start={backend.startWindowDrag} />
                )}
                <div className="electrobun-webkit-app-region-no-drag mr-2 ml-auto flex items-center gap-1">
                  {account && (
                    <TodayMeetings
                      hidden={!showConversation}
                      key={account}
                      account={account}
                      calendarEvents={backend.calendarEvents}
                    />
                  )}
                  {meetingPage && <MeetingHeaderStatus id={page.id} />}
                  <div className="group/profile flex items-center">
                    <CustomStatusButton />
                    <ProfileMenu signIn={signIn} />
                  </div>
                </div>
              </header>
              {showConnectPrompt ? (
                <ConnectPrompt
                  signIn={signIn}
                  onSettings={() => setSettingsSection("mattermost")}
                />
              ) : (
                <>
                  {calendarPage && account && (
                    <Calendar
                      appointment={page.appointment}
                      account={account}
                      backend={backend}
                      header={calendarHeader}
                      sidebar={workspaceSidebar}
                    />
                  )}
                  {account && hasMail && (
                    <MailView
                      target={mailPage ? page : null}
                      columns={columns}
                      key={account}
                      sidebar={workspaceSidebar}
                      backend={backend}
                    />
                  )}
                  <div className={showConversation ? "contents" : "hidden"}>
                    {conversationName &&
                    (conversation?.kind === "thread" || conversation?.kind === "channel") ? (
                      <BotPrompt value={bot.prompt}>
                        <PreparedDraft
                          value={
                            insertion?.account === account &&
                            page?.kind === "channel" &&
                            page.id === insertion.channelId
                              ? insertion
                              : null
                          }
                        >
                          <ConversationStrip
                            key={account}
                            current={conversation}
                            columns={columns}
                          />
                        </PreparedDraft>
                      </BotPrompt>
                    ) : (
                      <p className="text-muted-foreground flex-1 p-8">No thread selected.</p>
                    )}
                  </div>
                  <MeetingSurfaces
                    header={meetingHeader}
                    visibleId={meetingPage ? page.id : undefined}
                  />
                </>
              )}
              {error && (
                <Alert variant="destructive" className="absolute top-10 right-2 left-2 z-50 w-auto">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
            </main>
            {!showConnectPrompt && <Sidebar backend={backend} workspaceRef={setWorkspaceSidebar} />}
          </div>
          <BottomBar
            sidebar={!showConnectPrompt}
            onSettings={() => setSettingsSection("appearance")}
          />
        </MeetingProvider>
        <CommandPalette
          backend={backend}
          onSettings={(section = "appearance") => setSettingsSection(section)}
          onDraft={(draft) => {
            if (!account) return;
            setInsertion({ ...draft, account, done: () => setInsertion(null) });
            actor.send({ type: "selectChannel", channelId: draft.channelId });
          }}
        />
        <SettingsDialog
          backend={backend}
          signIn={signIn}
          section={settingsSection}
          onSection={setSettingsSection}
        />
      </SavedPostsProvider>
    </SidebarProvider>
  );
}

function PageHistoryButtons() {
  const { send } = AppActor.useActorRef();
  const canGoBack = AppActor.useSelector((s) => s.context.pageHistory.back.length > 0);
  const canGoForward = AppActor.useSelector((s) => s.context.pageHistory.forward.length > 0);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Go back"
        title="Go back"
        disabled={!canGoBack}
        onClick={() => send({ type: "go", direction: "back" })}
      >
        <ChevronLeft />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Go forward"
        title="Go forward"
        disabled={!canGoForward}
        onClick={() => send({ type: "go", direction: "forward" })}
      >
        <ChevronRight />
      </Button>
    </>
  );
}
