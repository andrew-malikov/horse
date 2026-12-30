import type {
  CalendarDetails,
  CalendarEvent,
  CalendarItem,
  CalendarRange,
  CalendarReply,
  Guest,
  GuestSearch,
  MeetingDraft,
} from "@domain/calendar";
import { parseMeetingLink } from "@domain/meeting";

type EventView = {
  itemId: CalendarItem;
  start: string;
  end: string;
  subject: string;
  Location?: string;
  meetingUri?: string;
  isCancelled?: boolean;
};

type User = {
  email?: string;
  firstName?: string;
  lastName?: string;
  login?: string;
  responseType?: string;
};

type Invitation = {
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

const replyStatus = { accepted: "accept", tentative: "tentatively", declined: "decline" };

export function calendar(
  request: (path: string, options: RequestInit) => Promise<Response>,
  myEmail: string,
  escapeHTML: (text: string) => string,
) {
  async function send(path: string, body?: object) {
    const response = await request(`/api/v5/calendar/${path}`, {
      method: body ? "POST" : "GET",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`Calendar request failed (HTTP ${response.status}).`);
    if (response.headers.get("Content-Type")?.includes("text/html"))
      throw new Error("Calendar is unavailable on this server.");
    return response;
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
      }));
    },
    async calendarDetails({ id, changeKey }: CalendarItem): Promise<CalendarDetails> {
      const params = new URLSearchParams({ "itemId.id": id });
      if (changeKey) params.set("itemId.changeKey", changeKey);
      const response = await send(`event?${params}`);
      return invitationDetails(await response.json(), myEmail);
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
    async scheduleMeeting({ start, end, title, guests, notes }: MeetingDraft) {
      if (!title.trim() || !(start < end)) throw new Error("Check the meeting title and times.");
      const html = escapeHTML(notes).replaceAll("\n", "<br>");
      await send("event", {
        subject: title.trim(),
        start: new Date(start).toISOString(),
        end: new Date(end).toISOString(),
        allDay: false,
        body: { data: html, type: "BODY_HTML" },
        attendeesRequired: [...new Set([myEmail, ...guests].filter(Boolean))],
        isRecurring: false,
        endRecurrence: null,
        interval: 1,
        pattern: "daily",
        location: "",
        numberOfOccurrences: 0,
        channel: { use: false },
      });
    },
  };
}
