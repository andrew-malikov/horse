import { ChevronLeft, ChevronRight, Ellipsis, GripVertical, type LucideIcon } from "lucide-react";
import {
  Fragment,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import { Button } from "@view/components/ui/button";
import {
  DropdownActions,
  showContextMenu,
  type MenuEntry,
  type MenuAction,
} from "@view/components/ui/context-menu";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
} from "@view/components/ui/dropdown-menu";
import { cn } from "@view/lib/tw";
import type { PaneDeck } from "./panes";

export function PaneNavigation({ deck, className }: { deck: PaneDeck; className?: string }) {
  const { index, panes } = deck;
  return (
    <div
      className={cn(
        "text-muted-foreground flex shrink-0 items-center text-xs tabular-nums",
        className,
      )}
    >
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Previous pane"
        disabled={index <= 0}
        onClick={() => deck.select(panes[index - 1]!.id)}
      >
        <ChevronLeft />
      </Button>
      {index + 1} / {panes.length}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Next pane"
        disabled={index >= panes.length - 1}
        onClick={() => deck.select(panes[index + 1]!.id)}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}

function reveal(first: number, index: number, columns: number) {
  return Math.max(0, index + 1 - columns, Math.min(first, index));
}

export type PanePosition = { index: number; size: number; wide: boolean };

export function PaneStrip({
  deck,
  visible = true,
  label,
  besideChannel = false,
  as: Container = "main",
  selectOnScroll = false,
  children,
  empty,
}: {
  deck: PaneDeck;
  visible?: boolean;
  label: string;
  besideChannel?: boolean;
  as?: "main" | "section";
  selectOnScroll?: boolean;
  children: (position: PanePosition) => ReactNode;
  empty?: ReactNode;
}) {
  const { panes, index, layout, request } = deck;
  const strip = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [range, setRange] = useState<{ first: number; last: number }>();
  const track = useCallback((left: number, paneWidth: number) => {
    const first = Math.floor(left / paneWidth);
    const last = Math.ceil(left / paneWidth);
    setRange((prev) => (prev?.first === first && prev.last === last ? prev : { first, last }));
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
  const previousSize = useRef(size);
  const handled = useRef<typeof request>(undefined);
  useLayoutEffect(() => {
    const node = strip.current!;
    if (!visible || !size) return;
    if (index < 0) return track(node.scrollLeft, size);
    // When widening a single reply pane, make room for the channel on its left.
    const firstPane =
      previousSize.current !== size && besideChannel && columns > 1
        ? Math.min(layout.firstPane, index - 1)
        : layout.firstPane;
    previousSize.current = size;
    node.scrollLeft = reveal(firstPane, index, columns) * size;
    layout.scrollDeck(node.scrollLeft, size);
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

  // Wait for the initial reveal before loading any off-screen content.
  const first = Math.max(0, Math.min(range?.first ?? 0, panes.length - columns));
  return (
    <Container
      ref={strip}
      aria-label={label}
      className="relative flex min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain"
      onScrollEnd={() => {
        if (!selectOnScroll) return;
        const start = layout.firstPane;
        if (panes[start] && (index < start || index >= start + columns))
          deck.select(panes[start].id, false);
      }}
      onScroll={(event) => {
        const node = event.currentTarget;
        if (!node.clientWidth || !size) return;
        layout.scrollDeck(node.scrollLeft, size);
        track(node.scrollLeft, size);
      }}
    >
      {!panes.length && empty}
      {size > 0 && panes.length > 0 && (
        <div className="relative h-full shrink-0" style={{ width: size * panes.length }}>
          {range &&
            panes
              .slice(first, range.last + columns)
              .map((pane, offset) => (
                <Fragment key={pane.id}>
                  {children({ index: first + offset, size, wide: columns > 1 })}
                </Fragment>
              ))}
        </div>
      )}
    </Container>
  );
}

const paneDrag = "application/x-horse-pane";

export function Pane({
  deck,
  position: { index, size, wide },
  title,
  preview,
  icon: Icon,
  highlightHeader,
  controls,
  description,
  actions,
  children,
  ref,
}: {
  deck: PaneDeck;
  position: PanePosition;
  title: string;
  preview?: ReactNode;
  icon: LucideIcon;
  highlightHeader?: boolean;
  controls?: ReactNode;
  description?: ReactNode;
  actions: () => MenuEntry[];
  children: ReactNode;
  ref?: Ref<HTMLDivElement>;
}) {
  const id = deck.panes[index]!.id;
  const active = index === deck.index;
  const [over, setOver] = useState(false);
  const focus = () => deck.select(id, false);
  const items = (): MenuEntry[] => [
    index > 0 && { label: "Move pane left", run: () => deck.move(index, index - 1) },
    index < deck.panes.length - 1 && {
      label: "Move pane right",
      run: () => deck.move(index, index + 1),
    },
    "separator",
    ...actions(),
  ];
  const menu = (event: React.MouseEvent) => showContextMenu(event, items());
  return (
    <div
      ref={ref}
      data-pane={id}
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
          !event.target.closest("[draggable=true], [data-pane-action]")
        )
          focus();
      }}
      onFocusCapture={(event) => {
        if (
          !active &&
          event.currentTarget.contains(event.target) &&
          !event.target.closest("[data-pane-action]")
        )
          focus();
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
        const dragged = event.dataTransfer.getData(paneDrag);
        if (!dragged) return;
        event.preventDefault();
        deck.move(
          deck.panes.findIndex((p) => p.id === dragged),
          index,
        );
      }}
    >
      <header
        onMouseDown={(event) => {
          // A context click must not focus the header and activate its pane.
          if (event.button === 2) event.preventDefault();
        }}
        onContextMenu={menu}
        className="shrink-0"
      >
        <div
          className={cn(
            "@container flex h-11 items-center gap-1 border-b px-2 text-sm select-none",
            !active && "text-muted-foreground",
            highlightHeader && "border-t-2 border-t-transparent",
            highlightHeader &&
              active &&
              "border-t-accent-foreground bg-linear-to-b from-accent to-transparent",
          )}
        >
          <button
            type="button"
            draggable
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData(paneDrag, id);
            }}
            title={title}
            onClick={focus}
            className="flex min-w-0 flex-1 cursor-grab items-center gap-1.5 text-left font-semibold active:cursor-grabbing"
          >
            <GripVertical className="text-muted-foreground/60 size-3.5 shrink-0 @max-[19rem]:hidden" />
            <Icon className="size-4 shrink-0 text-accent-foreground" />
            <span className="truncate">{preview ?? title}</span>
          </button>
          {controls}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger
              data-pane-action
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
        </div>
        {description}
      </header>
      {children}
    </div>
  );
}
