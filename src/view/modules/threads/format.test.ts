import { expect, it } from "vitest";

import type { Message } from "@domain/thread";

import { continues, formatAge } from "./format";

it("formats age in the largest whole unit", () => {
  const now = 1_000_000_000;
  expect(formatAge(now - 30_000, now)).toBe("now");
  expect(formatAge(now - 5 * 60_000, now)).toBe("5m");
  expect(formatAge(now - 6.5 * 3_600_000, now)).toBe("6h");
  expect(formatAge(now - 4 * 86_400_000, now)).toBe("4d");
});

it("groups a message only under the same author within five minutes", () => {
  const msg = (user: string, at: number): Message => ({
    id: `${user}${at}`,
    user,
    username: user,
    at,
    text: "",
  });
  expect(continues(undefined, msg("a", 0))).toBe(false);
  expect(continues(msg("a", 0), msg("a", 4 * 60_000))).toBe(true);
  expect(continues(msg("a", 0), msg("a", 5 * 60_000))).toBe(false);
  expect(continues(msg("a", 0), msg("b", 60_000))).toBe(false);
});
