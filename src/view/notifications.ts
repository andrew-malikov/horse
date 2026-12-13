import type { CalendarEvent, CalendarRange } from "@domain/calendar";

// Ignore meetings that only appeared because the seven-day window advanced.
export function newlyScheduled(
  previous: CalendarRange & { events: CalendarEvent[] },
  events: CalendarEvent[],
) {
  const known = new Set(
    previous.events.filter((event) => !event.cancelled).map((event) => event.id),
  );
  return events.filter(
    (event) =>
      !event.cancelled &&
      event.start < previous.end &&
      event.end > previous.start &&
      !known.has(event.id),
  );
}
