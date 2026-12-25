import { Ellipsis, GripVertical, MessageSquare, Waves, AtSign } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";

import { AppActor } from "@view/app-machine";
import { pageName, selectedThread } from "@view/inbox";
import { MarkdownPreview } from "../messages/Markdown";
import {
  DropdownActions,
  showContextMenu,
  copyItem,
  type MenuEntry,
  type MenuAction,
} from "@view/components/ui/context-menu";
import { useChannelActions } from "../channels/ChannelList";
import { ChannelHeader } from "../channels/ChannelHeader";
import { ChannelDetails } from "../channels/ChannelDetails";
import { useThreadHeader } from "../threads/ThreadHeader";
import { Conversation } from "./Conversation";

import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
} from "@view/components/ui/dropdown-menu";
import { type Deck, reveal } from "./deck";
import { ReadingPositions } from "./useHistoryScroller";
import { cn } from "@view/lib/tw";

export function useConversationColumns() {
  const [columns, setColumns] = useState(1);
  const measure = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setColumns(Math.max(1, Math.floor(entry.contentRect.width / 500)));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [columns, measure] as const;
}

const paneDrag = "application/x-horse-pane";

export function ConversationStrip({ deck, visible }: { deck: Deck; visible: boolean }) {
  const { panes, index, layout, request } = deck;
  const strip = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [range, setRange] = useState({ first: 0, last: 0 });
  const track = useCallback((left: number, paneWidth: number) => {
    const first = Math.floor(left / paneWidth);
    const last = Math.ceil(left / paneWidth);
    setRange((prev) => (prev.first === first && prev.last === last ? prev : { first, last }));
  }, []);
  const columns = Math.max(1, Math.min(panes.length, Math.floor(width / 360)));
  const size = width / columns;
  useLayoutEffect(() => {
    const node = strip.current!;
    const measure = () => {
      if (node.clientWidth) setWidth(node.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  const activeId = panes[index]?.id;
  const besideChannel = panes[index]?.kind === "thread" && panes[index - 1]?.kind === "channel";
  const previousSize = useRef(size);
  const handled = useRef<typeof request>(undefined);
  useLayoutEffect(() => {
    const node = strip.current!;
    if (!visible || !size || index < 0) return;
    // When widening a single reply pane, make room for the channel on its left.
    const left =
      previousSize.current !== size && besideChannel && columns > 1
        ? Math.min(layout.left, (index - 1) * size)
        : layout.left;
    previousSize.current = size;
    node.scrollLeft = reveal(left, index, size, columns);
    layout.scrollDeck(node.scrollLeft);
    track(node.scrollLeft, size);
    if (request && request !== handled.current && request.id === activeId) {
      const frame = requestAnimationFrame(() => {
        node
          .querySelector<HTMLElement>("[data-pane][data-active=true] header button")
          ?.focus({ preventScroll: true });
        handled.current = request;
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [index, layout, size, columns, visible, request, activeId, besideChannel, track]);

  // Keep a full-width track, but only mount histories and editors in the viewport.
  const first = Math.max(0, Math.min(range.first, panes.length - columns));
  return (
    <main
      ref={strip}
      aria-label="Conversations"
      className="relative flex min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain"
      onScroll={(event) => {
        const node = event.currentTarget;
        if (!node.clientWidth || !size) return;
        layout.scrollDeck(node.scrollLeft);
        track(node.scrollLeft, size);
      }}
    >
      {!panes.length && (
        <p className="text-muted-foreground m-auto text-sm">No conversations in this space.</p>
      )}
      <ReadingPositions value={layout.anchors}>
        {size > 0 && panes.length > 0 && (
          <div className="relative h-full shrink-0" style={{ width: size * panes.length }}>
            {panes.slice(first, range.last + columns).map((chat, offset) => (
              <ChatPane
                key={chat.id}
                deck={deck}
                index={first + offset}
                size={size}
                wide={columns > 1}
              />
            ))}
          </div>
        )}
      </ReadingPositions>
    </main>
  );
}

function ChatPane({
  deck,
  index,
  size,
  wide,
}: {
  deck: Deck;
  index: number;
  size: number;
  wide: boolean;
}) {
  const chat = deck.panes[index]!;
  const active = index === deck.index;
  const [over, setOver] = useState(false);
  const name = AppActor.useSelector((s) => pageName(s.context, chat)) ?? chat.name ?? chat.id;
  const rootText = AppActor.useSelector(({ context }) =>
    chat.kind === "thread"
      ? (context.threadDetails[chat.id]?.rootText ??
        selectedThread({ lists: context.lists, page: chat })?.text ??
        context.messages[chat.id]?.find((m) => m.id === chat.id)?.text ??
        null)
      : undefined,
  );
  const emojis = AppActor.useSelector(({ context }) =>
    chat.kind === "thread"
      ? (context.messages[chat.id]?.find((m) => m.id === chat.id)?.emojis ??
        selectedThread({ lists: context.lists, page: chat })?.emojis)
      : undefined,
  );
  const title = rootText === undefined ? name : rootText || "Thread in " + name;
  const preview = rootText ? <MarkdownPreview text={rootText} emojis={emojis} /> : title;
  const thread = useThreadHeader(chat, name);
  const channelActions = useChannelActions();
  const channel = AppActor.useSelector(({ context }) =>
    chat.kind === "channel"
      ? context.channels?.flatMap((c) => c.channels).find((c) => c.id === chat.id)
      : undefined,
  );
  const [detailsId, setDetailsId] = useState<string>();
  const [pane, setPane] = useState<HTMLDivElement | null>(null);
  const focus = () => deck.select(chat.id, false);
  const items = (): MenuEntry[] => [
    index > 0 && { label: "Move pane left", run: () => deck.move(index, index - 1) },
    index < deck.panes.length - 1 && {
      label: "Move pane right",
      run: () => deck.move(index, index + 1),
    },
    "separator",
    ...(chat.kind === "thread"
      ? thread.items()
      : [
          ...(channel ? channelActions(channel, () => setDetailsId(channel.id)) : []),
          copyItem("Copy channel name", channel?.name ?? name),
        ]),
  ];
  const menu = (event: React.MouseEvent) => showContextMenu(event, items());
  const Icon = chat.kind === "thread" ? MessageSquare : channel?.direct ? AtSign : Waves;
  return (
    <div
      ref={setPane}
      data-pane={chat.id}
      data-active={active}
      className={cn(
        "absolute inset-y-0 flex min-w-0 flex-col",
        wide && "border-r",
        over && "ring-primary ring-2 ring-inset",
      )}
      style={{ width: size, left: index * size }}
      onPointerDownCapture={(event) => {
        if (
          !active &&
          event.button === 0 &&
          event.target instanceof Element &&
          event.currentTarget.contains(event.target) &&
          !event.target.closest("[draggable=true]")
        )
          focus();
      }}
      onFocusCapture={(event) => {
        if (!active && event.currentTarget.contains(event.target)) focus();
      }}
      onContextMenu={(event) => {
        if (event.target instanceof Element && event.target.matches("[data-history]")) menu(event);
      }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes(paneDrag)) {
          event.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(event) => {
        setOver(false);
        const id = event.dataTransfer.getData(paneDrag);
        if (!id) return;
        event.preventDefault();
        deck.move(
          deck.panes.findIndex((p) => p.id === id),
          index,
        );
      }}
    >
      {channel && detailsId === channel.id && pane && (
        <ChannelDetails
          channel={channel}
          container={pane}
          onClose={() => setDetailsId(undefined)}
        />
      )}
      <header
        onContextMenu={menu}
        className={cn(
          "@container flex h-11 shrink-0 items-center gap-1 border-b border-t-2 px-2 text-sm select-none",
          active
            ? "border-t-(--tone) bg-linear-to-b from-(--tone)/10 to-transparent"
            : "border-t-transparent text-muted-foreground",
        )}
      >
        <button
          type="button"
          draggable
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData(paneDrag, chat.id);
          }}
          title={title}
          onClick={focus}
          className="flex min-w-0 flex-1 cursor-grab items-center gap-1.5 text-left font-semibold active:cursor-grabbing"
        >
          <GripVertical className="text-muted-foreground/60 size-3.5 shrink-0 @max-[19rem]:hidden" />
          <Icon className="size-4 shrink-0 text-(--tone)" />
          <span className="truncate">{preview}</span>
        </button>
        {chat.kind === "thread" ? thread.controls : <ChannelHeader id={chat.id} />}
        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            aria-label={"Manage " + title}
            className="hover:bg-accent shrink-0 rounded-md p-1"
          >
            <Ellipsis className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownActions
              items={items().filter(
                (item): item is MenuAction => !!item && item !== "separator" && "run" in item,
              )}
            />
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <Conversation
        id={chat.id}
        name={name}
        link={chat.link ?? null}
        rootText={rootText}
        active={active}
        space={deck.space}
        wide={wide}
      />
    </div>
  );
}
