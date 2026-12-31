import { expect, it } from "vitest";
import { adjustMeeting, agendaDays, dayOf } from "./calendar";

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

it("preserves the duration on another day and resizes only the selected edge", () => {
  const monday = new Date(2026, 5, 15);
  const tuesday = dayOf(monday, 1);
  const at = (date: Date, hour: number, minute = 0) => dayOf(date).setHours(hour, minute);
  const original = { start: at(monday, 9, 10), end: at(monday, 10, 25) };
  const moved = adjustMeeting(original, tuesday, 30);
  expect(moved).toEqual({ start: at(tuesday, 9, 40), end: at(tuesday, 10, 55) });
  const longer = adjustMeeting(moved, tuesday, 30, "end");
  expect(longer).toEqual({ ...moved, end: at(tuesday, 11, 25) });
  expect(adjustMeeting(longer, tuesday, 180, "start")).toEqual({
    ...longer,
    start: at(tuesday, 11, 10),
  });
  expect(adjustMeeting(original, tuesday, 960)).toEqual({
    start: at(tuesday, 22, 45),
    end: at(tuesday, 24),
  });
});
