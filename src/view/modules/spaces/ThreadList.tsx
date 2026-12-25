import { usePostLink } from "../messages/MessageActions";
import {
  showContextMenu,
  copyItem,
  DropdownActions,
  type MenuAction,
} from "@view/components/ui/context-menu";
import { useSavedPosts } from "../saved/SavedPosts";
import type { Thread, Place } from "@domain/thread";
import { Checkbox } from "@view/components/ui/checkbox";
import { Pin, PinOff } from "lucide-react";
import {
  SidebarMenuAction,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";
import { Search, Eye, Ellipsis, MessageSquare, Square, SquareCheck } from "lucide-react";
import { type DragEvent, useImperativeHandle, useEffect, useRef, useState } from "react";

import { hasProvider } from "@domain/settings";
import { guest, type Space } from "@domain/thread";
import { recent, type Deck } from "../conversations/deck";
import { AppActor } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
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
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetDescription,
  SheetTitle,
  SheetFooter,
  SheetClose,
} from "@view/components/ui/sheet";
import { Input } from "@view/components/ui/input";
import { cn } from "@view/lib/tw";

import { formatAge } from "../messages/format";
import { MarkdownPreview } from "../messages/Markdown";

const spaceDrag = "application/x-horse-space-item";
function startDrag(event: DragEvent, kind: "threads" | "space", id: string) {
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData(spaceDrag, `${kind}:${id}`);
}
type SelectionProps<T> = {
  selection: string[] | null;
  move: (space: string, items: string[]) => void;
  toggleItem: (id: string, range: T) => void;
};

export function NewSpace({ onCreated }: { onCreated: () => void }) {
  const { send } = AppActor.useActorRef();
  return (
    <SpaceName
      label="New space"
      onDone={(name) => {
        if (name) send({ type: "spaces", change: { type: "add", name } });
        onCreated();
      }}
    />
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

function LatestReply({ id, lastAt }: { id: string; lastAt: number }) {
  const latest = AppActor.useSelector((s) => s.context.messages[id]?.at(-1));
  const loaded =
    latest && latest.id !== id && latest.at >= lastAt && !latest.ephemeral
      ? latest.text.trim() || latest.attachments?.[0]?.text || "Attachment"
      : undefined;
  const { latestReply } = useConversationServices();
  const row = useRef<HTMLDivElement>(null);
  const [text, setText] = useState("");
  useEffect(() => {
    if (loaded) return;
    let active = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting || !active) return;
      observer.disconnect();
      void latestReply(id)
        .then((preview) => {
          if (active) setText(preview);
        })
        .catch(() => {});
    });
    observer.observe(row.current!);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [id, latestReply, loaded]);
  return (
    <div ref={row} className="text-muted-foreground h-4 truncate text-xs">
      {(loaded || text) && <MarkdownPreview text={loaded?.slice(0, 300) ?? text} />}
    </div>
  );
}

function SpaceCount({ space, settled }: { space: string; settled: boolean }) {
  const list = AppActor.useSelector((s) => (space === guest ? s.context.lists[space] : undefined));
  const count = AppActor.useSelector((s) => s.context.counts[space]);
  const unread = count?.unread ?? 0;
  const guestPage =
    list && (list.cursor !== undefined || (list.listing === null && list.threads.length > 0))
      ? list
      : undefined;
  const total = settled ? (count?.settled ?? 0) : (guestPage?.threads.length ?? count?.open ?? 0);
  const partial = !settled && (guestPage ? guestPage.cursor !== undefined : count?.openPartial);
  return (
    <>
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
    </>
  );
}

