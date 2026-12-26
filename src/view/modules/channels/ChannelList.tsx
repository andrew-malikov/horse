import {
  showContextMenu,
  copyItem,
  DropdownActions,
  type MenuAction,
} from "@view/components/ui/context-menu";
import {
  Bell,
  BellOff,
  ChevronRight,
  Ellipsis,
  Search,
  Square,
  SquareCheck,
  X,
} from "lucide-react";
import { type DragEvent, useId, useMemo, useRef, useState } from "react";

import { type Deck, recent } from "../conversations/deck";
import type { Category, ListedChannel } from "@domain/thread";
import { AppActor } from "@view/app-machine";
import { Badge } from "@view/components/ui/badge";
import { Button } from "@view/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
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
import type { Backend } from "@view/backend";
import { useSelection } from "@view/lib/useSelection";
import { cn } from "@view/lib/tw";

import { AuthorStatus } from "../messages/AuthorStatus";
import { ChannelAvatar } from "./ChannelAvatar";
import { ChannelDetails } from "./ChannelDetails";
import { arrangeChannels, moveChannel } from "./channel-order";

const categoryDrag = "application/x-horse-category";
const channelDrag = "application/x-horse-channel";
const mentionLabel = (count: number) => `${count} unread ${count === 1 ? "mention" : "mentions"}`;

type ChannelSelection = {
  select: (id: string) => void;
  ids: string[] | null;
  busy: boolean;
  actions: MenuAction[];
  toggle: (id: string, shift: boolean) => void;
};

