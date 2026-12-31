import { expect, test } from "bun:test";
import { calendar } from "../mattermost/calendar";

const owner = "me@example.org";
const range = { start: 0, end: 900_000 };

function fixture(data: object) {
  return calendar(async () => Response.json(data), owner, Bun.escapeHTML);
}

test("invitation details use the organizer name, then email, and tolerate missing details", async () => {
  const id = "meeting";
  const details = await fixture({
    organizer: { firstName: "Ada", lastName: "Lovelace", login: "ada", email: owner },
    body: { data: "<p>Agenda</p>", type: "BODY_HTML" },
  }).calendarDetails({ id });
  expect(details).toMatchObject({
    organizer: { name: "Ada Lovelace", username: "ada" },
    description: "<p>Agenda</p>",
    html: true,
  });
  expect(await fixture({ organizer: { email: owner } }).calendarDetails({ id })).toMatchObject({
    organizer: { name: owner },
    description: "",
    html: false,
  });
  expect((await fixture({}).calendarDetails({ id })).organizer).toBeUndefined();
});

test("the invitation lists guests once without repeating the organizer and identifies my reply", async () => {
  const details = await fixture({
    organizer: { login: "ada", email: "ada@example.org" },
    requiredAttendees: [
      { login: "ada" },
      { email: "ADA@example.org" },
      { email: owner.toUpperCase(), login: "me", responseType: "Tentative" },
      { firstName: "Grace", lastName: "Hopper", login: "grace", responseType: "Accept" },
      {},
    ],
    optionalAttendees: [{ email: owner }, { email: "bob@example.org", responseType: "Decline" }],
    responseType: "Tentative",
    isRecurring: true,
  }).calendarDetails({ id: "standup" });
  expect(details.response).toBe("tentative");
  expect(details.recurring).toBe(true);
  expect(details.attendees).toMatchObject([
    { name: "me", self: true, response: "tentative" },
    { name: "Grace Hopper", username: "grace", response: "accepted" },
    { name: "bob@example.org", response: "declined" },
  ]);
});

test("cancelled events and meetings I organize do not offer an RSVP", async () => {
  const events = [
    { isCancelled: true },
    { isFromMe: true },
    { organizer: { email: owner } },
    { responseType: "Organizer" },
  ];
  await Promise.all(
    events.map(async (event) => {
      const api = fixture({ responseType: "NoResponseReceived", ...event });
      expect((await api.calendarDetails({ id: "standup" })).response).toBeUndefined();
    }),
  );
});

test.each([
  [{ status: "Accept" }, "accepted"],
  [{ status: "Tentative" }, "tentative"],
  [{ status: "Decline" }, "declined"],
  [{ status: "NoResponseReceived" }, "pending"],
  [{}, undefined],
  [{ status: "Accept", isCancelled: true }, undefined],
  [{ status: "NoResponseReceived", isFromMe: true }, undefined],
] as const)("weekly invitation %j has reply %s", async (view, expected) => {
  const meeting = { itemId: { id: "meeting" }, start: "2026-01-01", end: "2026-01-02", ...view };
  const [event] = await fixture({ views: [meeting] }).calendarEvents(range);
  expect(event!.response).toBe(expected);
});

test("look up and answer the listed version of an invitation, preserving the chosen scope", async () => {
  const itemId = { id: "item+/=", changeKey: "version+/=" };
  const replies: unknown[] = [];
  const api = calendar(
    async (path, options) => {
      const url = new URL(path, "https://example.org");
      if (url.pathname.endsWith("/my"))
        return Response.json({ views: [{ itemId, start: "2026-01-01", end: "2026-01-02" }] });
      if (url.pathname.endsWith("/event")) {
        expect(url.searchParams.get("itemId.id")).toBe(itemId.id);
        expect(url.searchParams.get("itemId.changeKey")).toBe(itemId.changeKey);
        return Response.json({ responseType: "NoResponseReceived" });
      }
      expect(path).toBe("/api/v5/calendar/event/response");
      expect(options.method).toBe("POST");
      replies.push(JSON.parse(String(options.body)));
      return new Response(null, { status: 204 });
    },
    owner,
    Bun.escapeHTML,
  );
  const [event] = await api.calendarEvents(range);
  expect((await api.calendarDetails(event!)).response).toBe("pending");
  await api.respondToEvent({ ...itemId, response: "tentative", series: false });
  await api.respondToEvent({ ...itemId, response: "accepted", series: true });
  await api.respondToEvent({ ...itemId, response: "declined", series: false });
  expect(replies).toEqual([
    { itemId, status: "tentatively", isRecurring: false },
    { itemId, status: "accept", isRecurring: true },
    { itemId, status: "decline", isRecurring: false },
  ]);
});

