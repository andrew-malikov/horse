import type { CustomStatus } from "@domain/thread";

/** The custom status a user's `customStatus` prop holds, unless unset or expired by `now`. */
export const customStatus = (
  prop: string | undefined,
  now = Date.now(),
): CustomStatus | undefined => {
  if (!prop) return undefined;
  const {
    emoji = "",
    text = "",
    expires_at,
  } = JSON.parse(prop) as {
    emoji?: string;
    text?: string;
    expires_at?: string;
  };
  // One that never clears carries a zero date, far in the past.
  const until = Date.parse(expires_at ?? "") > 0 ? Date.parse(expires_at!) : undefined;
  if ((!emoji && !text) || (until !== undefined && until <= now)) return undefined;
  return { emoji, text, until };
};
