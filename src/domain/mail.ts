export type MailLogin = { email: string; password: string };
export type InboxRequest = { login?: MailLogin; offset?: number } | "disconnect";
export type MailSummary = {
  id: string;
  subject: string;
  sender: string;
  address: string;
  received: string;
  unread: boolean;
  attachments: boolean;
};
export type Inbox = { email: string; messages: MailSummary[]; next?: number };
export type MailBody = { content: string; html: boolean; images?: Record<string, string> };

export type MailCursor = { email: string; latest: number; ids: Set<string> };

export function arrivals(previous: MailCursor | null | undefined, page: Inbox) {
  const latest = Date.parse(page.messages[0]?.received ?? "") || 0;
  const cursor = { email: page.email, latest, ids: new Set(page.messages.map((row) => row.id)) };
  const notices =
    previous?.email === page.email
      ? page.messages
          .filter(
            (row) =>
              row.unread &&
              Date.parse(row.received) >= previous.latest &&
              !previous.ids.has(row.id),
          )
          .map(({ id, sender, subject, received }) => ({
            kind: "mail" as const,
            id,
            sender,
            subject,
            at: Date.parse(received),
          }))
      : [];
  return { cursor, notices };
}

// Retain older pages when new messages push rows past the first page.
export function refreshInbox(previous: Inbox | null | undefined, page: Inbox): Inbox {
  if (!previous || previous.email !== page.email || page.next === undefined) return page;
  const last = page.messages.at(-1);
  const boundary = previous.messages.findIndex((row) => row.id === last?.id);
  if (boundary < 0) return page;
  const older = previous.messages.slice(boundary + 1);
  return {
    ...page,
    messages: [...page.messages, ...older],
    next: previous.next === undefined ? undefined : page.next + older.length,
  };
}
