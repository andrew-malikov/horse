import { pageMenu } from "./components/ui/context-menu";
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
import { pageName, type Page } from "./inbox";
import { AppActor, appMachine, connectionError } from "./app-machine";
import { type Backend, ConversationServices, fetchConversation } from "./backend";
import { accountKey, lastPage, remember } from "./preferences";
import { BotPrompt, useBotForm } from "./modules/bot/BotDialogs";
import { TodayMeetings } from "./modules/calendar/TodayMeetings";
import { MailView } from "./modules/MailView";
import { Calendar } from "./modules/calendar/Calendar";
import { CommandPalette } from "./modules/palette/CommandPalette";
import { CustomStatusButton, ProfileMenu } from "./modules/profile/ProfileMenu";
import { ConnectPrompt } from "./modules/settings/ConnectPrompt";
import { type SettingsSection, SettingsDialog } from "./modules/settings/SettingsDialog";
import { useSignIn } from "./modules/settings/useSignIn";
import { CodeTheme, useCodeThemes } from "./modules/messages/CodeBlock";
import { useTheme } from "./modules/settings/theme";
import { ChannelHeader } from "./modules/channels/ChannelHeader";
import { ThreadHeader } from "./modules/threads/ThreadHeader";
import {
  ConversationStrip,
  useConversationColumns,
} from "./modules/conversations/ConversationStrip";
import { PreparedDraft, type DraftInsertion } from "./modules/composer/PreparedDraft";
import { MeetingHeaderStatus, MeetingProvider, MeetingSurfaces } from "./modules/meetings/Meeting";
import { SavedPostsProvider } from "./modules/saved/SavedPosts";
import { Sidebar } from "./modules/Sidebar";
import { LookUpMention } from "./modules/messages/QuickLook";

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
          setCustomStatus: fromPromise(async ({ input: { status, availability }, signal }) => {
            const profile = await backend.setCustomStatus({ status });
            if (!availability || signal.aborted) return profile;
            return backend.setStatus({
              status: availability,
              dndUntil: availability === "dnd" ? status?.until : undefined,
            });
          }),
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
          <ThemedLayout backend={backend} />
        </ConversationServices.Provider>
      </LookUpMention.Provider>
    </AppActor.Provider>
  );
}

function ThemedLayout({ backend }: { backend: Backend }) {
  const id = AppActor.useSelector((s) => s.context.settings.codeTheme);
  const themes = useCodeThemes(!!id && id !== "auto");
  return (
    <CodeTheme value={themes.find((theme) => theme.id === id)}>
      <Layout backend={backend} />
    </CodeTheme>
  );
}

function isConversation(page: Page): page is Extract<Page, { kind: "thread" | "channel" }> {
  return page.kind === "thread" || page.kind === "channel";
}

// A scroll anchor belongs to history. Only the scroller needs to follow it.
function sameView(a: Page | null | undefined, b: Page | null | undefined) {
  return (
    a === b ||
    (!!a &&
      isConversation(a) &&
      a.kind === b?.kind &&
      a.id === b.id &&
      a.name === b.name &&
      a.link === b.link)
  );
}

function useWorkspacePage(insertion: DraftInsertion | null) {
  const page = AppActor.useSelector((s) => s.context.page, sameView);
  const account = AppActor.useSelector((s) =>
    s.matches("ready") && s.context.me ? accountKey(s.context.settings.server, s.context.me) : null,
  );
  const conversation = AppActor.useSelector(
    ({ context }) =>
      context.page && !isConversation(context.page)
        ? context.pageHistory.back.findLast(isConversation)
        : context.page,
    sameView,
  );
  const conversationName = AppActor.useSelector(({ context }) =>
    pageName(context, conversation ?? null),
  );
  const showConversation = !page || isConversation(page);
  const name = !showConversation ? page.name : conversationName;
  useEffect(() => {
    if (!account || page?.kind === "meeting" || page?.kind === "mail") return;
    remember(
      "horse.page." + account,
      page ? JSON.stringify({ kind: page.kind, id: page.id, name }) : null,
    );
  }, [account, page, name]);
  const channelId = AppActor.useSelector(({ context }) =>
    page?.kind === "thread"
      ? context.messages[page.id]?.find((message) => message.channelId)?.channelId
      : undefined,
  );
  const draft =
    insertion?.account === account && page?.kind === "channel" && page.id === insertion.channelId
      ? insertion
      : null;
  return {
    page,
    account,
    conversation: conversationName ? conversation : null,
    showConversation,
    name,
    draft,
    botChannel: page?.kind === "channel" ? page.id : channelId,
  };
}