test("guest search excludes the organizer and incomplete results and falls back to login", async () => {
  const api = fixture({
    attendees: [
      {},
      { user: { email: owner } },
      { user: { login: "missing" } },
      { user: { email: "ada@example.org", firstName: "Ada" } },
      { user: { email: "bob@example.org", login: "bob" } },
    ],
  });
  expect(await api.calendarGuests({ ...range, query: "" })).toEqual([
    { name: "Ada", email: "ada@example.org" },
    { name: "bob", email: "bob@example.org" },
  ]);
});

test("meeting creation escapes notes and invites each attendee once", async () => {
  const api = calendar(
    async (path, options) => {
      expect(path).toBe("/api/v5/calendar/event");
      expect(options.method).toBe("POST");
      expect(JSON.parse(String(options.body))).toMatchObject({
        subject: "Review",
        attendeesRequired: [owner, "ada@example.org"],
        body: { type: "BODY_HTML", data: "Q&amp;A<br>&lt;agenda&gt;" },
      });
      return new Response(null, { status: 204 });
    },
    owner,
    Bun.escapeHTML,
  );
  await api.scheduleMeeting({
    ...range,
    title: " Review ",
    notes: "Q&A\n<agenda>",
    guests: [owner, "ada@example.org", "ada@example.org"],
  });
});

test("calendar distinguishes an HTML fallback from a failed request", async () => {
  const html = calendar(
    async () => new Response("Login", { headers: { "Content-Type": "text/html; charset=utf-8" } }),
    owner,
    Bun.escapeHTML,
  );
  await expect(html.calendarEvents(range)).rejects.toThrow("unavailable");
  const failed = calendar(async () => new Response(null, { status: 403 }), owner, Bun.escapeHTML);
  await expect(failed.calendarEvents(range)).rejects.toThrow("HTTP 403");
});

test("rescheduling keeps the version, guests, room and description and sends the chosen scope", async () => {
  const itemId = { id: "weekly+/=", changeKey: "current+/=" };
  const body = { type: "BODY_HTML", data: "<p>Keep the link &amp; notes</p>" };
  const room = { name: "North", address: "north@example.org" };
  const event = {
    itemId,
    subject: "Planning",
    body,
    room,
    location: "North",
    isFromMe: true,
    isRecurring: true,
    start: "2026-06-15T09:00:00Z",
    end: "2026-06-15T10:00:00Z",
    organizer: { email: owner },
    requiredAttendees: [{ email: owner }, { email: "guest@example.org" }],
  };
  const updates: unknown[] = [];
  const api = calendar(
    async (path, options) => {
      const url = new URL(path, "https://example.org");
      if (url.pathname.endsWith("/my")) return Response.json({ views: [event] });
      if (options.method === "GET") {
        expect(url.searchParams.get("itemId.id")).toBe(itemId.id);
        expect(url.searchParams.get("itemId.changeKey")).toBe(itemId.changeKey);
        return Response.json(event);
      }
      expect(options.method).toBe("PUT");
      expect(path).toBe("/api/v5/calendar/event");
      updates.push(JSON.parse(String(options.body)));
      return new Response(null, { status: 204 });
    },
    owner,
    Bun.escapeHTML,
  );
  const [meeting] = await api.calendarEvents(range);
  expect(meeting).toMatchObject({ hosting: true, recurring: true });
  const start = Date.parse(event.start) + 900000;
  const end = Date.parse(event.end) + 1800000;
  await api.rescheduleMeeting({ ...itemId, start, end, series: false });
  await api.rescheduleMeeting({ ...itemId, start, end, series: true });
  expect(updates).toHaveLength(2);
  for (const [index, update] of updates.entries())
    expect(update).toMatchObject({
      itemId,
      body,
      room,
      subject: event.subject,
      location: event.location,
      attendeesRequired: [owner, "guest@example.org"],
      isRecurring: index === 1,
      start: "2026-06-15T09:15:00.000Z",
      end: "2026-06-15T10:30:00.000Z",
    });
});

