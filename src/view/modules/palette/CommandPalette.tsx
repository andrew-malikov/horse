import {
  Archive,
  ArchiveRestore,
  FolderInput,
  GitPullRequest,
  Rocket,
  Settings,
} from "lucide-react";
import { useEffect, useState } from "react";

import { doublePress } from "@shared/double-press";
import { AppActor, selectedThread } from "@view/app-machine";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@view/components/ui/command";

/** Opens on a double Shift press. */
export function CommandPalette({ onSettings }: { onSettings: () => void }) {
  const [page, setPage] = useState<"commands" | { threadId: string } | null>(null);
  const thread = AppActor.useSelector((s) => selectedThread(s.context));
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const { send } = AppActor.useActorRef();
  const moving = page !== null && page !== "commands";
  const movingThread = moving && thread?.id === page.threadId ? thread : undefined;
  const source = spaces.find((space) => space.id === movingThread?.space);
  const destinations = thread ? spaces.filter((space) => space.id !== thread.space) : [];

  useEffect(() => {
    let pressed = doublePress(400);
    const onKeyDown = (event: KeyboardEvent) => {
      // Any other key in between, like typing a capital letter, starts over.
      if (event.key !== "Shift") pressed = doublePress(400);
      else if (!event.repeat && pressed()) setPage((current) => current ?? "commands");
    };
    addEventListener("keydown", onKeyDown);
    return () => removeEventListener("keydown", onKeyDown);
  }, []);

  const run = (action?: () => void) => () => {
    setPage(null);
    action?.();
  };

  return (
    <CommandDialog
      open={page !== null}
      onOpenChange={(open) => {
        if (!open) setPage(null);
      }}
      title={moving ? "Move thread" : undefined}
      description={moving ? "Choose a destination space." : undefined}
    >
      <CommandInput placeholder={moving ? "Search destinations…" : "Type a command…"} autoFocus />
      {moving ? (
        <>
          {source && <p className="px-4 pt-3 text-xs text-muted-foreground">From {source.name}</p>}
          <CommandList>
            <CommandEmpty>
              {movingThread ? "No matching spaces." : "Thread is no longer selected."}
            </CommandEmpty>
            <CommandGroup heading="To">
              {movingThread &&
                destinations.map(({ id: space, name }) => (
                  <CommandItem
                    key={space}
                    value={space}
                    keywords={[name]}
                    onSelect={run(() =>
                      send({
                        type: "place",
                        threadId: movingThread.id,
                        place: { space, settled: false },
                      }),
                    )}
                  >
                    <FolderInput />
                    {name}
                  </CommandItem>
                ))}
            </CommandGroup>
          </CommandList>
        </>
      ) : (
        <CommandList>
          <CommandEmpty>No results.</CommandEmpty>
          {thread && (
            <CommandGroup heading="Thread">
              <CommandItem
                onSelect={run(() =>
                  send({
                    type: "place",
                    threadId: thread.id,
                    place: { space: thread.space, settled: !thread.settled },
                  }),
                )}
              >
                {thread.settled ? <ArchiveRestore /> : <Archive />}
                {thread.settled ? "Unsettle" : "Settle"}
              </CommandItem>
              {destinations.length > 0 && (
                <CommandItem onSelect={() => setPage({ threadId: thread.id })}>
                  <FolderInput />
                  Move
                </CommandItem>
              )}
            </CommandGroup>
          )}
          {/* shortcut: workflows are placeholders that only close the palette; wire them to the agent harness. */}
          <CommandGroup heading="Workflows">
            <CommandItem onSelect={run()}>
              <Rocket />
              Deploy
            </CommandItem>
            <CommandItem onSelect={run()}>
              <GitPullRequest />
              Send MR to review
            </CommandItem>
          </CommandGroup>
          <CommandGroup heading="Horse">
            <CommandItem onSelect={run(onSettings)}>
              <Settings />
              Settings
            </CommandItem>
          </CommandGroup>
        </CommandList>
      )}
    </CommandDialog>
  );
}
