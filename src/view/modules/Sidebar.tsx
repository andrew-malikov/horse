import { ChatDrafts, type Tabs } from "./agent/chats";
import { useSelection } from "@view/lib/useSelection";

import { Sidebar as SidebarRoot, useSidebar, SidebarContent } from "@view/components/ui/sidebar";
import { Archive, CalendarDays, MessageSquare, Mail, Video, Timer } from "lucide-react";
import { useState, useEffect, useEffectEvent } from "react";

import { isChatZone, settleInterval } from "@domain/settings";

import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";

import { MeetSidebar, CalendarMeetings, useJoinedMeeting } from "./meetings/Meeting";
import { ChannelList } from "./channels/ChannelList";
import { BreakPass } from "./spaces/BreakPass";
import { SpaceBar } from "./spaces/SpaceBar";
import { useDeck, isChannelSpace, type Chat } from "./conversations/deck";
import { ConversationStrip } from "./conversations/ConversationStrip";
import { ThreadList } from "./spaces/ThreadList";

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
    <nav aria-label="Modes" className="electrobun-webkit-app-region-no-drag flex shrink-0 gap-px">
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
          className="disabled:pointer-events-auto max-[620px]:w-7"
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

export function ChatWorkspace({
  header,
  backend,
  current,
  visible,
}: {
  header: HTMLDivElement | null;
  backend: Backend;
  current: Chat | null;
  visible: boolean;
}) {
  const deck = useDeck(current);
  const [chats] = useState(() => new Map<string, Tabs>());
  const { space } = deck;
  const { send } = AppActor.useActorRef();
  const needsChannels = AppActor.useSelector((s) => !!s.context.me && !s.context.channels);
  useEffect(() => {
    if (needsChannels) send({ type: "channels" });
  }, [needsChannels, send]);
  const interval = AppActor.useSelector((s) => settleInterval(s.context.settings.autoSettleDays));
  const autoSettle = AppActor.useSelector((s) => s.context.settings.autoSettle !== false);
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
  const bar = visible && header && (
    <SpaceBar
      header={header}
      backend={backend}
      deck={deck}
      selection={selection}
      select={select}
      move={move}
    />
  );
  if (deck.emptyThreads) {
    return (
      <div className={visible ? "flex min-h-0 flex-1 flex-col" : "hidden"}>
        {bar}
        <main aria-label="Conversations" className="flex min-h-0 flex-1 overflow-auto">
          {settled ? (
            <div className="text-muted-foreground m-auto text-center text-sm">
              <p>No settled threads</p>
              <Button variant="link" size="sm" onClick={() => send({ type: "settled" })}>
                Show open threads
              </Button>
            </div>
          ) : (
            <BreakPass key={space} />
          )}
        </main>
        {visible && (
          <div className="max-w-72">
            <CalendarMeetings chat />
          </div>
        )}
      </div>
    );
  }
  return (
    <div className={visible ? "flex min-h-0 flex-1" : "hidden"}>
      {bar}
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
  );
}
