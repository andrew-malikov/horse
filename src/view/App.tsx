import { useMachine } from "@xstate/react";
import { type CSSProperties, useState } from "react";
import { fromCallback, fromPromise } from "xstate";

import { isConfigured } from "@domain/settings";

import { Alert, AlertDescription } from "./components/ui/alert";
import { SidebarProvider, SidebarTrigger } from "./components/ui/sidebar";
import { appMachine } from "./app-machine";
import type { Backend } from "./backend";
import { CommandPalette } from "./modules/palette/CommandPalette";
import { ConnectPrompt } from "./modules/settings/ConnectPrompt";
import { type SettingsSection, SettingsDialog } from "./modules/settings/SettingsDialog";
import { useTheme } from "./modules/settings/theme";
import { Conversation } from "./modules/threads/Conversation";
import { ThreadList } from "./modules/threads/ThreadList";

export function App({ backend }: { backend: Backend }) {
  const [state, send] = useMachine(
    appMachine.provide({
      actors: {
        settings: fromPromise(() => backend.settings()),
        setPreferences: fromPromise(({ input }) => backend.setPreferences(input)),
        connect: fromPromise(({ input }) => backend.connect(input)),
        load: fromPromise(async () => {
          const [page, asks] = await Promise.all([backend.threads({}), backend.asks()]);
          return { page, asks };
        }),
        threads: fromPromise(({ input }) => backend.threads({ cursor: input })),
        messages: fromPromise(({ input }) => backend.messages({ threadId: input })),
        updates: fromCallback(({ sendBack }) => backend.subscribe(sendBack)),
        reply: fromPromise(({ input }) => backend.reply(input)),
        ask: fromPromise(({ input }) => backend.ask(input)),
      },
    }),
  );
  const { settings, threads, cursor, messages, selectedId, error, asks } = state.context;
  const selected = threads.find((t) => t.id === selectedId);
  const [settingsSection, setSettingsSection] = useState<SettingsSection | null>(null);
  const unconfigured = !state.matches("booting") && !isConfigured(settings);
  useTheme(settings.theme);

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
          <Conversation
            thread={selected}
            messages={messages[selected.id]}
            sending={state.matches("sending")}
            asks={asks}
            onReply={(text) => send({ type: "reply", text })}
            onAsk={(messageId, text) => send({ type: "ask", messageId, text })}
          />
        ) : (
          <p className="text-muted-foreground flex-1 p-8">No thread selected.</p>
        )}
      </main>
      {!unconfigured && (
        <>
          <ThreadList
            threads={threads}
            selectedId={selectedId}
            more={cursor !== undefined}
            onSelect={(threadId) => send({ type: "select", threadId })}
            onMore={() => send({ type: "more" })}
          />
          {/* Pinned to the window corner so it stays put whether the sidebar is open or not. */}
          <SidebarTrigger className="absolute top-1.5 right-2 z-20" />
        </>
      )}
      <CommandPalette onSettings={() => setSettingsSection("appearance")} />
      <SettingsDialog
        section={settingsSection}
        onSection={setSettingsSection}
        settings={settings}
        connecting={state.matches("connecting")}
        error={error}
        onPreferences={(preferences) => send({ type: "preferences", preferences })}
        onConnect={(connection) => send({ type: "connect", connection })}
      />
      {error && (
        <Alert variant="destructive" className="absolute top-2 right-2 left-2 w-auto">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </SidebarProvider>
  );
}
