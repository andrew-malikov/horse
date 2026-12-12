import { X } from "lucide-react";
import { type RefObject, useEffect, useRef, useState } from "react";

import type { CalendarRange, Guest } from "@domain/calendar";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Input } from "@view/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@view/components/ui/popover";

const localTime = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);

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
  const [from, setFrom] = useState(localTime(new Date(initial.start)));
  const [to, setTo] = useState(localTime(new Date(initial.end)));
  const [guests, setGuests] = useState<Guest[]>([]);
  const [query, setQuery] = useState("");
  const [lookup, setLookup] = useState<{
    term: string;
    start: number;
    end: number;
    people?: Guest[];
  }>();
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const start = Date.parse(from);
  const end = Date.parse(to);
  const valid = start < end;
  const term = query.trim();

  useEffect(() => {
    if (!term || !valid) return;
    let current = true;
    const timer = setTimeout(() => {
      void backend.calendarGuests({ start, end, query: term }).then(
        (people) => {
          if (current) setLookup({ term, start, end, people });
        },
        () => {
          if (current) setLookup({ term, start, end });
        },
      );
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [backend, start, end, term, valid]);

  const result =
    lookup?.term === term && lookup.start === start && lookup.end === end ? lookup : undefined;
  const suggestions = (result?.people ?? []).filter(
    (match) => !guests.some((guest) => guest.email === match.email),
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
        align={fromGrid ? "center" : "end"}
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
            <div className="grid gap-2">
              <label className="grid grid-cols-[3rem_1fr] items-center gap-2">
                Starts
                <Input
                  type="datetime-local"
                  className="dark:scheme-dark"
                  required
                  value={from}
                  onChange={(event) => {
                    const next = event.target.value;
                    if (next && valid) setTo(localTime(new Date(Date.parse(next) + end - start)));
                    setFrom(next);
                  }}
                />
              </label>
              <label className="grid grid-cols-[3rem_1fr] items-center gap-2">
                Ends
                <Input
                  type="datetime-local"
                  className="dark:scheme-dark"
                  required
                  value={to}
                  onChange={(event) => setTo(event.target.value)}
                />
              </label>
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
                  {!suggestions.length && (
                    <p className="text-muted-foreground text-xs">
                      {!result
                        ? "Searching…"
                        : result.people
                          ? "No matching guests"
                          : "Couldn’t look up guests. Try again."}
                    </p>
                  )}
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
