import { formatRFC3339, parseISO } from "date-fns";
import { meetingDates, selectedDays, type Recurrence } from "@domain/recurrence";
import type {
  CalendarDetails,
  CalendarEvent,
  CalendarItem,
  CalendarRange,
  CalendarReply,
  Guest,
  GuestSearch,
  MeetingChange,
  MeetingDraft,
} from "@domain/calendar";
import { parseMeetingLink } from "@domain/meeting";

type EventView = {
  itemId: CalendarItem;
  start: string;
  end: string;
  subject: string;
  status?: string;
  Location?: string;
  meetingUri?: string;
  isCancelled?: boolean;
  isFromMe?: boolean;
  isRecurring?: boolean;
};

type User = {
  email?: string;
  firstName?: string;
  lastName?: string;
  login?: string;
  responseType?: string;
};

type Invitation = {
  itemId: CalendarItem;
  subject: string;
  allDay: boolean;
  location?: string;
  room?: { name: string; address: string };
  body?: { data: string; type: string };
  organizer?: User;
  requiredAttendees?: User[];
  optionalAttendees?: User[];
  responseType?: string;
  isFromMe?: boolean;
  isCancelled?: boolean;
  isRecurring?: boolean;
};

function fullName(user: User) {
  return [user.firstName, user.lastName].filter(Boolean).join(" ");
}

function guestName(user: User) {
  return fullName(user) || user.login || user.email || "";
}

function responseOf(type?: string): CalendarDetails["response"] {
  switch (type) {
    case "Accept":
      return "accepted";
    case "Tentative":
      return "tentative";
    case "Decline":
      return "declined";
    case "NoResponseReceived":
    case "Unknown":
      return "pending";
  }
}

function invitationAttendees(event: Invitation, myEmail: string) {
  const organizerEmail = event.organizer?.email?.toLowerCase();
  const organizerLogin = event.organizer?.login;
  const seen = new Set<string>();
  const attendees: CalendarDetails["attendees"] = [];
  for (const user of [...(event.requiredAttendees ?? []), ...(event.optionalAttendees ?? [])]) {
    const email = user.email?.toLowerCase();
    if (
      user.responseType === "Organizer" ||
      (user.login && user.login === organizerLogin) ||
      (email && email === organizerEmail)
    )
      continue;
    const name = guestName(user);
    const key = email || user.login;
    if (!name || (key && seen.has(key))) continue;
    if (key) seen.add(key);
    attendees.push({
      name,
      username: user.login,
      email: user.email,
      self: !!email && email === myEmail,
      response: responseOf(user.responseType),
    });
  }
  return attendees;
}

function invitationDetails(event: Invitation, myEmail: string): CalendarDetails {
  const { organizer, body } = event;
  const email = myEmail.toLowerCase();
  const organizerName = organizer && (fullName(organizer) || organizer.email || organizer.login);
  const hosting = event.isFromMe || (!!email && organizer?.email?.toLowerCase() === email);
  return {
    organizer: organizerName ? { name: organizerName, username: organizer?.login } : undefined,
    attendees: invitationAttendees(event, email),
    response: hosting || event.isCancelled ? undefined : responseOf(event.responseType),
    recurring: event.isRecurring,
    description: body?.data ?? "",
    html: body?.type === "BODY_HTML",
  };
}

// The calendar API uses these defaults even when editing an existing series.
// On PUT, isRecurring selects the scope of the edit, not a new repeat pattern.
function timedEvent(start: number, end: number) {
  return {
    start: new Date(start).toISOString(),
    end: new Date(end).toISOString(),
    allDay: false,
    endRecurrence: null,
    interval: 1,
    pattern: "daily",
    numberOfOccurrences: 0,
  };
}

const utcDays = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

function repeatPattern(start: number, rule: Recurrence) {
  const pattern = { day: "daily", week: "weekly", month: "monthly" }[rule.unit];
  if (!pattern || meetingDates(start, rule, 1)[0] !== start)
    throw new Error("Check the repeat days and end date.");

  // Calendar expects English weekdays in UTC, even when local midnight is a different day.
  const first = new Date(start);
  const shift = first.getUTCDay() - first.getDay();
  const days =
    rule.unit === "week"
      ? selectedDays(rule, start).map((day) => utcDays[(day + 1 + shift + 7) % 7])
      : undefined;
  return {
    pattern,
    days,
    interval: rule.every,
    endRecurrence: rule.end === "on" ? formatRFC3339(parseISO(rule.until)) : null,
    numberOfOccurrences: rule.end === "on" ? null : rule.end === "after" ? rule.count : 0,
  };
}

