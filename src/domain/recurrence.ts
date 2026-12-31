import { addDays, addMonths, endOfDay, format, parseISO, isSameYear } from "date-fns";

// Weekdays run from Monday (0) to Sunday (6). An empty selection follows the start date.
export type Recurrence = {
  unit: "day" | "week" | "month";
  every: number;
  days: number[];
} & ({ end: "after"; count: number } | { end: "on"; until: string } | { end: "never" });

const weekday = (start: number) => (new Date(start).getDay() + 6) % 7;
export const selectedDays = (rule: Recurrence, start: number) =>
  rule.days.length ? rule.days : [weekday(start)];

export function toggleDay(start: number, rule: Recurrence, day: number): Recurrence {
  const current = selectedDays(rule, start);
  if (current.length === 1 && current.includes(day)) return rule;
  const days = current.includes(day) ? current.filter((d) => d !== day) : [...current, day].sort();
  return { ...rule, days: days.length === 1 && days[0] === weekday(start) ? [] : days };
}

// Build each occurrence from the original local time, including after short months and DST.
export function meetingDates(start: number, rule: Recurrence, limit: number, before = Infinity) {
  const { unit, every } = rule;
  if (!Number.isInteger(every) || every < 1 || every > 30) return [];
  if (rule.end === "after") {
    if (!Number.isInteger(rule.count) || rule.count < 1 || rule.count > 99) return [];
    limit = Math.min(limit, rule.count);
  }
  if (rule.end === "on") before = Math.min(before, +endOfDay(parseISO(rule.until)) + 1);
  const days = selectedDays(rule, start);
  if (days.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) return [];
  const offsets = days.map((day) => day - weekday(start));
  const result: number[] = [];
  for (let i = 0; result.length < limit; i++) {
    let at: number;
    if (unit === "week") {
      const offset = Math.floor(i / days.length) * 7 * every + offsets[i % days.length]!;
      if (offset < 0) continue;
      at = +addDays(start, offset);
    } else {
      at = +(unit === "month" ? addMonths(start, i * every) : addDays(start, i * every));
    }
    if (!(at < before)) break;
    result.push(at);
  }
  return result;
}

export const dayNames = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const defaultWeekly = {
  unit: "week",
  days: [],
  every: 1,
  end: "after",
  count: 6,
} satisfies Recurrence;
const workdays = [0, 1, 2, 3, 4];

export function repeatOptions(rule?: Recurrence): (Recurrence | undefined)[] {
  const weekly: Recurrence = {
    ...(rule ?? defaultWeekly),
    unit: "week",
    every: 1,
    days: [],
  };
  return [
    undefined,
    { ...weekly, unit: "day" },
    { ...weekly, days: workdays },
    weekly,
    { ...weekly, every: 2 },
    { ...weekly, unit: "month" },
  ];
}

export function repeatLabel(start: number, rule?: Recurrence) {
  if (!rule) return "Doesn’t repeat";
  const interval =
    rule.every === 1
      ? { day: "Daily", week: "Weekly", month: "Monthly" }[rule.unit]
      : `Every ${rule.every} ${rule.unit}s`;
  if (rule.unit === "day") return interval;
  if (rule.unit === "month")
    return (
      interval +
      " on the " +
      format(start, "do") +
      (new Date(start).getDate() > 28 ? " or last day" : "")
    );
  const days = selectedDays(rule, start);
  if (rule.every === 1 && days.join() === workdays.join()) return "Every weekday";
  if (days.length === 1)
    return interval + " on " + format(addDays(start, days[0]! - weekday(start)), "EEEE");
  if (days.length === 7) return interval + " on all days";
  return interval + " on " + days.map((d) => dayNames[d]).join(days.length === 2 ? " & " : ", ");
}

const previewLimit = 366;
export function meetingPreview(start: number, rule?: Recurrence) {
  return rule ? meetingDates(start, rule, rule.end === "never" ? 8 : previewLimit) : [start];
}

const shortDates = new Intl.DateTimeFormat("en", { month: "short", day: "numeric" });
const fullDates = new Intl.DateTimeFormat("en", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

export function previewSummary(list: number[], rule: Recurrence, editing: boolean) {
  const first = list[0];
  const last = list.at(-1);
  if (first === undefined || last === undefined) return;
  const from = "From " + format(first, "MMM d");
  if (rule.end === "never") return { title: "Next meetings", text: from + " · No end date" };
  if (rule.end === "on" && list.length === previewLimit)
    return {
      title: "Next meetings",
      text: from + " · Until " + format(parseISO(rule.until), "MMM d, yyyy"),
    };
  const title = list.length + (list.length === 1 ? " meeting" : " meetings");
  if (editing && rule.end === "after" && first !== last && isSameYear(first, last))
    return { title, text: format(first, "EEE, MMM d") + " – " + format(last, "EEE, MMM d") };
  const dates = isSameYear(first, last) ? shortDates : fullDates;
  return { title, text: title + " · " + dates.formatRange(first, last) };
}
