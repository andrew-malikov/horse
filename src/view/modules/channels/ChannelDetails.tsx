import type { ListedChannel } from "@domain/thread";
import { Sheet, SheetContent, SheetTitle } from "@view/components/ui/sheet";
import { Avatar } from "../messages/Avatar";

export function ChannelDetails({
  channel,
  container,
  onClose,
}: {
  channel: ListedChannel;
  container: HTMLElement;
  onClose: () => void;
}) {
  const fields = [
    ["Purpose", channel.purpose],
    ["Header", channel.header],
    ["Team", channel.team],
    ["URL name", channel.slug],
    ["Channel ID", channel.id],
  ];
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
          <Avatar name={channel.name} src={channel.avatar} className="size-9 shrink-0" />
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
                  <dd className="whitespace-pre-wrap">{value}</dd>
                </div>
              ),
          )}
        </dl>
      </SheetContent>
    </Sheet>
  );
}
