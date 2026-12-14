import { Ellipsis, Pin, Square, SquareCheck } from "lucide-react";
import { useEffect } from "react";

import type { Channel, SpaceCount } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import {
  CommandDialog,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@view/components/ui/command";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import { SidebarMenuAction, SidebarMenuButton, SidebarMenuItem } from "@view/components/ui/sidebar";

import { Avatar } from "./Avatar";

export function ChannelPinPicker({
  spaceId,
  name,
  onPick,
  onClose,
  onRestoreFocus,
}: {
  spaceId: string;
  name: string;
  onPick: (channelId: string) => void;
  onClose: () => void;
  onRestoreFocus: () => void;
}) {
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const categories = AppActor.useSelector((s) => s.context.channels);
  const { send } = AppActor.useActorRef();

  useEffect(() => {
    if (categories === undefined) send({ type: "channels" });
  }, [categories, send]);

  return (
    <CommandDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        onRestoreFocus();
      }}
      title={`Pin a channel to ${name}`}
      description="Search for a channel or direct message."
    >
      <CommandInput placeholder="Search channels…" />
      <CommandList>
        <CommandEmpty>
          {categories === undefined ? "Loading channels…" : "No matching channels."}
        </CommandEmpty>
        {categories?.flatMap(({ channels }) =>
          channels.map((channel) => {
            const source = spaces.find((space) => space.pinnedChannelIds?.includes(channel.id));
            const here = source?.id === spaceId;
            return (
              <CommandItem
                key={channel.id}
                value={`${channel.name} ${channel.slug ?? ""} ${channel.id}`}
                disabled={here}
                onSelect={() => onPick(channel.id)}
              >
                <Avatar name={channel.name} src={channel.avatar} className="size-5 text-xs" />
                <span className="truncate">{channel.name}</span>
                {source && (
                  <span className="text-muted-foreground ml-auto truncate text-xs">
                    {here ? "Pinned here" : `Move pin here from ${source.name}`}
                  </span>
                )}
              </CommandItem>
            );
          }),
        )}
      </CommandList>
    </CommandDialog>
  );
}

export function PinnedChannel({
  threads,
  channel,
  active,
  selected,
  onDragStart,
  onToggle,
}: {
  threads?: SpaceCount["pinnedUnread"];
  selected?: boolean;
  onDragStart: React.DragEventHandler;
  onToggle: () => void;
  channel: Channel;
  active: boolean;
}) {
  const { send } = AppActor.useActorRef();
  const unread = threads?.length ?? 0;
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        aria-label={channel.name}
        aria-description={
          unread ? `${unread} unread ${unread === 1 ? "thread" : "threads"}` : undefined
        }
        draggable={selected ?? true}
        onDragStart={onDragStart}
        isActive={selected ?? active}
        aria-pressed={selected}
        aria-current={active}
        onClick={
          selected !== undefined
            ? onToggle
            : () => send({ type: "selectChannel", channelId: channel.id })
        }
        className="h-9 gap-2 rounded-lg px-3 pr-9"
      >
        {selected !== undefined && (selected ? <SquareCheck /> : <Square />)}
        <Avatar name={channel.name} src={channel.avatar} className="size-5 text-xs" />
        <span className="truncate">{channel.name}</span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {unread > 0 && (
            <span
              className="bg-primary text-primary-foreground rounded-full px-1.5 text-xs font-medium tabular-nums"
              title={`${unread} unread ${unread === 1 ? "thread" : "threads"}`}
            >
              {unread}
            </span>
          )}
          <Pin aria-hidden="true" className="text-muted-foreground size-4" />
        </span>
      </SidebarMenuButton>
      {selected === undefined && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuAction showOnHover aria-label={`${channel.name} pin actions`}>
              <Ellipsis />
            </SidebarMenuAction>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            className="max-h-[var(--radix-dropdown-menu-content-available-height)] max-w-72 overflow-y-auto"
          >
            {unread > 0 && (
              <>
                <DropdownMenuLabel>Unread threads</DropdownMenuLabel>
                {threads?.map(({ id, text }) => (
                  <DropdownMenuItem
                    key={id}
                    onSelect={() =>
                      send({ type: "select", threadId: id, name: "~" + channel.name })
                    }
                  >
                    <span className="line-clamp-2 wrap-anywhere">
                      {text.trim() || "Attachment"}
                    </span>
                  </DropdownMenuItem>
                ))}
              </>
            )}
            <DropdownMenuItem
              onSelect={() =>
                send({
                  type: "spaces",
                  change: { type: "pin", channelId: channel.id, spaceId: null },
                })
              }
            >
              Unpin
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </SidebarMenuItem>
  );
}
