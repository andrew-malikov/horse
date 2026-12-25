import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CalendarPlus,
} from "lucide-react";
import { ToggleGroup } from "radix-ui";
import { type RefObject, type PointerEvent, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import {
  dayLayout,
  dayOf,
  eventsOn,
  monday,
  type CalendarEvent,
  type CalendarRange,
} from "@domain/calendar";
import { WindowDragSpace } from "@view/WindowDragSpace";
import type { Backend } from "@view/backend";
import { Popover, PopoverTrigger, PopoverContent } from "@view/components/ui/popover";
import { Button } from "@view/components/ui/button";
import { preference, remember } from "@view/preferences";
import { cn } from "@view/lib/tw";
import { CalendarMeetings } from "@view/modules/meetings/Meeting";
import { showContextMenu } from "@view/components/ui/context-menu";
import { AgendaItem, eventCopyItems, time, timeRange } from "./AgendaItem";
import { useEvents } from "./useEvents";
import { ScheduleMeeting } from "./ScheduleMeeting";

const shortDay = new Intl.DateTimeFormat("en", { weekday: "short" });
const fullDay = new Intl.DateTimeFormat("en", { weekday: "long", month: "long", day: "numeric" });
const month = new Intl.DateTimeFormat("en", { month: "long", year: "numeric" });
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
            "min-h-0 touch-none outline-none select-none focus-visible:ring-1 focus-visible:ring-inset",
            !visible && "hover:bg-accent focus-visible:bg-accent",
            (minutes + slotMinutes) % 60 === 0 && minutes + slotMinutes < 1440 && "border-b",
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
    <div className="flex">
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

export function Calendar({
  appointment,
  account,
  backend,
  header,
  sidebar,
}: {
  appointment?: { id: string; start: number };
  account: string;
  backend: Backend;
  header: HTMLDivElement | null;
  sidebar: HTMLDivElement | null;
}) {
  const weekKey = "horse.week." + account;
  const [workWeek, setWorkWeek] = useState(() => preference(weekKey) === "work");
  const [date, setDate] = useState(() => {
    const today = dayOf(new Date());
    return workWeek && weekend(today) ? monday(today) : today;
  });
  const [selected, setSelected] = useState<string>();
  const [timeline, setTimeline] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const selectedItem = useRef<HTMLElement>(null);
  const first = monday(new Date(date.getFullYear(), date.getMonth(), 1));
  const { result, refresh, now } = useEvents(backend.calendarEvents, first.getTime());
  const today = dayOf(now);
  const events = result?.events ?? [];
  const start = monday(date);
  const days = Array.from({ length: workWeek ? 5 : 7 }, (_, index) => dayOf(start, index));
  const weekRange = week.formatRange(start, days.at(-1)!);
  const active = events.filter((event) => !event.cancelled);
  const agenda = eventsOn(active, date);
  const select = (day: Date, id?: string) => {
    setDate(dayOf(day));
    if (weekend(day)) setWorkWeek(false);
    setSelected(id);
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
  const selectedId = agenda.find((event) => event.id === selected)?.id;
  useLayoutEffect(() => {
    if (selectedId) selectedItem.current?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);
  const grid = { gridTemplateColumns: columnsFor(days) };
  const { scheduleButton, dialog, gridProps } = useScheduling(backend, date, now, (day) => {
    select(day);
    refresh();
  });

  return (
    <section
      aria-label="Calendar"
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      {header &&
        createPortal(
          <div
            aria-label="Calendar controls"
            role="group"
            className="mx-2 flex min-w-0 items-center gap-1.5 @min-[45rem]:gap-2"
          >
            <h2 title={weekRange} className="min-w-0 truncate text-xs @min-[45rem]:text-sm">
              {weekRange}
            </h2>
            <Button
              size="sm"
              variant="ghost"
              aria-label="Today"
              title="Today"
              className="electrobun-webkit-app-region-no-drag px-2 text-xs"
              onClick={() => select(today)}
            >
              <CalendarDays className="@min-[38rem]:hidden" />
              <span className="hidden @min-[38rem]:inline">Today</span>
            </Button>
            <WindowDragSpace start={backend.startWindowDrag} />
            <div className="electrobun-webkit-app-region-no-drag bg-muted ml-auto flex shrink-0 items-center rounded-md p-0.5">
              <ToggleGroup.Root
                type="single"
                aria-label="Week view"
                value={workWeek ? "work" : "whole"}
                onValueChange={(value) => {
                  if (!value) return;
                  if (value === "work" && weekend(date)) select(start);
                  setWorkWeek(value === "work");
                  remember(weekKey, value);
                }}
                className="flex text-xs font-medium"
              >
                <ToggleGroup.Item
                  value="work"
                  aria-label="Work week"
                  className="data-[state=on]:bg-background text-muted-foreground data-[state=on]:text-foreground rounded-md px-1.5 py-1"
                >
                  Work<span className="hidden @min-[38rem]:inline"> week</span>
                </ToggleGroup.Item>
                <ToggleGroup.Item
                  value="whole"
                  aria-label="Whole week"
                  className="data-[state=on]:bg-background text-muted-foreground data-[state=on]:text-foreground rounded-md px-1.5 py-1"
                >
                  Whole<span className="hidden @min-[38rem]:inline"> week</span>
                </ToggleGroup.Item>
              </ToggleGroup.Root>
            </div>
            {scheduleButton}
          </div>,
          header,
        )}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-r-xl border-y border-r">
        {result?.error && (
          <div role="alert" className="text-destructive flex items-center gap-2 px-5 pb-2 text-sm">
            {result.error}
            <Button size="xs" variant="outline" onClick={refresh}>
              Retry
            </Button>
          </div>
        )}
        <div className="pointer-events-none absolute top-1/2 right-2 left-16 z-20 flex -translate-y-1/2 justify-between">
          <Button
            variant="outline"
            size="icon-sm"
            className="pointer-events-auto rounded-full shadow-md"
            aria-label="Previous week"
            title="Previous week"
            onClick={() => select(dayOf(date, -7))}
          >
            <ArrowLeft />
          </Button>
          <Button
            variant="outline"
            size="icon-sm"
            className="pointer-events-auto rounded-full shadow-md"
            aria-label="Next week"
            title="Next week"
            onClick={() => select(dayOf(date, 7))}
          >
            <ArrowRight />
          </Button>
        </div>
        <div
          ref={scroller}
          aria-label="Weekly calendar"
          aria-busy={!result}
          className="scroll-fade min-h-0 flex-1 scroll-pt-12 overflow-auto [--fade-top:0px]!"
        >
          <div className="min-w-[35rem]">
            <div className="bg-background sticky top-0 z-10 grid border-b" style={grid}>
              <span />
              {days.map((day) => (
                <button
                  key={+day}
                  aria-label={fullDay.format(day)}
                  aria-pressed={+day === +date}
                  className="hover:bg-muted aria-pressed:bg-muted flex flex-wrap items-center justify-center gap-1 border-l py-2 text-xs"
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
                </button>
              ))}
            </div>
            <TimeGrid
              backend={backend}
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
      {sidebar &&
        createPortal(
          <>
            <Button
              size="sm"
              variant="ghost"
              aria-pressed={timeline}
              onClick={() => setTimeline(!timeline)}
            >
              {timeline ? "Monthly calendar" : "Today's timeline"}
            </Button>
            {timeline ? (
              <TodayCalendar backend={backend} />
            ) : (
              <div className="scroll-fade flex min-h-0 flex-1 flex-col overflow-y-auto">
                <nav aria-label="Monthly calendar" className="shrink-0 px-4 pt-2 pb-4">
                  <div className="mb-2 flex items-center justify-between text-sm font-semibold">
                    {month.format(date)}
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
                            "hover:bg-sidebar-accent aria-pressed:bg-primary aria-pressed:text-primary-foreground relative mx-auto size-8 rounded-full",
                            day.getMonth() !== date.getMonth() && "text-muted-foreground",
                            +day === +today && "ring-ring ring-1 ring-inset",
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
                <section key={+date} aria-label="Daily agenda" className="shrink-0 p-3 text-sm">
                  <h3 className="px-1 pt-1 pb-3 font-semibold">{fullDay.format(date)}</h3>
                  {!result && (
                    <p role="status" className="text-muted-foreground px-1">
                      Loading meetings…
                    </p>
                  )}
                  {result && !result.error && !agenda.length && (
                    <p className="text-muted-foreground px-1">No meetings</p>
                  )}
                  {agenda.map((event) => (
                    <article
                      key={event.id}
                      ref={selected === event.id ? selectedItem : undefined}
                      className={cn(
                        "mb-2 rounded-lg p-2",
                        selected === event.id && "bg-sidebar-accent",
                      )}
                    >
                      <AgendaItem event={event} details={backend.calendarDetails} />
                    </article>
                  ))}
                </section>
              </div>
            )}
            <CalendarMeetings resizable />
          </>,
          sidebar,
        )}
      {dialog}
    </section>
  );
}

type CalendarBackend = Pick<
  Backend,
  "calendarEvents" | "calendarDetails" | "calendarGuests" | "scheduleMeeting"
>;

function useScheduling(
  backend: CalendarBackend,
  date: Date,
  now: Date,
  onScheduled: (day: Date) => void,
) {
  const selection = useRef<HTMLDivElement>(null);
  const [schedule, setSchedule] = useState<Schedule>();
  const today = dayOf(now);
  const scheduleButton = (
    <Button
      size="icon-sm"
      variant="ghost"
      aria-label="Schedule a meeting"
      title="Schedule a meeting"
      className="electrobun-webkit-app-region-no-drag"
      onClick={({ currentTarget }) => {
        const initial = dayOf(date);
        initial.setHours(+date === +today ? now.getHours() + 1 : 9);
        setSchedule({
          start: +initial,
          end: +initial + 30 * 60_000,
          trigger: currentTarget,
        });
      }}
    >
      <CalendarPlus />
    </Button>
  );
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
  return { scheduleButton, dialog, gridProps: { selection, schedule, setSchedule } };
}

const columnsFor = (days: Date[]) => `3.5rem repeat(${days.length}, minmax(0, 1fr))`;

function TimeGrid({
  backend,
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
  days: Date[];
  now: Date;
  date?: Date;
  selected?: string;
  select?: (day: Date, id?: string) => void;
  events: CalendarEvent[];
} & ReturnType<typeof useScheduling>["gridProps"]) {
  const today = dayOf(now);
  return (
    <div className="grid" style={{ gridTemplateColumns: columnsFor(days) }}>
      <div aria-hidden="true" className="text-muted-foreground text-right text-[11px] tabular-nums">
        {hours.map((hour) => (
          <div key={hour} className="h-16 -translate-y-2 pr-2">
            {hour > 0 && String(hour).padStart(2, "0") + ":00"}
          </div>
        ))}
      </div>
      {days.map((day) => (
        <div
          key={+day}
          className={cn(
            "relative grid auto-rows-fr overflow-hidden",
            date ? "border-l" : "pl-px",
            date && +day === +date && "bg-muted/35",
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
                disabled={!select && event.cancelled}
                aria-pressed={select ? selected === event.id : undefined}
                className={cn(
                  "@container absolute flex flex-col overflow-hidden rounded-sm border-l-2 border-blue-500 bg-blue-100 px-1.5 text-left text-xs leading-[15px] text-blue-950 hover:brightness-95 aria-pressed:ring-2 aria-pressed:ring-blue-500 aria-pressed:ring-inset dark:bg-blue-950 dark:text-blue-100",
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
                      label: select ? "Show in agenda" : "Open event",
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
            if (select || event.cancelled) return block;
            return (
              <Popover key={event.id}>
                <PopoverTrigger asChild>{block}</PopoverTrigger>
                <PopoverContent
                  side="left"
                  aria-label={event.title}
                  className="max-h-[70dvh] overflow-y-auto text-sm"
                >
                  <AgendaItem event={event} details={backend.calendarDetails} />
                </PopoverContent>
              </Popover>
            );
          })}
          {+day === +today && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 border-t border-red-500 before:absolute before:-top-1 before:size-2 before:rounded-full before:bg-red-500"
              style={{ top: dayPercent(now.getHours() * 60 + now.getMinutes()) }}
            />
          )}
        </div>
      ))}
    </div>
  );
}

export function TodayCalendar({ backend }: { backend: CalendarBackend }) {
  const { result, now, refresh } = useEvents(backend.calendarEvents);
  const today = dayOf(now);
  const [scheduled, setScheduled] = useState<Date>();
  const { scheduleButton, dialog, gridProps } = useScheduling(backend, today, now, (day) => {
    setScheduled(day);
    refresh();
  });
  const scroller = useRef<HTMLDivElement>(null);
  const dayStart = +today;
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    const target = scheduled && +dayOf(scheduled) === dayStart ? scheduled : new Date();
    node.scrollTop =
      (target.getHours() + target.getMinutes() / 60) * 64 - Math.min(128, node.clientHeight / 3);
  }, [dayStart, scheduled]);
  return (
    <section aria-label="Today's calendar" className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center justify-between px-3 py-2">
        <h2 className="text-sm font-medium">{fullDay.format(today)}</h2>
        {scheduleButton}
      </header>
      {scheduled && (
        <p role="status" className="px-3 py-2 text-xs">
          Scheduled for {scheduled.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
        </p>
      )}
      {result?.error && (
        <div role="alert" className="text-destructive px-3 py-2 text-xs">
          {result.error}{" "}
          <Button size="xs" variant="outline" onClick={refresh}>
            Retry
          </Button>
        </div>
      )}
      <div className="relative min-h-0 flex-1 overflow-hidden after:pointer-events-none after:absolute after:inset-y-0 after:right-0 after:left-14 after:z-10 after:rounded-l-xl after:border-y after:border-l after:border-border after:ring-4 after:ring-background">
        <div ref={scroller} aria-busy={!result} className="scroll-fade h-full overflow-auto">
          <TimeGrid
            backend={backend}
            days={[today]}
            now={now}
            events={result?.events ?? []}
            {...gridProps}
          />
        </div>
      </div>
      {dialog}
    </section>
  );
}
