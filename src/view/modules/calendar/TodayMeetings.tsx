import { CalendarDays, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { newlyScheduled } from "@view/notifications";
import { AppActor } from "@view/app-machine";
import { eventsOn, type CalendarEvent } from "@domain/calendar";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { preference, remember } from "@view/preferences";
import { MeetingLink } from "@view/modules/meetings/Meeting";
import { showContextMenu } from "@view/components/ui/context-menu";
import { eventCopyItems, timeRange } from "./AgendaItem";
import { useEvents } from "./useEvents";

export function TodayMeetings({
  account,
  calendarEvents,
}: Pick<Backend, "calendarEvents"> & { account: string }) {
  const { result, now } = useEvents(calendarEvents);
  const { send } = AppActor.useActorRef();
  const previous = useRef<typeof result>(undefined);
  useEffect(() => {
    if (!result || result.error) return;
    const last = previous.current;
    previous.current = result;
    if (!last) return;
    for (const event of newlyScheduled(last, result.events))
      send({ type: "meetingScheduled", event });
  }, [result, send]);
  if (!result || (result.error && !result.events.length)) return null;
  const events = eventsOn(result.events, now).filter((event) => !event.cancelled);
  return (
    <MeetingBadge
      key={result.start}
      day={result.start}
      storageKey={"horse.agenda." + account}
      now={now.getTime()}
      events={events}
    />
  );
}

function MeetingBadge({
  day,
  now,
  storageKey,
  events,
}: {
  day: number;
  now: number;
  storageKey: string;
  events: CalendarEvent[];
}) {
  const onCalendar = AppActor.useSelector((s) => s.context.page?.kind === "calendar");
  const [seen, setSeen] = useState<string[]>(() => {
    try {
      const saved = JSON.parse(preference(storageKey) ?? "null");
      if (saved?.day === day && Array.isArray(saved.ids)) return saved.ids;
    } catch {
      // Start from today's first successful fetch if the saved list is unreadable.
    }
    return events.map((event) => event.id);
  });
  useEffect(() => {
    remember(storageKey, JSON.stringify({ day, ids: seen }));
  }, [storageKey, day, seen]);

  const upcoming = events.filter((event) => event.end > now);
  const count = upcoming.length;
  if (onCalendar || !count) return null;
  const past = events.filter((event) => event.end <= now);
  const unread = events.some((event) => !seen.includes(event.id));
  return (
    <Popover onOpenChange={() => setSeen(events.map((event) => event.id))}>
      <PopoverTrigger asChild>
        <Button
          size="xs"
          variant="secondary"
          className="relative rounded-full px-2.5!"
          title="Today's meetings"
        >
          <CalendarDays />
          {count}{" "}
          <span className="@max-[40rem]:sr-only">{count === 1 ? "meeting" : "meetings"}</span>
          {unread && (
            <span className="bg-blue-500 ring-background absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2">
              <span className="sr-only">New meetings today</span>
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        aria-label="Today's meetings"
        className="max-h-[min(70vh,32rem)] w-[min(26rem,95vw)] divide-y overflow-y-auto p-0 text-sm"
      >
        <MeetingList events={upcoming} />
        {past.length > 0 && (
          <details className="group divide-y">
            <summary className="text-muted-foreground hover:text-foreground hover:bg-accent flex cursor-pointer list-none items-center justify-between px-4 py-3 text-xs font-medium [&::-webkit-details-marker]:hidden">
              Past meetings ({past.length})
              <ChevronDown
                aria-hidden="true"
                className="size-4 transition-transform group-open:rotate-180"
              />
            </summary>
            <MeetingList events={past} />
          </details>
        )}
      </PopoverContent>
    </Popover>
  );
}

function MeetingList({ events }: { events: CalendarEvent[] }) {
  return (
    <ol className="divide-y">
      {events.map((event) => (
        <li
          key={event.id}
          onContextMenu={(e) => showContextMenu(e, eventCopyItems(event))}
          className="grid grid-cols-[minmax(0,1fr)_auto_4.5rem] items-center gap-3 py-2 pr-2 pl-4"
        >
          <span className="truncate font-medium" title={event.title}>
            {event.title}
          </span>
          <span className="text-muted-foreground text-xs whitespace-nowrap tabular-nums">
            {timeRange(event)}
          </span>
          {event.meeting && (
            <MeetingLink meeting={{ ...event.meeting, title: event.title }} compact />
          )}
        </li>
      ))}
    </ol>
  );
}
