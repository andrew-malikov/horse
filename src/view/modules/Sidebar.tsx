import { useSelection } from "@view/lib/useSelection";

import { Sidebar as SidebarRoot, useSidebar, SidebarContent } from "@view/components/ui/sidebar";
import {
  Archive,
  CalendarDays,
  MessageSquare,
  Mail,
  Video,
  Timer,
  Sparkles,
  SquareCheck,
} from "lucide-react";
import { useLayoutEffect, useRef, useEffect, useEffectEvent } from "react";

import { hasProvider, isChatZone, settleInterval } from "@domain/settings";

import { channelActivity, spaceActivity } from "@view/inbox";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";

import { SpaceChoices } from "./spaces/ThreadSpace";

import { MeetSidebar, CalendarMeetings, useJoinedMeeting } from "./meetings/Meeting";
import { ChannelList } from "./channels/ChannelList";
import { RoutingActivity } from "./spaces/RoutingActivity";
import { SpaceRules } from "./spaces/SpaceRules";
import { useDeck, isChannelSpace, channels, type Chat } from "./conversations/deck";
import { PaneNavigation } from "./PaneStrip";
import { ConversationStrip } from "./conversations/ConversationStrip";
import { SpacesMenu, ThreadList, SpaceTab, NewSpace } from "./spaces/ThreadList";

export function Modes() {
  const { send } = AppActor.useActorRef();
  const kind = AppActor.useSelector((s) => s.context.page?.kind);
  const meetingId = AppActor.useSelector((s) =>
    s.context.page?.kind === "meeting" ? s.context.page.id : undefined,
  );
  const ready = AppActor.useSelector((s) => s.matches("ready"));
  const hasMail = AppActor.useSelector((s) => isChatZone(s.context.settings.server));
  const joined = useJoinedMeeting();
  const modes = [
    {
      label: "Chat",
      icon: MessageSquare,
      active: !kind || kind === "channel" || kind === "thread",
      open: () => send({ type: "leaveWorkspace" }),
      enabled: true,
    },
    {
      label: "Calendar",
      icon: CalendarDays,
      active: kind === "calendar",
      open: () => send({ type: "openCalendar" }),
      enabled: ready,
    },
    {
      label: "Emails",
      icon: Mail,
      active: kind === "mail",
      open: () => send({ type: "openMail" }),
      enabled: ready && hasMail,
    },
    ...(joined
      ? [
          {
            label: "Meeting",
            icon: Video,
            active: meetingId === joined.id,
            open: () => send({ type: "openMeeting", ...joined }),
            enabled: true,
          },
        ]
      : []),
  ];
  return (
    <nav
      aria-label="Modes"
      className="electrobun-webkit-app-region-no-drag flex shrink-0 items-center gap-1"
    >
      {modes.map(({ label, icon: Icon, active, open, enabled }) => (
        <button
          key={label}
          type="button"
          aria-label={label}
          aria-pressed={active}
          disabled={!enabled}
          title={label === "Emails" && !hasMail ? "Emails require ChatZone" : label}
          onClick={() => {
            if (!active) open();
          }}
          className="text-muted-foreground hover:bg-accent/60 aria-pressed:workspace-active flex h-8 items-center gap-2 rounded-md px-2 font-medium disabled:opacity-50 @max-[50rem]:px-1.5"
        >
          <Icon className="size-4" />
          <span className="@max-[50rem]:sr-only">{label}</span>
        </button>
      ))}
    </nav>
  );
}

export function WorkspaceSidebar({
  workspaceRef,
}: {
  workspaceRef: (node: HTMLDivElement | null) => void;
}) {
  return (
    <SidebarRoot side="left" className="absolute h-full">
      <SidebarContent>
        <div ref={workspaceRef} className="flex min-h-0 flex-1 flex-col overflow-hidden" />
      </SidebarContent>
    </SidebarRoot>
  );
}

export function MeetingSidebar() {
  const { open, openMobile, isMobile, setOpen, setOpenMobile } = useSidebar();
  const reveal = useEffectEvent(() => {
    if (isMobile) setOpenMobile(true);
    else setOpen(true);
  });
  useEffect(() => {
    reveal();
  }, []);
  return (
    <SidebarRoot side="right" className="absolute h-full">
      <SidebarContent>{(isMobile ? openMobile : open) && <MeetSidebar />}</SidebarContent>
    </SidebarRoot>
  );
}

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

