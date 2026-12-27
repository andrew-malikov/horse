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
