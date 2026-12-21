import { MessageSquare } from "lucide-react";
import { useEffect, useState } from "react";

import type { FrequentThread } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { CommandGroup, CommandItem } from "@view/components/ui/command";
import { MarkdownPreview } from "@view/modules/messages/Markdown";

export function FrequentThreads({
  frequentThreads,
  onOpen,
}: Pick<Backend, "frequentThreads"> & { onOpen: () => void }) {
  const [threads, setThreads] = useState<FrequentThread[] | null>();
  const { send } = AppActor.useActorRef();
  useEffect(() => {
    if (threads !== undefined) return;
    let active = true;
    void frequentThreads().then(
      (result) => {
        if (active) setThreads(result);
      },
      () => {
        if (active) setThreads(null);
      },
    );
    return () => {
      active = false;
    };
  }, [frequentThreads, threads]);
  if (threads === null)
    return (
      <CommandGroup heading="Most opened threads">
        <CommandItem value="Retry loading threads" onSelect={() => setThreads(undefined)}>
          Couldn’t load threads. Retry
        </CommandItem>
      </CommandGroup>
    );
  if (!threads?.length) return null;

  return (
    <CommandGroup
      heading="Most opened threads"
      className="border-b pb-2 [&_[cmdk-group-items]]:flex [&_[cmdk-group-items]]:gap-2 [&_[cmdk-group-items]]:overflow-x-auto [&_[cmdk-group-items]]:p-1"
    >
      {threads.map(({ id, channel, text, emojis }) => (
        <CommandItem
          key={id}
          value={`frequent:${id}`}
          className="w-40 shrink-0 flex-col items-start gap-1 rounded-md border data-[selected=true]:border-ring"
          onSelect={() => {
            onOpen();
            send({ type: "select", threadId: id, name: `~${channel}` });
          }}
        >
          <span className="flex w-full min-w-0 items-center gap-2 font-medium">
            <MessageSquare />
            <span className="truncate">~{channel}</span>
          </span>
          {text && (
            <span className="w-full truncate text-xs text-muted-foreground">
              <MarkdownPreview text={text} emojis={emojis} />
            </span>
          )}
        </CommandItem>
      ))}
    </CommandGroup>
  );
}
