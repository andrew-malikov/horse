import ReactMarkdown, { type Components } from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import { useState } from "react";
import type { Backend } from "@view/backend";
import { ChevronDown, Video } from "lucide-react";
import type { CalendarDetails, CalendarEvent, CalendarRange } from "@domain/calendar";
import { copyItem, showContextMenu } from "@view/components/ui/context-menu";
import { MeetingLink } from "@view/modules/meetings/Meeting";

const invitationComponents: Components = {
  img: ({ alt }) => alt,
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  ),
};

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

export function AgendaItem({
  event,
  details,
}: {
  event: CalendarEvent;
  details: Backend["calendarDetails"];
}) {
  const [expanded, setExpanded] = useState(false);
  const [status, setStatus] = useState<
    "loading" | "failed" | { organizer?: string; notes: string }
  >();
  const info = typeof status === "object" ? status : undefined;
  async function toggle() {
    setExpanded(!expanded);
    if (expanded || info || status === "loading") return;
    setStatus("loading");
    try {
      const result = await details({ id: event.id });
      setStatus({ organizer: result.organizer, notes: invitationText(result) });
    } catch {
      setStatus("failed");
    }
  }

  return (
    <>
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
        className="group flex w-full cursor-pointer items-start gap-2 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="text-muted-foreground flex items-center gap-1 text-xs tabular-nums">
            {event.meeting && <Video className="size-3.5" />}
            {timeRange(event)}
          </span>
          <span className="my-1 block font-medium wrap-anywhere">{event.title}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          className="text-muted-foreground group-hover:text-foreground size-4 shrink-0 transition-transform group-aria-expanded:rotate-180"
        />
      </button>
      {event.location && event.location !== event.meeting?.href && (
        <p className="text-muted-foreground mb-1 text-xs wrap-anywhere">{event.location}</p>
      )}
      {event.meeting && (
        <MeetingLink meeting={{ ...event.meeting, title: event.title }} label="Join meeting" />
      )}
      {expanded && (
        <div
          ref={revealDetails}
          className="mt-2 scroll-mt-28 scroll-mb-20 space-y-1 text-xs leading-relaxed wrap-anywhere"
          aria-live="polite"
        >
          {info?.organizer && (
            <p className="text-muted-foreground">Organized by {info.organizer}</p>
          )}
          {info?.notes ? (
            <div className="select-text space-y-1 [&_a]:underline [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-4 [&_ol]:pl-4">
              <ReactMarkdown
                remarkPlugins={[remarkGfm, remarkBreaks]}
                components={invitationComponents}
              >
                {info.notes}
              </ReactMarkdown>
            </div>
          ) : (
            <p>
              {status === "failed"
                ? "Couldn’t load details. Collapse and reopen to retry."
                : info
                  ? "No description"
                  : "Loading details…"}
            </p>
          )}
        </div>
      )}
    </>
  );
}
