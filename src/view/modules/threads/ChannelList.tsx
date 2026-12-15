import { BellOff, ChevronRight, Ellipsis, Search, X } from "lucide-react";
import { type DragEvent, useId, useMemo, useRef, useState } from "react";

import type { Category, ListedChannel } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import { Badge } from "@view/components/ui/badge";
import { Button } from "@view/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import { Input } from "@view/components/ui/input";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";
import { cn } from "@view/lib/tw";

import { Avatar } from "./Avatar";
import { ChannelDetails } from "./ChannelDetails";
import { arrangeChannels, moveChannel } from "./channel-order";

const categoryDrag = "application/x-horse-category";
const channelDrag = "application/x-horse-channel";
const mentionLabel = (count: number) => `${count} unread ${count === 1 ? "mention" : "mentions"}`;

export function ChannelList() {
  const source = AppActor.useSelector((s) => s.context.channels);
  const order = AppActor.useSelector((s) => s.context.settings.channelOrder);
  const categories = useMemo(() => source && arrangeChannels(source, order), [source, order]);
  const [pane, setPane] = useState<HTMLElement | null>(null);
  const [detailsId, setDetailsId] = useState<string>();
  const details =
    detailsId && categories?.flatMap((c) => c.channels).find((ch) => ch.id === detailsId);
  const { send } = AppActor.useActorRef();
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);

  const term = query.trim().toLowerCase();
  const shown = term
    ? categories?.flatMap(({ name, channels }) => {
        const matches = channels.filter((channel) =>
          [channel.name, channel.slug, channel.id].some((value) =>
            value?.toLowerCase().includes(term),
          ),
        );
        return matches.length ? [{ name, channels: matches }] : [];
      })
    : categories;

  return (
    <nav
      ref={setPane}
      aria-label="Channels"
      className="flex min-h-0 flex-1 flex-col [contain:paint]"
    >
      <div className="relative mx-2 mt-1 mb-2">
        <Search
          aria-hidden="true"
          className="text-muted-foreground pointer-events-none absolute top-2.5 left-2.5 size-4"
        />
        <Input
          ref={input}
          aria-label="Filter channels"
          placeholder="Filter channels"
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && query) {
              event.stopPropagation();
              setQuery("");
            }
          }}
          className="px-8"
        />
        {query && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Clear filter"
            className="absolute top-1 right-1"
            onClick={() => {
              setQuery("");
              input.current?.focus();
            }}
          >
            <X />
          </Button>
        )}
      </div>
      <div className="scroll-fade min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {shown?.map((category, index) => (
          <ChannelCategory
            key={category.name}
            category={category}
            filtering={Boolean(term)}
            onDetails={setDetailsId}
            moveCategory={(name, gap) => {
              const names = shown.map((c) => c.name);
              const from = names.indexOf(name);
              const to = index + gap - Number(from < index + gap);
              if (from < 0 || to < 0 || to >= names.length || from === to) return;
              names.splice(from, 1);
              names.splice(to, 0, name);
              send({ type: "reorderCategories", names });
            }}
            onMove={(id, position) => {
              const next = moveChannel(categories ?? [], order, id, category.name, position);
              if (next !== order)
                send({ type: "preferences", preferences: { channelOrder: next } });
            }}
          />
        ))}
        {shown?.length === 0 && (
          <p role="status" className="text-muted-foreground px-3 py-4 text-sm">
            {term ? "No matching channels" : "No channels"}
          </p>
        )}
      </div>
      {pane && details && (
        <ChannelDetails
          channel={details}
          container={pane}
          onClose={() => setDetailsId(undefined)}
        />
      )}
    </nav>
  );
}

