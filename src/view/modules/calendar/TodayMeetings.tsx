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
      events={events}
    />
  );
}

function MeetingBadge({
  day,
  storageKey,
  events,
}: {
  day: number;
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
        className="max-h-[min(70vh,32rem)] overflow-y-auto p-3 text-sm"
      >
        <h3 className="px-2 py-1 font-semibold">Today’s meetings</h3>
        <ol className="divide-y">
          {events.map((event) => (
            <li key={event.id} className="p-2">
              <AgendaItem event={event} />
            </li>
          ))}
        </ol>
      </PopoverContent>
    </Popover>
  );
}
