import {
  Archive,
  ArchiveRestore,
  FolderInput,
  GitPullRequest,
  Rocket,
  Settings,
} from "lucide-react";
import { useEffect, useState } from "react";

import { isDirect } from "@domain/thread";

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
  const [open, setOpen] = useState(false);
  const thread = AppActor.useSelector((s) => selectedThread(s.context));
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const { send } = AppActor.useActorRef();

  useEffect(() => {
    let pressed = doublePress(400);
    const onKeyDown = (event: KeyboardEvent) => {
      // Any other key in between, like typing a capital letter, starts over.
      if (event.key !== "Shift") pressed = doublePress(400);
      else if (!event.repeat && pressed()) setOpen(true);
    };
    addEventListener("keydown", onKeyDown);
    return () => removeEventListener("keydown", onKeyDown);
  }, []);

  const run = (action?: () => void) => () => {
    setOpen(false);
    action?.();
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Type a command…" />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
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
            {spaces
              .filter((space) => space.id !== thread.space && !isDirect(space.id))
              .map(({ id: space, name }) => (
                <CommandItem
                  key={space}
                  onSelect={run(() =>
                    send({ type: "place", threadId: thread.id, place: { space, settled: false } }),
                  )}
                >
                  <FolderInput />
                  Move to {name}
                </CommandItem>
              ))}
          </CommandGroup>
        )}
        <CommandGroup heading="Horse">
          <CommandItem onSelect={run(onSettings)}>
            <Settings />
            Settings
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
