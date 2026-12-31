import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import {
  adjustMeeting,
  dayOf,
  slotMinutes,
  timeBlock,
  type CalendarEvent,
  type CalendarRange,
  type MeetingEdge,
} from "@domain/calendar";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Popover, PopoverAnchor, PopoverContent } from "@view/components/ui/popover";
import { useIsMobile } from "@view/hooks/use-mobile";
import { cn } from "@view/lib/tw";
import { timeRange } from "./AgendaItem";

const date = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
type Proposal = { event: CalendarEvent; range: CalendarRange; series: boolean };
type Drag = {
  proposal: Proposal;
  pointer: number;
  x: number;
  y: number;
  offset: number;
  edge?: MeetingEdge;
  moved: boolean;
};

function dragTarget(e: PointerEvent<HTMLButtonElement>, drag: Drag): Proposal | undefined {
  if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
  drag.moved = true;
  const source = e.currentTarget.parentElement!;
  const scroller = source.closest("[data-week]")!.getBoundingClientRect();
  if (
    e.clientX < scroller.left ||
    e.clientX > scroller.right ||
    e.clientY < scroller.top ||
    e.clientY > scroller.bottom
  )
    return;
  const columns = source.parentElement!.querySelectorAll<HTMLElement>("[data-calendar-day]");
  const dest = drag.edge
    ? source
    : Array.from(columns).find((node) => {
        const { left, right } = node.getBoundingClientRect();
        return left <= e.clientX && e.clientX < right;
      });
  if (!dest) return;
  const rect = dest.getBoundingClientRect();
  const minutes = ((e.clientY - rect.top - drag.offset) * 1440) / rect.height;
  const day = new Date(Number(dest.dataset.calendarDay));
  return {
    ...drag.proposal,
    range: adjustMeeting(
      drag.proposal.range,
      day,
      Math.round(minutes / slotMinutes) * slotMinutes,
      drag.edge,
    ),
  };
}

export function useReschedule(
  reschedule: Backend["rescheduleMeeting"],
  onSaved: (day: Date) => void,
) {
  const [draft, setDraft] = useState<Proposal>();
  const [preview, setPreview] = useState<Proposal>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const drag = useRef<Drag | null>(null);
  const moved = useRef(false);
  const compact = useIsMobile(800);

  const stopDrag = useCallback(() => {
    if (!drag.current) return;
    drag.current = null;
    setPreview(undefined);
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") stopDrag();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("blur", stopDrag);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("blur", stopDrag);
    };
  }, [stopDrag]);

  function handlers(event: CalendarEvent, proposal?: Proposal) {
    return {
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        if (!e.isPrimary || e.button !== 0 || saving) return;
        moved.current = false;
        e.currentTarget.setPointerCapture(e.pointerId);
        const edge = (e.target as HTMLElement).dataset.edge;
        drag.current = {
          pointer: e.pointerId,
          x: e.clientX,
          y: e.clientY,
          offset: e.clientY - e.currentTarget.parentElement!.getBoundingClientRect().top,
          edge: edge === "start" || edge === "end" ? edge : undefined,
          proposal: proposal ?? { event, range: event, series: false },
          moved: false,
        };
      },
      onPointerMove(e: PointerEvent<HTMLButtonElement>) {
        const active = drag.current;
        if (active?.pointer !== e.pointerId) return;
        setPreview(dragTarget(e, active));
        moved.current = active.moved;
      },
      onPointerUp(e: PointerEvent<HTMLButtonElement>) {
        const active = drag.current;
        if (active?.pointer !== e.pointerId) return;
        const next = dragTarget(e, active);
        moved.current = active.moved;
        stopDrag();
        if (!next) return;
        setError("");
        setDraft(
          next.range.start === event.start && next.range.end === event.end ? undefined : next,
        );
      },
      onLostPointerCapture: stopDrag,
      onClickCapture(e: React.MouseEvent) {
        if (moved.current && e.detail) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
    };
  }

  function cancel() {
    if (!saving) setDraft(undefined);
  }
  async function save() {
    if (!draft || saving || !draft.event.changeKey) return;
    setSaving(true);
    setError("");
    try {
      const { event, range, series } = draft;
      await reschedule({
        id: event.id,
        changeKey: draft.event.changeKey,
        start: range.start,
        end: range.end,
        series,
      });
      setDraft(undefined);
      onSaved(new Date(range.start));
    } catch (reason) {
      setError(String(reason));
    } finally {
      setSaving(false);
    }
  }

  function overlay(day: Date) {
    return (
      <>
        {draft && +dayOf(new Date(draft.range.start)) === +day && (
          <Popover
            open={!preview}
            onOpenChange={(open) => {
              if (!open) cancel();
            }}
          >
            <PopoverAnchor asChild>
              <button
                type="button"
                data-reschedule
                aria-label={"Adjust " + draft.event.title}
                disabled={saving}
                className={cn(
                  blockStyle,
                  "touch-none cursor-grab active:cursor-grabbing disabled:cursor-wait",
                  preview && "pointer-events-none opacity-0",
                )}
                style={position(draft.range, day)}
                {...handlers(draft.event, draft)}
              >
                <DraftLabel proposal={draft} />
                <ResizeHandles short={draft.range.end - draft.range.start < 30 * 60000} visible />
              </button>
            </PopoverAnchor>
            <PopoverContent
              onInteractOutside={(e) => {
                if (
                  saving ||
                  (e.target instanceof Element && e.target.closest("[data-reschedule]"))
                )
                  e.preventDefault();
              }}
              onOpenAutoFocus={(e) => e.preventDefault()}
              onCloseAutoFocus={(e) => e.preventDefault()}
              side={compact ? "bottom" : "right"}
              sideOffset={8}
              collisionPadding={10}
              aria-label="Confirm meeting change"
              aria-busy={saving}
              className="w-80 max-w-[calc(100vw-20px)] rounded-xl p-4 text-[13px] shadow-xl"
            >
              <h3 className="mb-3 text-sm font-semibold wrap-anywhere">{draft.event.title}</h3>
              <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 tabular-nums">
                <span className="text-muted-foreground">From</span>
                <span className="text-muted-foreground">
                  {date.format(draft.event.start)} · {timeRange(draft.event)}
                </span>
                <span className="text-muted-foreground">To</span>
                <strong className="font-medium">
                  {date.format(draft.range.start)} · {timeRange(draft.range)}
                </strong>
              </div>
              {draft.event.recurring && (
                <fieldset disabled={saving} className="mt-3 flex gap-4 border-t pt-3 text-xs">
                  <legend className="sr-only">Apply change to</legend>
                  {[false, true].map((series) => (
                    <label
                      key={String(series)}
                      className="flex cursor-pointer items-center gap-1.5"
                    >
                      <input
                        type="radio"
                        name="scope"
                        className="accent-blue-500"
                        checked={draft.series === series}
                        onChange={() => setDraft({ ...draft, series })}
                      />
                      {series ? "Entire series" : "This occurrence"}
                    </label>
                  ))}
                </fieldset>
              )}
              {error && (
                <p role="alert" className="mt-3 text-xs text-destructive wrap-anywhere">
                  {error}
                </p>
              )}
              <div className="mt-4 flex justify-end gap-2">
                <Button size="sm" variant="ghost" disabled={saving} onClick={cancel}>
                  Cancel
                </Button>
                <Button size="sm" disabled={saving} onClick={save}>
                  {saving ? "Rescheduling…" : "Reschedule"}
                </Button>
              </div>
            </PopoverContent>
          </Popover>
        )}
        {preview && +dayOf(new Date(preview.range.start)) === +day && (
          <div
            className={cn(blockStyle, "pointer-events-none")}
            style={position(preview.range, day)}
          >
            <DraftLabel proposal={preview} />
          </div>
        )}
      </>
    );
  }
  return { handlers, overlay, active: (preview ?? draft)?.event.id };
}

