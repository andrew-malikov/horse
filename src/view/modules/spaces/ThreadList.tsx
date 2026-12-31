import { useDraftPreviews } from "../composer/useDraft";
import { ListSkeleton } from "../conversations/Loading";
import { usePostLink } from "../messages/MessageActions";
import { showContextMenu, copyItem, type MenuAction } from "@view/components/ui/context-menu";
import { useSavedPosts } from "../saved/SavedPosts";
import type { Thread, Place, SpaceCounts } from "@domain/thread";
import type { Lists } from "@view/inbox";
import { ChevronRight, CornerDownLeft, Layers, Pin, Plus } from "lucide-react";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarInput,
  SidebarMenuAction,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@view/components/ui/sidebar";
import { Eye, MessageSquare, Square, SquareCheck } from "lucide-react";
import { type DragEvent, type ReactNode, useEffect, useId, useRef, useState } from "react";

import { hasProvider } from "@domain/settings";
import { guest, type Space } from "@domain/thread";
import { ListFilter, useListFilter } from "../conversations/ListFilter";
import { recent, type Deck } from "../conversations/deck";
import { AppActor } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
import { Badge } from "@view/components/ui/badge";
import { Button } from "@view/components/ui/button";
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
  SheetTrigger,
} from "@view/components/ui/sheet";
import { cn } from "@view/lib/tw";

import { DeleteDialog } from "../DeleteDialog";
import { formatAge } from "../messages/format";
import { MarkdownPreview } from "../messages/Markdown";

export const spaceDrag = "application/x-horse-space-item";
function startDrag(event: DragEvent, kind: "threads" | "space", id: string) {
  event.dataTransfer.effectAllowed = "move";
  event.dataTransfer.setData(spaceDrag, `${kind}:${id}`);
}
type SelectionProps<T> = {
  selection: string[] | null;
  move: (space: string, items: string[]) => void;
  toggleItem: (id: string, range: T) => void;
};

export function NewSpace() {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="workspace" size="icon-sm" aria-label="New space" title="New space">
          <Plus />
          <span className="space-action-label">New space</span>
        </Button>
      </SheetTrigger>
      <SpaceSheet onDone={() => setOpen(false)} />
    </Sheet>
  );
}

function SpaceSheet({ space, onDone }: { space?: Space; onDone: () => void }) {
  return (
    <SheetContent
      side="top"
      className="space-sheet @container mx-auto max-h-[calc(100dvh-12px)] max-w-[504px] gap-0 rounded-b-2xl border-0 bg-card outline-none dark:ring-1 dark:ring-white/10"
    >
      <SheetHeader className="flex-row items-center gap-2.5 pt-2.5 pr-13 pb-0 pl-4.5">
        <Layers className="size-4 shrink-0 text-muted-foreground" />
        <SheetTitle className="flex-1 truncate text-[15px] leading-8 tracking-tight">
          {space?.name ?? "New space"}
        </SheetTitle>
        <SheetDescription className={space ? "text-xs @max-[28rem]:sr-only" : "sr-only"}>
          {space ? "Space details" : "Only a name is required."}
        </SheetDescription>
      </SheetHeader>
      <SpaceForm space={space} onDone={onDone} />
    </SheetContent>
  );
}

const spaceControl =
  "w-full min-w-0 rounded-lg bg-foreground/6 px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus:ring-[1.5px] focus:ring-workspace-focus/70";

function SpaceField({
  label,
  group,
  children,
}: {
  label: string;
  group?: boolean;
  children: ReactNode;
}) {
  const Row = group ? "div" : "label";
  return (
    <Row className="grid gap-1 @min-[27.5rem]:grid-cols-[94px_minmax(0,1fr)] @min-[27.5rem]:gap-0">
      <span
        className={cn(
          "text-xs font-medium text-muted-foreground @min-[27.5rem]:pt-2.5 @min-[27.5rem]:pl-1.5",
          group && "@max-[27.5rem]:hidden",
        )}
      >
        {label}
      </span>
      {children}
    </Row>
  );
}

