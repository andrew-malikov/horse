import { useSelection } from "@view/lib/useSelection";
import { Notifications } from "@view/NotificationCenter";
import {
  Sidebar as SidebarRoot,
  useSidebar,
  SidebarContent,
  SidebarHeader,
} from "@view/components/ui/sidebar";
import {
  Archive,
  CalendarDays,
  Mail,
  Video,
  Timer,
  Sparkles,
  Plus,
  SquareCheck,
} from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { useEffect, useEffectEvent, useState } from "react";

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
import { cn } from "@view/lib/tw";

import { SpaceChoices } from "./spaces/ThreadSpace";
import { TodayCalendar } from "./calendar/Calendar";
import { MeetSidebar } from "./meetings/Meeting";
import { ChannelList } from "./channels/ChannelList";
import { RoutingActivity } from "./spaces/RoutingActivity";
import { SpaceRules } from "./spaces/SpaceRules";
import { SpacesMenu, ThreadList } from "./spaces/ThreadList";

const item =
  "text-muted-foreground data-[state=on]:bg-sidebar data-[state=on]:text-sidebar-foreground min-w-9 rounded px-2.5 py-0.5";

function ActivityTab({
  value,
  mentions,
  unread,
}: {
  value: "spaces" | "channels";
  mentions: number;
  unread: number;
}) {
  const unit = value === "spaces" ? "thread" : "channel";
  const name = value === "spaces" ? "Spaces" : "Channels";
  const badge = mentions || (value === "spaces" ? unread : 0);
  const label = [
    mentions && `${mentions} mention${mentions === 1 ? "" : "s"}`,
    unread && `${unread} unread ${unit}${unread === 1 ? "" : "s"}`,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <ToggleGroup.Item
      value={value}
      aria-label={name}
      aria-description={label || undefined}
      title={label || undefined}
      className={cn(item, "flex items-center gap-1")}
    >
      {name}
      {badge > 0 && (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px] leading-none tabular-nums",
            mentions ? "bg-rose-600 text-white" : "bg-muted-foreground text-background",
          )}
        >
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </ToggleGroup.Item>
  );
}

