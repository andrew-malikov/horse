import { expect, it } from "vitest";
import { meetingDates, type Recurrence } from "./recurrence";

it("counts individual meetings across alternating weeks, including a partial first week", () => {
  const at = (day: number) => +new Date(2026, 5, day, 11, 15);
  const rule: Recurrence = { unit: "week", days: [0, 2, 4], every: 2, end: "after", count: 4 };
  expect(meetingDates(at(17), rule, 10)).toEqual([17, 19, 29, 31].map(at));
});

it("includes a meeting on the end date but never adds one before the first matching weekday", () => {
  const at = (day: number) => +new Date(2026, 5, day, 23, 45);
  const rule: Recurrence = {
    unit: "week",
    days: [0, 1, 2, 3, 4],
    every: 1,
    end: "on",
    until: "2026-06-23",
  };
  expect(meetingDates(at(20), rule, 10)).toEqual([at(22), at(23)]);
  expect(meetingDates(at(20), { ...rule, until: "2026-06-21" }, 10)).toEqual([]);
});

it("a short month does not permanently move a meeting off the 31st", () => {
  const at = (month: number, day: number) => +new Date(2028, month, day, 9);
  expect(meetingDates(at(0, 31), { unit: "month", every: 1, days: [], end: "never" }, 3)).toEqual([
    at(0, 31),
    at(1, 29),
    at(2, 31),
  ]);
});

it("keeps a daily series at the same local time across clock changes", () => {
  const at = (day: number) => +new Date(2026, 2, day, 12);
  expect(meetingDates(at(7), { unit: "day", every: 1, days: [], end: "never" }, 4, at(10))).toEqual(
    [at(7), at(8), at(9)],
  );
});
