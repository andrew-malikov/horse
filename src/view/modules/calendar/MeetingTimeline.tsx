import { format } from "date-fns";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  GripHorizontal,
  Minus,
  Plus,
} from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import { calendarDays, dayLayout, dayOf, monday, type CalendarRange } from "@domain/calendar";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { ScheduleInput } from "../Scheduling";
import { timeRange } from "./AgendaItem";
import { useEvents } from "./useEvents";

const step = 15;
const minute = 60_000;
const hours = Array.from({ length: 24 }, (_, hour) => hour);
const minutes = (date: Date) => date.getHours() * 60 + date.getMinutes();

function move(range: CalendarRange, start: number) {
  return { start, end: range.end > range.start ? start + (range.end - range.start) : range.end };
}

export function MeetingTimeline({
  backend,
  range,
  title,
  onChange,
}: {
  backend: Pick<Backend, "calendarEvents">;
  range: CalendarRange;
  title: string;
  onChange: (range: CalendarRange) => void;
}) {
  const [dates, setDates] = useState(false);
  const { start, end } = range;
  const day = new Date(start);
  const first = monday(day);
  const { result, now } = useEvents(backend.calendarEvents, {
    start: +first,
    end: +dayOf(first, 7),
  });
  const events = result?.events.filter((event) => !event.cancelled) ?? [];
  const conflict = events.find((event) => event.start < end && event.end > start);
  const top = minutes(day);
  const nextDay = end >= +dayOf(day, 1);
  const bottom = nextDay ? 1440 : minutes(new Date(end));
  const track = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; y: number; resize: boolean; range: CalendarRange } | null>(
    null,
  );

  useLayoutEffect(() => {
    if (!drag.current && track.current) track.current.scrollTop = minutes(new Date(start)) - 50;
  }, [start]);

  function chooseDay(date: Date) {
    onChange(move(range, date.setHours(day.getHours(), day.getMinutes())));
  }
  function shift(delta: number) {
    onChange(move(range, start + delta * minute));
  }
  return (
    <>
      <div className="flex items-center gap-0.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Previous week"
          onClick={() => chooseDay(dayOf(day, -7))}
        >
          <ChevronLeft />
        </Button>
        {calendarDays(first, false, false).map((date) => (
          <button
            key={+date}
            type="button"
            aria-label={format(date, "EEEE, MMMM d")}
            aria-pressed={+date === +dayOf(day)}
            className="hover:bg-foreground/5 aria-pressed:bg-primary aria-pressed:text-primary-foreground flex h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg font-medium tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-workspace-focus"
            onClick={() => chooseDay(date)}
          >
            <span className="text-[11px] opacity-70">{format(date, "EEEEEE")}</span>
            {date.getDate()}
          </button>
        ))}
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Next week"
          onClick={() => chooseDay(dayOf(day, 7))}
        >
          <ChevronRight />
        </Button>
      </div>
      <div
        ref={track}
        className="bg-foreground/6 h-44 overflow-y-auto overscroll-contain rounded-lg py-2 pr-2.5 pl-12 tabular-nums [scrollbar-width:thin]"
        aria-label="Meeting timeline"
        aria-busy={!result}
      >
        {/* One CSS pixel per wall-clock minute, matching the calendar's local day layout. */}
        <div
          className="relative h-[1440px] cursor-crosshair select-none"
          onClick={(event) => {
            if (event.target !== event.currentTarget) return;
            const offset = event.clientY - event.currentTarget.getBoundingClientRect().top;
            onChange(
              move(
                range,
                dayOf(day).setMinutes(Math.min(1440 - step, Math.round(offset / step) * step)),
              ),
            );
          }}
        >
          {hours.map((hour) => (
            <div
              key={hour}
              className="pointer-events-none absolute inset-x-0 h-[30px] border-t border-b border-foreground/8 [border-bottom-style:dashed]"
              style={{ top: hour * 60 }}
            >
              <span className="text-muted-foreground absolute right-full mr-2 -translate-y-1/2 text-[11px]">
                {String(hour).padStart(2, "0")}:00
              </span>
            </div>
          ))}
          {dayLayout(events, day).map(
            ({ event, top: eventTop, bottom: eventBottom, column, columns }) => (
              <div
                key={event.id}
                className="pointer-events-none absolute truncate rounded-md border-l-2 border-foreground/30 bg-foreground/8 px-2 text-[11px] leading-4"
                style={{
                  top: eventTop,
                  height: eventBottom - eventTop - 1,
                  left: (column * 100) / columns + "%",
                  width: 100 / columns + "%",
                }}
              >
                {event.title}
              </div>
            ),
          )}
          {+dayOf(now) === +dayOf(day) && (
            <div
              className="pointer-events-none absolute inset-x-0 border-t border-red-400"
              style={{ top: minutes(now) }}
            />
          )}
          <div
            role="slider"
            tabIndex={0}
            aria-label="Meeting start"
            aria-orientation="vertical"
            aria-valuemin={0}
            aria-valuemax={1439}
            aria-valuenow={top}
            aria-valuetext={format(start, "HH:mm")}
            className="absolute inset-x-0 flex touch-none cursor-grab items-center gap-1.5 rounded-md bg-blue-100 px-2 text-xs font-medium text-blue-800 ring-1 ring-blue-400 outline-none focus-visible:ring-2 focus-visible:ring-workspace-focus active:cursor-grabbing dark:bg-blue-950 dark:text-blue-200"
            style={{ top, height: Math.max(22, end > start ? bottom - top : 0) }}
            onKeyDown={(event) => {
              if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
              event.preventDefault();
              shift(event.key === "ArrowUp" ? -step : step);
            }}
            onPointerDown={(event) => {
              if (event.button !== 0 || !event.isPrimary) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              drag.current = {
                pointer: event.pointerId,
                y: event.clientY,
                resize:
                  event.target instanceof HTMLElement && event.target.hasAttribute("data-resize"),
                range,
              };
            }}
            onPointerMove={(event) => {
              const origin = drag.current;
              if (!origin || event.pointerId !== origin.pointer) return;
              const delta = Math.round((event.clientY - origin.y) / step) * step;
              if (delta === 0) {
                onChange(origin.range);
                return;
              }
              if (origin.resize) {
                onChange({
                  start,
                  end: Math.max(start + step * minute, origin.range.end + delta * minute),
                });
              } else {
                const date = new Date(origin.range.start);
                const offset = Math.max(0, Math.min(1440 - step, minutes(date) + delta));
                onChange(move(origin.range, dayOf(date).setMinutes(offset)));
              }
            }}
            onLostPointerCapture={() => {
              drag.current = null;
            }}
          >
            <GripHorizontal className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate">{title.trim() || "New meeting"}</span>
            <span className="whitespace-nowrap">{timeRange(range)}</span>
            <span
              data-resize
              title="Drag to change duration"
              className="absolute inset-x-1/4 -bottom-1 grid h-3 cursor-ns-resize place-items-center after:h-0.75 after:w-7 after:rounded-full after:bg-blue-400"
            />
          </div>
        </div>
      </div>
      {conflict && end > start && (
        <p role="status" className="truncate px-2 text-xs text-amber-700 dark:text-amber-400">
          Overlaps {conflict.title} · {timeRange(conflict)}
        </p>
      )}
      {result?.error && (
        <p role="status" className="text-muted-foreground px-2 text-xs">
          Couldn’t load other meetings.
        </p>
      )}
      <div className="flex flex-wrap items-center gap-1">
        <Button
          type="button"
          aria-expanded={dates}
          aria-label="Meeting dates"
          variant="ghost"
          size="xs"
          className="mr-auto h-8 max-[350px]:px-1!"
          onClick={() => setDates(!dates)}
        >
          {format(start, "MMM d")}
          {+dayOf(day) !== +dayOf(new Date(end)) && " – " + format(end, "MMM d")}
          <ChevronDown />
        </Button>
        <div className="flex items-center gap-1">
          <ScheduleInput
            type="time"
            label="Starts"
            value={start}
            onChange={(value) => onChange(move(range, value))}
          />
          <ArrowRight className="text-muted-foreground size-3.5" />
          <ScheduleInput
            type="time"
            label="Ends"
            value={end}
            onChange={(value) => onChange({ start, end: value })}
          />
        </div>
        <div className="text-muted-foreground ml-auto flex">
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label="15 minutes earlier"
            onClick={() => shift(-step)}
          >
            <Minus />
          </Button>
          <Button
            type="button"
            size="icon-xs"
            variant="ghost"
            aria-label="15 minutes later"
            onClick={() => shift(step)}
          >
            <Plus />
          </Button>
        </div>
      </div>
      {dates && (
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-xs">
            Start date
            <ScheduleInput
              type="date"
              label="Start date"
              value={start}
              onChange={(value) => onChange(move(range, value))}
            />
          </label>
          <label className="grid gap-1 text-xs">
            End date
            <ScheduleInput
              type="date"
              label="End date"
              value={end}
              onChange={(value) => onChange({ start, end: value })}
            />
          </label>
        </div>
      )}
    </>
  );
}
