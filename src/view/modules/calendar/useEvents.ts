import { useCallback, useEffect, useState } from "react";
import { dayOf, type CalendarEvent } from "@domain/calendar";
import type { Backend } from "@view/backend";

export function useEvents(calendarEvents: Backend["calendarEvents"], monthStart?: number) {
  const [result, setResult] = useState<{
    start: number;
    end: number;
    events: CalendarEvent[];
    error?: string;
  }>();
  const [now, setNow] = useState(() => new Date());
  const refresh = useCallback(() => setNow(new Date()), []);

  const start = monthStart ?? dayOf(now).getTime();
  const days = monthStart === undefined ? 7 : 42;

  useEffect(() => {
    let current = true;
    const end = dayOf(new Date(start), days).getTime();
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
  }, [calendarEvents, start, days, now, refresh]);

  // Keep overlapping days mounted while a week straddling two months reloads.
  return {
    result: result?.start === start ? result : undefined,
    events: result?.events ?? [],
    refresh,
    now,
  };
}
