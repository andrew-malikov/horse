import { BellOff, ChevronRight, Ellipsis, Search, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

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
import { formatAge } from "./format";

const mentionLabel = (count: number) => `${count} unread ${count === 1 ? "mention" : "mentions"}`;

export function ChannelList() {
  const categories = AppActor.useSelector((s) => s.context.channels);
  const needsChannels = AppActor.useSelector((s) => s.context.me !== null && !s.context.channels);
  const { send } = AppActor.useActorRef();
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (needsChannels) send({ type: "channels" });
  }, [needsChannels, send]);

  const term = query.trim().toLowerCase();
  const shown = term
    ? categories?.flatMap(({ name, channels }) => {
        const matches = channels.filter((channel) => channel.name.toLowerCase().includes(term));
        return matches.length ? [{ name, channels: matches }] : [];
      })
    : categories;

  return (
    <nav aria-label="Channels" className="flex min-h-0 flex-1 flex-col">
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
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {shown?.map((category) => (
          <ChannelCategory key={category.name} category={category} filtering={Boolean(term)} />
        ))}
        {shown?.length === 0 && (
          <p role="status" className="text-muted-foreground px-3 py-4 text-sm">
            {term ? "No matching channels" : "No channels"}
          </p>
        )}
      </div>
    </nav>
  );
}

function ChannelCategory({
  category: { name, channels },
  filtering,
}: {
  category: Category;
  filtering: boolean;
}) {
  const id = useId();
  const collapsed = AppActor.useSelector((s) => s.context.settings.collapsedChannelCategories);
  const { send } = AppActor.useActorRef();
  const open = filtering || !collapsed.includes(name);
  const mentions = open ? 0 : channels.reduce((total, channel) => total + channel.mentions, 0);

  return (
    <SidebarGroup role="group" aria-label={name} className="p-0">
      {filtering ? (
        <SidebarGroupLabel className="pl-3 uppercase">{name}</SidebarGroupLabel>
      ) : (
        <SidebarGroupLabel asChild className="hover:bg-sidebar-accent h-8 gap-1.5 px-2 uppercase">
          <button
            type="button"
            aria-label={name}
            aria-describedby={mentions > 0 ? `${id}-mentions` : undefined}
            aria-expanded={open}
            aria-controls={id}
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
            {channels.map((channel) => (
              <ChannelRow key={channel.id} channel={channel} />
            ))}
          </SidebarMenu>
        )}
      </div>
    </SidebarGroup>
  );
}

function ChannelRow({ channel }: { channel: ListedChannel }) {
  const id = useId();
  const active = AppActor.useSelector((s) => s.context.channelId === channel.id);
  const { send } = AppActor.useActorRef();
  const { name, avatar, lastAt, mentions, muted } = channel;
  const hasStatus = muted || mentions > 0;

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        aria-label={name}
        aria-describedby={hasStatus ? id : undefined}
        aria-current={active}
        onClick={() => send({ type: "selectChannel", channelId: channel.id })}
        className={cn(
          "h-8 gap-2 rounded-lg pl-3",
          muted && mentions === 0 && "text-muted-foreground",
          mentions > 0 && "font-semibold data-[active=true]:font-semibold",
        )}
      >
        <Avatar name={name} src={avatar} className="size-[18px] text-[10px]" />
        <span className="truncate">{name}</span>
        {muted && <BellOff aria-hidden="true" className="text-muted-foreground" />}
        <span
          aria-hidden="true"
          className="text-muted-foreground ml-auto shrink-0 text-xs tabular-nums"
        >
          {lastAt > 0 && formatAge(lastAt)}
        </span>
        {mentions > 0 && <MentionBadge count={mentions} />}
      </SidebarMenuButton>
      {hasStatus && (
        <span id={id} className="sr-only">
          {muted && "Muted. "}
          {mentions > 0 && mentionLabel(mentions)}
        </span>
      )}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <SidebarMenuAction showOnHover aria-label={`${name} actions`}>
            <Ellipsis />
          </SidebarMenuAction>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onSelect={() => send({ type: "setChannelMuted", channelId: channel.id, muted: !muted })}
          >
            {muted ? "Unmute channel" : "Mute channel"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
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
