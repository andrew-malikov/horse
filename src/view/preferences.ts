import type { Profile } from "@domain/thread";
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
    const { kind, id, name } = JSON.parse(saved);
    if (kind === "calendar") return { kind, id: "calendar", name: "Calendar" };
    if (
      (kind === "thread" || kind === "channel") &&
      typeof id === "string" &&
      id &&
      typeof name === "string" &&
      name
    )
      return { kind, id, name };
  } catch {
    // Ignore malformed entries and let the first thread open.
  }
  return null;
}

export type StatusPreset = { emoji: string; emojiSrc?: string; text: string; minutes?: number };

export function statusPresets(key: string): StatusPreset[] {
  try {
    const saved = JSON.parse(preference(key) ?? "[]");
    return saved.filter(
      (item: StatusPreset) =>
        typeof item?.emoji === "string" &&
        typeof item.text === "string" &&
        (item.minutes === undefined || (Number.isSafeInteger(item.minutes) && item.minutes > 0)),
    );
  } catch {
    return [];
  }
}