function SpaceForm({ space, onDone }: { space?: Space; onDone: () => void }) {
  const { send } = AppActor.useActorRef();
  const available = AppActor.useSelector((s) => hasProvider(s.context.settings));
  const [name, setName] = useState("");
  const [description, setDescription] = useState(space?.description ?? "");
  const [routing, setRouting] = useState(!!space?.aiEnabled);
  const descriptionField = useRef<HTMLTextAreaElement>(null);
  return (
    <form
      className="flex min-h-0 flex-1 flex-col text-sm"
      onKeyDown={(event) => {
        if (
          event.key === "Enter" &&
          (event.metaKey || event.ctrlKey) &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!space && !name.trim()) return;
        const data = new FormData(event.currentTarget);
        const tags = String(data.get("tags"))
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean);
        const fields = {
          description: description.trim(),
          tags: [...new Set(tags)],
          aiEnabled: available ? routing : !!space?.aiEnabled,
        };
        send({
          type: "spaces",
          change: space
            ? { type: "describe", id: space.id, ...fields }
            : { type: "add", name: name.trim(), ...fields },
        });
        onDone();
      }}
    >
      <div className="flex flex-col gap-2.5 overflow-y-auto overscroll-contain px-3 py-3.5">
        {!space && (
          <SpaceField label="Name">
            <input
              className={spaceControl}
              aria-label="Space name"
              required
              placeholder="e.g. On-call"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </SpaceField>
        )}
        <SpaceField label="Description">
          <textarea
            ref={descriptionField}
            className={cn(spaceControl, "h-18 resize-none")}
            aria-label="Space description"
            placeholder="Which threads belong here?"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </SpaceField>
        <SpaceField label="Tags">
          <input
            className={spaceControl}
            name="tags"
            placeholder="Comma-separated tags"
            defaultValue={space?.tags?.join(", ")}
          />
        </SpaceField>
        {available && (
          <SpaceField label="Routing" group>
            <div className="pt-1.5">
              <label className="flex w-fit cursor-pointer items-center gap-2.5 text-[13px] font-medium">
                <input
                  type="checkbox"
                  role="switch"
                  checked={routing}
                  onChange={(event) => setRouting(event.target.checked)}
                  className="h-4 w-7 cursor-pointer appearance-none rounded-full bg-foreground/20 p-0.5 outline-none before:block before:size-3 before:rounded-full before:bg-card checked:bg-foreground checked:before:translate-x-3 focus-visible:ring-2 focus-visible:ring-workspace-focus focus-visible:ring-offset-2 focus-visible:ring-offset-card"
                />
                Include in AI routing
              </label>
              <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
                {description.trim() ? (
                  "AI uses the description to match threads to this space."
                ) : routing ? (
                  <>
                    <button
                      type="button"
                      className="font-medium text-foreground underline underline-offset-2"
                      onClick={() => descriptionField.current?.focus()}
                    >
                      Add a description
                    </button>{" "}
                    so AI can route threads here.
                  </>
                ) : (
                  "AI routing skips spaces without a description."
                )}
              </p>
            </div>
          </SpaceField>
        )}
      </div>
      <SheetFooter className="shrink-0 flex-row justify-end gap-1.5 p-3 pt-0">
        <SheetClose asChild>
          <Button type="button" variant="ghost" size="sm" className="text-[13px]">
            Cancel
          </Button>
        </SheetClose>
        <Button
          type="submit"
          size="sm"
          className="gap-2.5 text-[13px]"
          disabled={!space && !name.trim()}
        >
          {space ? "Save" : "Create space"}
          <CornerDownLeft className="size-3.5 opacity-65" />
        </Button>
      </SheetFooter>
    </form>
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
    <SidebarInput
      autoFocus
      aria-label={label}
      placeholder="Space name"
      defaultValue={name}
      className="w-auto shrink-0 font-semibold"
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === "Enter") onDone(e.currentTarget.value.trim() || null);
        if (e.key === "Escape") onDone(null);
      }}
      onBlur={() => onDone(null)}
    />
  );
}

