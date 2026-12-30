import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, CalendarPlus } from "lucide-react";
import { createPortal } from "react-dom";
import { ToggleGroup } from "radix-ui";
import { type RefObject, type PointerEvent, useLayoutEffect, useRef, useState } from "react";

import {
  calendarDays,
  dayLayout,
  dayOf,
  eventsOn,
  monday,
  type CalendarEvent,
  type CalendarRange,
} from "@domain/calendar";
import { WindowDragSpace } from "@view/WindowDragSpace";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { preference, remember } from "@view/preferences";
import { cn } from "@view/lib/tw";
import { CalendarMeetings } from "@view/modules/meetings/Meeting";
import { showContextMenu } from "@view/components/ui/context-menu";
import { EventPopover, eventCopyItems, time, timeRange } from "./AgendaItem";
import { useEvents } from "./useEvents";
import { ScheduleMeeting } from "./ScheduleMeeting";

const monthName = new Intl.DateTimeFormat("en", { month: "short" });
const shortDay = new Intl.DateTimeFormat("en", { weekday: "short" });
const fullDay = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" });
const shortMonth = new Intl.DateTimeFormat("en", { month: "short", year: "numeric" });
const month = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" });
const shortWeek = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const week = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const weekend = (date: Date) => date.getDay() === 0 || date.getDay() === 6;
const dayPercent = (minutes: number) => (100 * minutes) / (24 * 60) + "%";
const hours = Array.from({ length: 24 }, (_, hour) => hour);
const slotMinutes = 15;
const slots = Array.from({ length: (24 * 60) / slotMinutes }, (_, index) => {
  const minutes = index * slotMinutes;
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return {
    minutes,
    label: String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0"),
  };
});
type Schedule = CalendarRange & { trigger: HTMLButtonElement; day?: number };

function slotRange(day: Date, origin: number, offset: number) {
  const limit = Math.max(0, Math.min(1440, origin + offset));
  const top = Math.min(origin, limit);
  const bottom = Math.max(origin, limit);
  return { start: dayOf(day).setMinutes(top), end: dayOf(day).setMinutes(bottom) };
}

function TimeSlots({
  day,
  range,
  selection,
  onSchedule,
}: {
  day: Date;
  range?: CalendarRange;
  selection: RefObject<HTMLDivElement | null>;
  onSchedule: (draft: Schedule) => void;
}) {
  const [focusedMinute, setFocusedMinute] = useState(9 * 60);
  const [preview, setPreview] = useState<CalendarRange>();
  const drag = useRef<{ offset: number; pointer: number } | null>(null);
  const visible = range ?? preview;
  const minuteOfDay = (stamp: number) => {
    const date = new Date(stamp);
    return stamp >= +dayOf(day, 1) ? 1440 : date.getHours() * 60 + date.getMinutes();
  };
  function draggedRange(event: PointerEvent<HTMLButtonElement>, minutes: number) {
    const start = drag.current;
    if (!start || event.pointerId !== start.pointer) return;
    const { top, height } = event.currentTarget.getBoundingClientRect();
    const distance = event.clientY - top - start.offset;
    const steps = Math.round(distance / height);
    if (!steps) return;
    const next = slotRange(day, minutes, steps * slotMinutes);
    if (next.end > next.start) return next;
  }
  return (
    <>
      {slots.map(({ minutes, label }) => (
        <button
          key={minutes}
          tabIndex={minutes === focusedMinute ? 0 : -1}
          aria-label={`Schedule ${fullDay.format(day)} at ${label}`}
          aria-keyshortcuts="ArrowUp ArrowDown Enter"
          className={cn(
            "min-h-0 touch-none outline-none select-none focus-visible:ring-2 focus-visible:ring-workspace-focus focus-visible:ring-inset",
            !visible && "hover:bg-accent focus-visible:bg-accent",
            (minutes + slotMinutes) % 60 === 0 &&
              minutes + slotMinutes < 1440 &&
              "border-b border-foreground/8",
          )}
          onFocus={() => setFocusedMinute(minutes)}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              drag.current = null;
              setPreview(undefined);
              return;
            }
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            const button = event.currentTarget;
            const next =
              event.key === "ArrowUp" ? button.previousElementSibling : button.nextElementSibling;
            if (next instanceof HTMLButtonElement && next.hasAttribute("aria-keyshortcuts"))
              next.focus();
          }}
          onPointerDown={(event) => {
            if (event.button !== 0 || !event.isPrimary) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = {
              pointer: event.pointerId,
              offset: event.clientY - event.currentTarget.getBoundingClientRect().top,
            };
          }}
          onPointerMove={(event) => {
            if (drag.current) setPreview(draggedRange(event, minutes));
          }}
          onLostPointerCapture={() => {
            drag.current = null;
            setPreview(undefined);
          }}
          onPointerUp={(event) => {
            const next = draggedRange(event, minutes);
            if (next) onSchedule({ ...next, day: +day, trigger: event.currentTarget });
          }}
          onClick={(event) => {
            if (event.detail === 0) {
              onSchedule({
                ...slotRange(day, minutes, slotMinutes),
                day: +day,
                trigger: event.currentTarget,
              });
            }
          }}
        />
      ))}
      {visible && (
        <div
          ref={range ? selection : undefined}
          className="pointer-events-none absolute inset-x-px z-2 truncate rounded-sm border-l-2 border-blue-500 bg-blue-200/90 px-1 text-[11px] leading-4 text-blue-950 tabular-nums ring-1 ring-blue-500 ring-inset dark:bg-blue-900/95 dark:text-blue-50"
          style={{
            top: dayPercent(minuteOfDay(visible.start)),
            bottom: dayPercent(1440 - minuteOfDay(visible.end)),
          }}
        >
          {timeRange(visible)}
        </div>
      )}
    </>
  );
}

