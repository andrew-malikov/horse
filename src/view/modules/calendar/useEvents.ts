import { useCallback, useEffect, useState } from "react";
import { dayOf, type CalendarEvent, type CalendarRange } from "@domain/calendar";
import type { Backend } from "@view/backend";

export function useEvents(calendarEvents: Backend["calendarEvents"], range?: CalendarRange) {
  const [result, setResult] = useState<{
    start: number;
    end: number;
    events: CalendarEvent[];
    error?: string;
  }>();
  const [now, setNow] = useState(() => new Date());
  const refresh = useCallback(() => setNow(new Date()), []);

  const start = range?.start ?? +dayOf(now);
  const end = range?.end ?? +dayOf(now, 7);

  useEffect(() => {
    let current = true;
    void calendarEvents({ start, end }).then(
      (events) => {
        if (current)
          setResult({ start, end, events: events.toSorted((a, b) => a.start - b.start) });
      },
      (error) => {
        if (current)
          setResult((last) => ({
            start,
            end,
            events: last?.start === start ? last.events : [],
            error: String(error),
          }));
      },
    );
    window.addEventListener("focus", refresh);
    const timer = window.setTimeout(refresh, 60_000 - (now.getTime() % 60_000));
    return () => {
      current = false;
      window.removeEventListener("focus", refresh);
      window.clearTimeout(timer);
    };
  }, [calendarEvents, start, end, now, refresh]);

  // Keep overlapping days mounted while a week straddling two months reloads.
  return {
    result: result?.start === start && result.end === end ? result : undefined,
    events: result?.events ?? [],
    refresh,
    now,
  };
}
