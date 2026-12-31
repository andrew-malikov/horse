import { Plus, Video, X } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";

import type { CalendarRange, Guest, GuestSearch } from "@domain/calendar";
import { meetingPreview, type Recurrence } from "@domain/recurrence";
import { RepeatField } from "./RepeatField";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { cn } from "@view/lib/tw";
import { useIsMobile } from "@view/hooks/use-mobile";
import { ScheduleForm, scheduleCard, scheduleField } from "../Scheduling";
import { MeetingTimeline } from "./MeetingTimeline";
import { Popover, PopoverAnchor, PopoverContent } from "@view/components/ui/popover";

function useGuestSearch(
  backend: Pick<Backend, "calendarGuests">,
  { start, end, query }: GuestSearch,
  guests: Guest[],
) {
  const [lookup, setLookup] = useState<GuestSearch & { people?: Guest[] }>();
  useEffect(() => {
    if (!query) return;
    let current = true;
    const timer = setTimeout(() => {
      const search = { start, end, query };
      void backend.calendarGuests(search).then(
        (people) => {
          if (current) setLookup({ ...search, people });
        },
        () => {
          if (current) setLookup(search);
        },
      );
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [backend, start, end, query]);

  if (lookup?.query !== query || lookup.start !== start || lookup.end !== end)
    return { suggestions: [], notice: "Searching…" };
  if (!lookup.people) return { suggestions: [], notice: "Couldn’t look up guests. Try again." };
  const suggestions = lookup.people.filter(
    (match) => !guests.some((guest) => guest.email === match.email),
  );
  return { suggestions, notice: suggestions.length ? undefined : "No matching guests" };
}

export function ScheduleMeeting({
  backend,
  anchor,
  fromGrid,
  initial,
  returnFocus,
  onScheduled,
  onClose,
}: {
  backend: Pick<Backend, "calendarGuests" | "scheduleMeeting" | "calendarEvents">;
  anchor: RefObject<HTMLElement | null>;
  fromGrid: boolean;
  initial: CalendarRange;
  returnFocus: () => void;
  onScheduled: (day: Date) => void;
  onClose: () => void;
}) {
  const titleInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [range, setRange] = useState<CalendarRange>({ start: initial.start, end: initial.end });
  const { start, end } = range;
  const [recurrence, setRecurrence] = useState<Recurrence>();
  const preview = meetingPreview(start, recurrence);
  const first = preview[0] ?? start;
  const meeting = { start: first, end: first + (end - start) };
  const compact = useIsMobile(840);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const valid = start < end;
  const term = query.trim();

  const { suggestions, notice } = useGuestSearch(
    backend,
    { ...meeting, query: valid ? term : "" },
    guests,
  );
  const canSubmit = title.trim() && valid && preview.length > 0 && !term && !saving;

  return (
    <Popover
      open
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        aria-label="Schedule a meeting"
        side={fromGrid && !compact ? "right" : "bottom"}
        align={fromGrid ? "center" : "start"}
        collisionPadding={12}
        sideOffset={8}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleInput.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
        className={cn(scheduleCard, "w-[min(24.75rem,calc(100vw-1.5rem))]")}
      >
        <ScheduleForm
          header={
            <>
              <Video />
              <input
                ref={titleInput}
                aria-label="Meeting title"
                placeholder="Meeting title"
                required
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="min-w-0 flex-1 text-[15px] outline-none placeholder:text-muted-foreground"
              />
            </>
          }
          busy={saving}
          disabled={!canSubmit}
          submit={saving ? "Scheduling…" : recurrence ? "Schedule series" : "Schedule"}
          onClose={onClose}
          onSubmit={async () => {
            setSaving(true);
            setError("");
            try {
              await backend.scheduleMeeting({
                ...meeting,
                recurrence,
                title: title.trim(),
                guests: guests.map((guest) => guest.email),
                notes,
              });
              onScheduled(new Date(first));
            } catch (reason) {
              setError(String(reason));
              setSaving(false);
            }
          }}
        >
          <MeetingTimeline backend={backend} range={meeting} title={title} onChange={setRange} />
          {!valid && (
            <p role="alert" className="text-destructive px-2 text-xs">
              End time must be after the start.
            </p>
          )}
          <RepeatField start={start} rule={recurrence} setRule={setRecurrence} preview={preview} />
          <div className="grid grid-cols-[4rem_minmax(0,1fr)] gap-2">
            <label
              className="text-muted-foreground pt-2 pl-2 text-xs font-medium"
              htmlFor="meeting-guests"
            >
              Guests
            </label>
            <div className="grid gap-1">
              {guests.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {guests.map((guest) => (
                    <Button
                      key={guest.email}
                      type="button"
                      size="xs"
                      variant="secondary"
                      className="max-w-full"
                      aria-label={`Remove ${guest.name}`}
                      onClick={() => setGuests(guests.filter((item) => item !== guest))}
                    >
                      <span className="truncate">{guest.name}</span>
                      <X />
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant="secondary"
                    size="icon-xs"
                    aria-label={adding ? "Close guest search" : "Add guest"}
                    onClick={() => {
                      setAdding(!adding);
                      setQuery("");
                    }}
                  >
                    {adding ? <X /> : <Plus />}
                  </Button>
                </div>
              )}
              {(guests.length === 0 || adding) && (
                <input
                  autoFocus={adding}
                  className={cn(scheduleField, "h-8 w-full")}
                  id="meeting-guests"
                  autoComplete="off"
                  placeholder="Find people by name or email"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              )}
              {term && valid && (
                <div className="max-h-32 overflow-auto">
                  {suggestions.slice(0, 10).map((guest) => (
                    <button
                      key={guest.email}
                      type="button"
                      className="hover:bg-muted flex w-full flex-wrap gap-x-2 rounded-md px-2 py-1.5 text-left wrap-anywhere"
                      onClick={() => {
                        setGuests([...guests, guest]);
                        setQuery("");
                        setAdding(false);
                      }}
                    >
                      <span className="truncate">{guest.name}</span>
                      <span className="text-muted-foreground">{guest.email}</span>
                    </button>
                  ))}
                  {notice && <p className="text-muted-foreground text-xs">{notice}</p>}
                </div>
              )}
            </div>

            <label
              className="text-muted-foreground pt-2 pl-2 text-xs font-medium"
              htmlFor="meeting-notes"
            >
              Notes
            </label>
            <textarea
              id="meeting-notes"
              aria-label="Meeting notes"
              placeholder="Add notes"
              rows={1}
              className={cn(scheduleField, "resize-y field-sizing-content max-h-32")}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          {error && (
            <p className="text-destructive px-2 text-xs" role="alert">
              {error}
            </p>
          )}
        </ScheduleForm>
      </PopoverContent>
    </Popover>
  );
}