function Navigation({ unit, move }: { unit: string; move: (step: number) => void }) {
  return (
    <div className="ml-auto flex">
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Previous ${unit}`}
        onClick={() => move(-1)}
      >
        <ChevronLeft />
      </Button>
      <Button variant="ghost" size="icon-sm" aria-label={`Next ${unit}`} onClick={() => move(1)}>
        <ChevronRight />
      </Button>
    </div>
  );
}

function revealDay(node: HTMLButtonElement | null) {
  node?.scrollIntoView({ inline: "nearest", block: "nearest" });
}

export function Calendar({
  header,
  appointment,
  account,
  backend,
}: {
  header: HTMLDivElement | null;
  appointment?: { id: string; start: number };
  account: string;
  backend: Backend;
}) {
  const weekKey = "horse.week." + account;
  const [workWeek, setWorkWeek] = useState(() => preference(weekKey) === "work");
  const [date, setDate] = useState(() => {
    const today = dayOf(new Date());
    return workWeek && weekend(today) ? monday(today) : today;
  });
  const [selected, setSelected] = useState<string>();
  const [scheduled, setScheduled] = useState<Date>();
  const scroller = useRef<HTMLDivElement>(null);
  const [twoWeeks, setTwoWeeks] = useState(false);
  useLayoutEffect(() => {
    const grid = scroller.current!;
    // Leave room for the hour labels, the gap and readable event titles.
    const minimum = 56 + 8 + (workWeek ? 10 * 120 : 14 * 100);
    const measure = () => setTwoWeeks(grid.offsetWidth >= minimum);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    return () => observer.disconnect();
  }, [workWeek]);

  const [secondWeek, setSecondWeek] = useState(false);
  const start = monday(twoWeeks && secondWeek ? dayOf(date, -7) : date);
  const days = calendarDays(start, workWeek, twoWeeks);
  const lastDay = days.at(-1)!;
  const weekRange = week.formatRange(start, lastDay);
  const first = monday(new Date(date.getFullYear(), date.getMonth(), 1));
  const { result, refresh, now, events } = useEvents(backend.calendarEvents, {
    start: Math.min(+first, +start),
    end: Math.max(+dayOf(first, 42), +dayOf(lastDay, 1)),
  });
  const today = dayOf(now);
  const active = events.filter((event) => !event.cancelled);
  const select = (day: Date, id?: string) => {
    setDate(dayOf(day));
    setSecondWeek(twoWeeks && +monday(day) === +dayOf(start, 7));
    if (weekend(day)) setWorkWeek(false);
    setSelected(id);
    setScheduled(undefined);
  };
  const moveWeek = (step: number) => {
    setDate(dayOf(date, step * 7));
    setSelected(undefined);
    setScheduled(undefined);
  };
  const [lastAppointment, setLastAppointment] = useState<typeof appointment>();
  if (appointment !== lastAppointment) {
    setLastAppointment(appointment);
    if (appointment) {
      select(new Date(appointment.start), appointment.id);
      refresh();
    }
  }
  const moveMonth = (step: number) => {
    const last = new Date(date.getFullYear(), date.getMonth() + step + 1, 0);
    select(new Date(last.getFullYear(), last.getMonth(), Math.min(last.getDate(), date.getDate())));
  };
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 7 * 64 - 12;
  }, []);
  const grid = { gridTemplateColumns: columnsFor(days) };
  const onScheduled = (day: Date) => {
    select(day);
    setScheduled(day);
    refresh();
  };
  const { dialog, gridProps } = useScheduling(backend, onScheduled);

  return (
    <section aria-label="Calendar" className="@container flex min-h-0 flex-1 flex-col">
      {header &&
        createPortal(
          <div
            aria-label="Calendar controls"
            role="group"
            className="flex min-w-0 flex-1 items-center self-stretch @min-[19rem]:gap-1"
          >
            <div className="electrobun-webkit-app-region-no-drag flex h-5 items-center @min-[12rem]:ml-3 @min-[12rem]:border-l @min-[12rem]:pl-2">
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label="Schedule a meeting"
                title="Schedule a meeting"
                onClick={({ currentTarget }) => {
                  const initial = dayOf(date);
                  initial.setHours(+date === +today ? now.getHours() + 1 : 9);
                  gridProps.setSchedule({
                    start: +initial,
                    end: +initial + 30 * 60_000,
                    trigger: currentTarget,
                  });
                }}
              >
                <CalendarPlus />
              </Button>
            </div>
            <h2 title={weekRange} className="truncate text-[13px] font-medium @max-[19rem]:sr-only">
              <span className="@max-[24rem]:sr-only">{weekRange}</span>
              <span aria-hidden className="@min-[24rem]:hidden">
                {shortWeek.format(start)} – {shortWeek.format(lastDay)}
              </span>
            </h2>
            <WindowDragSpace start={backend.startWindowDrag} />
            <div className="electrobun-webkit-app-region-no-drag flex h-5 shrink-0 items-center @min-[12rem]:mr-1.5 @min-[12rem]:border-r @min-[12rem]:pr-2.5">
              <ToggleGroup.Root
                type="single"
                aria-label="Week view"
                value={workWeek ? "work" : "whole"}
                onValueChange={(value) => {
                  if (!value) return;
                  if (value === "work" && weekend(date)) select(monday(date));
                  setWorkWeek(value === "work");
                  remember(weekKey, value);
                }}
                className="flex gap-px"
              >
                <ToggleGroup.Item value="work" aria-label="Work week" className="workspace-tab">
                  <span className="@max-[11rem]:hidden">
                    Work<span className="hidden @min-[30rem]:inline"> week</span>
                  </span>
                  <span className="@min-[11rem]:hidden">5d</span>
                </ToggleGroup.Item>
                <ToggleGroup.Item value="whole" aria-label="Whole week" className="workspace-tab">
                  <span className="@max-[11rem]:hidden">
                    Whole<span className="hidden @min-[30rem]:inline"> week</span>
                  </span>
                  <span className="@min-[11rem]:hidden">7d</span>
                </ToggleGroup.Item>
              </ToggleGroup.Root>
            </div>
          </div>,
          header,
        )}
      <div className="flex min-h-0 flex-1">
        <aside className="flex w-[clamp(14rem,32vw,20rem)] shrink-0 flex-col overflow-hidden">
          <div className="scroll-fade flex min-h-0 flex-1 flex-col overflow-y-auto">
            <nav
              aria-label="Monthly calendar"
              className="shrink-0 px-2 pt-2 pb-4 @min-[56rem]:px-4"
            >
              <div className="mb-2 flex items-center gap-1 @min-[56rem]:gap-2">
                <h2 className="truncate text-sm font-semibold">
                  <span className="@min-[56rem]:hidden">{shortMonth.format(date)}</span>
                  <span className="hidden @min-[56rem]:inline">{month.format(date)}</span>
                </h2>
                <Button
                  size="sm"
                  variant="ghost"
                  className="electrobun-webkit-app-region-no-drag px-2 text-xs"
                  onClick={() => select(today)}
                >
                  Today
                </Button>
                <Navigation unit="month" move={moveMonth} />
              </div>
              <div className="grid grid-cols-7 gap-y-1 text-center text-xs tabular-nums">
                {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((label) => (
                  <span key={label} className="text-muted-foreground mb-1">
                    {label}
                  </span>
                ))}
                {Array.from({ length: 42 }, (_, index) => {
                  const day = dayOf(first, index);
                  const count = eventsOn(active, day).length;
                  return (
                    <button
                      key={+day}
                      aria-label={fullDay.format(day)}
                      aria-pressed={+day === +date}
                      aria-current={+day === +today ? "date" : undefined}
                      className={cn(
                        "hover:bg-foreground/5 aria-pressed:bg-primary aria-pressed:text-primary-foreground relative mx-auto size-7 rounded-full @min-[56rem]:size-8 outline-none focus-visible:ring-2 focus-visible:ring-workspace-focus",
                        day.getMonth() !== date.getMonth() && "text-muted-foreground",
                        +day === +today && "bg-foreground/10 font-bold",
                      )}
                      onClick={() => select(day)}
                    >
                      {day.getDate()}
                      {count > 0 && (
                        <span className="absolute bottom-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-current" />
                      )}
                    </button>
                  );
                })}
              </div>
            </nav>
            <DayTimeline
              backend={backend}
              onResponded={refresh}
              date={date}
              now={now}
              loading={!result}
              events={eventsOn(active, date)}
              selected={selected}
              scheduled={scheduled}
              onScheduled={onScheduled}
            />
          </div>
          <CalendarMeetings resizable />
        </aside>
        <div className="workspace-pane relative mr-2 flex min-w-0 flex-1 flex-col">
          {result?.error && (
            <div
              role="alert"
              className="text-destructive flex items-center gap-2 px-5 pb-2 text-sm"
            >
              {result.error}
              <Button size="xs" variant="outline" onClick={refresh}>
                Retry
              </Button>
            </div>
          )}
          <div className="pointer-events-none absolute top-1/2 right-2 left-16 z-20 flex -translate-y-1/2 justify-between">
            <Button
              variant="secondary"
              size="icon-sm"
              className="pointer-events-auto rounded-full shadow-sm"
              aria-label="Previous week"
              title="Previous week"
              onClick={() => moveWeek(-1)}
            >
              <ArrowLeft />
            </Button>
            <Button
              variant="secondary"
              size="icon-sm"
              className="pointer-events-auto rounded-full shadow-sm"
              aria-label="Next week"
              title="Next week"
              onClick={() => moveWeek(1)}
            >
              <ArrowRight />
            </Button>
          </div>
          <div className="relative flex min-h-0 flex-1 flex-col">
            {twoWeeks && <div aria-hidden className="calendar-week-gap" />}
            <div
              ref={scroller}
              aria-label="Weekly calendar"
              aria-busy={!result}
              className={cn(
                "scroll-fade min-h-0 flex-1 scroll-pl-14 overflow-auto [--fade-top:0px]!",
                twoWeeks && "[scrollbar-gutter:stable_both-edges]",
              )}
            >
              <div className="min-w-[35rem]">
                <div className="bg-card sticky top-0 z-10 grid" style={grid}>
                  <span className="bg-card sticky left-0 z-10 after:absolute after:inset-x-0 after:top-full after:h-3 after:bg-linear-to-b after:from-card after:to-transparent after:pointer-events-none" />
                  {twoWeeks && <span aria-hidden className="row-start-1 [grid-column:gap]" />}
                  {days.map((day) => (
                    <button
                      key={+day}
                      ref={+day === +date ? revealDay : undefined}
                      aria-label={fullDay.format(day)}
                      aria-pressed={+day === +date}
                      className="hover:bg-foreground/5 aria-pressed:bg-foreground/3 flex flex-wrap items-center justify-center gap-1 rounded-t-lg py-2 text-xs focus-visible:ring-2 focus-visible:ring-workspace-focus focus-visible:ring-inset outline-none"
                      onClick={() => select(day)}
                    >
                      <span className="text-muted-foreground">{shortDay.format(day)}</span>
                      <span
                        className={cn(
                          "grid size-7 place-items-center rounded-full text-sm font-semibold",
                          +day === +today && "bg-primary text-primary-foreground",
                        )}
                      >
                        {day.getDate()}
                      </span>
                      {twoWeeks && (day.getDay() === 1 || day.getDate() === 1) && (
                        <span className="text-muted-foreground">{monthName.format(day)}</span>
                      )}
                    </button>
                  ))}
                </div>
                <TimeGrid
                  backend={backend}
                  onResponded={refresh}
                  days={days}
                  now={now}
                  date={date}
                  events={events}
                  selected={selected}
                  select={select}
                  {...gridProps}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
      {dialog}
    </section>
  );
}

type CalendarBackend = Pick<
  Backend,
  "calendarDetails" | "respondToEvent" | "calendarGuests" | "scheduleMeeting" | "calendarEvents"
>;

function useScheduling(backend: CalendarBackend, onScheduled: (day: Date) => void) {
  const selection = useRef<HTMLDivElement>(null);
  const [schedule, setSchedule] = useState<Schedule>();
  const dialog = schedule && (
    <ScheduleMeeting
      anchor={schedule.day === undefined ? { current: schedule.trigger } : selection}
      fromGrid={schedule.day !== undefined}
      initial={schedule}
      backend={backend}
      returnFocus={() => schedule.trigger.focus({ preventScroll: true })}
      onClose={() => setSchedule(undefined)}
      onScheduled={(day) => {
        onScheduled(day);
        setSchedule(undefined);
      }}
    />
  );
  return { dialog, gridProps: { selection, schedule, setSchedule } };
}

function columnsFor(days: Date[]) {
  const split = days.length > 7;
  const columns = `repeat(${split ? days.length / 2 : days.length}, minmax(0, 1fr))`;
  return split ? `3.5rem ${columns} [gap] 0.5rem ${columns}` : `3.5rem ${columns}`;
}

function TimeGrid({
  backend,
  onResponded,
  days,
  now,
  date,
  selected,
  select,
  events,
  selection,
  schedule,
  setSchedule,
}: {
  backend: CalendarBackend;
  onResponded: () => void;
  days: Date[];
  now: Date;
  date?: Date;
  selected?: string;
  select?: (day: Date, id?: string) => void;
  events: CalendarEvent[];
} & ReturnType<typeof useScheduling>["gridProps"]) {
  const today = dayOf(now);
  const currentTime = dayPercent(now.getHours() * 60 + now.getMinutes());
  return (
    <div
      className={cn("relative grid", date && "[&_button]:scroll-mt-12")}
      style={{ gridTemplateColumns: columnsFor(days) }}
    >
      <div
        aria-hidden="true"
        className={cn(
          "text-muted-foreground text-right text-[11px] tabular-nums",
          date && "bg-card sticky left-0 z-3",
        )}
      >
        {hours.map((hour) => (
          <div key={hour} className="h-16 -translate-y-2 pr-2">
            {hour > 0 && String(hour).padStart(2, "0") + ":00"}
          </div>
        ))}
      </div>
      {days.length > 7 && <span aria-hidden className="row-start-1 [grid-column:gap]" />}
      {days.map((day) => (
        <div
          key={+day}
          className={cn(
            "relative grid auto-rows-fr overflow-hidden border-l border-foreground/8",
            date && +day === +date && "bg-foreground/3",
          )}
        >
          <TimeSlots
            day={day}
            selection={selection}
            range={schedule?.day === +day ? schedule : undefined}
            onSchedule={(draft) => {
              select?.(day);
              setSchedule(draft);
            }}
          />
          {dayLayout(events, day).map(({ event, top, bottom, column, columns }) => {
            const block = (
              <button
                key={event.id}
                title={event.title + " · " + timeRange(event)}
                disabled={event.cancelled}
                aria-pressed={select ? selected === event.id : undefined}
                className={cn(
                  "@container absolute flex flex-col overflow-hidden rounded-sm border-l-2 border-blue-500 bg-blue-100 px-1.5 text-left text-xs leading-[15px] text-blue-950 hover:brightness-95 ring-blue-500 ring-inset aria-pressed:ring-2 data-[state=open]:ring-2 dark:bg-blue-950 dark:text-blue-100",
                  bottom - top < 30 ? "justify-center" : "pt-px",
                  event.cancelled && "line-through opacity-60",
                )}
                style={{
                  top: dayPercent(top),
                  height: `calc(${dayPercent(bottom - top)} - 1px)`,
                  left: `calc(${(column * 100) / columns}% + 1px)`,
                  width: `calc(${100 / columns}% - 2px)`,
                }}
                onClick={() => select?.(day, event.id)}
                onContextMenu={(e) => {
                  const button = e.currentTarget;
                  showContextMenu(e, [
                    !event.cancelled && {
                      label: "Open event",
                      run: () => button.click(),
                    },
                    "separator",
                    ...eventCopyItems(event),
                  ]);
                }}
              >
                <span
                  className={cn(
                    "w-full shrink-0 font-medium",
                    bottom - top >= 45 ? "line-clamp-2 wrap-anywhere" : "truncate",
                  )}
                >
                  {event.title}
                </span>
                {bottom - top >= 30 && (
                  <span className="w-full truncate text-[11px] opacity-75">
                    {time.format(event.start)}
                    <span className="hidden @min-[5rem]:inline"> – {time.format(event.end)}</span>
                  </span>
                )}
              </button>
            );
            if (event.cancelled) return block;
            return (
              <EventPopover
                key={event.id}
                event={event}
                backend={backend}
                onResponded={onResponded}
              >
                {block}
              </EventPopover>
            );
          })}
          {+day === +today && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 border-t border-red-500 before:absolute before:-top-1 before:size-2 before:rounded-full before:bg-red-500"
              style={{ top: currentTime }}
            />
          )}
        </div>
      ))}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 col-start-2 -col-end-1 border-t border-red-500/60"
        style={{ top: currentTime }}
      />
    </div>
  );
}

function DayTimeline({
  backend,
  onResponded,
  date,
  now,
  loading,
  events,
  selected,
  scheduled,
  onScheduled,
}: {
  backend: CalendarBackend;
  onResponded: () => void;
  date: Date;
  now: Date;
  loading: boolean;
  events: CalendarEvent[];
  selected?: string;
  scheduled?: Date;
  onScheduled: (day: Date) => void;
}) {
  const { dialog, gridProps } = useScheduling(backend, onScheduled);
  const scroller = useRef<HTMLDivElement>(null);
  const dayStart = +date;
  const today = dayStart === +dayOf(now);
  const target =
    scheduled?.getTime() ??
    events.find((event) => event.id === selected)?.start ??
    (today ? undefined : events[0]?.start);
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const anchor = target !== undefined ? new Date(Math.max(dayStart, target)) : new Date();
    const hour = !today && target === undefined ? 9 : anchor.getHours() + anchor.getMinutes() / 60;
    node.scrollTop = hour * 64 - Math.min(128, node.clientHeight / 3);
  }, [dayStart, target, today]);
  return (
    <section
      aria-label="Daily timeline"
      aria-description={fullDay.format(date)}
      className="mr-2 flex min-h-48 flex-1 flex-col"
    >
      {scheduled && (
        <p role="status" className="px-3 py-2 text-xs">
          Scheduled for {scheduled.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
        </p>
      )}
      <div ref={scroller} aria-busy={loading} className="scroll-fade min-h-0 flex-1 overflow-auto">
        <TimeGrid
          backend={backend}
          onResponded={onResponded}
          days={[date]}
          now={now}
          events={events}
          {...gridProps}
        />
      </div>
      {dialog}
    </section>
  );
}
