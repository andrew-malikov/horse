import { X } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";

import type { CalendarRange, Guest, GuestSearch } from "@domain/calendar";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { DateTimePicker } from "@view/components/ui/date-time-picker";
import { Input } from "@view/components/ui/input";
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
  backend: Pick<Backend, "calendarGuests" | "scheduleMeeting">;
  anchor: RefObject<HTMLElement | null>;
  fromGrid: boolean;
  initial: CalendarRange;
  returnFocus: () => void;
  onScheduled: (day: Date) => void;
  onClose: () => void;
}) {
  const titleInput = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [query, setQuery] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const valid = start < end;
  const term = query.trim();

  const { suggestions, notice } = useGuestSearch(
    backend,
    { start, end, query: valid ? term : "" },
    guests,
  );
  const canSubmit = title.trim() && valid && !term && !saving;

  return (
    <Popover
      open
      modal
      onOpenChange={(open) => {
        if (!open && !saving) onClose();
      }}
    >
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        aria-label="Schedule a meeting"
        side={fromGrid ? "right" : "bottom"}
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
        className="flex max-h-(--radix-popover-content-available-height) w-[min(22rem,calc(100vw-1.5rem))] flex-col gap-3 overflow-y-auto rounded-xl shadow-xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Schedule a meeting</h2>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label="Close"
            onClick={onClose}
            disabled={saving}
          >
            <X />
          </Button>
        </div>
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (!canSubmit) return;
            setSaving(true);
            setError("");
            try {
              await backend.scheduleMeeting({
                start,
                end,
                title: title.trim(),
                guests: guests.map((guest) => guest.email),
                notes,
              });
              onScheduled(new Date(start));
            } catch (reason) {
              setError(String(reason));
              setSaving(false);
            }
          }}
        >
          <fieldset disabled={saving} className="flex min-w-0 flex-col gap-3 text-sm">
            <Input
              ref={titleInput}
              aria-label="Meeting title"
              placeholder="Meeting title"
              required
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
            <div className="grid grid-cols-[3rem_1fr] items-center gap-2">
              <span>Starts</span>
              <DateTimePicker
                label="Starts"
                value={start}
                onChange={(next) => {
                  if (valid) setEnd(next + end - start);
                  setStart(next);
                }}
              />
              <span>Ends</span>
              <DateTimePicker label="Ends" value={end} onChange={setEnd} />
            </div>
            {!valid && (
              <p role="alert" className="text-destructive text-xs">
                End time must be after the start.
              </p>
            )}
            <div className="grid gap-1">
              <label htmlFor="meeting-guests">Guests</label>
              {guests.length > 0 && (
                <div className="mb-1 flex flex-wrap gap-1">
                  {guests.map((guest) => (
                    <Button
                      key={guest.email}
                      type="button"
                      size="xs"
                      variant="secondary"
                      aria-label={`Remove ${guest.name}`}
                      onClick={() => setGuests(guests.filter((item) => item !== guest))}
                    >
                      {guest.name}
                      <X />
                    </Button>
                  ))}
                </div>
              )}
              <Input
                id="meeting-guests"
                autoComplete="off"
                placeholder="Find people by name or email"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {term && valid && (
                <div className="max-h-32 overflow-auto">
                  {suggestions.slice(0, 10).map((guest) => (
                    <button
                      key={guest.email}
                      type="button"
                      className="hover:bg-muted flex w-full flex-wrap gap-x-2 rounded-md px-2 py-1.5 text-left"
                      onClick={() => {
                        setGuests([...guests, guest]);
                        setQuery("");
                      }}
                    >
                      {guest.name}
                      <span className="text-muted-foreground">{guest.email}</span>
                    </button>
                  ))}
                  {notice && <p className="text-muted-foreground text-xs">{notice}</p>}
                </div>
              )}
            </div>
            <textarea
              aria-label="Meeting notes"
              placeholder="Add notes"
              rows={2}
              className="border-input resize-none rounded-md border px-3 py-2"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
            {error && (
              <p className="text-destructive" role="alert">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!canSubmit}>
                {saving ? "Scheduling…" : "Schedule"}
              </Button>
            </div>
          </fieldset>
        </form>
      </PopoverContent>
    </Popover>
  );
}
