import { expect, it } from "vitest";
import { agendaDays } from "./calendar";

it("includes meetings already in progress at midnight once and skips empty days", () => {
  const start = new Date(2026, 11, 31);
  const overnight = {
    id: "1",
    title: "Handover",
    start: +new Date(2026, 11, 30, 23),
    end: +new Date(2027, 0, 1, 1),
  };
  const next = {
    id: "2",
    title: "Planning",
    start: +new Date(2027, 0, 4, 10),
    end: +new Date(2027, 0, 4, 11),
  };
  const days = agendaDays([overnight, next], start, +new Date(2027, 0, 5));
  expect([...days.keys()]).toEqual([+start, +new Date(2027, 0, 4)]);
  expect(days.get(+start)).toEqual([overnight]);
});
