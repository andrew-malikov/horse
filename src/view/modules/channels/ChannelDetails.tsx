import { TextSelect } from "lucide-react";
import { useRef } from "react";
import type { ListedChannel } from "@domain/thread";
import { Button } from "@view/components/ui/button";
import { Sheet, SheetTitle } from "@view/components/ui/sheet";
import { PaneSheet } from "../PaneSheet";
import { Markdown } from "../messages/Markdown";
import { useTextEmojis } from "../messages/useTextEmojis";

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
  ] as const;
  return (
    <Sheet
      modal={false}
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <PaneSheet
        container={container}
        back={container.matches("nav") ? "Back to channels" : "Back to conversation"}
        onCloseAutoFocus={() => {
          if (document.activeElement === document.body) {
            container
              .querySelector<HTMLElement>(
                `[data-channel-actions="${CSS.escape(channel.id)}"], header [data-pane-action]`,
              )
              ?.focus({ preventScroll: true });
          }
        }}
        heading={
          <div className="min-w-0 select-text">
            <SheetTitle className="truncate text-sm" title={channel.name}>
              {channel.name}
            </SheetTitle>
            <p className="text-muted-foreground text-xs wrap-anywhere">
              {channel.kind ?? (channel.direct ? "Direct message" : "Channel")}
            </p>
          </div>
        }
      >
        <dl className="scroll-fade min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-3 wrap-anywhere select-text">
          {fields.map(
            ([label, value]) =>
              value && (
                <div key={label}>
                  <dt className="mb-1 text-[13px] font-semibold">{label}</dt>
                  <dd className={typeof value === "string" ? "whitespace-pre-wrap" : undefined}>
                    {value}
                  </dd>
                </div>
              ),
          )}
        </dl>
        <dl className="bg-foreground/6 m-2 max-h-[45%] shrink-0 space-y-2 overflow-y-auto overscroll-contain rounded-lg px-3 py-2 text-xs wrap-anywhere select-text">
          {channel.slug && <Identifier label="URL name" value={channel.slug} />}
          <Identifier label="Channel ID" value={channel.id} />
        </dl>
      </PaneSheet>
    </Sheet>
  );
}

function Identifier({ label, value }: { label: string; value: string }) {
  const text = useRef<HTMLElement>(null);
  return (
    <div>
      <dt className="text-muted-foreground flex items-center justify-between font-medium">
        {label}
        <Button
          variant="workspace"
          size="icon-xs"
          aria-label={`Select ${label}`}
          title={`Select ${label}`}
          onClick={() => {
            if (text.current) window.getSelection()?.selectAllChildren(text.current);
          }}
        >
          <TextSelect />
        </Button>
      </dt>
      <dd ref={text} className="font-mono">
        {value}
      </dd>
    </div>
  );
}
