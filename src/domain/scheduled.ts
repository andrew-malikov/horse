export type ScheduledMessage = {
  id: string;
  teamId: string;
  channelId: string;
  channel: string;
  rootId?: string;
  text: string;
  at: number;
  version: number;
  files: number;
  error?: string;
};
export type ScheduledList = { items: ScheduledMessage[]; incomplete: boolean };
export type ScheduleChange = Pick<ScheduledMessage, "id" | "teamId" | "version"> &
  ({ action: "cancel" } | { action: "update"; text: string; at: number });
