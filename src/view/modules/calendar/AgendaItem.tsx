import { Video } from "lucide-react";
import type { CalendarEvent, CalendarRange } from "@domain/calendar";
import { MeetingLink } from "@view/modules/threads/Meeting";

export const time = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const timeRange = (event: CalendarRange) =>
  time.format(event.start) + " – " + time.format(event.end);

export function AgendaItem({ event, compact }: { event: CalendarEvent; compact?: boolean }) {
  return (
    <>
      {compact ? (
        <div className="mb-1 flex items-baseline gap-2">
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {timeRange(event)}
          </span>
          <span className="truncate font-medium" title={event.title}>
            {event.title}
          </span>
        </div>
      ) : (
        <>
          <div className="text-muted-foreground flex items-center gap-1 text-xs tabular-nums">
            {event.meeting && <Video className="size-3.5" />}
            {timeRange(event)}
          </div>
          <p className="my-1 font-medium wrap-anywhere">{event.title}</p>
          {event.location && (
            <p className="text-muted-foreground mb-1 text-xs wrap-anywhere">{event.location}</p>
          )}
        </>
      )}
      {event.meeting && (
        <MeetingLink meeting={{ ...event.meeting, title: event.title }} label="Join meeting" />
      )}
    </>
  );
}
