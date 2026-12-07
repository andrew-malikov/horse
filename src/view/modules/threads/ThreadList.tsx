import {
  Sidebar as SidebarRoot,
  SidebarContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";
import { Archive, ChevronRight, Ellipsis, Eye, MessageSquare, Plus } from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type DragEvent, useEffect, useState } from "react";

import { bots, fixedSpaces, guest, isDirect, type Space } from "@domain/thread";
import { AppActor } from "@view/app-machine";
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

import { Avatar } from "./Avatar";
import { ChannelList } from "./ChannelList";
import { formatAge } from "./format";
import { MarkdownPreview } from "./Markdown";

const item =
  "text-muted-foreground data-[state=on]:bg-sidebar data-[state=on]:text-sidebar-foreground rounded px-2 py-0.5";

/** What a dragged thread carries: its id. */
const threadDrag = "application/x-horse-thread";
// Opaque, so the sticky header can inherit it; hover is fainter than the open conversation's section.
const sectionClass =
  "group/space bg-sidebar rounded-xl p-1 transition-colors hover:bg-[color-mix(in_oklch,var(--sidebar-accent)_20%,var(--sidebar))]";
const activeClass = "bg-[color-mix(in_oklch,var(--sidebar-accent)_40%,var(--sidebar))]!";
// Sticks while its items scroll by, so the section they're in stays named.
const headerClass = "sticky top-0 z-10 flex items-center gap-1 bg-inherit";
const toggleClass =
  "text-sidebar-foreground flex min-w-0 flex-1 items-center gap-1.5 px-2 py-2.5 text-sm font-semibold";

