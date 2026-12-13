import {
  Sidebar as SidebarRoot,
  useSidebar,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";
import {
  Archive,
  ChevronRight,
  Ellipsis,
  Eye,
  MessageSquare,
  Plus,
  Square,
  SquareCheck,
} from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type DragEvent, useEffect, useEffectEvent, useRef, useState } from "react";

import { type Channel, guest, type Space } from "@domain/thread";
import { channelActivity, spaceActivity } from "@view/inbox";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Badge } from "@view/components/ui/badge";
import { Button } from "@view/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@view/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import { Input } from "@view/components/ui/input";
import { cn } from "@view/lib/tw";

import { TodayCalendar } from "../calendar/Calendar";
import { MeetSidebar } from "./Meeting";
import { ChannelList } from "./ChannelList";
import { ChannelPinPicker, PinnedChannel } from "./ChannelPins";
import { formatAge } from "./format";
import { MarkdownPreview } from "./Markdown";
import { SpaceRules } from "./SpaceRules";
import { SavedList } from "./SavedList";

const item =
  "text-muted-foreground data-[state=on]:bg-sidebar data-[state=on]:text-sidebar-foreground rounded px-1 py-0.5";

const spaceDrag = "application/x-horse-space-item";
function startDrag(event: DragEvent, kind: keyof SpaceSelection | "space", id: string) {
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData(spaceDrag, `${kind}:${id}`);
}
// Opaque, so the sticky header can inherit it; hover is fainter than the open conversation's section.
const sectionClass =
  "group/space bg-sidebar rounded-xl p-1 transition-colors hover:bg-[color-mix(in_oklch,var(--sidebar-accent)_20%,var(--sidebar))]";
const activeClass = "bg-[color-mix(in_oklch,var(--sidebar-accent)_40%,var(--sidebar))]!";
// Sticks while its items scroll by, so the section they're in stays named.
const headerClass = "sticky top-0 z-10 flex items-center gap-1 bg-inherit";
const toggleClass =
  "text-sidebar-foreground flex min-w-0 flex-1 items-center gap-1.5 px-2 py-2.5 text-sm font-semibold";

type SpaceSelection = {
  threads: string[];
  pins: string[];
};
type SelectionProps = {
  selection: SpaceSelection | null;
  move: (space: string, items: SpaceSelection) => void;
  toggleItem: (kind: keyof SpaceSelection, id: string) => void;
};