export function ChannelList({
  setChannelMuted,
  deck,
}: Pick<Backend, "setChannelMuted"> & {
  deck: Deck;
}) {
  const { layout } = deck;
  const recentOnly = deck.space === recent.id;
  const [query, update] = useState(layout.query);
  const setQuery = (value: string) => {
    layout.filter(value);
    update(value);
  };
  const activeId = AppActor.useSelector((s) =>
    s.context.page?.kind === "channel" ? s.context.page.id : undefined,
  );
  const { selection, select, toggleItem } = useSelection(activeId);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const unmuted = AppActor.useSelector(
    (s) => !recentOnly && s.context.settings.unmutedChannelsOnly,
  );
  const collapsed = AppActor.useSelector((s) => s.context.settings.collapsedChannelCategories);
  const source = AppActor.useSelector((s) => s.context.channels);
  const order = AppActor.useSelector((s) => s.context.settings.channelOrder);
  const categories = useMemo(
    () =>
      recentOnly
        ? [{ name: recent.name, channels: deck.recentList }]
        : source && arrangeChannels(source, order),
    [recentOnly, deck.recentList, source, order],
  );
  const [pane, setPane] = useState<HTMLElement | null>(null);
  const [detailsId, setDetailsId] = useState<string>();
  const details =
    detailsId && categories?.flatMap((c) => c.channels).find((ch) => ch.id === detailsId);
  const { send } = AppActor.useActorRef();
  const input = useRef<HTMLInputElement>(null);

  const term = query.trim().toLowerCase();
  const filtering = !!term || unmuted;
  const shown = filtering
    ? categories?.flatMap(({ name, channels }) => {
        const matches = channels.filter(
          (channel) =>
            (!unmuted || !channel.muted) &&
            [channel.name, channel.slug, channel.id].some((value) =>
              value?.toLowerCase().includes(term),
            ),
        );
        return matches.length ? [{ name, channels: matches }] : [];
      })
    : categories;

  function visibleChannels() {
    return shown?.flatMap(({ name, channels }) =>
      !term && collapsed.includes(name) ? [] : channels.map((channel) => channel.id),
    );
  }

  const picking: ChannelSelection = {
    select: deck.select,
    ids: selection,
    actions: selection
      ? [
          { label: `Mute (${selection.length})`, run: () => void applyMute(selection, true) },
          { label: `Unmute (${selection.length})`, run: () => void applyMute(selection, false) },
        ]
      : [],
    busy,
    toggle: (id, shift) => toggleItem(id, shift ? visibleChannels() : undefined),
  };

  async function applyMute(ids: string[], muted: boolean) {
    setBusy(true);
    setFailed(false);
    const selected = new Set(ids);
    const changes =
      categories?.flatMap(({ channels }) =>
        channels.filter((channel) => selected.has(channel.id) && channel.muted !== muted),
      ) ?? [];
    const results = await Promise.allSettled(
      changes.map(({ id }) => setChannelMuted({ channelId: id, muted })),
    );
    const failures = changes.flatMap(({ id }, i) =>
      results[i]?.status === "rejected" ? [id] : [],
    );
    send({ type: "channelsChanged" });
    select(failures.length ? failures : null);
    setFailed(!!failures.length);
    setBusy(false);
  }

  return (
    <nav
      ref={setPane}
      aria-label={recentOnly ? "Recent" : "Channels"}
      className="flex min-h-0 flex-1 flex-col [contain:paint]"
    >
      <div className="mb-1 flex min-h-11 shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1 [&>div]:min-w-[min(100%,7rem)]">
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden="true"
            className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 @max-[12rem]:hidden -translate-y-1/2 size-4"
          />
          <Input
            ref={input}
            aria-label="Filter channels"
            placeholder="Find channel"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query) {
                event.stopPropagation();
                setQuery("");
              }
            }}
            className="h-8 px-8 @max-[12rem]:pl-2"
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Clear filter"
              className="absolute top-1/2 right-1.5 -translate-y-1/2"
              onClick={() => {
                setQuery("");
                input.current?.focus();
              }}
            >
              <X />
            </Button>
          )}
        </div>
        {!recentOnly && (
          <Button
            variant="ghost"
            size="icon-sm"
            className="aria-pressed:workspace-active"
            aria-pressed={unmuted}
            aria-label="Unmuted channels only"
            title={unmuted ? "Show all channels" : "Show unmuted channels only"}
            onClick={() =>
              send({ type: "preferences", preferences: { unmutedChannelsOnly: !unmuted } })
            }
          >
            <Bell />
          </Button>
        )}
        {!selection && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Select"
            title="Select channels"
            onClick={() => {
              setFailed(false);
              select([]);
            }}
          >
            <SquareCheck />
          </Button>
        )}
      </div>
      {selection && (
        <div className="flex flex-wrap items-center gap-1 px-2 pb-2">
          <Button size="xs" variant="ghost" disabled={busy} onClick={() => select(null)}>
            Cancel
          </Button>
          <Button
            size="xs"
            disabled={busy || !selection.length}
            onClick={() => void applyMute(selection, true)}
          >
            Mute ({selection.length})
          </Button>
          <Button
            size="xs"
            variant="outline"
            disabled={busy || !selection.length}
            onClick={() => void applyMute(selection, false)}
          >
            Unmute
          </Button>
        </div>
      )}
      {selection && failed && (
        <p role="alert" className="px-3 pb-2 text-sm">
          Couldn’t update the remaining channels. Try again.
        </p>
      )}
      <div
        className="scroll-fade min-h-0 flex-1 overflow-y-auto px-2 pb-2"
        ref={(node) => {
          if (node) node.scrollTop = layout.top;
        }}
        onScroll={(event) => {
          layout.scrollList(event.currentTarget.scrollTop);
        }}
      >
        {shown?.map((category, index) => (
          <ChannelCategory
            key={category.name}
            category={category}
            picking={picking}
            filtering={filtering || recentOnly}
            searching={!!term || recentOnly}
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
            {filtering ? "No matching channels" : "No channels"}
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
  picking,
  filtering,
  searching,
  onDetails,
  moveCategory,
  onMove,
}: {
  category: Category;
  picking: ChannelSelection;
  moveCategory: (name: string, gap: number) => void;
  filtering: boolean;
  searching: boolean;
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
  const open = searching || !collapsed.includes(name);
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
      {searching ? (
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
            draggable={!filtering}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData(categoryDrag, name);
            }}
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            onKeyDown={(event) => {
              if (filtering || !event.altKey || !["ArrowUp", "ArrowDown"].includes(event.key))
                return;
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
                  picking={picking}
                  draggable={!filtering && !picking.ids}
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
  picking,
  draggable,
  onDetails,
}: {
  channel: ListedChannel;
  picking: ChannelSelection;
  draggable: boolean;
  onDetails: () => void;
}) {
  const id = useId();
  const active = AppActor.useSelector(
    ({ context: { page } }) => page?.kind === "channel" && page.id === channel.id,
  );
  const { name, mentions, muted } = channel;
  const checked = picking.ids?.includes(channel.id);
  const Mark = checked ? SquareCheck : Square;
  const unread = !!channel.unread && !muted;
  const hasStatus = muted || mentions > 0 || unread;

  const actions = useChannelActions();
  const items = checked ? picking.actions : actions(channel, onDetails);
  return (
    <>
      <SidebarMenuButton
        onContextMenu={picking.busy ? undefined : (event) => showContextMenu(event, items)}
        draggable={draggable}
        onDragStart={(event) => {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData(channelDrag, channel.id);
        }}
        isActive={checked ?? active}
        aria-pressed={checked}
        disabled={picking.busy}
        aria-label={name}
        aria-describedby={hasStatus ? id : undefined}
        aria-current={active}
        onClick={(event) =>
          picking.ids || event.shiftKey
            ? picking.toggle(channel.id, event.shiftKey)
            : picking.select(channel.id)
        }
        className={cn(
          "h-10 gap-2 rounded-lg pl-3 @max-[12rem]:pl-1 @max-[12rem]:gap-1 data-[active=true]:shadow-[inset_2px_0_var(--accent-foreground)]",
          muted && mentions === 0 && "text-muted-foreground",
          (mentions > 0 || unread) && "font-semibold data-[active=true]:font-semibold",
        )}
      >
        {picking.ids && <Mark aria-hidden="true" />}
        <span className="contents @max-[12rem]:hidden">
          <ChannelAvatar channel={channel} />
        </span>
        <span className="truncate" title={name}>
          {name}
        </span>
        {channel.customStatus && (
          <AuthorStatus key={channel.customStatus.until} status={channel.customStatus} />
        )}
        {muted && <BellOff aria-hidden="true" className="text-muted-foreground" />}
        {mentions > 0 && <MentionBadge count={mentions} />}
      </SidebarMenuButton>
      {hasStatus && (
        <span id={id} className="sr-only">
          {muted && "Muted. "}
          {mentions > 0 ? mentionLabel(mentions) : unread && "Unread"}
        </span>
      )}
      {!picking.ids && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuAction showOnHover aria-label={`${name} actions`}>
              <Ellipsis />
            </SidebarMenuAction>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownActions items={items} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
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

export function useChannelActions() {
  const { send } = AppActor.useActorRef();
  const server = AppActor.useSelector((s) => s.context.settings.server);
  return (channel: ListedChannel, onDetails: () => void) => {
    const { teamSlug, slug, muted } = channel;
    const url =
      teamSlug && slug ? URL.parse(`/${teamSlug}/channels/${slug}`, server)?.href : undefined;
    const items: MenuAction[] = [
      {
        label: muted ? "Unmute channel" : "Mute channel",
        run: () => send({ type: "setChannelMuted", channelId: channel.id, muted: !muted }),
      },
    ];
    if (!channel.direct) items.unshift({ label: "Channel details", run: onDetails });
    if (url) items.push(copyItem("Copy channel link", url));
    return items;
  };
}