const replyStatus = { accepted: "accept", tentative: "tentatively", declined: "decline" };

export function calendar(
  request: (path: string, options: RequestInit) => Promise<Response>,
  myEmail: string,
  escapeHTML: (text: string) => string,
) {
  async function send(path: string, body?: object, method = body ? "POST" : "GET") {
    const response = await request(`/api/v5/calendar/${path}`, {
      method,
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Calendar request failed (HTTP ${response.status}).`);
    if (response.headers.get("Content-Type")?.includes("text/html"))
      throw new Error("Calendar is unavailable on this server.");
    return response;
  }

  async function invitation({ id, changeKey }: CalendarItem): Promise<Invitation> {
    const params = new URLSearchParams({ "itemId.id": id });
    if (changeKey) params.set("itemId.changeKey", changeKey);
    const response = await send(`event?${params}`);
    return response.json();
  }

  return {
    async calendarEvents({ start, end }: CalendarRange): Promise<CalendarEvent[]> {
      const params = new URLSearchParams({
        start: new Date(start).toISOString(),
        end: new Date(end - 1).toISOString(),
      });
      const response = await send(`event/my?${params}`);
      const { views }: { views?: EventView[] } = await response.json();
      return (views ?? []).map((view) => ({
        id: view.itemId.id,
        changeKey: view.itemId.changeKey,
        title: view.subject || "Untitled meeting",
        start: Date.parse(view.start),
        end: Date.parse(view.end),
        location: view.Location,
        meeting: parseMeetingLink(view.meetingUri),
        cancelled: view.isCancelled,
        hosting: view.isFromMe,
        recurring: view.isRecurring,
        response: view.isFromMe || view.isCancelled ? undefined : responseOf(view.status),
      }));
    },
    async calendarDetails(item: CalendarItem): Promise<CalendarDetails> {
      return invitationDetails(await invitation(item), myEmail);
    },
    async rescheduleMeeting({ id, changeKey, start, end, series }: MeetingChange) {
      if (!id || !changeKey || !Number.isFinite(start) || !Number.isFinite(end) || start >= end)
        throw new Error("Check the meeting and its times.");

      // The calendar replaces the invitation on PUT. Only reuse data from the version the user edited.
      const event = await invitation({ id, changeKey });
      if (event.itemId?.id !== id || event.itemId.changeKey !== changeKey)
        throw new Error("The meeting changed. Refresh the calendar and try again.");
      if (
        event.isFromMe !== true ||
        event.isCancelled ||
        event.allDay ||
        (series && !event.isRecurring)
      )
        throw new Error("This meeting cannot be rescheduled.");
      const required = [
        event.organizer?.email || myEmail,
        ...(event.requiredAttendees ?? []).map((user) => user.email),
      ];
      if (required.some((email) => !email))
        throw new Error("A meeting participant has no email address.");

      await send(
        "event",
        {
          itemId: { id, changeKey },
          subject: event.subject,
          ...timedEvent(start, end),
          body: event.body ?? { data: "", type: "BODY_HTML" },
          attendeesRequired: [...new Set(required)],
          location: event.location ?? "",
          room: event.room,
          isRecurring: series,
        },
        "PUT",
      );
    },
    async respondToEvent({ id, changeKey, response, series }: CalendarReply) {
      await send("event/response", {
        itemId: { id, changeKey },
        status: replyStatus[response],
        isRecurring: series,
      });
    },
    async calendarGuests({ start, end, query }: GuestSearch): Promise<Guest[]> {
      const params = new URLSearchParams({
        "interval.start": new Date(start).toISOString(),
        "interval.end": new Date(end).toISOString(),
        query,
      });
      const response = await send(`event/participant-search?${params}`);
      const { attendees }: { attendees?: { user: User }[] } = await response.json();
      return (attendees ?? []).flatMap(({ user }) =>
        user?.email && user.email !== myEmail
          ? [
              {
                email: user.email,
                name: guestName(user),
              },
            ]
          : [],
      );
    },
    async scheduleMeeting({ start, end, title, guests, notes, recurrence }: MeetingDraft) {
      if (!title.trim() || !(start < end)) throw new Error("Check the meeting title and times.");
      const html = escapeHTML(notes).replaceAll("\n", "<br>");
      await send("event", {
        subject: title.trim(),
        ...timedEvent(start, end),
        body: { data: html, type: "BODY_HTML" },
        attendeesRequired: [...new Set([myEmail, ...guests].filter(Boolean))],
        isRecurring: !!recurrence,
        ...(recurrence && repeatPattern(start, recurrence)),
        location: "",
        channel: { use: false },
      });
    },
  };
}