function LatestReply({ id, lastAt }: { id: string; lastAt: number }) {
  const loaded = AppActor.useSelector((s) => {
    const latest = s.context.messages[id]?.at(-1);
    if (!latest || latest.id === id || latest.at < lastAt || latest.ephemeral) return;
    return latest.text.trim() || latest.attachments?.[0]?.text || "Attachment";
  });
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

function spaceTotal(space: string, list: Lists[string] | undefined, count: SpaceCounts[string]) {
  // Guest can have more pages than the count fetched at startup.
  if (space === guest && list) {
    const more = list.cursor !== undefined;
    if (more || (list.listing === null && list.threads.length > 0))
      return { total: list.threads.length, partial: more };
  }
  return { total: count?.open ?? 0, partial: count?.openPartial };
}

function SpaceCount({ space }: { space: string }) {
  const list = AppActor.useSelector((s) => s.context.lists[space]);
  const count = AppActor.useSelector((s) => s.context.counts[space]);
  const unread = count?.unread ?? 0;
  const { total, partial } = spaceTotal(space, list, count);
  return (
    <>
      <span className="shrink-0 text-xs font-normal tabular-nums">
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
  space: details,
  hide,
  selection,
  move,
  active,
  onSelect,
}: Pick<SelectionProps<boolean>, "selection" | "move"> & {
  space: Space;
  hide: MenuAction;
  active: boolean;
  onSelect: () => void;
}) {
  const { send } = AppActor.useActorRef();

  const tab = useRef<HTMLButtonElement>(null);
  const { id: space, name } = details;
  const available = AppActor.useSelector((s) => hasProvider(s.context.settings));
  const [action, setAction] = useState<"rename" | "edit" | "delete" | null>(null);
  const [over, setOver] = useState(false);
  const close = () => setAction(null);

  const dragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(spaceDrag)) return;
    e.preventDefault();
    setOver(true);
  };

  if (action === "rename") {
    return (
      <SpaceName
        label="Space name"
        name={name}
        onDone={(renamed) => {
          if (renamed && renamed !== name)
            send({ type: "spaces", change: { type: "rename", id: space, name: renamed } });
          close();
        }}
      />
    );
  }

  return (
    <>
      <button
        ref={tab}
        type="button"
        role="radio"
        aria-label={name}
        title={name}
        aria-checked={active}
        onClick={onSelect}
        onContextMenu={(event) => {
          if (space === guest) return;
          showContextMenu(event, [
            hide,
            {
              label: available ? "Description & AI…" : "Description…",
              run: () => setAction("edit"),
            },
            { label: "Rename", run: () => setAction("rename") },
            { label: "Delete", run: () => setAction("delete") },
          ]);
        }}
        draggable={!selection}
        onDragStart={(event) => startDrag(event, "space", space)}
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
        className={cn("workspace-tab", over && "ring-primary ring-2")}
      >
        <span className="truncate">{name}</span>
        <SpaceCount space={space} />
      </button>
      <Sheet open={action === "edit"} onOpenChange={close}>
        <SpaceSheet space={details} onDone={close} />
      </Sheet>
      <DeleteDialog
        open={action === "delete"}
        target="space"
        trigger={tab}
        description={
          <>
            Threads will move to <strong className="text-foreground font-medium">Guest</strong>.
            Rules that send threads to this space will be removed.
          </>
        }
        onClose={close}
        onDelete={() => {
          send({ type: "spaces", change: { type: "delete", id: space } });
          close();
        }}
      >
        <Layers className="text-muted-foreground size-4 shrink-0" />
        <span className="font-semibold">{name}</span>
      </DeleteDialog>
    </>
  );
}

