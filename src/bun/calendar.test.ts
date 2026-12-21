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
    organizer: { firstName: "Ada", lastName: "Lovelace", email: owner },
    body: { data: "<p>Agenda</p>", type: "BODY_HTML" },
  }).calendarDetails({ id });
  expect(details).toEqual({ organizer: "Ada Lovelace", description: "<p>Agenda</p>", html: true });
  expect(await fixture({ organizer: { email: owner } }).calendarDetails({ id })).toEqual({
    organizer: owner,
    description: "",
    html: false,
  });
  expect((await fixture({}).calendarDetails({ id })).organizer).toBeUndefined();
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