function ActivityTab({
  value,
  mentions,
  unread,
}: {
  value: "spaces" | "channels";
  mentions: number;
  unread: number;
}) {
  const unit = value === "spaces" ? "thread" : "channel";
  const name = value === "spaces" ? "Spaces" : "Channels";
  const badge = mentions || (value === "spaces" ? unread : 0);
  const label = [
    mentions && `${mentions} mention${mentions === 1 ? "" : "s"}`,
    unread && `${unread} unread ${unit}${unread === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <ToggleGroup.Item
      value={value}
      aria-label={name}
      aria-description={label || undefined}
      title={label || undefined}
      className={`relative ${item}`}
    >
      {name}
      {badge > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            "absolute -top-1.5 -right-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] leading-none tabular-nums",
            mentions ? "bg-rose-600 text-white" : "bg-muted-foreground text-background",
          )}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </ToggleGroup.Item>
  );
}

export function Sidebar({
  backend,
  calendarRef,
}: {
  backend: Pick<
    Backend,
    "savedMessages" | "spaceRules" | "calendarEvents" | "calendarGuests" | "scheduleMeeting"
  >;
  calendarRef: (node: HTMLDivElement | null) => void;
}) {
  const { send } = AppActor.useActorRef();
  const channels = AppActor.useSelector((s) => s.context.channels);
  const counts = AppActor.useSelector((s) => s.context.counts);
  const needsChannels = AppActor.useSelector((s) => s.context.me !== null && !s.context.channels);
  useEffect(() => {
    if (needsChannels) send({ type: "channels" });
  }, [needsChannels, send]);
  const calendar = AppActor.useSelector((s) => s.context.page?.kind === "calendar");
  const meeting = AppActor.useSelector((s) =>
    s.context.page?.kind === "meeting" ? s.context.page.id : undefined,
  );
  const { open, openMobile, isMobile, setOpen, setOpenMobile } = useSidebar();
  const [previous, setList] = useState<"spaces" | "channels" | "saved">("spaces");
  const [meet, setMeet] = useState(!!meeting);
  const [lastMeeting, setLastMeeting] = useState(meeting);
  if (meeting !== lastMeeting) {
    setLastMeeting(meeting);
    setMeet(!!meeting);
  }
  const revealSidebar = useEffectEvent(() => {
    if (isMobile) setOpenMobile(true);
    else setOpen(true);
  });
  useEffect(() => {
    if (meeting) revealSidebar();
  }, [meeting]);
  const [selection, select] = useState<SpaceSelection | null>(null);
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const settled = AppActor.useSelector((s) => s.context.settled);
  const toggleItem: SelectionProps["toggleItem"] = (kind, id) => {
    if (!selection) return;
    const ids = selection[kind];
    select({
      ...selection,
      [kind]: ids.includes(id) ? ids.filter((entry) => entry !== id) : [...ids, id],
    });
  };
  const move = (space: string, items: SpaceSelection) => {
    for (const threadId of items.threads)
      send({ type: "place", threadId, place: { space, settled } });
    for (const channelId of items.pins)
      send({ type: "spaces", change: { type: "pin", channelId, spaceId: space } });
    select(null);
  };
  const list = calendar ? "calendar" : meet ? "meet" : previous;
  const connected = AppActor.useSelector((s) => s.matches("ready"));
  // The new space's name field shows on top of the list while true.
  const [creating, setCreating] = useState(false);
  return (
    <SidebarRoot side="right" className="absolute h-full">
      {/* Keeps the window draggable from the sidebar's top edge, level with the titlebar. */}
      <SidebarHeader className="electrobun-webkit-app-region-drag min-h-10 shrink-0 flex-row items-center justify-center py-1">
        <ToggleGroup.Root
          type="single"
          value={list}
          // Pressing the shown list again would clear the value; keep it.
          onValueChange={(value) => {
            if (!value) return;
            select(null);
            setMeet(value === "meet");
            if (value === "calendar") send({ type: "openCalendar" });
            else {
              if (value === "spaces" || value === "channels" || value === "saved") setList(value);
              if (calendar) send({ type: "leaveCalendar" });
            }
          }}
          aria-label="List"
          className="electrobun-webkit-app-region-no-drag bg-sidebar-accent flex max-w-full rounded-md p-0.5 text-xs"
        >
          <ActivityTab value="spaces" {...spaceActivity(counts)} />
          <ActivityTab value="channels" {...channelActivity(channels)} />
          <ToggleGroup.Item value="saved" className={item}>
            Saved
          </ToggleGroup.Item>
          <ToggleGroup.Item value="calendar" disabled={!connected} className={item}>
            Calendar
          </ToggleGroup.Item>
          <ToggleGroup.Item value="meet" disabled={!connected} className={item}>
            Meetings
          </ToggleGroup.Item>
        </ToggleGroup.Root>
      </SidebarHeader>
      {/* The toolbar for the shown list. */}
      {list === "spaces" &&
        (selection ? (
          <div className="flex items-center gap-1 px-2 h-8">
            <Button variant="ghost" size="xs" onClick={() => select(null)}>
              Cancel
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="xs" disabled={!selection.threads.length && !selection.pins.length}>
                  Move ({selection.threads.length + selection.pins.length})
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuLabel>Move to space</DropdownMenuLabel>
                {spaces.map(({ id, name }) => (
                  <DropdownMenuItem key={id} onSelect={() => move(id, selection)}>
                    {name}
                    {hidden.includes(id) && " (hidden)"}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : (
          <div className="flex px-2">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="New space"
              onClick={() => setCreating(true)}
            >
              <Plus />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Select"
              title="Select threads and pinned channels"
              onClick={() => select({ threads: [], pins: [] })}
            >
              <SquareCheck />
            </Button>
            <SpaceRules spaceRules={backend.spaceRules} disabled={!connected} />
            <SpacesMenu />
            <SettledToggle />
          </div>
        ))}
      <SidebarContent>
        {list === "meet" && (isMobile ? openMobile : open) && (
          <MeetSidebar>
            <TodayCalendar backend={backend} />
          </MeetSidebar>
        )}
        {calendar && (
          <div ref={calendarRef} className="flex min-h-0 flex-1 flex-col overflow-hidden" />
        )}
        {list === "spaces" && (
          <ThreadList
            selection={selection}
            move={move}
            toggleItem={toggleItem}
            creating={creating}
            onCreated={() => setCreating(false)}
          />
        )}
        {list === "channels" && <ChannelList />}
        {list === "saved" && connected && <SavedList savedMessages={backend.savedMessages} />}
      </SidebarContent>
    </SidebarRoot>
  );
}

function SettledToggle() {
  const settled = AppActor.useSelector((s) => s.context.settled);
  const { send } = AppActor.useActorRef();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label="Settled"
      aria-pressed={settled}
      className="aria-pressed:bg-sidebar-accent"
      onClick={() => send({ type: "settled" })}
    >
      <Archive />
    </Button>
  );
}

/** Which spaces the list shows: each one but Guest by hand, or every empty one at once. */
function SpacesMenu() {
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const { hidden, hideEmpty } = AppActor.useSelector((s) => s.context.settings);
  const { send } = AppActor.useActorRef();
  // Stays open, so several can be switched in a row.
  const keepOpen = (e: Event) => e.preventDefault();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Spaces">
          <Eye />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Show</DropdownMenuLabel>
          {spaces.map(({ id, name }) => (
            <DropdownMenuCheckboxItem
              key={id}
              checked={!hidden.includes(id)}
              disabled={id === guest}
              onSelect={keepOpen}
              onCheckedChange={(shown) =>
                send({
                  type: "preferences",
                  preferences: { hidden: shown ? hidden.filter((h) => h !== id) : [...hidden, id] },
                })
              }
            >
              {name}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuGroup className="mt-1 border-t pt-1">
          <DropdownMenuCheckboxItem
            checked={hideEmpty}
            onSelect={keepOpen}
            onCheckedChange={(checked) =>
              send({ type: "preferences", preferences: { hideEmpty: checked } })
            }
          >
            Hide empty spaces
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ThreadList({
  creating,
  onCreated,
  selection,
  move,
  toggleItem,
}: SelectionProps & { creating: boolean; onCreated: () => void }) {
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const settled = AppActor.useSelector((s) => s.context.settled);
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const categories = AppActor.useSelector((s) => s.context.channels);
  const { send } = AppActor.useActorRef();
  const lists = AppActor.useSelector((s) => s.context.lists);
  const hideEmpty = AppActor.useSelector((s) => s.context.settings.hideEmpty);
  const available = spaces.filter((s) => !hidden.includes(s.id));
  const hasPins = !settled && available.some((space) => space.pinnedChannelIds?.length);
  const channels = new Map(
    categories?.flatMap((category) =>
      category.channels.map((channel) => [channel.id, channel] as const),
    ),
  );

  const shown = available.flatMap((space) => {
    const pinned = settled
      ? []
      : categories && space.pinnedChannelIds?.flatMap((id) => channels.get(id) ?? []);
    const list = lists[space.id];
    // A collapsed space isn't listed, so it isn't known to be empty and stays.
    if (
      hideEmpty &&
      !list?.failed &&
      list?.threads.length === 0 &&
      !(pinned?.length ?? space.pinnedChannelIds?.length)
    )
      return [];
    return [{ space, pinned }];
  });

  useEffect(() => {
    if (hasPins && categories === undefined) send({ type: "channels" });
  }, [categories, hasPins, send]);

  return (
    <nav aria-label="Threads" className="flex flex-col gap-3 p-2">
      {creating && (
        <SpaceName
          label="New space"
          onDone={(name) => {
            if (name) send({ type: "spaces", change: { type: "add", name } });
            onCreated();
          }}
        />
      )}
      {shown.map(({ space, pinned }, index) => (
        <SpaceList
          key={space.id}
          space={space}
          selection={selection}
          move={move}
          toggleItem={toggleItem}
          settled={settled}
          pinned={pinned}
          above={shown[index - 1]?.space.id}
          below={shown[index + 1]?.space.id}
        />
      ))}
    </nav>
  );
}

/** Names a space in place: Enter saves, Esc or clicking away cancels; null when cancelled or blank. */
function SpaceName({
  label,
  name = "",
  onDone,
}: {
  label: string;
  name?: string;
  onDone: (name: string | null) => void;
}) {
  return (
    <Input
      autoFocus
      aria-label={label}
      placeholder="Space name"
      defaultValue={name}
      className="h-9 font-semibold"
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") onDone(e.currentTarget.value.trim() || null);
        if (e.key === "Escape") onDone(null);
      }}
      onBlur={() => onDone(null)}
    />
  );
}

type Neighbors = { above?: string; below?: string };

function SpaceList({
  above,
  below,
  space: { id: space, name, pinnedChannelIds },
  settled,
  pinned,
  selection,
  move,
  toggleItem,
}: SelectionProps &
  Neighbors & {
    space: Space;
    settled: boolean;
    pinned: Channel[] | undefined;
  }) {
  const list = AppActor.useSelector((s) => s.context.lists[space]);
  const count = AppActor.useSelector((s) => s.context.counts[space]);
  const collapsed = AppActor.useSelector((s) => s.context.settings.collapsed);
  const page = AppActor.useSelector((s) => s.context.page);
  const selectedId = page?.kind === "thread" ? page.id : null;
  const channelId = page?.kind === "channel" ? page.id : null;
  const { send } = AppActor.useActorRef();
  const [renaming, setRenaming] = useState(false);
  const [over, setOver] = useState(false);
  const open = !collapsed.includes(space);
  const unread = count?.unread ?? 0;
  const guestPage =
    space === guest &&
    list &&
    (list.cursor !== undefined || (list.listing === null && list.threads.length > 0))
      ? list
      : undefined;
  const total = settled
    ? (count?.settled ?? 0)
    : (guestPage?.threads.length ?? count?.open ?? 0) +
      (pinned?.length ?? pinnedChannelIds?.length ?? 0);
  const partial = !settled && (guestPage ? guestPage.cursor !== undefined : count?.openPartial);
  const active =
    list?.threads.some((thread) => thread.id === selectedId) ||
    pinned?.some((channel) => channel.id === channelId);
  const toggle = () =>
    send({
      type: "preferences",
      preferences: {
        collapsed: open ? [...collapsed, space] : collapsed.filter((c) => c !== space),
      },
    });
  const dragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(spaceDrag)) return;
    e.preventDefault();
    setOver(true);
  };
  return (
    <section
      aria-label={name}
      onDragEnter={dragOver}
      onDragOver={dragOver}
      // Leaving for one of its own children is still over it.
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const [kind, id] = e.dataTransfer.getData(spaceDrag).split(":");
        if (kind === "space" && id) {
          e.preventDefault();
          if (id !== space) send({ type: "spaces", change: { type: "move", id, target: space } });
          return;
        }
        if (!id || (kind !== "threads" && kind !== "pins")) return;
        e.preventDefault();
        if (selection) {
          if (selection[kind].includes(id)) move(space, selection);
        } else {
          move(space, { threads: [], pins: [], [kind]: [id] });
        }
      }}
      className={cn(sectionClass, active && activeClass, over && "ring-primary ring-2")}
    >
      <div className={headerClass}>
        {renaming ? (
          <SpaceName
            label="Space name"
            name={name}
            onDone={(renamed) => {
              if (renamed && renamed !== name)
                send({ type: "spaces", change: { type: "rename", id: space, name: renamed } });
              setRenaming(false);
            }}
          />
        ) : (
          <button
            type="button"
            aria-expanded={open}
            onClick={toggle}
            className={toggleClass}
            draggable={!selection}
            onDragStart={(event) => startDrag(event, "space", space)}
          >
            <ChevronRight
              className={cn(
                "text-muted-foreground size-4 shrink-0 transition-transform",
                open && "rotate-90",
              )}
            />
            <span className="truncate">{name}</span>
            <span className="text-muted-foreground shrink-0 text-xs font-normal tabular-nums">
              {total}
              {partial && <span aria-hidden="true">+</span>}
              <span className="sr-only">{partial ? " or more items" : " total"}</span>
            </span>
            {unread > 0 && (
              <Badge variant="secondary" className="ml-auto">
                {unread}
                <span className="sr-only"> unread</span>
              </Badge>
            )}
          </button>
        )}
        {!selection && !renaming && (space !== guest || !settled || above || below) && (
          <SpaceMenu
            above={above}
            below={below}
            id={space}
            name={name}
            onRename={() => setRenaming(true)}
            onPin={
              settled
                ? undefined
                : (id) => {
                    send({
                      type: "spaces",
                      change: { type: "pin", channelId: id, spaceId: space },
                    });
                    if (!open) toggle();
                  }
            }
          />
        )}
      </div>
      {open && pinned && pinned.length > 0 && (
        <SidebarMenu
          aria-label="Pinned channels"
          className={list?.threads.length ? "mb-1" : undefined}
        >
          {pinned.map((channel) => (
            <PinnedChannel
              selected={selection?.pins.includes(channel.id)}
              onDragStart={(event) => startDrag(event, "pins", channel.id)}
              onToggle={() => toggleItem("pins", channel.id)}
              key={channel.id}
              channel={channel}
              active={channel.id === channelId}
            />
          ))}
        </SidebarMenu>
      )}
      {open && list && (
        <>
          <SidebarMenu>
            {list.threads.map((thread) => {
              const replies = thread.replies;
              const checked = selection?.threads.includes(thread.id);
              const Mark = checked ? SquareCheck : Square;
              return (
                <SidebarMenuItem key={thread.id}>
                  <SidebarMenuButton
                    draggable={checked ?? true}
                    aria-pressed={checked}
                    onDragStart={(event) => startDrag(event, "threads", thread.id)}
                    isActive={checked ?? thread.id === selectedId}
                    aria-current={thread.id === selectedId}
                    onClick={() =>
                      selection
                        ? toggleItem("threads", thread.id)
                        : send({ type: "select", threadId: thread.id })
                    }
                    className="h-auto flex-col items-stretch gap-1 rounded-lg px-3 py-2.5"
                  >
                    <div className="text-muted-foreground flex items-center gap-2 text-xs">
                      {selection && <Mark className="size-4 shrink-0" />}
                      <span className="text-sidebar-foreground/80 truncate">{thread.channel}</span>
                      <span className="ml-auto shrink-0">{formatAge(thread.lastAt)}</span>
                      {thread.unread && (
                        <span
                          role="img"
                          aria-label="Unread"
                          className="bg-primary size-2 rounded-full"
                        />
                      )}
                    </div>
                    <div className="truncate font-medium">
                      <MarkdownPreview text={thread.text} emojis={thread.emojis} />
                    </div>
                    <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                      <MessageSquare className="size-3.5" />
                      {replies} {replies === 1 ? "reply" : "replies"}
                    </div>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
          {(list.failed || list.cursor !== undefined) && (
            <Button
              variant="ghost"
              size="xs"
              className="text-muted-foreground w-full"
              disabled={list.listing !== null}
              onClick={() => send({ type: "more", space })}
            >
              {list.failed
                ? list.listing
                  ? "Retrying…"
                  : "Couldn’t load threads. Retry"
                : "More threads"}
            </Button>
          )}
        </>
      )}
    </section>
  );
}

function SpaceMenu({
  above,
  below,
  id,
  name,
  onRename,
  onPin,
}: Neighbors & {
  id: string;
  name: string;
  onRename: () => void;
  onPin?: (channelId: string) => void;
}) {
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const { send } = AppActor.useActorRef();
  const move = (target: string) => send({ type: "spaces", change: { type: "move", id, target } });
  const [deleting, setDeleting] = useState(false);
  const [pinning, setPinning] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <>
      {/* Not modal, so the dialog it opens isn't left behind the menu's pointer lock. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            variant="ghost"
            size="icon-sm"
            aria-label={`${name} actions`}
            // Shows on hover, like the agent button on messages.
            className="opacity-0 group-hover/space:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
          >
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        {/* Focus stays in the rename field rather than going back to this button. */}
        <DropdownMenuContent align="end" onCloseAutoFocus={(e) => e.preventDefault()}>
          {above && <DropdownMenuItem onSelect={() => move(above)}>Move up</DropdownMenuItem>}
          {below && <DropdownMenuItem onSelect={() => move(below)}>Move down</DropdownMenuItem>}
          {onPin && (
            <DropdownMenuItem onSelect={() => setPinning(true)}>Pin a channel…</DropdownMenuItem>
          )}
          {id !== guest && (
            <>
              <DropdownMenuItem
                onSelect={() =>
                  send({ type: "preferences", preferences: { hidden: [...hidden, id] } })
                }
              >
                Hide
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={onRename}>Rename</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setDeleting(true)}>Delete</DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {pinning && onPin && (
        <ChannelPinPicker
          spaceId={id}
          name={name}
          onClose={() => setPinning(false)}
          onRestoreFocus={() => trigger.current?.focus()}
          onPick={(channelId) => {
            onPin(channelId);
            setPinning(false);
          }}
        />
      )}
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent showCloseButton={false} className="sm:max-w-sm">
          <DialogTitle>Delete {name}?</DialogTitle>
          <DialogDescription>
            Its threads move to Guest. Channel pins and rules that move threads to this space are
            removed.
          </DialogDescription>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="ghost">Cancel</Button>
            </DialogClose>
            <Button
              variant="destructive"
              autoFocus
              onClick={() => {
                send({ type: "spaces", change: { type: "delete", id } });
                setDeleting(false);
              }}
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