export function Sidebar({
  backend,
  workspaceRef,
}: {
  backend: Pick<
    Backend,
    | "setChannelMuted"
    | "routingOptions"
    | "spaceRules"
    | "calendarEvents"
    | "calendarDetails"
    | "calendarGuests"
    | "scheduleMeeting"
  >;
  workspaceRef: (node: HTMLDivElement | null) => void;
}) {
  const { send } = AppActor.useActorRef();
  const channels = AppActor.useSelector((s) => s.context.channels);
  const counts = AppActor.useSelector((s) => s.context.counts);
  const needsChannels = AppActor.useSelector((s) => s.context.me !== null && !s.context.channels);
  useEffect(() => {
    if (needsChannels) send({ type: "channels" });
  }, [needsChannels, send]);
  const mail = AppActor.useSelector((s) => s.context.page?.kind === "mail");
  const hasMail = AppActor.useSelector((s) => isChatZone(s.context.settings.server));
  const calendar = AppActor.useSelector((s) => s.context.page?.kind === "calendar");
  const meeting = AppActor.useSelector((s) =>
    s.context.page?.kind === "meeting" ? s.context.page.id : undefined,
  );
  const { open, openMobile, isMobile, setOpen, setOpenMobile } = useSidebar();
  const [previous, setList] = useState<"spaces" | "channels">("spaces");
  const [meet, setMeet] = useState(!!meeting);
  const [lastMeeting, setLastMeeting] = useState(meeting);
  if (meeting !== lastMeeting) {
    setLastMeeting(meeting);
    setMeet(!!meeting);
  }
  const revealSidebar = useEffectEvent(() => {
    if (isMobile) setOpenMobile(true);
    else setOpen(true);
  });
  useEffect(() => {
    if (meeting) revealSidebar();
  }, [meeting]);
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
  const move = (space: string, items: string[]) => {
    for (const threadId of items) send({ type: "place", threadId, place: { space, settled } });
    select(null);
  };
  const [channelQuery, setChannelQuery] = useState("");
  const list = mail ? "mail" : calendar ? "calendar" : meet ? "meet" : previous;
  const connected = AppActor.useSelector((s) => s.matches("ready"));
  // The new space's name field shows on top of the list while true.
  const [creating, setCreating] = useState(false);
  return (
    <SidebarRoot
      side="right"
      className="absolute h-full group-data-[side=right]:border-l-0 faded-divider"
    >
      <SidebarHeader className="min-h-10 shrink-0 flex-row items-center justify-start py-1">
        <ToggleGroup.Root
          type="single"
          value={list}
          // Pressing the shown list again would clear the value; keep it.
          onValueChange={(value) => {
            if (!value) return;
            select(null);
            setMeet(value === "meet");
            if (value === "mail") send({ type: "openMail" });
            else if (value === "calendar") send({ type: "openCalendar" });
            else {
              if (value === "spaces" || value === "channels") setList(value);
              if (calendar || mail) send({ type: "leaveWorkspace" });
            }
          }}
          aria-label="List"
          className="electrobun-webkit-app-region-no-drag bg-sidebar-accent flex min-w-0 overflow-x-auto rounded-md p-0.5 text-xs"
        >
          <ActivityTab value="spaces" {...spaceActivity(counts)} />
          <ActivityTab value="channels" {...channelActivity(channels)} />
          <ToggleGroup.Item
            value="calendar"
            disabled={!connected}
            aria-label="Calendar"
            title="Calendar"
            className={item}
          >
            {hasMail ? <CalendarDays className="mx-auto size-4" /> : "Calendar"}
          </ToggleGroup.Item>
          <ToggleGroup.Item
            value="meet"
            disabled={!connected}
            aria-label="Meetings"
            title="Meetings"
            className={item}
          >
            {hasMail ? <Video className="mx-auto size-4" /> : "Meetings"}
          </ToggleGroup.Item>
          {hasMail && (
            <ToggleGroup.Item
              value="mail"
              disabled={!connected}
              aria-label="Email"
              title="Email"
              className={item}
            >
              <Mail className="mx-auto size-4" />
            </ToggleGroup.Item>
          )}
        </ToggleGroup.Root>
        <Notifications />
      </SidebarHeader>
      {/* The toolbar for the shown list. */}
      {list === "spaces" &&
        (selection ? (
          <div className="flex items-center gap-1 px-2 h-8">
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
          <div className="flex gap-1 px-2 [&>button]:min-w-0 [&>button]:shrink">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="New space"
              onClick={() => setCreating(true)}
            >
              <Plus />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Select"
              title="Select threads"
              onClick={() => select([])}
            >
              <SquareCheck />
            </Button>
            <SpaceRules
              routingOptions={backend.routingOptions}
              spaceRules={backend.spaceRules}
              disabled={!connected}
            />
            <RoutingActivity routes={routes} disabled={!connected} />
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
                className="aria-pressed:bg-sidebar-accent aria-pressed:text-primary"
                onClick={() =>
                  send({ type: "preferences", preferences: { aiRouting: !aiRouting } })
                }
              >
                <Sparkles className={running ? "motion-safe:animate-pulse" : undefined} />
              </Button>
            )}
            <SpacesMenu />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Auto-settle after ${interval}`}
              title={`Auto-settle after ${interval} · Configure in Settings → Threads`}
              aria-pressed={autoSettle}
              className="aria-pressed:bg-sidebar-accent aria-pressed:text-primary"
              onClick={() =>
                send({ type: "preferences", preferences: { autoSettle: !autoSettle } })
              }
            >
              <Timer />
            </Button>
            <SettledToggle />
          </div>
        ))}
      <SidebarContent className={list === "spaces" ? "scroll-fade" : undefined}>
        {list === "meet" && (isMobile ? openMobile : open) && (
          <MeetSidebar>
            <TodayCalendar backend={backend} />
          </MeetSidebar>
        )}
        {(calendar || mail) && (
          <div ref={workspaceRef} className="flex min-h-0 flex-1 flex-col overflow-hidden" />
        )}
        {list === "spaces" && (
          <ThreadList
            selection={selection}
            move={move}
            toggleItem={toggleItem}
            creating={creating}
            onCreated={() => setCreating(false)}
          />
        )}
        {list === "channels" && (
          <ChannelList
            setChannelMuted={backend.setChannelMuted}
            query={channelQuery}
            setQuery={setChannelQuery}
          />
        )}
      </SidebarContent>
    </SidebarRoot>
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
      className="aria-pressed:bg-sidebar-accent"
      onClick={() => send({ type: "settled" })}
    >
      <Archive />
    </Button>
  );
}

/** Which spaces the list shows: each one but Guest by hand, or every empty one at once. */
