import { CalendarDays } from "lucide-react";
import { useEffect, useState } from "react";

import { eventsOn, type CalendarEvent } from "@domain/calendar";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { preference, remember } from "@view/preferences";
import { AgendaItem } from "./AgendaItem";
import { useEvents } from "./useEvents";

export function TodayMeetings({
  account,
  calendarEvents,
}: Pick<Backend, "calendarEvents"> & { account: string }) {
  const { result, now } = useEvents(calendarEvents);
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

  const count = events.length;
  if (!count) return null;
  const upcoming = events.filter((event) => event.end > now);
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
          {count} {count === 1 ? "meeting" : "meetings"}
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
        className="max-h-[min(70vh,32rem)] w-max max-w-[min(26rem,95vw)] space-y-3 overflow-y-auto p-3 text-sm"
      >
        {upcoming.length > 0 && <MeetingList events={upcoming} />}
        {past.length > 0 && (
          <details className="space-y-2">
            <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">
              Past meetings ({past.length})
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
    <ol className="space-y-3">
      {events.map((event) => (
        <li key={event.id}>
          <AgendaItem event={event} compact />
        </li>
      ))}
    </ol>
  );
}
