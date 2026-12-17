import type { CalendarEvent } from "@domain/calendar";
import type { MessageNotification } from "@domain/thread";

export type MailNotice = { kind: "mail"; id: string; sender: string; subject: string; at: number };
export type Notice =
  | MailNotice
  | MessageNotification
  | { kind: "meeting"; event: CalendarEvent; at: number };

export function noticeId(item: Notice) {
  if (item.kind === "mail") return "mail:" + item.id;
  return item.kind === "meeting" ? "meeting:" + item.event.id : item.postId;
}

const month = 30 * 24 * 60 * 60 * 1000;

export function recentHistory(history: NotificationHistory, now = Date.now()): NotificationHistory {
  const notices = history.notices.filter((item) => item.at > now - month);
  if (notices.length === history.notices.length) return history;
  return notices.length
    ? { notices, notificationsUnread: history.notificationsUnread }
    : emptyHistory;
}

export function addNotice(items: readonly Notice[], item: Notice, now = Date.now()) {
  if (item.at <= now - month || items.some((other) => noticeId(other) === noticeId(item)))
    return items;
  return [item, ...items.filter((other) => other.at > now - month)];
}

export type NotificationHistory = {
  notices: readonly Notice[];
  notificationsUnread: boolean;
};

export type HistoryRequest = { owner: string; history?: NotificationHistory };
export const emptyHistory: NotificationHistory = { notices: [], notificationsUnread: false };