export function ChatWorkspace({
  backend,
  current,
  visible,
}: {
  backend: Backend;
  current: Chat | null;
  visible: boolean;
}) {
  const deck = useDeck(current);
  const { space, tabs } = deck;
  const { send } = AppActor.useActorRef();
  const needsChannels = AppActor.useSelector((s) => !!s.context.me && !s.context.channels);
  useEffect(() => {
    if (needsChannels) send({ type: "channels" });
  }, [needsChannels, send]);
  const categories = AppActor.useSelector((s) => s.context.channels);
  const activity = channelActivity(categories);
  const threads = AppActor.useSelector((s) =>
    activityDescription(spaceActivity(s.context.counts), "thread"),
  );

  const row = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (visible && space)
      row.current
        ?.querySelector("[aria-checked=true]")
        ?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [space, visible]);
  const available = AppActor.useSelector((s) => hasProvider(s.context.settings));
  const interval = AppActor.useSelector((s) => settleInterval(s.context.settings.autoSettleDays));
  const autoSettle = AppActor.useSelector((s) => s.context.settings.autoSettle !== false);
  const routes = AppActor.useSelector((s) => s.context.routing);
  const running = routes.some((route) => route.status === "running");
  const waiting = routes.filter((route) => route.status === "queued").length;
  const aiRouting = AppActor.useSelector((s) => s.context.settings.aiRouting ?? false);
  const activeId = AppActor.useSelector((s) =>
    s.context.page?.kind === "thread" ? s.context.page.id : undefined,
  );
  const { selection, select, toggleItem } = useSelection(activeId);
  const settled = AppActor.useSelector((s) => s.context.settled);
  const move = (destination: string, items: string[]) => {
    for (const threadId of items)
      send({ type: "place", threadId, place: { space: destination, settled } });
    select(null);
  };
  const connected = AppActor.useSelector((s) => s.matches("ready"));
  return (
    <div className={visible ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
      <div className="flex h-11 shrink-0 items-center gap-1 border-y px-2 select-none">
        <div
          ref={row}
          role="radiogroup"
          aria-label="Spaces"
          aria-description={threads}
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
        >
          {tabs.map((tab) => {
            const active = space === tab.id;
            const onSelect = () => {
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
                  className="text-muted-foreground aria-checked:workspace-active hover:bg-accent/60 flex h-8 shrink-0 items-center gap-2 rounded-md px-2 text-sm"
                >
                  {tab.name}
                  {mentions > 0 && (
                    <span className="rounded-full bg-rose-600 px-1 text-xs text-white">
                      {mentions}
                    </span>
                  )}
                </button>
              );
            }
            return (
              <SpaceTab
                key={tab.id}
                space={tab}
                active={active}
                onSelect={onSelect}
                selection={selection}
                settled={settled}
                move={move}
              />
            );
          })}
        </div>
        {!isChannelSpace(space) && !selection && (
          <>
            <SpaceRules
              routingOptions={backend.routingOptions}
              spaceRules={backend.spaceRules}
              disabled={!connected}
            />
            <RoutingActivity routes={routes} disabled={!connected} />
          </>
        )}
        <NewSpace />
        <SpacesMenu />
        <PaneNavigation deck={deck} className="ml-1 border-l pl-1" />
      </div>
      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Conversation list"
          className="bg-sidebar flex w-[clamp(8.5rem,28vw,18rem)] shrink-0 flex-col overflow-hidden border-r @container"
        >
          {!isChannelSpace(space) &&
            (selection ? (
              <div className="flex min-h-11 shrink-0 flex-wrap items-center gap-1 border-b px-2 py-1">
                <Button variant="ghost" size="xs" onClick={() => select(null)}>
                  Cancel
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button size="xs" disabled={!selection.length}>
                      Move ({selection.length})
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuLabel>Move to space</DropdownMenuLabel>
                    <SpaceChoices onChoose={(id) => move(id, selection)} />
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            ) : (
              <div className="flex h-11 shrink-0 items-center gap-1 overflow-x-auto border-b px-2 [scrollbar-width:none]">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Select"
                  title="Select threads"
                  onClick={() => select([])}
                >
                  <SquareCheck />
                </Button>
                {available && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="AI routing"
                    aria-pressed={aiRouting}
                    disabled={!connected}
                    title={
                      aiRouting
                        ? running || waiting
                          ? `Routing · ${waiting} waiting · Click to disable`
                          : "Disable AI routing"
                        : "Enable AI routing · Configure in Settings → Providers"
                    }
                    className="aria-pressed:workspace-active"
                    onClick={() =>
                      send({ type: "preferences", preferences: { aiRouting: !aiRouting } })
                    }
                  >
                    <Sparkles className={running ? "motion-safe:animate-pulse" : undefined} />
                  </Button>
                )}

                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Auto-settle after ${interval}`}
                  title={`Auto-settle after ${interval} · Configure in Settings → Threads`}
                  aria-pressed={autoSettle}
                  className="aria-pressed:workspace-active"
                  onClick={() =>
                    send({ type: "preferences", preferences: { autoSettle: !autoSettle } })
                  }
                >
                  <Timer />
                </Button>
                <SettledToggle />
              </div>
            ))}
          {isChannelSpace(space) ? (
            <ChannelList key={space} deck={deck} setChannelMuted={backend.setChannelMuted} />
          ) : (
            <ThreadList
              key={space}
              deck={deck}
              selection={selection}
              move={move}
              toggleItem={toggleItem}
            />
          )}
          {visible && <CalendarMeetings chat />}
        </aside>
        <ConversationStrip
          key={JSON.stringify([space, !isChannelSpace(space) && settled])}
          deck={deck}
          visible={visible}
        />
      </div>
    </div>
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
      className="aria-pressed:workspace-active"
      onClick={() => send({ type: "settled" })}
    >
      <Archive />
    </Button>
  );
}