function ChannelCategory({
  category: { name, channels },
  filtering,
  onDetails,
  moveCategory,
  onMove,
}: {
  category: Category;
  moveCategory: (name: string, gap: number) => void;
  filtering: boolean;
  onDetails: (id: string) => void;
  onMove: (id: string, index: number) => void;
}) {
  const id = useId();
  const collapsed = AppActor.useSelector((s) => s.context.settings.collapsedChannelCategories);
  const { send } = AppActor.useActorRef();
  const [gap, setGap] = useState<number | "before" | "after">();
  function dragOver(event: DragEvent) {
    if (filtering) return;
    if (event.dataTransfer.types.includes(categoryDrag)) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      const header = event.currentTarget.querySelector("button")!.getBoundingClientRect();
      setGap(event.clientY < header.top + header.height / 2 ? "before" : "after");
      return;
    }
    if (!event.dataTransfer.types.includes(channelDrag)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const rows = event.currentTarget.querySelectorAll("li");
    const next = Array.from(rows).findIndex((row) => {
      const { top, height } = row.getBoundingClientRect();
      return event.clientY < top + height / 2;
    });
    setGap(next < 0 ? channels.length : next);
  }
  const open = filtering || !collapsed.includes(name);
  const mentions = open ? 0 : channels.reduce((total, channel) => total + channel.mentions, 0);

  return (
    <SidebarGroup
      role="group"
      aria-label={name}
      className={cn(
        "p-0",
        gap === "before" &&
          "before:absolute before:inset-x-0 before:top-0 before:h-0.5 before:bg-primary",
        gap === "after" &&
          "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-primary",
      )}
      onDragOver={dragOver}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setGap(undefined);
      }}
      onDragEnd={() => setGap(undefined)}
      onDrop={(event) => {
        if (gap === undefined) return;
        event.preventDefault();
        setGap(undefined);
        if (typeof gap === "number") onMove(event.dataTransfer.getData(channelDrag), gap);
        else moveCategory(event.dataTransfer.getData(categoryDrag), gap === "after" ? 1 : 0);
      }}
    >
      {filtering ? (
        <SidebarGroupLabel className="pl-3 uppercase">{name}</SidebarGroupLabel>
      ) : (
        <SidebarGroupLabel
          asChild
          className="hover:bg-sidebar-accent data-[active=true]:bg-sidebar-accent h-8 min-w-0 cursor-grab active:cursor-grabbing gap-1.5 px-2 uppercase"
          data-active={typeof gap === "number" && (!open || !channels.length)}
        >
          <button
            type="button"
            aria-label={name}
            aria-describedby={mentions > 0 ? `${id}-mentions` : undefined}
            aria-expanded={open}
            aria-controls={id}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData(categoryDrag, name);
            }}
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            onKeyDown={(event) => {
              if (!event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
              event.preventDefault();
              moveCategory(name, event.key === "ArrowUp" ? -1 : 2);
            }}
            onClick={() =>
              send({
                type: "preferences",
                preferences: {
                  collapsedChannelCategories: open
                    ? [...collapsed, name]
                    : collapsed.filter((category) => category !== name),
                },
              })
            }
          >
            <ChevronRight aria-hidden="true" className={cn("size-3.5", open && "rotate-90")} />
            <span className="truncate">{name}</span>
            {mentions > 0 && <MentionBadge count={mentions} />}
          </button>
        </SidebarGroupLabel>
      )}
      {mentions > 0 && (
        <span id={`${id}-mentions`} className="sr-only">
          {mentionLabel(mentions)}
        </span>
      )}
      <div id={id} hidden={!open}>
        {open && (
          <SidebarMenu>
            {channels.map((channel, index) => (
              <SidebarMenuItem
                key={channel.id}
                className={cn(
                  gap === index &&
                    "before:absolute before:inset-x-0 before:-top-0.5 before:h-0.5 before:bg-primary",
                  gap === channels.length &&
                    index === gap - 1 &&
                    "after:absolute after:inset-x-0 after:-bottom-0.5 after:h-0.5 after:bg-primary",
                )}
              >
                <ChannelRow
                  channel={channel}
                  draggable={!filtering}
                  onDetails={() => onDetails(channel.id)}
                />
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        )}
      </div>
    </SidebarGroup>
  );
}

function ChannelRow({
  channel,
  draggable,
  onDetails,
}: {
  channel: ListedChannel;
  draggable: boolean;
  onDetails: () => void;
}) {
  const id = useId();
  const active = AppActor.useSelector(
    ({ context: { page } }) => page?.kind === "channel" && page.id === channel.id,
  );
  const { send } = AppActor.useActorRef();
  const { name, avatar, mentions, muted } = channel;
  const unread = !!channel.unread && !muted;
  const hasStatus = muted || mentions > 0 || unread;

  return (
    <>
      <SidebarMenuButton
        draggable={draggable}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData(channelDrag, channel.id);
        }}
        isActive={active}
        aria-label={name}
        aria-describedby={hasStatus ? id : undefined}
        aria-current={active}
        onClick={() => send({ type: "selectChannel", channelId: channel.id })}
        className={cn(
          "h-8 gap-2 rounded-lg pl-3",
          muted && mentions === 0 && "text-muted-foreground",
          (mentions > 0 || unread) && "font-semibold data-[active=true]:font-semibold",
        )}
      >
        <Avatar name={name} src={avatar} className="size-[18px] text-[10px]" />
        <span className="truncate">{name}</span>
        {muted && <BellOff aria-hidden="true" className="text-muted-foreground" />}
        {mentions > 0 && <MentionBadge count={mentions} />}
      </SidebarMenuButton>
      {hasStatus && (
        <span id={id} className="sr-only">
          {muted && "Muted. "}
          {mentions > 0 ? mentionLabel(mentions) : unread && "Unread"}
        </span>
      )}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <SidebarMenuAction showOnHover aria-label={`${name} actions`}>
            <Ellipsis />
          </SidebarMenuAction>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onDetails}>Channel details</DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() => send({ type: "setChannelMuted", channelId: channel.id, muted: !muted })}
          >
            {muted ? "Unmute channel" : "Mute channel"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

function MentionBadge({ count }: { count: number }) {
  return (
    <Badge
      aria-hidden="true"
      className="ml-auto h-5 min-w-5 shrink-0 px-1.5 text-xs tabular-nums normal-case"
    >
      {count > 99 ? "99+" : count}
    </Badge>
  );
}