test("a stale, cancelled or invited meeting cannot be overwritten", async () => {
  const itemId = { id: "meeting", changeKey: "before" };
  await Promise.all(
    [
      { isFromMe: false },
      { isCancelled: true },
      { itemId: { ...itemId, changeKey: "newer" } },
      { allDay: true },
      { isRecurring: false },
    ].map(async (details) => {
      const methods: string[] = [];
      const api = calendar(
        async (_, options) => {
          methods.push(options.method!);
          return Response.json({ itemId, isFromMe: true, isRecurring: true, ...details });
        },
        owner,
        Bun.escapeHTML,
      );
      await expect(api.rescheduleMeeting({ ...itemId, ...range, series: true })).rejects.toThrow();
      expect(methods).toEqual(["GET"]);
    }),
  );
});

test("creates one series with UTC weekdays even when the local meeting is near midnight", async () => {
  const requests: unknown[] = [];
  const api = calendar(
    async (_, options) => {
      requests.push(JSON.parse(String(options.body)));
      return new Response(null, { status: 204 });
    },
    owner,
    Bun.escapeHTML,
  );
  const start = +new Date(2026, 5, 15, 0, 15);
  const utcDay = new Intl.DateTimeFormat("en", { timeZone: "UTC", weekday: "long" });
  await api.scheduleMeeting({
    start,
    end: start + 900000,
    title: "Sync",
    notes: "",
    guests: ["alice@example.org"],
    recurrence: { unit: "week", every: 2, days: [0, 2], end: "after", count: 5 },
  });
  expect(requests).toHaveLength(1);
  expect(requests[0]).toMatchObject({
    isRecurring: true,
    pattern: "weekly",
    interval: 2,
    days: [
      utcDay.format(start).toLowerCase(),
      utcDay.format(new Date(2026, 5, 17, 0, 15)).toLowerCase(),
    ],
    numberOfOccurrences: 5,
    endRecurrence: null,
    attendeesRequired: [owner, "alice@example.org"],
  });
});

test("a date limit and an open-ended meeting use distinct recurrence ranges", async () => {
  const requests: unknown[] = [];
  const api = calendar(
    async (_, options) => {
      requests.push(JSON.parse(String(options.body)));
      return new Response(null, { status: 204 });
    },
    owner,
    Bun.escapeHTML,
  );
  const draft = { ...range, title: "Review", notes: "", guests: [] };
  await api.scheduleMeeting({
    ...draft,
    recurrence: { unit: "day", every: 3, days: [], end: "on", until: "2026-07-31" },
  });
  await api.scheduleMeeting({
    ...draft,
    recurrence: { unit: "month", every: 1, days: [], end: "never" },
  });
  expect(requests[0]).toMatchObject({
    pattern: "daily",
    interval: 3,
    endRecurrence: expect.stringMatching(/^2026-07-31T/),
    numberOfOccurrences: null,
  });
  expect(requests[1]).toMatchObject({
    pattern: "monthly",
    interval: 1,
    endRecurrence: null,
    numberOfOccurrences: 0,
  });
});

test("a repeat rule with no valid date fails before sending invitations", async () => {
  const api = calendar(
    async () => {
      throw new Error("unexpected request");
    },
    owner,
    Bun.escapeHTML,
  );
  await expect(
    api.scheduleMeeting({
      ...range,
      title: "Review",
      guests: [],
      notes: "",
      recurrence: { unit: "week", every: 1, days: [], end: "on", until: "1969-01-01" },
    }),
  ).rejects.toThrow("repeat");
});