export function SpaceTab({
  above,
  below,
  space: { id: space, name },
  settled,
  selection,
  move,
  active,
  onSelect,
  color,
}: Pick<SelectionProps<boolean>, "selection" | "move"> &
  Neighbors & {
    space: Space;
    settled: boolean;
    active: boolean;
    onSelect: () => void;
    color: string;
  }) {
  const { send } = AppActor.useActorRef();

  const menu = useRef<MenuAction[]>([]);
  const [renaming, setRenaming] = useState(false);
  const [over, setOver] = useState(false);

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
        if (!id || kind !== "threads") return;
        e.preventDefault();
        if (selection) {
          if (selection.includes(id)) move(space, selection);
        } else {
          move(space, [id]);
        }
      }}
      className={cn(
        "group/space flex shrink-0 items-center rounded-md",
        active ? "bg-accent" : "text-muted-foreground hover:bg-accent/60",
        over && "ring-primary ring-2",
      )}
    >
      <div
        className="flex items-center"
        onContextMenu={
          !selection && !renaming
            ? (event) => showContextMenu(event, menu.current ?? [])
            : undefined
        }
      >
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
            role="radio"
            aria-label={name}
            aria-checked={active}
            onClick={onSelect}
            className="flex h-8 items-center gap-2 px-2 text-sm"
            draggable={!selection}
            onDragStart={(event) => startDrag(event, "space", space)}
          >
            <span className="size-1.5 rounded-full" style={{ background: color }} />
            <span className="truncate">{name}</span>
            <SpaceCount space={space} settled={settled} />
          </button>
        )}
        {!selection && !renaming && (space !== guest || above || below) && (
          <SpaceMenu
            menu={menu}
            above={above}
            below={below}
            id={space}
            name={name}
            onRename={() => setRenaming(true)}
          />
        )}
      </div>
    </section>
  );
}

