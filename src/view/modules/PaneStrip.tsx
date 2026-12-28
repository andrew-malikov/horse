import { Ellipsis, GripVertical, type LucideIcon } from "lucide-react";
import {
  Fragment,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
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
import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";
import type { PaneDeck } from "./panes";

function reveal(first: number, index: number, columns: number) {
  return Math.max(0, index + 1 - columns, Math.min(first, index));
}

export type PanePosition = {
  index: number;
  slot: number;
  paired: boolean;
  size: number;
  wide: boolean;
};

// The scroll step includes one gap. The last gap sits outside the viewport.
const paneGap = 8;

export function PaneStrip({
  deck,
  visible = true,
  label,
  besideChannel = false,
  companionId,
  as: Container = "main",
  selectOnScroll = false,
  children,
  empty,
}: {
  deck: PaneDeck;
  visible?: boolean;
  label: string;
  besideChannel?: boolean;
  companionId?: string;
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
  // A companion occupies a display column, but moves and focuses with its owner.
  const pair =
    width - paneGap >= 648 && companionId ? panes.findIndex((p) => p.id === companionId) : -1;
  const slots = panes.length + Number(pair >= 0);
  const columns = Math.min(
    Math.max(1, slots),
    Math.max(pair >= 0 ? 2 : 1, Math.floor(width / 360)),
  );
  const activeSlot = index + Number(pair >= 0 && index > pair);
  const size = width / columns;
  useLayoutEffect(() => {
    const node = strip.current!;
    const measure = () => {
      if (node.clientWidth) setWidth(node.clientWidth + paneGap);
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
    const edge = activeSlot + Number(pair === index);
    node.scrollLeft = Math.min(activeSlot, reveal(firstPane, edge, columns)) * size;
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
  }, [
    index,
    activeSlot,
    pair,
    layout,
    size,
    columns,
    visible,
    request,
    activeId,
    besideChannel,
    track,
  ]);

  // Wait for the initial reveal before loading any off-screen content.
  const firstSlot = Math.max(0, Math.min(range?.first ?? 0, slots - columns));
  const first = firstSlot - Number(pair >= 0 && firstSlot > pair);
  return (
    <Container
      ref={strip}
      aria-label={label}
      style={{ marginRight: paneGap }}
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
        <div className="relative h-full shrink-0" style={{ width: size * slots - paneGap }}>
          {range &&
            panes
              .slice(
                first,
                range.last + columns - Number(pair >= 0 && range.last + columns > pair + 1),
              )
              .map((pane, offset) => (
                <Fragment key={pane.id}>
                  {children({
                    index: first + offset,
                    slot: first + offset + Number(pair >= 0 && first + offset > pair),
                    paired: first + offset === pair,
                    size,
                    wide: columns > 1,
                  })}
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
  position: { index, slot, paired, size },
  className,
  companion,
  attachment,
  expanded,
  title,
  preview,
  icon: Icon,
  controls,
  description,
  actions,
  children,
  ref,
}: {
  deck: PaneDeck;
  position: PanePosition;
  className?: string;
  companion?: ReactNode;
  attachment?: ReactNode;
  expanded?: boolean;
  title: string;
  preview?: ReactNode;
  icon?: LucideIcon;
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
        "workspace-pane absolute inset-y-0 flex min-w-0 flex-col",
        className,
        paired &&
          "grid grid-cols-2 grid-rows-[auto_minmax(0,1fr)] [&>section]:z-10 [&>section]:bg-card",
        expanded && "[&>section]:invisible",
        over && "ring-primary ring-2 ring-inset",
      )}
      style={{ width: size * (paired ? 2 : 1) - paneGap, left: slot * size }}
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
        if (
          event.target === event.currentTarget ||
          (event.target instanceof Element && event.target.matches("[data-history]"))
        )
          menu(event);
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
        className={cn("min-w-0 shrink-0", paired && "z-10 bg-card", expanded && "invisible")}
      >
        <div className="@container text-muted-foreground flex h-11 items-center px-3 text-sm select-none">
          <button
            type="button"
            draggable
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData(paneDrag, id);
            }}
            title={title}
            onClick={focus}
            className={cn(
              "mr-2 flex min-w-0 flex-1 cursor-grab items-center gap-1.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-workspace-focus active:cursor-grabbing",
              active ? "text-foreground font-semibold" : "font-medium",
            )}
          >
            <GripVertical className="text-muted-foreground/60 size-3.5 shrink-0 @max-[19rem]:hidden" />
            {Icon && <Icon className="size-4 shrink-0" />}
            <span className="truncate">{preview ?? title}</span>
          </button>
          {controls}
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                data-pane-action
                aria-label={"Manage " + title}
              >
                <Ellipsis />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownActions
                items={items().filter(
                  (item): item is MenuAction => !!item && item !== "separator" && "run" in item,
                )}
              />
            </DropdownMenuContent>
          </DropdownMenu>
          {attachment}
        </div>
        {description}
      </header>
      {children}
      {companion}
    </div>
  );
}
