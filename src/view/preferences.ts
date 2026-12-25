import type { Profile, Status } from "@domain/thread";
import type { Page } from "./inbox";

export function accountKey(server: string, me: Profile) {
  return JSON.stringify([server, me.id ?? me.username]);
}

export function preference(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function remember(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // The app still works for this session without storage.
  }
}

export function lastPage(account: string): Page | null {
  const saved = preference("horse.page." + account);
  if (!saved) return null;
  try {
    const { kind, id, name, space } = JSON.parse(saved);
    if (kind === "calendar") return { kind, id: "calendar", name: "Calendar" };
    if (
      (kind === "thread" || kind === "channel") &&
      typeof id === "string" &&
      id &&
      typeof name === "string" &&
      name
    )
      return { kind, id, name, space: typeof space === "string" ? space : undefined };
  } catch {
    // Ignore malformed entries and let the first thread open.
  }
  return null;
}

export const availabilityLabels = {
  online: "Online",
  away: "Away",
  dnd: "Do Not Disturb",
  offline: "Offline",
} satisfies Record<Status, string>;

export type StatusPreset = {
  availability?: Status;
  emoji: string;
  emojiSrc?: string;
  text: string;
  minutes?: number;
};

export function statusPresets(key: string): StatusPreset[] {
  try {
    const saved = JSON.parse(preference(key) ?? "[]");
    return saved.filter(
      (item: StatusPreset) =>
        typeof item?.emoji === "string" &&
        typeof item.text === "string" &&
        (item.availability === undefined ||
          (typeof item.availability === "string" &&
            Object.hasOwn(availabilityLabels, item.availability))) &&
        (item.minutes === undefined || (Number.isSafeInteger(item.minutes) && item.minutes > 0)),
    );
  } catch {
    return [];
  }
}
