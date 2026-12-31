import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { type ReactElement, useEffect, useState } from "react";
import { Popover, PopoverTrigger, PopoverContent } from "@view/components/ui/popover";
import type { Backend } from "@view/backend";
import { CalendarDays, ChevronDown, MapPin, Video } from "lucide-react";
import type { CalendarDetails, CalendarEvent, CalendarRange } from "@domain/calendar";
import { copyItem, showContextMenu } from "@view/components/ui/context-menu";
import { Button } from "@view/components/ui/button";
import { CopyButton } from "@view/modules/messages/CopyButton";
import { MeetingAnchor } from "@view/modules/meetings/Meeting";
import { Invitation } from "./Invitation";

const invitationComponents: Components = {
  img: ({ alt }) => alt,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
};

const eventDate = new Intl.DateTimeFormat("en", {
  weekday: "short",
  month: "short",
  day: "numeric",
});

export const time = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
export const timeRange = (event: CalendarRange) =>
  time.format(event.start) + " – " + time.format(event.end);

export function eventCopyItems(event: CalendarEvent) {
  return [
    copyItem("Copy event title", event.title),
    event.meeting && copyItem("Copy meeting link", event.meeting.href),
    !!event.location &&
      event.location !== event.meeting?.href &&
      copyItem("Copy location", event.location),
  ];
}

function invitationText({ description, html }: CalendarDetails) {
  if (!html) return description.trim();
  // Keep invitation markup inert, including remote images.
  const template = document.createElement("template");
  template.innerHTML = description;
  const content = template.content;
  content.querySelectorAll("script, style, title").forEach((node) => node.remove());
  content.querySelectorAll("a[href]").forEach((link) => {
    const href = link.getAttribute("href");
    if (href && /^https?:\/\//i.test(href) && href !== link.textContent.trim())
      link.append(` (${href})`);
  });
  content.querySelectorAll("br, p, div, li, tr, h1, h2, h3").forEach((node) => node.after("\n"));
  return content.textContent.trim().replace(/\n{3,}/g, "\n\n");
}

function revealDetails(node: HTMLDivElement | null) {
  node?.scrollIntoView({ block: "nearest" });
}

type EventDetails = {
  event: CalendarEvent;
  backend: Pick<Backend, "calendarDetails" | "respondToEvent">;
  onResponded: () => void;
};

export function EventPopover({
  children,
  event,
  backend,
  onResponded,
}: EventDetails & { children: ReactElement }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side="right"
        aria-label={event.title}
        collisionPadding={12}
        sideOffset={8}
        hideWhenDetached
        className="@container flex max-h-[min(70dvh,var(--radix-popover-content-available-height))] w-84 max-w-(--radix-popover-content-available-width) flex-col gap-3 rounded-xl p-0 text-sm shadow-xl"
      >
        <AgendaItem
          key={event.changeKey}
          event={event}
          backend={backend}
          onResponded={onResponded}
          onPrepare={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}

export function AgendaItem({
  event,
  backend,
  onResponded,
  onPrepare,
  inline = false,
}: EventDetails & { onPrepare: () => void; inline?: boolean }) {
  const [expanded, setExpanded] = useState(inline);
  const [info, setInfo] = useState<CalendarDetails | null>();
  const { id, changeKey } = event;
  useEffect(() => {
    if (info !== undefined) return;
    let current = true;
    void backend.calendarDetails({ id, changeKey }).then(
      (details) => {
        if (current) setInfo(details);
      },
      () => {
        if (current) setInfo(null);
      },
    );
    return () => {
      current = false;
    };
  }, [backend, id, changeKey, info]);

  const toggle = () => setExpanded(!expanded);
  const notes = expanded && info ? invitationText(info) : "";

  return (
    <>
      <div
        className={
          inline
            ? "px-3 pb-3"
            : "scroll-fade overflow-y-auto overscroll-contain px-4 pt-4 last:pb-4"
        }
      >
        {!inline && (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={toggle}
            onContextMenu={(e) =>
              showContextMenu(e, [
                { label: expanded ? "Hide details" : "Show details", run: toggle },
                "separator",
                ...eventCopyItems(event),
              ])
            }
            className="group grid w-full cursor-pointer grid-cols-[1fr_auto] items-start gap-2 rounded-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          >
            <span className="min-w-0 text-base leading-snug font-semibold text-pretty wrap-anywhere">
              {event.title}
            </span>
            <ChevronDown
              aria-hidden="true"
              className="text-muted-foreground group-hover:bg-accent group-hover:text-foreground size-6 shrink-0 rounded-md p-0.5 transition-transform group-aria-expanded:rotate-180"
            />
            <span className="text-muted-foreground col-span-2 flex items-start gap-2 text-[13px] tabular-nums">
              <CalendarDays aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>
                {eventDate.formatRange(event.start, event.end)}
                <span className="@max-[14rem]:hidden"> · </span>
                <span className="@max-[14rem]:block">{timeRange(event)}</span>
              </span>
            </span>
          </button>
        )}
        {event.location && event.location !== event.meeting?.href && (
          <p className="text-muted-foreground mt-1.5 flex items-start gap-2 text-[13px] wrap-anywhere">
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {event.location}
          </p>
        )}
        {info ? (
          <Invitation
            id={id}
            changeKey={changeKey}
            details={info}
            respond={backend.respondToEvent}
            onResponded={onResponded}
          />
        ) : info === null ? (
          <div role="alert" className="mt-3 flex items-center justify-between gap-2 text-xs">
            Couldn’t load invitation.
            <Button variant="outline" size="xs" onClick={() => setInfo(undefined)}>
              Retry
            </Button>
          </div>
        ) : (
          <p role="status" className="text-muted-foreground mt-3 text-xs">
            Loading invitation…
          </p>
        )}
        {expanded && info && (!inline || notes) && (
          <div
            ref={inline ? undefined : revealDetails}
            className="mt-3 space-y-2 border-t pt-3 text-[13px] leading-relaxed wrap-anywhere"
            aria-live="polite"
          >
            {notes ? (
              <div className="select-text space-y-2 [&_a]:underline [&_a]:underline-offset-2 [&_pre]:whitespace-pre-wrap [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkBreaks]}
                  components={invitationComponents}
                >
                  {notes}
                </ReactMarkdown>
              </div>
            ) : (
              <p>No description</p>
            )}
          </div>
        )}
      </div>
      {event.meeting && (
        <div className="flex shrink-0 gap-2 px-4 pb-4">
          <Button asChild className="flex-1">
            <MeetingAnchor meeting={{ ...event.meeting, title: event.title }} onPrepare={onPrepare}>
              <Video aria-hidden="true" className="@max-[10rem]:hidden" />
              <span>
                Join<span className="@max-[14rem]:sr-only"> meeting</span>
              </span>
            </MeetingAnchor>
          </Button>
          <CopyButton label="Copy meeting link" value={event.meeting.href} className="border" />
        </div>
      )}
    </>
  );
}
