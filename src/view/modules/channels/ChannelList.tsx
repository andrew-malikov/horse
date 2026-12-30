import { ListSkeleton } from "../conversations/Loading";
import {
  showContextMenu,
  copyItem,
  DropdownActions,
  type MenuAction,
} from "@view/components/ui/context-menu";
import { Bell, BellOff, ChevronRight, Ellipsis, Square, SquareCheck, Users } from "lucide-react";
import { type DragEvent, useId, useState } from "react";

import { ListFade } from "../conversations/ListFade";
import { ListFilter, useListFilter } from "../conversations/ListFilter";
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
import { moveChannel } from "./channel-order";

const categoryDrag = "application/x-horse-category";
const channelDrag = "application/x-horse-channel";
const mentionLabel = (count: number) => `${count} unread ${count === 1 ? "mention" : "mentions"}`;

type ChannelSelection = {
  activeId?: string;
  select: (id: string) => void;
  ids: string[] | null;
  busy: boolean;
  actions: MenuAction[];
  toggle: (id: string, shift: boolean) => void;
};

function useChannelFilter(deck: Deck) {
  const recentOnly = deck.space === recent.id;
  const filter = useListFilter(deck.layout);
  const preference = recentOnly ? "showRecentPeople" : "unmutedChannelsOnly";
  const enabled = AppActor.useSelector((s) => s.context.settings[preference]);
  const unmuted = !recentOnly && enabled;
  const toggle = recentOnly
    ? { icon: Users, label: "People in recents", title: enabled ? "Hide people" : "Show people" }
    : {
        icon: Bell,
        label: "Unmuted channels only",
        title: enabled ? "Show all channels" : "Show unmuted channels only",
      };
  const collapsed = AppActor.useSelector((s) => s.context.settings.collapsedChannelCategories);
  const categories = recentOnly
    ? [{ name: recent.name, channels: deck.recentList }]
    : deck.categories;
  const term = filter.query.trim().toLowerCase();
  const filtering = !!term || unmuted;
  const header = recentOnly ? "none" : term ? "label" : "toggle";
  function matches(channel: ListedChannel) {
    if (unmuted && channel.muted) return false;
    return (
      !term ||
      [channel.name, channel.slug, channel.id].some((value) => value?.toLowerCase().includes(term))
    );
  }
  const shown = categories?.flatMap(({ name, channels }) => {
    const rows = filtering ? channels.filter(matches) : channels;
    if (filtering && !rows.length) return [];
    return [{ name, channels: rows, open: header !== "toggle" || !collapsed.includes(name) }];
  });
  return {
    filter,
    categories,
    shown,
    header,
    filtering,
    toggle: { ...toggle, preference, enabled },
  } as const;
}

export function ChannelList({
  setChannelMuted,
  deck,
}: Pick<Backend, "setChannelMuted"> & {
  deck: Deck;
}) {
  const { layout } = deck;
  const { filter, categories, shown, header, filtering, toggle } = useChannelFilter(deck);
  const activeId = AppActor.useSelector((s) =>
    s.context.page?.kind === "channel" ? s.context.page.id : undefined,
  );
  const { selection, select, toggleItem } = useSelection(activeId);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const order = AppActor.useSelector((s) => s.context.settings.channelOrder);
  const [pane, setPane] = useState<HTMLElement | null>(null);
  const [detailsId, setDetailsId] = useState<string>();
  const details =
    detailsId && categories?.flatMap((c) => c.channels).find((ch) => ch.id === detailsId);
  const { send } = AppActor.useActorRef();

  const picking: ChannelSelection = {
    activeId,
    select: deck.select,
    ids: selection,
    actions: selection
      ? [
          { label: `Mute (${selection.length})`, run: () => void applyMute(selection, true) },
          { label: `Unmute (${selection.length})`, run: () => void applyMute(selection, false) },
        ]
      : [],
    busy,
    toggle: (id, shift) => {
      setFailed(false);
      const range = shift
        ? shown?.flatMap(({ open, channels }) => (open ? channels.map((c) => c.id) : []))
        : undefined;
      toggleItem(id, range);
    },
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
      aria-label={deck.space === recent.id ? "Recent" : "Channels"}
      className="flex min-h-0 flex-1 flex-col [contain:paint]"
    >
      <ListFilter kind="channel" {...filter} selecting={!!selection}>
        <Button
          variant="workspace"
          size="icon-sm"
          aria-pressed={toggle.enabled}
          aria-label={toggle.label}
          title={toggle.title}
          onClick={() =>
            send({ type: "preferences", preferences: { [toggle.preference]: !toggle.enabled } })
          }
        >
          <toggle.icon />
        </Button>
      </ListFilter>
      {selection && failed && (
        <p role="alert" className="px-3 pb-2 text-sm">
          Couldn’t update the remaining channels. Try again.
        </p>
      )}
      {deck.loading && <ListSkeleton />}
      <div
        className="scroll-fade flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2"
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
            filtering={filtering || header === "none"}
            header={header}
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
        {shown?.some(({ channels }) => channels.length > 0) && <ListFade space={deck.space} />}
        {!deck.loading && shown?.length === 0 && (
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
  category: { name, channels, open },
  picking,
  filtering,
  header,
  onDetails,
  moveCategory,
  onMove,
}: {
  category: Category & { open: boolean };
  picking: ChannelSelection;
  moveCategory: (name: string, gap: number) => void;
  filtering: boolean;
  header: "none" | "label" | "toggle";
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
      const { top, height } = event.currentTarget.querySelector("button")!.getBoundingClientRect();
      setGap(event.clientY < top + height / 2 ? "before" : "after");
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
  const mentions = open ? 0 : channels.reduce((total, channel) => total + channel.mentions, 0);

  return (
    <SidebarGroup
      role="group"
      aria-label={name}
      className={cn(
        "shrink-0 p-0",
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
      {header === "label" && (
        <SidebarGroupLabel className="pl-3 uppercase">{name}</SidebarGroupLabel>
      )}
      {header === "toggle" && (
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

function channelStatus({ mentions, muted, unread }: ListedChannel) {
  if (mentions > 0)
    return { label: (muted ? "Muted. " : "") + mentionLabel(mentions), className: "font-semibold" };
  if (muted) return { label: "Muted. ", className: "text-muted-foreground" };
  if (unread) return { label: "Unread", className: "font-semibold" };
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
  const active = picking.activeId === channel.id;
  const { name, mentions, muted } = channel;
  const checked = picking.ids?.includes(channel.id);
  const Mark = checked ? SquareCheck : Square;
  const status = channelStatus(channel);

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
        aria-describedby={status ? id : undefined}
        aria-current={active}
        onClick={(event) =>
          picking.ids || event.shiftKey
            ? picking.toggle(channel.id, event.shiftKey)
            : picking.select(channel.id)
        }
        className={cn(
          "h-10 gap-2 @max-[12rem]:pl-1 @max-[12rem]:gap-1",
          !picking.ids && "pr-8",
          status?.className,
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
      {status && (
        <span id={id} className="sr-only">
          {status.label}
        </span>
      )}
      {!picking.ids && (
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger asChild>
            <SidebarMenuAction
              showOnHover
              className="size-7"
              data-channel-actions={channel.id}
              aria-label={`${name} actions`}
            >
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
