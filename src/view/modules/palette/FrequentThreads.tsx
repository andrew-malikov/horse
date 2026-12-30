import { MessageSquare } from "lucide-react";
import { useEffect, useState } from "react";

import type { FrequentThread } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { CommandGroup, CommandItem } from "@view/components/ui/command";
import { copyItem, showContextMenu } from "@view/components/ui/context-menu";
import { usePostLink } from "../messages/MessageActions";
import { MarkdownPreview } from "@view/modules/messages/Markdown";

export function FrequentThreads({
  frequentThreads,
  onOpen,
}: Pick<Backend, "frequentThreads"> & { onOpen: () => void }) {
  const [threads, setThreads] = useState<FrequentThread[] | null>();
  const { send } = AppActor.useActorRef();
  const postLink = usePostLink();
  function open(id: string, channel: string) {
    onOpen();
    send({ type: "select", threadId: id, name: `~${channel}` });
  }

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
      <CommandGroup heading="Frequent">
        <CommandItem value="Retry loading threads" onSelect={() => setThreads(undefined)}>
          Couldn’t load threads. Retry
        </CommandItem>
      </CommandGroup>
    );
  if (!threads?.length) return null;

  return (
    <CommandGroup heading="Frequent">
      {threads.map(({ id, channel, text, emojis }) => (
        <CommandItem
          key={id}
          value={`frequent:${id}`}
          keywords={[`~${channel}`, text]}
          onSelect={() => open(id, channel)}
          onMouseDown={(event) => {
            if (event.button === 2) event.preventDefault();
          }}
          onContextMenu={(event) => {
            const link = postLink(id);
            showContextMenu(event, [
              { label: "Open thread", run: () => open(id, channel) },
              link ? copyItem("Copy thread link", link) : undefined,
              text ? copyItem("Copy raw Markdown", text) : undefined,
            ]);
          }}
        >
          <MessageSquare />
          <span className="flex min-w-0 flex-1 items-center gap-2.5 @max-[24rem]:flex-col @max-[24rem]:items-stretch @max-[24rem]:gap-0">
            <span className="truncate text-[13px] font-medium @min-[24rem]:max-w-[55%] @min-[24rem]:shrink-0">
              ~{channel}
            </span>
            {text && (
              <span className="truncate text-xs text-muted-foreground">
                <MarkdownPreview text={text} emojis={emojis} />
              </span>
            )}
          </span>
        </CommandItem>
      ))}
    </CommandGroup>
  );
}
