import { type CSSProperties, useState } from "react";
import { fromCallback, fromPromise } from "xstate";

import { isConfigured } from "@domain/settings";

import { Alert, AlertDescription } from "./components/ui/alert";
import { SidebarProvider, SidebarTrigger } from "./components/ui/sidebar";
import { AppActor, appMachine, selectedThread } from "./app-machine";
import type { Backend } from "./backend";
import { CommandPalette } from "./modules/palette/CommandPalette";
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
            const [asks, counts] = await Promise.all([backend.asks(), backend.counts()]);
            return { asks, counts };
          }),
          threads: fromPromise(({ input }) => backend.threads(input)),
          place: fromPromise(({ input }) => backend.place(input)),
          read: fromPromise(({ input }) => backend.read(input)),
          counts: fromPromise(() => backend.counts()),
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
