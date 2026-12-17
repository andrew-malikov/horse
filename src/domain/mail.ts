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
