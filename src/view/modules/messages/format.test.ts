import { expect, it } from "vitest";

import type { Message } from "@domain/thread";

import { bubbleReactions, continues, formatAge, messageRows } from "./format";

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

it("keeps bulk membership changes together without hiding unread or different events", () => {
  const added = (id: string, at = 1): Message => ({
    id,
    user: "System",
    username: "",
    at,
    text: "@alex added @" + id,
    systemType: "system_add_to_channel",
  });
  const rows = messageRows(
    [
      added("a"),
      added("b", 1 + 14 * 86_400_000),
      added("c", 2 + 14 * 86_400_000),
      { ...added("d", 3 + 14 * 86_400_000), systemType: "system_leave_channel" },
    ],
    "c",
  );
  expect(rows.map(({ posts }) => posts.map(({ id }) => id))).toEqual([["a", "b"], ["c"], ["d"]]);
});

it("shows my reactions first alongside the five most popular, even with many ties", () => {
  const reactions = {
    a: ["alice"],
    b: ["bob"],
    c: ["alice"],
    d: ["bob"],
    e: ["alice"],
    eyes: ["me"],
    heart: ["me", "bob"],
    tada: ["alice", "bob", "dave"],
  };
  const { shown, hidden } = bubbleReactions(reactions, new Set(["eyes", "heart"]));
  expect(hidden).toBe(2);
  expect(shown.map(([name]) => name)).toEqual(["heart", "eyes", "tada", "a", "b", "c"]);
});