function WindowTitle({
  page,
  name,
  columns,
}: {
  page: Page | null;
  name?: string;
  columns: number;
}) {
  if (columns !== 1 && page && isConversation(page)) return null;
  if (page?.kind === "thread" && name) return <ThreadHeader chat={page} name={name} />;
  if (page?.kind === "channel")
    return (
      <div className="flex min-w-0 max-w-[75%] items-center gap-2">
        <span className="max-w-full shrink-0 truncate">{name ?? "Horse"}</span>
        <ChannelHeader key={page.id} id={page.id} />
      </div>
    );
  return (
    <span className={page?.kind === "calendar" ? "truncate @max-[34rem]:sr-only" : "truncate"}>
      {name ?? "Horse"}
    </span>
  );
}

function Layout({ backend }: { backend: Backend }) {
  const { meetingRoom } = backend;
  const [calendarHeader, setCalendarHeader] = useState<HTMLDivElement | null>(null);
  const [workspaceSidebar, setWorkspaceSidebar] = useState<HTMLDivElement | null>(null);
  const actor = AppActor.useActorRef();
  const [insertion, setInsertion] = useState<DraftInsertion | null>(null);
  const {
    page,
    account,
    conversation,
    showConversation,
    name,
    draft: preparedDraft,
    botChannel,
  } = useWorkspacePage(insertion);
  const calendarPage = page?.kind === "calendar";
  const mailPage = page?.kind === "mail";
  const meetingPage = page?.kind === "meeting";
  const hasMail = AppActor.useSelector((s) => isChatZone(s.context.settings.server));
  const [columns, measureWorkspace] = useConversationColumns();
  const bot = useBotForm(backend, account, botChannel);
  const signIn = useSignIn(backend.signIn);
  const showConnectPrompt = AppActor.useSelector(
    (s) =>
      !s.context.me &&
      (s.matches("ready") || s.matches({ opening: "offline" }) || !!s.context.error),
  );
  const appError = AppActor.useSelector((s) => s.context.error);
  const error = signIn.error || (connectionError(appError) ? null : appError);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);

  useTheme(AppActor.useSelector((s) => s.context.settings.theme));

  return (
    <SidebarProvider
      onContextMenuCapture={(event) => pageMenu(event, actor.getSnapshot().context.settings.server)}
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
              <header className="@container relative flex h-10 shrink-0 items-center pl-20 text-sm font-semibold select-none">
                <div className="electrobun-webkit-app-region-drag absolute top-0 left-0 h-10 w-20" />
                {!showConnectPrompt && (
                  <div className="electrobun-webkit-app-region-no-drag mr-2 flex shrink-0 items-center">
                    <PageHistoryButtons />
                  </div>
                )}
                <WindowTitle page={page} name={name} columns={columns} />
                {calendarPage ? (
                  <div ref={setCalendarHeader} className="min-w-0 flex-1" />
                ) : (
                  <WindowDragSpace start={backend.startWindowDrag} />
                )}
                <div className="electrobun-webkit-app-region-no-drag mr-2 ml-auto flex items-center gap-1">
                  {account && (
                    <TodayMeetings
                      hidden={!showConversation && !mailPage}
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
                    {conversation ? (
                      <BotPrompt value={bot.prompt}>
                        <PreparedDraft value={preparedDraft}>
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
                  <MeetingSurfaces visibleId={meetingPage ? page.id : undefined} />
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
