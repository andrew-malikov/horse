import { Archive, ArchiveRestore } from "lucide-react";
import { type CSSProperties, useState } from "react";
import { fromCallback, fromPromise } from "xstate";

import { isConfigured } from "@domain/settings";
import type { Thread } from "@domain/thread";

import { Alert, AlertDescription } from "./components/ui/alert";
import { Button } from "./components/ui/button";
import { SidebarProvider, SidebarTrigger, useSidebar } from "./components/ui/sidebar";
import { AppActor, appMachine, selectedThread } from "./app-machine";
import type { Backend } from "./backend";
import { CommandPalette } from "./modules/palette/CommandPalette";
import { ProfileMenu } from "./modules/profile/ProfileMenu";
import { ConnectPrompt } from "./modules/settings/ConnectPrompt";
import { type SettingsSection, SettingsDialog } from "./modules/settings/SettingsDialog";
import { useTheme } from "./modules/settings/theme";
import { Conversation } from "./modules/threads/Conversation";
import { Sidebar } from "./modules/threads/ThreadList";

export function App({ backend }: { backend: Backend }) {
  return (
    <AppActor.Provider
      logic={appMachine.provide({
        actors: {
          settings: fromPromise(() => backend.settings()),
          setPreferences: fromPromise(({ input }) => backend.setPreferences(input)),
          connect: fromPromise(({ input }) => backend.connect(input)),
          load: fromPromise(async () => {
            const [asks, counts, me] = await Promise.all([
              backend.asks(),
              backend.counts(),
              backend.me(),
            ]);
            return { asks, counts, me };
          }),
          threads: fromPromise(({ input }) => backend.threads(input)),
          place: fromPromise(({ input }) => backend.place(input)),
          read: fromPromise(({ input }) => backend.read(input)),
          counts: fromPromise(() => backend.counts()),
          me: fromPromise(() => backend.me()),
          setStatus: fromPromise(({ input }) => backend.setStatus(input)),
          clearCustomStatus: fromPromise(() => backend.clearCustomStatus()),
          logout: fromPromise(() => backend.logout()),
          channels: fromPromise(() => backend.channels()),
          messages: fromPromise(({ input }) => backend.messages(input)),
          updates: fromCallback(({ sendBack }) => backend.subscribe(sendBack)),
          reply: fromPromise(({ input }) => backend.reply(input)),
          ask: fromPromise(({ input }) => backend.ask(input)),
        },
      })}
    >
      <Layout />
    </AppActor.Provider>
  );
}

function Layout() {
  const selected = AppActor.useSelector((s) => selectedThread(s.context));
  const unconfigured = AppActor.useSelector(
    (s) => !s.matches("booting") && !isConfigured(s.context.settings),
  );
  const error = AppActor.useSelector((s) => s.context.error);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  useTheme(AppActor.useSelector((s) => s.context.settings.theme));

  return (
    <SidebarProvider
      className="relative h-screen"
      style={{ "--sidebar-width": "320px" } as CSSProperties}
    >
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Titlebar: macOS draws the window buttons over the left padding. */}
        <header className="electrobun-webkit-app-region-drag flex h-10 shrink-0 items-center pl-20 text-sm font-semibold select-none">
          <div className="electrobun-webkit-app-region-no-drag mr-2 flex">
            <ProfileMenu />
          </div>
          {selected ? (
            <>
              ~{selected.channel}
              <small className="text-muted-foreground ml-2 font-normal">
                {selected.replies + 1} messages
              </small>
            </>
          ) : (
            "Horse"
          )}
          {!unconfigured && selected && <TitlebarActions thread={selected} />}
        </header>
        {unconfigured ? (
          <ConnectPrompt onSettings={() => setSettingsSection("mattermost")} />
        ) : selected ? (
          <Conversation thread={selected} />
        ) : (
          <p className="text-muted-foreground flex-1 p-8">No thread selected.</p>
        )}
      </main>
      {!unconfigured && (
        <>
          <Sidebar />
          {/* Pinned to the window corner so it stays put whether the sidebar is open or not. */}
          <SidebarTrigger className="absolute top-1.5 right-2 z-20" />
        </>
      )}
      <CommandPalette onSettings={() => setSettingsSection("appearance")} />
      <SettingsDialog section={settingsSection} onSection={setSettingsSection} />
      {error && (
        <Alert variant="destructive" className="absolute top-2 right-2 left-2 w-auto">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </SidebarProvider>
  );
}

function TitlebarActions({ thread }: { thread: Thread }) {
  // With the sidebar closed, its trigger sits in this titlebar's corner.
  const { open } = useSidebar();
  return (
    <div
      className={`electrobun-webkit-app-region-no-drag ml-auto flex items-center gap-1 ${open ? "mr-2" : "mr-10"}`}
    >
      <SettleButton thread={thread} />
    </div>
  );
}

function SettleButton({ thread }: { thread: Thread }) {
  const { send } = AppActor.useActorRef();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={thread.settled ? "Unsettle" : "Settle"}
      onClick={() =>
        send({
          type: "place",
          threadId: thread.id,
          place: { space: thread.space, settled: !thread.settled },
        })
      }
    >
      {thread.settled ? <ArchiveRestore /> : <Archive />}
    </Button>
  );
}