function position(range: CalendarRange, day: Date) {
  const { top, bottom } = timeBlock(range, day);
  return { top: (top / 1440) * 100 + "%", height: ((bottom - top) / 1440) * 100 + "%" };
}

export function ResizeHandles({ short, visible = false }: { short: boolean; visible?: boolean }) {
  return (
    <>
      {["start", "end"].map((edge) => (
        <span
          key={edge}
          data-edge={edge}
          className={cn(
            "absolute inset-x-0 flex cursor-ns-resize items-center justify-center",
            edge === "start" ? "top-0 -translate-y-1/2" : "bottom-0 translate-y-1/2",
            short ? "h-2" : "h-3",
            !visible &&
              "pointer-events-none group-hover/event:pointer-events-auto [@media(hover:none)]:pointer-events-auto",
          )}
        >
          <span
            className={cn(
              "pointer-events-none h-1.5 w-6 max-w-[65%] rounded-full border border-blue-600 bg-white shadow-sm",
              !visible &&
                "opacity-0 group-hover/event:opacity-100 group-focus-visible/event:opacity-100",
            )}
          />
        </span>
      ))}
    </>
  );
}

function DraftLabel({ proposal }: { proposal: Proposal }) {
  return (
    <>
      <span className="block w-full shrink-0 truncate">{proposal.event.title}</span>
      <span
        className={cn(
          "block text-[11px] whitespace-nowrap tabular-nums",
          proposal.range.end - proposal.range.start < 30 * 60000
            ? "absolute left-0 bottom-full mb-1 rounded bg-blue-600 px-1.5 py-0.5"
            : "w-full shrink-0 truncate opacity-90",
        )}
      >
        {timeRange(proposal.range)}
      </span>
    </>
  );
}

const blockStyle =
  "absolute inset-x-px z-2 flex flex-col rounded-sm bg-blue-600 px-1.5 pt-px text-left text-xs leading-[15px] font-medium text-white shadow-lg ring-1 ring-blue-300 select-none";
