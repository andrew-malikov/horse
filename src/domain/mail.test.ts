import { expect, it } from "vitest";
import { arrivals, refreshInbox, type Inbox } from "./mail";

function inbox(...ids: number[]): Inbox {
  return {
    email: "reader@example.org",
    next: ids.length,
    messages: ids.map((id) => ({
      id: String(id),
      subject: String(id),
      sender: "Alice",
      address: "alice@example.org",
      received: new Date(id * 1000).toISOString(),
      unread: true,
      attachments: false,
    })),
  };
}

it("only announces new unread mail once, even when older unread mail enters the first page", () => {
  const initial = arrivals(undefined, inbox(4, 3));
  expect(initial.notices).toEqual([]);
  const next = inbox(6, 5, 2);
  next.messages[0]!.unread = false;
  const update = arrivals(initial.cursor, next);
  expect(update.notices.map((item) => item.id)).toEqual(["5"]);
  expect(arrivals(update.cursor, next).notices).toEqual([]);
  expect(arrivals(update.cursor, { ...inbox(7), email: "other@example.org" }).notices).toEqual([]);
});

it("keeps loaded older mail and adjusts the paging offset after a delivery", () => {
  const refreshed = refreshInbox(inbox(4, 3, 2, 1), inbox(5, 4));
  expect(refreshed.messages.map((row) => row.id)).toEqual(["5", "4", "3", "2", "1"]);
  expect(refreshed.next).toBe(5);
});
