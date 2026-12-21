import type {
  CalendarDetails,
  CalendarEvent,
  CalendarRange,
  Guest,
  GuestSearch,
  MeetingDraft,
} from "@domain/calendar";
import { parseMeetingLink } from "@domain/meeting";

type EventView = {
  itemId: { id: string };
  start: string;
  end: string;
  subject: string;
  Location?: string;
  meetingUri?: string;
  isCancelled?: boolean;
};

type Participant = {
  user: { email: string; firstName?: string; lastName?: string; login: string };
};

function fullName(user: Participant["user"]) {
  return [user.firstName, user.lastName].filter(Boolean).join(" ");
}

export function calendar(
  request: (path: string, options: RequestInit) => Promise<Response>,
  organizerEmail: string,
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
        title: view.subject || "Untitled meeting",
        start: Date.parse(view.start),
        end: Date.parse(view.end),
        location: view.Location,
        meeting: parseMeetingLink(view.meetingUri),
        cancelled: view.isCancelled,
      }));
    },
    async calendarDetails({ id }: { id: string }): Promise<CalendarDetails> {
      const params = new URLSearchParams({ "itemId.id": id });
      const response = await send(`event?${params}`);
      const {
        body,
        organizer,
      }: {
        body?: { data: string; type: string };
        organizer?: Participant["user"];
      } = await response.json();
      return {
        organizer: organizer ? fullName(organizer) || organizer.email : undefined,
        description: body?.data ?? "",
        html: body?.type === "BODY_HTML",
      };
    },
    async calendarGuests({ start, end, query }: GuestSearch): Promise<Guest[]> {
      const params = new URLSearchParams({
        "interval.start": new Date(start).toISOString(),
        "interval.end": new Date(end).toISOString(),
        query,
      });
      const response = await send(`event/participant-search?${params}`);
      const { attendees }: { attendees?: Participant[] } = await response.json();
      return (attendees ?? []).flatMap(({ user }) =>
        user?.email && user.email !== organizerEmail
          ? [
              {
                email: user.email,
                name: fullName(user) || user.login,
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
        attendeesRequired: [...new Set([organizerEmail, ...guests].filter(Boolean))],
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
