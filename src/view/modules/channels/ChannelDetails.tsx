import { Markdown } from "../messages/Markdown";
import { useTextEmojis } from "../messages/useTextEmojis";
import type { ListedChannel } from "@domain/thread";
import { Sheet, SheetContent, SheetTitle } from "@view/components/ui/sheet";
import { ChannelAvatar } from "./ChannelAvatar";

export function ChannelDetails({
  channel,
  container,
  onClose,
}: {
  channel: ListedChannel;
  container: HTMLElement;
  onClose: () => void;
}) {
  const emojis = useTextEmojis(channel.header ?? "");
  const fields = [
    ["Purpose", channel.purpose],
    [
      "Header",
      channel.header && <Markdown text={channel.header} emojis={emojis} channelId={channel.id} />,
    ],
    ["Team", channel.team],
    ["URL name", channel.slug],
    ["Channel ID", channel.id],
  ] as const;
  return (
    <Sheet
      modal={false}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <SheetContent
        side="bottom"
        container={container}
        aria-describedby={undefined}
        className="bg-sidebar max-h-[85%] gap-4 overflow-y-auto rounded-t-xl border-t p-4 text-sm wrap-anywhere"
      >
        <div className="flex items-center gap-3 pr-6">
          <ChannelAvatar channel={channel} large />
          <div>
            <SheetTitle className="select-text">{channel.name}</SheetTitle>
            <p className="text-muted-foreground text-xs">
              {channel.kind ?? (channel.direct ? "Direct message" : "Channel")}
            </p>
          </div>
        </div>
        <dl className="space-y-3 select-text">
          {fields.map(
            ([label, value]) =>
              value && (
                <div key={label}>
                  <dt className="text-muted-foreground mb-0.5 text-xs">{label}</dt>
                  <dd className={typeof value === "string" ? "whitespace-pre-wrap" : undefined}>
                    {value}
                  </dd>
                </div>
              ),
          )}
        </dl>
      </SheetContent>
    </Sheet>
  );
}
