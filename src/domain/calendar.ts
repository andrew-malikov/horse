import type { Meeting } from "./meeting";

export type CalendarRange = { start: number; end: number };
export type CalendarItem = { id: string; changeKey?: string };
export type CalendarEvent = CalendarRange &
  CalendarItem & {
    title: string;
    location?: string;
    meeting?: Meeting;
    cancelled?: boolean;
  };
export type RSVP = "accepted" | "tentative" | "declined";
export type CalendarReply = {
  id: string;
  changeKey: string;
  response: RSVP;
  series: boolean;
};
export type CalendarPerson = { name: string; username?: string };
export type Attendee = CalendarPerson & {
  email?: string;
  response?: RSVP | "pending";
  self?: boolean;
};
export type CalendarDetails = {
  organizer?: CalendarPerson;
  attendees: Attendee[];
  response?: RSVP | "pending";
  recurring?: boolean;
  description: string;
  html?: boolean;
};
export type Guest = { name: string; email: string };
export type GuestSearch = CalendarRange & { query: string };
export type MeetingDraft = CalendarRange & {
  title: string;
  guests: string[];
  notes: string;
};

export function dayOf(date: Date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset);
}

export const monday = (date: Date) => dayOf(date, -((date.getDay() + 6) % 7));

export function calendarDays(start: Date, workWeek: boolean, twoWeeks: boolean) {
  const count = workWeek ? 5 : 7;
  const days = Array.from({ length: count }, (_, i) => dayOf(start, i));
  return twoWeeks ? [...days, ...days.map((day) => dayOf(day, 7))] : days;
}

export function eventsOn(events: CalendarEvent[], date: Date) {
  const start = dayOf(date).getTime();
  const end = dayOf(date, 1).getTime();
  return events.filter((event) => event.start < end && event.end > start);
}

const minutes = (date: Date) => date.getHours() * 60 + date.getMinutes();

// Place overlapping meetings side by side. Each connected group shares a column count.
export function dayLayout(events: CalendarEvent[], day: Date) {
  const start = dayOf(day).getTime();
  const end = dayOf(day, 1).getTime();
  const slots = eventsOn(events, day)
    .map((event) => {
      const top = event.start <= start ? 0 : minutes(new Date(event.start));
      const bottom = event.end >= end ? 1440 : minutes(new Date(event.end));
      return { event, top, bottom: Math.max(top + 15, bottom), column: 0, columns: 1 };
    })
    .sort((a, b) => a.top - b.top || b.bottom - a.bottom);
  let group = 0;
  let ends: number[] = [];
  for (const [index, slot] of slots.entries()) {
    if (ends.every((until) => until <= slot.top)) {
      group = index;
      ends = [];
    }
    const free = ends.findIndex((until) => until <= slot.top);
    slot.column = free < 0 ? ends.length : free;
    ends[slot.column] = slot.bottom;
    if (free < 0) {
      for (let i = group; i < index; i++) slots[i]!.columns = ends.length;
    }
    slot.columns = ends.length;
  }
  return slots;
}

// Events arrive in start order. Show a meeting spanning midnight just once,
// including it on the first day if it began before the agenda.
export function agendaDays(events: CalendarEvent[], date: Date, end: number) {
  const days = new Map<number, CalendarEvent[]>([[+date, []]]);
  for (const event of events) {
    if (event.cancelled || event.end <= +date || event.start >= end) continue;
    const day = Math.max(+date, +dayOf(new Date(event.start)));
    const group = days.get(day);
    if (group) group.push(event);
    else days.set(day, [event]);
  }
  return days;
}
