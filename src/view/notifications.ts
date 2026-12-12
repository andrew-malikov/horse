import type { CalendarEvent, CalendarRange } from "@domain/calendar";
import type { MessageNotification } from "@domain/thread";

export type Notice = MessageNotification | { kind: "meeting"; event: CalendarEvent; at: number };

export function noticeId(item: Notice) {
  return item.kind === "meeting" ? "meeting:" + item.event.id : item.postId;
}

export function addNotice(items: readonly Notice[], item: Notice) {
  if (items.some((other) => noticeId(other) === noticeId(item))) return items;
  return [item, ...items].slice(0, 50);
}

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
