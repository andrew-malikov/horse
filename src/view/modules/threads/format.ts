import type { Message } from "@domain/thread";

export const formatTime = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    dateStyle: "short",
    timeStyle: "short",
  });

export function bubbleReactions(reactions: Message["reactions"], mine: ReadonlySet<string>) {
  const entries = Object.entries(reactions ?? {});
  const shown = entries
    .sort(([, a], [, b]) => b.length - a.length)
    .filter(([name], index) => index < 5 || mine.has(name))
    .sort(([a], [b]) => Number(mine.has(b)) - Number(mine.has(a)));
  return { shown, hidden: entries.length - shown.length };
}

const units = [
  ["d", 86_400_000],
  ["h", 3_600_000],
  ["m", 60_000],
] as const;

/** Compact age like "now", "5m", "6h", "4d". */
export const formatAge = (at: number, now = Date.now()) => {
  const unit = units.find(([, ms]) => now - at >= ms);
  return unit ? `${Math.floor((now - at) / unit[1])}${unit[0]}` : "now";
};

/** Stable hue per name, so its badge keeps a color. */
export const hue = (name: string) =>
  [...name].reduce((hash, c) => (hash * 31 + c.charCodeAt(0)) % 360, 0);

/** System events group by type alone. Chat messages group by author for five minutes. */
export const continues = (prev: Message | undefined, m: Message) =>
  prev !== undefined &&
  prev.systemType === m.systemType &&
  (m.systemType !== undefined || (prev.user === m.user && m.at - prev.at < 5 * 60_000));

const systemActions: Record<string, string> = {
  system_leave_channel: "left the channel",
  system_join_channel: "joined the channel",
  system_add_to_channel: "were added to the channel",
  system_remove_from_channel: "were removed from the channel",
  system_add_to_team: "were added to the team",
};

export function systemSummary(first: Message, count: number) {
  if (count === 1) return first.text;
  const action = systemActions[first.systemType!];
  return action ? `${count} people ${action}` : `${count} system updates`;
}

/** Consecutive system events or single-image posts can share a row while keeping their own message controls. */
export function messageRows(messages: readonly Message[], firstUnread?: string) {
  const rows: { posts: Message[]; imageOnly: boolean; grouped: boolean }[] = [];
  let previous: Message | undefined;
  for (const message of messages) {
    const grouped = message.id !== firstUnread && continues(previous, message);
    const imageOnly =
      !message.text.trim() &&
      !message.meeting &&
      !message.attachments?.length &&
      message.files?.length === 1 &&
      message.files[0]?.src !== undefined &&
      (!message.files[0].kind || message.files[0].kind === "gif");
    const row = rows.at(-1);
    if (
      row &&
      grouped &&
      (message.systemType ||
        (imageOnly && row.imageOnly && previous?.username === message.username))
    ) {
      row.posts.push(message);
    } else {
      rows.push({ posts: [message], imageOnly, grouped });
    }
    previous = message;
  }
  return rows;
}

/** Too long to show in full until the user expands it: many characters or many lines. */
export const isLong = (text: string) => text.length > 512 || text.split("\n").length > 20;

/** When something set for a while ends: the time today, the weekday within a week, else the date. */
/** The time now in the zone, with its offset, like "11:55 PM GMT+3"; undefined for a zone the browser doesn't know. */
export const formatLocalTime = (timeZone: string, now = Date.now()) => {
  try {
    return new Intl.DateTimeFormat(undefined, {
      timeZone,
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: "shortOffset",
    }).format(now);
  } catch {
    return undefined;
  }
};

export const formatUntil = (at: number, now = Date.now()) => {
  const days = (at - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000;
  const date = new Date(at);
  if (days < 1) return date.toLocaleTimeString(undefined, { timeStyle: "short" });
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: "long" });
  return date.toLocaleDateString(undefined, { dateStyle: "medium" });
};