export function Sidebar() {
  const [list, setList] = useState<"focus" | "channels">("focus");
  // The new space's name field shows on top of the list while true.
  const [creating, setCreating] = useState(false);
  return (
    <SidebarRoot side="right">
      {/* Keeps the window draggable from the sidebar's top edge, level with the titlebar. */}
      <SidebarHeader className="electrobun-webkit-app-region-drag h-10 shrink-0 flex-row items-center">
        <ToggleGroup.Root
          type="single"
          value={list}
          // Pressing the shown list again would clear the value; keep it.
          onValueChange={(value) => value && setList(value as typeof list)}
          aria-label="List"
          className="electrobun-webkit-app-region-no-drag bg-sidebar-accent flex rounded-md p-0.5 text-xs"
        >
          <ToggleGroup.Item value="focus" className={item}>
            Focus
          </ToggleGroup.Item>
          <ToggleGroup.Item value="channels" className={item}>
            Channels
          </ToggleGroup.Item>
        </ToggleGroup.Root>
      </SidebarHeader>
      {/* The toolbar for the shown list. */}
      {list === "focus" && (
        <div className="flex justify-between px-2">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="New space"
            onClick={() => setCreating(true)}
          >
            <Plus />
          </Button>
          <div className="flex">
            <SpacesMenu />
            <SettledToggle />
          </div>
        </div>
      )}
      <SidebarContent>
        {list === "focus" ? (
          <ThreadList creating={creating} onCreated={() => setCreating(false)} />
        ) : (
          <ChannelList />
        )}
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

function ThreadList({ creating, onCreated }: { creating: boolean; onCreated: () => void }) {
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const settled = AppActor.useSelector((s) => s.context.settled);
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const { send } = AppActor.useActorRef();
  // Direct messages have nothing to settle.
  const shown = spaces.filter((s) => !hidden.includes(s.id) && !(settled && isDirect(s.id)));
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
      {shown.map((space) =>
        isDirect(space.id) ? (
          <PeopleList key={space.id} space={space} />
        ) : (
          <SpaceList key={space.id} space={space} />
        ),
      )}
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

function SpaceList({ space: { id: space, name } }: { space: Space }) {
  const list = AppActor.useSelector((s) => s.context.lists[space]);
  const unread = AppActor.useSelector((s) => s.context.counts[space] ?? 0);
  const collapsed = AppActor.useSelector((s) => s.context.settings.collapsed);
  const selectedId = AppActor.useSelector((s) => s.context.selectedId);
  const hideEmpty = AppActor.useSelector((s) => s.context.settings.hideEmpty);
  const { send } = AppActor.useActorRef();
  const [renaming, setRenaming] = useState(false);
  // A thread is dragged over this space.
  const [over, setOver] = useState(false);
  const open = !collapsed.includes(space);
  const active = list?.threads.some((thread) => thread.id === selectedId) ?? false;
  const toggle = () =>
    send({
      type: "preferences",
      preferences: {
        collapsed: open ? [...collapsed, space] : collapsed.filter((c) => c !== space),
      },
    });
  const dragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(threadDrag)) return;
    e.preventDefault();
    setOver(true);
  };
  // A collapsed space isn't listed, so it isn't known to be empty and stays.
  if (hideEmpty && list?.threads.length === 0) return null;
  return (
    <section
      aria-label={name}
      onDragEnter={dragOver}
      onDragOver={dragOver}
      // Leaving for one of its own children is still over it.
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        setOver(false);
        const threadId = e.dataTransfer.getData(threadDrag);
        if (threadId) send({ type: "place", threadId, place: { space, settled: false } });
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
          <button type="button" aria-expanded={open} onClick={toggle} className={toggleClass}>
            <ChevronRight
              className={cn(
                "text-muted-foreground size-4 shrink-0 transition-transform",
                open && "rotate-90",
              )}
            />
            <span className="truncate">{name}</span>
            {unread > 0 && (
              <Badge variant="secondary" className="ml-auto">
                {unread}
                <span className="sr-only"> unread</span>
              </Badge>
            )}
          </button>
        )}
        {space !== guest && !renaming && (
          <SpaceMenu id={space} name={name} onRename={() => setRenaming(true)} />
        )}
      </div>
      {open && list && (
        <>
          <SidebarMenu>
            {list.threads.map((thread) => {
              const replies = thread.replies;
              return (
                <SidebarMenuItem key={thread.id}>
                  <SidebarMenuButton
                    draggable
                    onDragStart={(e) => e.dataTransfer.setData(threadDrag, thread.id)}
                    isActive={thread.id === selectedId}
                    aria-current={thread.id === selectedId}
                    onClick={() => send({ type: "select", threadId: thread.id })}
                    className="h-auto flex-col items-stretch gap-1 rounded-lg px-3 py-2.5"
                  >
                    <div className="text-muted-foreground flex items-center gap-2 text-xs">
                      <Avatar
                        name={thread.channel}
                        src={thread.avatar}
                        className="size-[18px] text-[10px]"
                      />
                      <span className="text-sidebar-foreground/80">{thread.channel}</span>
                      <span className="ml-auto">{formatAge(thread.lastAt)}</span>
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
          {list.cursor !== undefined && (
            <Button
              variant="ghost"
              size="xs"
              className="text-muted-foreground w-full"
              disabled={list.listing !== null}
              onClick={() => send({ type: "more", space })}
            >
              More threads
            </Button>
          )}
        </>
      )}
    </section>
  );
}

/** One entry per direct message channel, with people or with bots; opening one shows the channel. */
function PeopleList({ space: { id: space, name } }: { space: Space }) {
  const all = AppActor.useSelector((s) => s.context.people);
  const channelId = AppActor.useSelector((s) => s.context.channelId);
  const { collapsed, hideEmpty } = AppActor.useSelector((s) => s.context.settings);
  const { send } = AppActor.useActorRef();
  const open = !collapsed.includes(space);
  const channels = all?.filter((c) => (c.bot ?? false) === (space === bots));
  // Loads when first expanded, and again after a reconnect drops them.
  useEffect(() => {
    if (open && all === undefined) send({ type: "people" });
  }, [open, all, send]);
  const toggle = () =>
    send({
      type: "preferences",
      preferences: {
        collapsed: open ? [...collapsed, space] : collapsed.filter((c) => c !== space),
      },
    });
  if (hideEmpty && channels?.length === 0) return null;
  return (
    <section
      aria-label={name}
      className={cn(sectionClass, channels?.some((c) => c.id === channelId) && activeClass)}
    >
      <div className={headerClass}>
        <button type="button" aria-expanded={open} onClick={toggle} className={toggleClass}>
          <ChevronRight
            className={cn(
              "text-muted-foreground size-4 shrink-0 transition-transform",
              open && "rotate-90",
            )}
          />
          <span className="truncate">{name}</span>
        </button>
        <SpaceMenu id={space} name={name} />
      </div>
      {open && (
        <SidebarMenu>
          {channels?.map((channel) => (
            <SidebarMenuItem key={channel.id}>
              <SidebarMenuButton
                isActive={channel.id === channelId}
                aria-current={channel.id === channelId}
                onClick={() => send({ type: "selectChannel", channelId: channel.id })}
                className="h-9 gap-2 rounded-lg px-3"
              >
                <Avatar name={channel.name} src={channel.avatar} className="size-5 text-[10px]" />
                <span className="truncate">{channel.name}</span>
                <span className="text-muted-foreground ml-auto shrink-0 text-xs">
                  {channel.lastAt > 0 && formatAge(channel.lastAt)}
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
      )}
    </section>
  );
}

/**
 * Hides, renames or deletes the space; the fixed ones can only be hidden. Deleting asks first, as
 * filing its threads again is up to the user.
 */
function SpaceMenu({ id, name, onRename }: { id: string; name: string; onRename?: () => void }) {
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const { send } = AppActor.useActorRef();
  const [deleting, setDeleting] = useState(false);
  const fixed = fixedSpaces.includes(id);
  return (
    <>
      {/* Not modal, so the dialog it opens isn't left behind the menu's pointer lock. */}
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button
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
          <DropdownMenuItem
            onSelect={() => send({ type: "preferences", preferences: { hidden: [...hidden, id] } })}
          >
            Hide
          </DropdownMenuItem>
          {!fixed && onRename && <DropdownMenuItem onSelect={onRename}>Rename</DropdownMenuItem>}
          {!fixed && <DropdownMenuItem onSelect={() => setDeleting(true)}>Delete</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent showCloseButton={false} className="sm:max-w-sm">
          <DialogTitle>Delete {name}?</DialogTitle>
          <DialogDescription>Its threads move to Guest.</DialogDescription>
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
