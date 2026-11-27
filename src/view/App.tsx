import { useMachine } from "@xstate/react";
import type { CSSProperties } from "react";
import { fromPromise } from "xstate";

import { Alert, AlertDescription } from "./components/ui/alert";
import { SidebarProvider, SidebarTrigger } from "./components/ui/sidebar";
import { appMachine } from "./app-machine";
import type { Backend } from "./backend";
import { Conversation } from "./modules/threads/Conversation";
import { ThreadList } from "./modules/threads/ThreadList";

export function App({ backend }: { backend: Backend }) {
  const [state, send] = useMachine(
    appMachine.provide({
      actors: {
        threads: fromPromise(() => backend.threads()),
        reply: fromPromise(({ input }) => backend.reply(input)),
        ask: fromPromise(({ input }) => backend.ask(input)),
      },
    }),
  );
  const { threads, selectedId, error, asks } = state.context;
  const selected = threads.find((t) => t.id === selectedId);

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
                {selected.messages.length} messages
              </small>
            </>
          ) : (
            "Horse"
          )}
        </header>
        {selected ? (
          <Conversation
            thread={selected}
            sending={state.matches("sending")}
            asks={asks}
            onReply={(text) => send({ type: "reply", text })}
            onAsk={(messageId, text) => send({ type: "ask", messageId, text })}
          />
        ) : (
          <p className="text-muted-foreground flex-1 p-8">No thread selected.</p>
        )}
      </main>
      <ThreadList
        threads={threads}
        selectedId={selectedId}
        onSelect={(threadId) => send({ type: "select", threadId })}
      />
      {/* Pinned to the window corner so it stays put whether the sidebar is open or not. */}
      <SidebarTrigger className="absolute top-1.5 right-2 z-20" />
      {error && (
        <Alert variant="destructive" className="absolute top-2 right-2 left-2 w-auto">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </SidebarProvider>
  );
}
