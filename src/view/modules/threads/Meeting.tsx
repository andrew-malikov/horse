import { ArrowUpRight, Check, ChevronRight, Copy, Video, X } from "lucide-react";
import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import type { Meeting } from "@domain/meeting";
import { Button } from "@view/components/ui/button";

import { MeetingSetup } from "./MeetingSetup";

type Source = { channel: string; preview?: ReactNode };
const MeetingOrigin = createContext<Source | undefined>(undefined);
type PendingMeeting = Meeting & { source?: Source };

export function MeetingSource({ channel, preview, children }: Source & { children: ReactNode }) {
  const source = useMemo(() => ({ channel, preview }), [channel, preview]);
  return <MeetingOrigin value={source}>{children}</MeetingOrigin>;
}

const MeetingSelection = createContext<{
  meetings: readonly PendingMeeting[];
  prepare: (meeting: Meeting, source?: Source) => void;
  dismiss: (id: string) => void;
} | null>(null);

export function MeetingProvider({ children }: { children: ReactNode }) {
  const [meetings, setMeetings] = useState<PendingMeeting[]>([]);
  const selection = useMemo(
    () => ({
      meetings,
      prepare: (meeting: Meeting, source?: Source) =>
        setMeetings((current) => {
          const previous = current.find(({ id }) => id === meeting.id);
          return [
            { ...meeting, title: meeting.title ?? previous?.title, source },
            ...current.filter(({ id }) => id !== meeting.id),
          ];
        }),
      dismiss: (id: string) => setMeetings((current) => current.filter((item) => item.id !== id)),
    }),
    [meetings],
  );
  return <MeetingSelection value={selection}>{children}</MeetingSelection>;
}

export function MeetingLink({ meeting, label }: { meeting: Meeting; label?: ReactNode }) {
  const selection = useContext(MeetingSelection);
  const source = useContext(MeetingOrigin);
  const { href, title } = meeting;
  return (
    <span className="bg-card inline-flex max-w-full items-center rounded-lg border align-middle">
      <Button asChild variant="ghost" className="min-w-0 shrink justify-start rounded-e-none">
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => {
            if (!selection || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
              return;
            event.preventDefault();
            selection.prepare(meeting, source);
          }}
        >
          <Video aria-hidden="true" className="text-primary" />
          <span className="truncate">{label ?? title ?? "Chatzone Meet"}</span>
          <ChevronRight aria-hidden="true" className="text-muted-foreground size-3.5" />
        </a>
      </Button>
      <CopyMeetingLink href={href} className="rounded-s-none border-s" />
    </span>
  );
}

export function PendingMeetings() {
  const selection = useContext(MeetingSelection);
  const row = useRef<HTMLUListElement>(null);
  const firstMeeting = selection?.meetings[0];
  useLayoutEffect(() => {
    if (firstMeeting && row.current) row.current.scrollLeft = 0;
  }, [firstMeeting]);

  if (!selection || !firstMeeting) return null;
  return (
    <ul
      ref={row}
      aria-label="Pending meetings"
      tabIndex={selection.meetings.length > 1 ? 0 : undefined}
      className="mb-2 flex max-h-[50dvh] items-start gap-2 overflow-auto px-5"
    >
      {selection.meetings.map(({ id, href, title, source }) => (
        <li
          key={id}
          className="bg-card flex min-w-0 shrink-0 basis-[min(100%,32rem)] flex-col gap-2 rounded-2xl border p-2 shadow-xs"
        >
          <div className="flex min-w-0 items-center">
            <div className="flex min-w-0 flex-1 items-center gap-2.5 px-2 text-sm">
              <Video aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">
                  <span className="text-muted-foreground">Prepare to join · </span>
                  {source && <span className="text-muted-foreground">{source.channel} · </span>}
                  {source?.preview ?? title ?? "Chatzone Meet"}
                </p>
                {source?.preview && title && (
                  <p className="text-muted-foreground truncate text-xs">{title}</p>
                )}
              </div>
            </div>
            <Button asChild variant="ghost" size="icon" className="text-muted-foreground size-11">
              <a
                href={href}
                target="_blank"
                rel="noreferrer"
                aria-label="Open in browser"
                title="Open in browser"
              >
                <ArrowUpRight aria-hidden="true" />
              </a>
            </Button>
            <CopyMeetingLink href={href} className="text-muted-foreground size-11" />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="text-muted-foreground size-11"
              aria-label="Dismiss meeting"
              title="Dismiss meeting"
              onClick={() => selection.dismiss(id)}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          <MeetingSetup />
        </li>
      ))}
    </ul>
  );
}

function CopyMeetingLink({ href, className }: { href: string; className?: string }) {
  const [feedback, setFeedback] = useState<"Copied" | "Copy failed">();
  useEffect(() => {
    if (!feedback) return;
    const timeout = setTimeout(() => setFeedback(undefined), 1500);
    return () => clearTimeout(timeout);
  }, [feedback]);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className={className}
        aria-label="Copy meeting link"
        title={feedback ?? "Copy meeting link"}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(href);
            setFeedback("Copied");
          } catch {
            setFeedback("Copy failed");
          }
        }}
      >
        {feedback === "Copied" ? <Check /> : feedback === "Copy failed" ? <X /> : <Copy />}
      </Button>
      <span role="status" className="sr-only">
        {feedback}
      </span>
    </>
  );
}
