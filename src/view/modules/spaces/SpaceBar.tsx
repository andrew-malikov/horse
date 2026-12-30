import { ChevronDown, ChevronsUpDown, SlidersHorizontal, Sparkles } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { hasProvider } from "@domain/settings";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { showContextMenu } from "@view/components/ui/context-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { channelActivity, spaceActivity } from "@view/inbox";
import { WindowDragSpace } from "@view/WindowDragSpace";
import { channels, isChannelSpace, recent, type Deck } from "../conversations/deck";
import { RoutingActivity } from "./RoutingActivity";
import { SpaceRules } from "./SpaceRules";
import { NewSpace, spaceDrag, SpacesMenu, SpaceTab } from "./ThreadList";

function activityDescription(
  { mentions, unread }: ReturnType<typeof channelActivity>,
  item: "thread" | "channel",
) {
  return (
    [
      mentions && `${mentions} mention${mentions === 1 ? "" : "s"}`,
      unread && `${unread} unread ${item}${unread === 1 ? "" : "s"}`,
    ]
      .filter(Boolean)
      .join(", ") || undefined
  );
}

// Reserve the divider, add/overflow button and enough clear title bar to drag the window.
const stripPadding = 23 + 32 + 56;
const inlineToolsWidth = 4 * 29 + 3 * 2 + 17;
const toolsMenuWidth = 44;

function fitSpaces(width: number, widths: number[], active: number) {
  const total = widths.reduce((sum, w) => sum + w, 0);
  if (width >= 720 && total + stripPadding + inlineToolsWidth <= width) return "inline";

  // Group tools first. If tabs still overflow, keep the selected space and fill from the left.
  let room = width - stripPadding - toolsMenuWidth - widths[active]!;
  if (room < 0) return 0;
  let end = 0;
  for (const [i, w] of widths.entries()) {
    if (i === active) continue;
    if (w > room) return end;
    room -= w;
    end = i + 1;
  }
  return widths.length;
}

export function SpaceBar({
  header,
  backend,
  deck,
  selection,
  select,
  move,
}: {
  header: HTMLDivElement;
  backend: Pick<Backend, "spaceRules" | "startWindowDrag">;
  deck: Deck;
  selection: string[] | null;
  select: (ids: string[] | null) => void;
  move: (destination: string, items: string[]) => void;
}) {
  const { send } = AppActor.useActorRef();
  const { space, tabs } = deck;
  const categories = AppActor.useSelector((s) => s.context.channels);
  const activity = channelActivity(categories);
  const threads = AppActor.useSelector((s) =>
    activityDescription(spaceActivity(s.context.counts), "thread"),
  );
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const [open, setOpen] = useState(false);
  const activeIndex = tabs.findIndex((tab) => tab.id === space);
  const row = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<ReturnType<typeof fitSpaces>>("inline");

  // Even overflowed tabs stay measurable as their labels and counts change.
  useLayoutEffect(() => {
    const buttons = tabs.map((_, index) => row.current!.children[index]!);
    function measure() {
      const widths = buttons.map((button) => button.getBoundingClientRect().width);
      setLayout(fitSpaces(header.clientWidth, widths, activeIndex));
    }
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    for (const button of buttons) observer.observe(button);
    return () => observer.disconnect();
  }, [header, activeIndex, tabs]);

  function renderTab(tab: Deck["tabs"][number]) {
    const active = space === tab.id;
    const hide = {
      label: "Hide",
      run: () => {
        if (active) select(null);
        send({ type: "preferences", preferences: { hidden: [...hidden, tab.id] } });
      },
    };
    const onSelect = () => {
      setOpen(false);
      if (active) return;
      select(null);
      deck.switchSpace(tab.id);
    };
    if (isChannelSpace(tab.id)) {
      const mentions = tab.id === channels.id ? activity.mentions : 0;
      return (
        <button
          key={tab.id}
          type="button"
          role="radio"
          aria-label={tab.name}
          aria-checked={active}
          aria-description={
            tab.id === channels.id ? activityDescription(activity, "channel") : undefined
          }
          onClick={onSelect}
          onContextMenu={
            tab.id === recent.id ? (event) => showContextMenu(event, [hide]) : undefined
          }
          className="workspace-tab"
        >
          {tab.name}
          {mentions > 0 && (
            <span className="rounded-full bg-rose-600 px-1 text-xs text-white">{mentions}</span>
          )}
        </button>
      );
    }
    return (
      <SpaceTab
        key={tab.id}
        space={tab}
        active={active}
        hide={hide}
        onSelect={onSelect}
        selection={selection}
        move={move}
      />
    );
  }
  const limit = layout === "inline" ? tabs.length : layout;
  const compact = limit === 0;
  const overflow = limit < tabs.length || open;
  const name = tabs[activeIndex]!.name;
  return createPortal(
    <>
      <div className="relative flex min-w-0 flex-1 items-center self-stretch">
        <div
          ref={row}
          role="radiogroup"
          aria-label="Spaces"
          aria-description={threads}
          className={
            compact
              ? "invisible absolute"
              : "electrobun-webkit-app-region-no-drag ml-3 flex h-5 items-center border-l pl-2.5"
          }
        >
          {tabs.map((tab, i) => {
            const shown = !compact && (i === activeIndex || i < limit);
            return (
              <div
                key={tab.id}
                className={shown ? "w-max pr-px" : "invisible absolute left-0 w-max pr-px"}
              >
                {renderTab(tab)}
              </div>
            );
          })}
        </div>
        {overflow && (
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger
              asChild
              onDragEnter={(event) => {
                if (event.dataTransfer.types.includes(spaceDrag)) setOpen(true);
              }}
            >
              {compact ? (
                <Button
                  variant="secondary"
                  size="sm"
                  className="mx-1.5 min-w-0 shrink gap-1 px-1.5! @max-[9rem]/spaces:mx-0.5 @max-[6rem]/spaces:size-7"
                  aria-label={`Switch space, ${name}`}
                  title={name}
                >
                  <span className="truncate @max-[6rem]/spaces:hidden">{name}</span>
                  <ChevronsUpDown className="size-3.5" />
                </Button>
              ) : (
                <Button
                  variant="workspace"
                  size="icon-sm"
                  aria-label="All spaces"
                  title="All spaces"
                >
                  <ChevronDown />
                </Button>
              )}
            </PopoverTrigger>
            <PopoverContent align="start" aria-label="Switch space" className="space-menu w-60 p-1">
              <div
                role="radiogroup"
                aria-label="Spaces"
                aria-description={threads}
                className="flex max-h-[55vh] flex-col gap-px overflow-y-auto"
              >
                {tabs.map(renderTab)}
              </div>
              <NewSpace />
            </PopoverContent>
          </Popover>
        )}
        <div className={overflow ? "hidden" : "contents"}>
          <NewSpace />
        </div>
        <WindowDragSpace start={backend.startWindowDrag} />
      </div>
      <SpaceTools
        spaceRules={backend.spaceRules}
        inline={layout === "inline"}
        emptySpace={deck.emptyThreads && !deck.settled ? space : undefined}
      />
    </>,
    header,
  );
}