function ThreadPreview({
  thread,
  checked,
  draft,
}: {
  thread: Thread;
  checked?: boolean;
  draft?: string;
}) {
  const Mark = checked ? SquareCheck : Square;
  const { replies } = thread;
  return (
    <>
      <div
        className={cn(
          "text-muted-foreground flex items-center gap-2 text-xs",
          checked === undefined && "pr-6",
        )}
      >
        {checked !== undefined && <Mark className="size-4 shrink-0" />}
        <span className="text-sidebar-foreground/80 truncate">{thread.channel}</span>
        <span className="ml-auto flex shrink-0 items-center gap-1 tabular-nums">
          <MessageSquare className="size-3" />
          {replies}
          <span className="sr-only"> {replies === 1 ? "reply" : "replies"}</span>
        </span>
        <span className="shrink-0 tabular-nums @max-[13rem]:hidden">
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
      <div className={cn("truncate", thread.unread ? "font-semibold" : "font-medium")}>
        <MarkdownPreview text={thread.text} emojis={thread.emojis} />
      </div>
      {draft ? (
        <div className="text-muted-foreground truncate text-xs">
          <span className="font-medium text-orange-700 dark:text-orange-300">Draft</span> · {draft}
        </div>
      ) : (
        replies > 0 && <LatestReply key={thread.lastAt} id={thread.id} lastAt={thread.lastAt} />
      )}
      {!!thread.tags?.length && (
        <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
          {thread.tags.map((tag) => (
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
    </>
  );
}

export function ThreadList({
  deck,
  selection,
  move,
  toggleItem,
  toggleSettled,
  children,
}: SelectionProps<string[] | undefined> & {
  deck: Deck;
  toggleSettled: () => void;
  children: ReactNode;
}) {
  const { space, layout, archive } = deck;
  const { send } = AppActor.useActorRef();
  const list = AppActor.useSelector((s) => s.context.lists[space]);
  const selectedId = deck.panes[deck.index]?.id;
  const threadMenu = useThreadActions();
  const filter = useListFilter(layout);
  const term = deck.emptyThreads ? "" : filter.query.trim().toLowerCase();
  const drafts = useDraftPreviews();
  const count =
    AppActor.useSelector((s) => s.context.counts[space]?.settled) ?? archive?.threads.length ?? 0;
  const settledId = useId();
  const [collapsedSearch, setCollapsedSearch] = useState("");
  const expanded = term ? collapsedSearch !== term : deck.expanded;
  useEffect(() => {
    if (term && count && !archive) send({ type: "more", space, settled: true });
  }, [term, count, archive, send, space]);
  function matches(t: Thread) {
    return (
      !term ||
      [t.text, t.channel, drafts.get(t.id), ...(t.tags ?? [])].some((value) =>
        value?.toLowerCase().includes(term),
      )
    );
  }
  // Stable within each group, including pinned threads that also have drafts.
  const priority = (t: Thread) => (t.pinned ? 0 : drafts.get(t.id) ? 1 : 2);
  const open = list?.threads.filter(matches).sort((a, b) => priority(a) - priority(b)) ?? [];
  const settled = expanded ? (archive?.threads.filter(matches) ?? []) : [];
  const threads = [...open, ...settled];
  function rows(page: Lists[string], items: Thread[]) {
    return (
      <>
        <SidebarMenu className="shrink-0">
          {items.map((thread) => {
            const pinLabel = thread.pinned ? "Unpin thread" : "Pin thread";
            const checked = selection?.includes(thread.id);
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
                      ? toggleItem(thread.id, event.shiftKey ? threads.map((t) => t.id) : undefined)
                      : thread.settled && !deck.expanded
                        ? send({ type: "select", threadId: thread.id, space })
                        : deck.select(thread.id)
                  }
                  className="h-auto flex-col items-stretch gap-1 px-2 py-1.5"
                >
                  <ThreadPreview thread={thread} checked={checked} draft={drafts.get(thread.id)} />
                </SidebarMenuButton>
                {!selection && (
                  <SidebarMenuAction
                    className="peer-data-[size=default]/menu-button:top-1"
                    showOnHover={!thread.pinned}
                    title={pinLabel}
                    aria-label={pinLabel}
                    onClick={() =>
                      send({
                        type: "place",
                        threadId: thread.id,
                        place: { space, settled: thread.settled, pinned: !thread.pinned },
                      })
                    }
                  >
                    <Pin className={thread.pinned ? "fill-current" : undefined} />
                  </SidebarMenuAction>
                )}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
        {(page.failed || page.cursor !== undefined) && (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground w-full"
            disabled={page.listing !== null}
            onClick={() => send({ type: "more", space, settled: page.settled })}
          >
            {page.failed
              ? page.listing
                ? "Retrying…"
                : "Couldn’t load threads. Retry"
              : page.settled
                ? "More settled threads"
                : "More threads"}
          </Button>
        )}
      </>
    );
  }
  return (
    <nav aria-label="Threads" className="flex min-h-0 flex-1 flex-col">
      {!deck.emptyThreads && (
        <ListFilter kind="thread" {...filter} selecting={!!selection}>
          {children}
        </ListFilter>
      )}
      {deck.loading && <ListSkeleton threads />}
      <div className="flex min-h-0 flex-1 flex-col">
        {list && (
          <div
            className="scroll-fade flex min-h-0 flex-1 flex-col overflow-y-auto px-2 pb-2"
            ref={(node) => {
              if (node) node.scrollTop = layout.top;
            }}
            onScroll={(event) => {
              layout.scrollList(event.currentTarget.scrollTop);
            }}
          >
            {!deck.emptyThreads &&
              !threads.length &&
              !list.listing &&
              !list.failed &&
              !archive?.listing && (
                <p className="text-muted-foreground px-2 py-4 text-sm">
                  {term ? "No matching threads" : "No threads"}
                </p>
              )}
            {rows(list, open)}
          </div>
        )}
        {(count > 0 || archive?.failed || !!archive?.threads.length) && (
          <SidebarGroup
            className={cn(
              "min-h-0 shrink-0 pt-0 pb-1",
              open.length || list?.cursor || list?.failed ? "max-h-1/2" : "max-h-full",
            )}
          >
            <SidebarGroupLabel asChild className="hover:bg-sidebar-accent gap-1.5 uppercase">
              <button
                type="button"
                aria-label="Settled"
                aria-expanded={expanded}
                aria-controls={settledId}
                aria-describedby={`${settledId}-count`}
                onClick={() => {
                  if (term) setCollapsedSearch(expanded ? term : "");
                  else toggleSettled();
                }}
              >
                <ChevronRight
                  aria-hidden="true"
                  className={cn("size-3.5", expanded && "rotate-90")}
                />
                <span className="truncate">Settled</span>
                <span id={`${settledId}-count`} className="ml-auto font-normal tabular-nums">
                  {count}
                </span>
              </button>
            </SidebarGroupLabel>
            <div
              id={settledId}
              hidden={!expanded}
              className="scroll-fade min-h-0 overflow-y-auto overscroll-contain"
            >
              {expanded && archive && rows(archive, settled)}
              {expanded && archive?.listing && !archive.threads.length && (
                <p role="status" className="text-muted-foreground px-2 py-3 text-xs">
                  Loading settled threads…
                </p>
              )}
            </div>
          </SidebarGroup>
        )}
      </div>
    </nav>
  );
}

export function SpacesMenu() {
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const { hidden, hideEmpty } = AppActor.useSelector((s) => s.context.settings);
  const { send } = AppActor.useActorRef();
  // Stays open, so several can be switched in a row.
  const keepOpen = (e: Event) => e.preventDefault();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Spaces" title="Show or hide spaces">
          <Eye />
          <span className="space-action-label">Show or hide spaces</span>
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
