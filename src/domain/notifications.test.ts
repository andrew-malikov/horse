import { expect, it } from "vitest";
import { addNotice, emptyHistory, recentHistory, type Notice } from "./notifications";

it("retains more than 50 recent messages and expires them by arrival time even out of order", () => {
  const day = 86_400_000;
  const now = 100 * day;
  const message = (at: number): Notice => ({
    kind: "mention",
    postId: String(at),
    senderId: "kim",
    sender: "Kim",
    text: "Hi",
    conversationId: "design",
    at,
  });
  let notices: readonly Notice[] = [];
  for (let i = 0; i < 60; i++) notices = addNotice(notices, message(now - i), now);
  const older = message(now - 29 * day);
  notices = addNotice(notices, older, now);
  expect(addNotice(notices, older, now)).toHaveLength(61);
  const history = recentHistory({ notices, notificationsUnread: true }, now + day);
  expect(history.notices).toHaveLength(60);
  expect(history.notices).not.toContain(older);
  expect(addNotice(history.notices, older, now + day)).toHaveLength(60);
  expect(recentHistory(history, now + 30 * day)).toEqual(emptyHistory);
});