function SpaceTools({
  spaceRules,
  inline,
  emptySpace,
}: Pick<Backend, "spaceRules"> & { inline: boolean; emptySpace?: string }) {
  const { send } = AppActor.useActorRef();
  const [open, setOpen] = useState(false);
  const connected = AppActor.useSelector((s) => s.matches("ready"));
  const available = AppActor.useSelector((s) => hasProvider(s.context.settings));
  const routes = AppActor.useSelector((s) => s.context.routing);
  const running = routes.some((route) => route.status === "running");
  const waiting = routes.filter((route) => route.status === "queued").length;
  const aiRouting = AppActor.useSelector((s) => s.context.settings.aiRouting ?? false);
  const unread = AppActor.useSelector((s) => s.context.routingErrorUnread);
  const closeTools = () => setOpen(false);
  function showSettled(space: string) {
    closeTools();
    send({ type: "settled", space });
  }
  const tools = (
    <>
      {available && (
        <Button
          variant="workspace"
          size="icon-sm"
          aria-label="AI routing"
          aria-pressed={aiRouting}
          disabled={!connected}
          title={
            aiRouting
              ? running || waiting
                ? `Routing · ${waiting} waiting · Click to disable`
                : "Disable AI routing"
              : "Enable AI routing · Configure in Settings → Models"
          }
          onClick={() => send({ type: "preferences", preferences: { aiRouting: !aiRouting } })}
        >
          <Sparkles className={running ? "motion-safe:animate-pulse" : undefined} />
          <span className="space-action-label">AI routing · {aiRouting ? "On" : "Off"}</span>
        </Button>
      )}
      <SpaceRules spaceRules={spaceRules} disabled={!connected} onNavigate={closeTools} />
      <RoutingActivity disabled={!connected} onNavigate={closeTools} />
      <SpacesMenu showSettled={emptySpace ? () => showSettled(emptySpace) : undefined} />
    </>
  );
  return (
    <>
      <div
        className={
          inline
            ? "electrobun-webkit-app-region-no-drag text-muted-foreground mr-1.5 flex h-5 items-center gap-0.5 border-r pr-2.5 *:size-[29px] *:hover:text-foreground"
            : "hidden"
        }
      >
        {tools}
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            size="sm"
            variant="workspace"
            aria-label="Space tools"
            title="Space tools"
            className={
              inline ? "hidden" : "text-foreground relative gap-1 px-1.5! @max-[9rem]/spaces:w-7"
            }
          >
            {available && aiRouting ? (
              <Sparkles className={running ? "motion-safe:animate-pulse" : undefined} />
            ) : (
              <SlidersHorizontal />
            )}
            <ChevronDown className="size-3 @max-[9rem]/spaces:hidden" />
            {unread && (
              <span className="absolute top-0 right-0 size-1.5 rounded-full bg-amber-500" />
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label="Space tools" className="space-menu w-52 p-1">
          {tools}
        </PopoverContent>
      </Popover>
    </>
  );
}
