import { CalendarDays, Hash, MessageSquare, Video } from "lucide-react";

import { AppActor, pageName, selectedThread } from "@view/app-machine";
import { CommandGroup, CommandItem } from "@view/components/ui/command";
import { MarkdownPreview } from "@view/modules/threads/Markdown";

export function PaletteHistory({ onOpen }: { onOpen: () => void }) {
  const context = AppActor.useSelector((state) => state.context);
  const { send } = AppActor.useActorRef();
  const entries = (["back", "forward"] as const).flatMap((direction) =>
    context.pageHistory[direction]
      .slice(-6)
      .reverse()
      .map((page, index) => ({
        page,
        direction,
        steps: index + 1,
      })),
  );
  if (!entries.length) return null;

  return (
    <CommandGroup
      heading="Page history"
      className="border-b pb-2 [&_[cmdk-group-items]]:flex [&_[cmdk-group-items]]:gap-2 [&_[cmdk-group-items]]:overflow-x-auto [&_[cmdk-group-items]]:p-1"
    >
      {entries.map(({ page, direction, steps }) => {
        const messages = page.kind === "meeting" ? undefined : context.messages[page.id];
        const target = page.link?.kind === "thread" ? page.link.messageId : page.id;
        const post =
          page.kind === "channel" ? messages?.at(-1) : messages?.find(({ id }) => id === target);
        const thread = selectedThread({ lists: context.lists, page });
        const preview = post?.text || post?.attachments?.[0] || thread?.text;
        const name = pageName(context, page) ?? (page.kind === "thread" ? "Thread" : "Channel");
        const Icon = {
          calendar: CalendarDays,
          meeting: Video,
          thread: MessageSquare,
          channel: Hash,
        }[page.kind];
        const value = `history:${direction}:${steps}`;
        return (
          <CommandItem
            key={value}
            value={value}
            className="w-40 shrink-0 flex-col items-start gap-1 rounded-md border data-[selected=true]:border-ring"
            onSelect={() => {
              onOpen();
              send({ type: "go", direction, steps });
            }}
          >
            <span className="flex w-full min-w-0 items-center gap-2 font-medium">
              <Icon />
              <span className="truncate">{name}</span>
            </span>
            {preview && (
              <span className="w-full truncate text-xs text-muted-foreground">
                <MarkdownPreview text={preview} emojis={post?.emojis ?? thread?.emojis} />
              </span>
            )}
          </CommandItem>
        );
      })}
    </CommandGroup>
  );
}
