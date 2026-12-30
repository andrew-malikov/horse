import { Ellipsis, GripVertical, type LucideIcon } from "lucide-react";
import {
  Fragment,
  useEffectEvent,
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
import { PaneWidthButton, PaneWidthHandle, usePaneWidths } from "./PaneWidth";
import { paneGap, paneGeometry, paneRange, type PaneDeck } from "./panes";

export type PanePosition = {
  index: number;
  left: number;
  width: number;
  auto: number;
  max: number;
  paired: boolean;
  wide: boolean;
  widthButton?: ReactNode;
};

export function PaneStrip({
  deck,
  visible = true,
  label,
  besideChannel = false,
  companionId,
  kindAt,
  mailbox,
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
  kindAt: (index: number) => string;
  mailbox?: string;
  as?: "main" | "section";
  selectOnScroll?: boolean;
  children: (position: PanePosition) => ReactNode;
  empty?: ReactNode;
}) {
  const { panes, index, layout, request } = deck;
  const { widths, preview, setPreview, resize } = usePaneWidths(mailbox);
  const strip = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [range, setRange] = useState<ReturnType<typeof paneRange>>();
  const { edges, columns, pair, auto, max } = paneGeometry(panes, width, companionId, widths);
  // Only multi-pane layouts need the trailing gap inside the strip for the final grip.
  const margin = columns === 1 ? paneGap : 0;
  const resizing = !!preview;
  const start = edges[index];
  const end = edges[index + 1];
  const channel = besideChannel && columns > 1 ? edges[index - 1] : undefined;
  useLayoutEffect(() => {
    const node = strip.current!;
    const measure = () => {
      if (node.clientWidth) setWidth(node.clientWidth + margin);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [margin]);
  const activeId = panes[index]?.id;

  // Scrolling updates the anchor without asking the strip to reveal the active pane again.
  const edgeAt = useEffectEvent((first: number) => edges[first]);
  const handled = useRef<typeof request>(undefined);
  useLayoutEffect(() => {
    const node = strip.current!;
    if (!visible || !width || resizing || start === undefined || end === undefined) return;
    const left = (edgeAt(layout.firstPane) ?? start) + layout.inset;
    node.scrollLeft = Math.max(end - width, Math.min(left, channel ?? start));
    if (request && request !== handled.current && request.id === activeId) {
      const frame = requestAnimationFrame(() => {
        node
          .querySelector<HTMLElement>("[data-pane][data-active=true] header button")
          ?.focus({ preventScroll: true });
        handled.current = request;
      });
      return () => cancelAnimationFrame(frame);
    }
  }, [start, end, channel, layout, width, visible, resizing, request, activeId]);

  // Wait for the initial reveal before loading any off-screen content.
  function track(node: HTMLElement) {
    if (!node.clientWidth || !width) return;
    const next = paneRange(edges, node.scrollLeft, width);
    // Keep the captured divider mounted if the pointer crosses the viewport edge.
    if (resizing && range) {
      next.first = Math.min(next.first, range.first);
      next.end = Math.max(next.end, range.end);
    } else {
      layout.scrollDeck(next.first, node.scrollLeft - Math.round(edges[next.first]!));
    }
    if (next.first !== range?.first || next.end !== range.end) setRange(next);
  }
  useLayoutEffect(() => {
    if (visible) track(strip.current!);
  });
  return (
    <Container
      ref={strip}
      aria-label={label}
      style={{ marginRight: margin }}
      className="relative flex min-w-0 flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain"
      onScrollEnd={(event) => {
        if (!selectOnScroll || resizing) return;
        const left = event.currentTarget.scrollLeft;
        const middle = (i: number) => (edges[i]! + edges[i + 1]!) / 2;
        if (middle(index) >= left && middle(index) < left + width) return;
        const first = panes.findIndex((_, i) => middle(i) >= left);
        if (first >= 0) deck.select(panes[first]!.id, false);
      }}
      onScroll={(event) => track(event.currentTarget)}
    >
      {!panes.length && empty}
      {width > 0 && panes.length > 0 && (
        <div
          className="relative h-full shrink-0 overflow-x-clip"
          style={{ width: edges[panes.length]! - margin }}
        >
          {range &&
            panes.slice(range.first, range.end).map((pane, offset) => {
              const i = range.first + offset;
              const kind = kindAt(i);
              const position = {
                index: i,
                left: edges[i]!,
                width: edges[i + 1]! - edges[i]! - paneGap,
                auto,
                max,
                paired: i === pair,
                wide: columns > 1,
              };
              const resizable = position.wide && !position.paired;
              function change(value?: number) {
                resize(pane.id, value);
                deck.select(pane.id, false);
              }
              return (
                <Fragment key={pane.id}>
                  {children({
                    ...position,
                    widthButton: resizable && (
                      <PaneWidthButton
                        kind={kind}
                        position={position}
                        custom={widths[pane.id] !== undefined}
                        resize={change}
                      />
                    ),
                  })}
                  {resizable && (
                    <PaneWidthHandle
                      position={position}
                      label={"Resize " + kind + " " + (i + 1)}
                      preview={(value) =>
                        setPreview(value === undefined ? undefined : { id: pane.id, width: value })
                      }
                      resize={change}
                    />
                  )}
                </Fragment>
              );
            })}
        </div>
      )}
    </Container>
  );
}

const paneDrag = "application/x-horse-pane";

export function Pane({
  deck,
  position: { index, left, paired, width, widthButton },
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
      style={{ width, left }}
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
          {widthButton}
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
            <DropdownMenuContent align="end" className="data-[state=closed]:animate-none!">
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
