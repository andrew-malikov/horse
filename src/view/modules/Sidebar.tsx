import { ChatDrafts, type Tabs } from "./agent/chats";
import { useSelection } from "@view/lib/useSelection";

import { Sidebar as SidebarRoot, useSidebar, SidebarContent } from "@view/components/ui/sidebar";
import { Archive, CalendarDays, MessageSquare, Mail, Video, Timer, Sparkles } from "lucide-react";
import { useState, useLayoutEffect, useRef, useEffect, useEffectEvent } from "react";

import { hasProvider, isChatZone, settleInterval } from "@domain/settings";

import { channelActivity, spaceActivity } from "@view/inbox";
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { showContextMenu } from "@view/components/ui/context-menu";

import { MeetSidebar, CalendarMeetings, useJoinedMeeting } from "./meetings/Meeting";
import { ChannelList } from "./channels/ChannelList";
import { RoutingActivity } from "./spaces/RoutingActivity";
import { SpaceRules } from "./spaces/SpaceRules";
import { useDeck, isChannelSpace, channels, recent, type Chat } from "./conversations/deck";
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
    <nav aria-label="Modes" className="electrobun-webkit-app-region-no-drag flex shrink-0 gap-1">
      {modes.map(({ label, icon: Icon, active, open, enabled }) => (
        <Button
          variant="workspace"
          size="icon-sm"
          key={label}
          type="button"
          aria-label={label}
          aria-pressed={active}
          disabled={!enabled}
          title={label === "Emails" && !hasMail ? "Emails require ChatZone" : label}
          onClick={() => {
            if (!active) open();
          }}
          className="disabled:pointer-events-auto"
        >
          <Icon />
        </Button>
      ))}
    </nav>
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
  const [chats] = useState(() => new Map<string, Tabs>());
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
  const hidden = AppActor.useSelector((s) => s.context.settings.hidden);
  const settled = AppActor.useSelector((s) => s.context.settled);
  const move = (destination: string, items: string[]) => {
    for (const threadId of items)
      send({ type: "place", threadId, place: { space: destination, settled } });
    select(null);
  };
  const connected = AppActor.useSelector((s) => s.matches("ready"));
  return (
    <div className={visible ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
      <div className="flex h-11 shrink-0 items-center gap-1 px-2 select-none">
        <div
          ref={row}
          role="radiogroup"
          aria-label="Spaces"
          aria-description={threads}
          className="flex min-w-0 items-center gap-1 overflow-x-auto [scrollbar-width:none]"
        >
          {tabs.map((tab) => {
            const active = space === tab.id;
            const hide = {
              label: "Hide",
              run: () => {
                if (active) select(null);
                send({ type: "preferences", preferences: { hidden: [...hidden, tab.id] } });
              },
            };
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
                  onContextMenu={
                    tab.id === recent.id ? (event) => showContextMenu(event, [hide]) : undefined
                  }
                  className="workspace-tab"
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
                hide={hide}
                onSelect={onSelect}
                selection={selection}
                settled={settled}
                move={move}
              />
            );
          })}
        </div>
        <NewSpace />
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
                : "Enable AI routing · Configure in Settings → Providers"
            }
            onClick={() => send({ type: "preferences", preferences: { aiRouting: !aiRouting } })}
          >
            <Sparkles className={running ? "motion-safe:animate-pulse" : undefined} />
          </Button>
        )}
        <SpaceRules
          routingOptions={backend.routingOptions}
          spaceRules={backend.spaceRules}
          disabled={!connected}
        />
        <RoutingActivity routes={routes} disabled={!connected} />
        <SpacesMenu />
      </div>
      <div className="flex min-h-0 flex-1">
        <aside
          aria-label="Conversation list"
          className="bg-sidebar flex w-[clamp(8.5rem,28vw,18rem)] shrink-0 flex-col overflow-hidden @container"
        >
          {isChannelSpace(space) ? (
            <ChannelList key={space} deck={deck} setChannelMuted={backend.setChannelMuted} />
          ) : (
            <ThreadList
              key={space}
              deck={deck}
              selection={selection}
              move={move}
              toggleItem={toggleItem}
            >
              <Button
                variant="workspace"
                size="icon-sm"
                aria-label={`Auto-settle after ${interval}`}
                title={`Auto-settle after ${interval} · Configure in Settings → Threads`}
                aria-pressed={autoSettle}
                onClick={() =>
                  send({ type: "preferences", preferences: { autoSettle: !autoSettle } })
                }
              >
                <Timer />
              </Button>
              <Button
                variant="workspace"
                size="icon-sm"
                aria-label="Settled"
                aria-pressed={settled}
                onClick={() => {
                  select(null);
                  send({ type: "settled" });
                }}
              >
                <Archive />
              </Button>
            </ThreadList>
          )}
          {visible && <CalendarMeetings chat />}
        </aside>
        <ChatDrafts value={chats}>
          <ConversationStrip
            key={JSON.stringify([space, !isChannelSpace(space) && settled])}
            deck={deck}
            visible={visible}
          />
        </ChatDrafts>
      </div>
    </div>
  );
}
