import { ChevronDown } from "lucide-react";
import { type RefObject, useRef } from "react";
import { agendaDays, dayOf, type CalendarEvent } from "@domain/calendar";
import type { Backend } from "@view/backend";
import { showContextMenu } from "@view/components/ui/context-menu";
import { SidebarGroupLabel, SidebarMenuButton } from "@view/components/ui/sidebar";
import { cn } from "@view/lib/tw";
import { AgendaItem, eventCopyItems, time, timeRange } from "./AgendaItem";

const weekday = new Intl.DateTimeFormat("en", { weekday: "long" });
const shortDate = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const fullDate = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});

export type AgendaSelection = { id: string; inline?: boolean };

type AgendaProps = {
  backend: Pick<Backend, "calendarDetails" | "respondToEvent">;
  onResponded: () => void;
  selected?: AgendaSelection;
  onSelect: (selection?: AgendaSelection) => void;
  now: Date;
};

function revealMeeting(node: HTMLElement | null) {
  if (!node) return;
  const past = node.closest("details");
  if (past) past.open = true;
  node.scrollIntoView({ block: "nearest" });
}

function AgendaMeeting({
  event,
  scheduled,
  backend,
  onResponded,
  selected,
  onSelect,
  now,
}: AgendaProps & { event: CalendarEvent; scheduled: boolean }) {
  const trigger = useRef<HTMLButtonElement>(null);
  const active = selected?.id === event.id;
  const expanded = active && !!selected.inline;
  const ongoing = event.start <= +now && event.end > +now;
  const overnight = event.end >= +dayOf(new Date(event.start), 1);
  const range = overnight
    ? `${fullDate.format(event.start)} ${time.format(event.start)} – ${fullDate.format(event.end)} ${time.format(event.end)}`
    : timeRange(event);
  const toggle = () => onSelect(expanded ? undefined : { id: event.id, inline: true });
  return (
    <div
      role={expanded ? "group" : undefined}
      aria-label={expanded ? event.title : undefined}
      ref={active || scheduled ? revealMeeting : undefined}
      className={cn("@container rounded-md", active && "workspace-active")}
      onKeyDown={(e) => {
        if (expanded && e.key === "Escape") {
          e.stopPropagation();
          toggle();
          trigger.current?.focus();
        }
      }}
    >
      <SidebarMenuButton
        ref={trigger}
        aria-expanded={expanded}
        title={event.title + " · " + range}
        className={cn(
          "gap-3 focus-visible:ring-inset",
          expanded && "h-auto flex-col items-start gap-0.5 px-3 pt-3",
        )}
        onClick={toggle}
        onContextMenu={(e) =>
          showContextMenu(e, [
            {
              label: expanded ? "Close event" : "Open event",
              run: () => {
                trigger.current?.focus();
                toggle();
              },
            },
            "separator",
            ...eventCopyItems(event),
          ])
        }
      >
        {expanded ? (
          <>
            <span className="font-medium wrap-anywhere">{event.title}</span>
            <small className="text-muted-foreground text-xs tabular-nums">{range}</small>
          </>
        ) : (
          <>
            <time
              dateTime={new Date(event.start).toISOString()}
              className={cn(
                "w-10 shrink-0 text-xs tabular-nums",
                ongoing ? "font-semibold" : "text-muted-foreground",
              )}
            >
              {ongoing ? "Now" : time.format(event.start)}
            </time>
            <span className={ongoing ? "font-semibold" : undefined}>{event.title}</span>
          </>
        )}
      </SidebarMenuButton>
      {expanded && (
        <div className="flex flex-col text-sm">
          <AgendaItem
            key={event.changeKey}
            inline
            event={event}
            backend={backend}
            onResponded={() => {
              // The selected RSVP button becomes disabled and loses focus.
              const focused = document.activeElement;
              if (focused === document.body || trigger.current?.parentElement?.contains(focused))
                trigger.current?.focus({ preventScroll: true });
              onResponded();
            }}
            onPrepare={toggle}
          />
        </div>
      )}
    </div>
  );
}

export function Agenda({
  ref,
  date,
  end,
  events,
  loading,
  scheduled,
  onDay,
  ...props
}: AgendaProps & {
  ref: RefObject<HTMLElement | null>;
  date: Date;
  end: number;
  events: CalendarEvent[];
  loading: boolean;
  scheduled?: Date;
  onDay: (day: Date) => void;
}) {
  const today = +dayOf(props.now);
  const tomorrow = +dayOf(props.now, 1);
  const meeting = (event: CalendarEvent) => (
    <AgendaMeeting
      key={event.id}
      event={event}
      scheduled={scheduled?.getTime() === event.start}
      {...props}
    />
  );
  return (
    <section
      ref={ref}
      aria-label="Agenda"
      aria-busy={loading}
      className="scroll-fade min-h-48 flex-1 overflow-y-auto px-2 pb-2"
    >
      {scheduled && (
        <p role="status" className="px-2 py-2 text-xs">
          Scheduled for {scheduled.toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
        </p>
      )}
      <ol className="space-y-3">
        {Array.from(agendaDays(events, date, end), ([day, items]) => {
          const past = day === today ? items.filter((event) => event.end <= +props.now) : [];
          const upcoming = day === today ? items.filter((event) => event.end > +props.now) : items;
          const relative = day === today ? "Today" : day === tomorrow ? "Tomorrow" : undefined;
          return (
            <li key={day}>
              <h3>
                <SidebarGroupLabel
                  asChild
                  className="w-full hover:bg-sidebar-accent uppercase focus-visible:ring-inset"
                >
                  <button
                    aria-label={`Show ${fullDate.format(day)} in calendar`}
                    onClick={() => onDay(new Date(day))}
                  >
                    {relative ?? weekday.format(day)}, {shortDate.format(day)}
                  </button>
                </SidebarGroupLabel>
              </h3>
              {!loading && !items.length && (
                <p className="text-muted-foreground px-2 py-1 text-xs">No meetings</p>
              )}
              {past.length > 0 && (
                <details className="group/past">
                  <summary className="text-muted-foreground hover:text-foreground hover:bg-foreground/5 flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-md px-2 text-xs">
                    <ChevronDown
                      aria-hidden
                      className="size-3.5 -rotate-90 group-open/past:rotate-0"
                    />
                    Past meetings ({past.length})
                  </summary>
                  {past.map(meeting)}
                </details>
              )}
              {upcoming.map(meeting)}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