export function ThreadList({
  deck,
  selection,
  move,
  toggleItem,
}: SelectionProps<string[] | undefined> & { deck: Deck }) {
  const { space, layout } = deck;
  const { send } = AppActor.useActorRef();
  const list = AppActor.useSelector((s) => s.context.lists[space]);
  const settled = AppActor.useSelector((s) => s.context.settled);
  const selectedId = deck.panes[deck.index]?.id;
  const threadMenu = useThreadActions();
  const [query, setQuery] = useState(layout.query);
  const term = query.trim().toLowerCase();
  const threads =
    list?.threads.filter(
      (t) =>
        !term ||
        [t.text, t.channel, ...(t.tags ?? [])].some((value) => value.toLowerCase().includes(term)),
    ) ?? [];
  return (
    <nav aria-label="Threads" className="flex min-h-0 flex-1 flex-col">
      <div className="relative m-2">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input
          className="pl-8"
          aria-label="Filter threads"
          placeholder="Find thread"
          value={query}
          onChange={(event) => {
            layout.filter(event.target.value);
            setQuery(layout.query);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              layout.filter("");
              setQuery("");
            }
          }}
        />
      </div>
      {list && (
        <div
          className="scroll-fade min-h-0 flex-1 overflow-y-auto px-2 pb-2"
          ref={(node) => {
            if (node) node.scrollTop = layout.top;
          }}
          onScroll={(event) => {
            layout.scrollList(event.currentTarget.scrollTop);
          }}
        >
          {!threads.length && !list.listing && !list.failed && (
            <p className="text-muted-foreground px-2 py-4 text-sm">
              {term ? "No matching threads" : "No threads"}
            </p>
          )}
          <SidebarMenu>
            {threads.map((thread) => {
              const pinLabel = thread.pinned ? "Unpin thread" : "Pin thread";
              const replies = thread.replies;
              const checked = selection?.includes(thread.id);
              const Mark = checked ? SquareCheck : Square;
              return (
                <SidebarMenuItem
                  key={thread.id}
                  onContextMenu={(event) =>
                    showContextMenu(
                      event,
                      threadMenu(
                        thread,
                        checked && selection
                          ? (destination) => move(destination, selection)
                          : undefined,
                      ),
                    )
                  }
                >
                  <SidebarMenuButton
                    draggable={checked ?? true}
                    aria-pressed={checked}
                    onDragStart={(event) => startDrag(event, "threads", thread.id)}
                    isActive={checked ?? thread.id === selectedId}
                    title={thread.text}
                    aria-current={thread.id === selectedId}
                    onClick={(event) =>
                      selection || event.shiftKey
                        ? toggleItem(
                            thread.id,
                            event.shiftKey ? threads.map((t) => t.id) : undefined,
                          )
                        : deck.select(thread.id)
                    }
                    className="data-[active=true]:shadow-[inset_2px_0_var(--tone)] h-auto flex-col items-stretch gap-0.5 rounded-lg px-2 py-1.5"
                  >
                    <div className="text-muted-foreground flex items-center gap-2 text-xs">
                      {selection && <Mark className="size-4 shrink-0" />}
                      <span className="text-sidebar-foreground/80 truncate">{thread.channel}</span>
                      <span className="ml-auto flex shrink-0 items-center gap-1 tabular-nums">
                        <MessageSquare className="size-3" />
                        {replies}
                        <span className="sr-only"> {replies === 1 ? "reply" : "replies"}</span>
                      </span>
                      <span className="shrink-0 @max-[13rem]:hidden">
                        {formatAge(thread.lastAt)}
                      </span>
                      {thread.unread && (
                        <span
                          role="img"
                          aria-label="Unread"
                          className="bg-primary size-2 shrink-0 rounded-full"
                        />
                      )}
                    </div>
                    <div className="truncate font-medium">
                      <MarkdownPreview text={thread.text} emojis={thread.emojis} />
                    </div>
                    {replies > 0 && (
                      <LatestReply key={thread.lastAt} id={thread.id} lastAt={thread.lastAt} />
                    )}
                    {!!thread.tags?.length && (
                      <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                        {thread.tags?.map((tag) => (
                          <span
                            key={tag}
                            title={tag}
                            className="truncate rounded bg-primary/10 px-1.5 text-primary"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </SidebarMenuButton>
                  {!selection && (
                    <SidebarMenuAction
                      showOnHover={!thread.pinned}
                      title={pinLabel}
                      aria-label={pinLabel}
                      onClick={() =>
                        send({
                          type: "place",
                          threadId: thread.id,
                          place: { space, settled, pinned: !thread.pinned },
                        })
                      }
                    >
                      {thread.pinned ? <PinOff /> : <Pin />}
                    </SidebarMenuAction>
                  )}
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
        </div>
      )}
    </nav>
  );
}

function SpaceMenu({
  menu,
  above,
  below,
  id,
  name,
  onRename,
}: Neighbors & {
  menu: React.RefObject<MenuAction[]>;
  id: string;
  name: string;
  onRename: () => void;
}) {
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const { send } = AppActor.useActorRef();
  const move = (target: string) => send({ type: "spaces", change: { type: "move", id, target } });
  const details = AppActor.useSelector((s) => s.context.spaces.find((space) => space.id === id));
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const available = AppActor.useSelector((s) => hasProvider(s.context.settings));
  const items: MenuAction[] = [];
  if (above) items.push({ label: "Move up", run: () => move(above) });
  if (below) items.push({ label: "Move down", run: () => move(below) });
  if (id !== guest)
    items.push(
      {
        label: "Hide",
        run: () => send({ type: "preferences", preferences: { hidden: [...hidden, id] } }),
      },
      { label: available ? "Description & AI…" : "Description…", run: () => setEditing(true) },
      { label: "Rename", run: onRename },
      { label: "Delete", run: () => setDeleting(true) },
    );
  useImperativeHandle(menu, () => items);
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
          <DropdownActions items={items} />
        </DropdownMenuContent>
      </DropdownMenu>
      <Sheet open={editing} onOpenChange={setEditing}>
        <SheetContent side="left" className="gap-0 sm:max-w-md">
          <SheetHeader className="border-b pr-12">
            <SheetTitle>{name}</SheetTitle>
            <SheetDescription>
              Describe which threads belong here.
              {available && " AI routing skips spaces without a description."}
            </SheetDescription>
          </SheetHeader>
          <form
            className="flex min-h-0 flex-1 flex-col text-sm"
            onSubmit={(event) => {
              event.preventDefault();
              const data = new FormData(event.currentTarget);
              send({
                type: "spaces",
                change: {
                  type: "describe",
                  id,
                  description: String(data.get("description")).trim(),
                  tags: [
                    ...new Set(
                      String(data.get("tags"))
                        .split(",")
                        .map((tag) => tag.trim())
                        .filter(Boolean),
                    ),
                  ],
                  aiEnabled: available ? data.has("ai") : !!details?.aiEnabled,
                },
              });
              setEditing(false);
            }}
          >
            <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">
              <textarea
                className="min-h-24 rounded-md border bg-transparent p-2"
                aria-label="Space description"
                name="description"
                placeholder="e.g. On-call handoffs and supply incidents"
                defaultValue={details?.description}
              />
              <label className="grid gap-1">
                Tags
                <input
                  className="rounded-md border bg-transparent p-2"
                  name="tags"
                  placeholder="Comma-separated tags"
                  defaultValue={details?.tags?.join(", ")}
                />
              </label>
              {available && (
                <label className="flex items-center gap-2">
                  <Checkbox name="ai" defaultChecked={details?.aiEnabled} />
                  Include in AI routing
                </label>
              )}
            </div>
            <SheetFooter className="flex-row justify-end border-t">
              <SheetClose asChild>
                <Button type="button" variant="ghost">
                  Cancel
                </Button>
              </SheetClose>
              <Button type="submit">Save</Button>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogContent showCloseButton={false} className="sm:max-w-sm">
          <DialogTitle>Delete {name}?</DialogTitle>
          <DialogDescription>
            Its threads move to Guest. Rules that move threads to this space are removed.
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

export function SpacesMenu() {
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const { hidden, hideEmpty, showRecentPeople } = AppActor.useSelector((s) => s.context.settings);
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
          {[recent, ...spaces].map(({ id, name }) => (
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
            checked={showRecentPeople}
            disabled={hidden.includes(recent.id)}
            onSelect={keepOpen}
            onCheckedChange={(checked) =>
              send({ type: "preferences", preferences: { showRecentPeople: checked } })
            }
          >
            People in recents
          </DropdownMenuCheckboxItem>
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

function useThreadActions() {
  const { send } = AppActor.useActorRef();
  const { ids, pending, change } = useSavedPosts();
  const auto = AppActor.useSelector((s) => s.context.settings.autoSettle !== false);
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const postLink = usePostLink();
  return (
    { id, space, settled, pinned, keepOpen }: Thread,
    moveSelected?: (destination: string) => void,
  ) => {
    const moveMenu = {
      label: "Move to space",
      submenu: spaces.map(({ id: destination, name }) => ({
        label: name + (hidden.includes(destination) ? " (hidden)" : ""),
        disabled: !moveSelected && destination === space,
        run: () => (moveSelected ? moveSelected(destination) : place({ space: destination })),
      })),
    };
    if (moveSelected) return [moveMenu];
    const link = postLink(id);
    const saved = ids?.has(id);
    function place(update: Partial<Place>) {
      send({ type: "place", threadId: id, place: { space, settled, ...update } });
    }
    const items: MenuAction[] = [
      { label: pinned ? "Unpin thread" : "Pin thread", run: () => place({ pinned: !pinned }) },
      {
        label: saved ? "Unsave thread" : "Save thread",
        disabled: !ids || pending,
        run: () => void change([id], !saved),
      },
    ];
    return [
      ...items,
      moveMenu,
      "separator" as const,
      auto && {
        label: keepOpen ? "Allow auto-settling" : "Keep open",
        run: () => place({ keepOpen: !keepOpen }),
      },
      { label: settled ? "Unsettle" : "Settle", run: () => place({ settled: !settled }) },
      link ? copyItem("Copy thread link", link) : undefined,
    ];
  };
}
