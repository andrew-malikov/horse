import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  Maximize2,
  Minimize2,
  PhoneOff,
  Signal,
  Video,
  X,
} from "lucide-react";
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
import { AppActor } from "@view/app-machine";
import type { Backend } from "@view/backend";
import { Button } from "@view/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { cn } from "@view/lib/tw";

import { MeetingFrame } from "./MeetingFrame";
import {
  meetingStatus,
  type ConnectionStats,
  type MeetingSession,
  type MeetingSourceInfo,
  type PendingMeeting,
  useMeetingSessions,
} from "./meeting-session";
import { MeetingSetup } from "./MeetingSetup";

const MeetingOrigin = createContext<MeetingSourceInfo | undefined>(undefined);
const meetingName = (meeting: Meeting) => meeting.title || "Chatzone Meet";

export function MeetingSource({
  channel,
  preview,
  children,
}: MeetingSourceInfo & { children: ReactNode }) {
  const source = useMemo(() => ({ channel, preview }), [channel, preview]);
  return <MeetingOrigin value={source}>{children}</MeetingOrigin>;
}

type MeetingSelection = ReturnType<typeof useMeetingSessions> & {
  pending: readonly PendingMeeting[];
  prepare: (meeting: Meeting, source?: MeetingSourceInfo) => void;
  dismiss: (id: string) => void;
};
const MeetingSelection = createContext<MeetingSelection | null>(null);

export function MeetingProvider({
  children,
  meetingRoom,
}: Pick<Backend, "meetingRoom"> & { children: ReactNode }) {
  const [pending, setPending] = useState<PendingMeeting[]>([]);
  const session = useMeetingSessions(meetingRoom);
  const { send } = AppActor.useActorRef();
  const dismiss = (id: string) => setPending((items) => items.filter((item) => item.id !== id));
  const selection: MeetingSelection = {
    ...session,
    pending,
    prepare: (meeting, source) => {
      const running = session.sessions.get(meeting.id);
      if (running) {
        send({ type: "openMeeting", id: meeting.id, name: meetingName(running.meeting) });
        return;
      }
      setPending((items) => {
        const previous = items.find(({ id }) => id === meeting.id);
        return [
          { ...meeting, title: meeting.title ?? previous?.title, source },
          ...items.filter(({ id }) => id !== meeting.id),
        ];
      });
    },
    dismiss,
    connect: (meeting, options) => {
      if (!session.connect(meeting, options)) return false;
      dismiss(meeting.id);
      return true;
    },
  };
  return <MeetingSelection value={selection}>{children}</MeetingSelection>;
}

export function MeetingSuggestions() {
  const selection = useContext(MeetingSelection);
  if (!selection?.sessions.size) return null;
  return (
    <div className="max-h-[25vh] overflow-y-auto rounded-t-[inherit]">
      {Array.from(selection.sessions, ([id, session]) => (
        <MeetingSuggestion key={id} session={session} />
      ))}
    </div>
  );
}

function MeetingSuggestion({
  session,
  compact = false,
}: {
  session: MeetingSession;
  compact?: boolean;
}) {
  const { send } = AppActor.useActorRef();
  const [expanded, setExpanded] = useState(false);
  const { meeting, phase, participants, error } = session;
  const name = meetingName(meeting);
  const hasDetails = phase === "joined" || phase === "failed";
  return (
    <section
      aria-label="Current meeting"
      className={
        compact
          ? "bg-card overflow-hidden rounded-xl border"
          : "bg-muted/40 border-b first:rounded-t-[inherit]"
      }
    >
      <div
        className={cn(
          "hover:bg-muted has-focus-visible:bg-muted flex items-center rounded-t-[inherit]",
          compact ? "px-1" : "gap-1 px-2",
        )}
      >
        <Button
          type="button"
          variant="ghost"
          className="h-auto min-h-14 min-w-0 flex-1 justify-start gap-2.5 px-2 py-2.5 text-left hover:bg-transparent focus-visible:ring-inset disabled:opacity-100 dark:hover:bg-transparent"
          disabled={!hasDetails}
          aria-expanded={hasDetails ? expanded : undefined}
          onClick={() => setExpanded(!expanded)}
        >
          <Video aria-hidden="true" className="text-muted-foreground" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate text-xs">
              <span className="font-semibold">{name}</span>
              {meeting.source && (
                <span className="text-muted-foreground">
                  {" · "}
                  {meeting.source.channel}
                  {meeting.source.preview && <> · {meeting.source.preview}</>}
                </span>
              )}
            </span>
            <span role="status" className="text-muted-foreground truncate text-xs">
              {meetingStatus(phase)}
              {phase === "joined" &&
                ` · ${participants.size + 1} ${participants.size ? "participants" : "participant"}`}
            </span>
          </span>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("text-muted-foreground", compact ? "size-8" : "size-11")}
          aria-label="Open meeting"
          title="Open meeting"
          onClick={() => {
            setExpanded(false);
            send({ type: "openMeeting", id: meeting.id, name });
          }}
        >
          <Maximize2 aria-hidden="true" />
        </Button>
        <OpenMeetingInBrowser href={meeting.href} className={compact ? "size-8" : undefined} />
        <LeaveMeeting id={meeting.id} compact={compact} />
      </div>
      {hasDetails && expanded && (
        <div className="max-h-36 space-y-2 overflow-y-auto px-4 pt-2 pb-3 text-xs">
          {phase === "joined" && (
            <ul aria-label="Participants" className="flex flex-wrap gap-1.5">
              <li className="bg-background rounded-md border px-2 py-1">You</li>
              {Array.from(participants, ([id, participant]) => (
                <li
                  key={id}
                  className="bg-background max-w-full truncate rounded-md border px-2 py-1"
                >
                  {participant}
                </li>
              ))}
            </ul>
          )}
          {error && <p role="alert">{error}</p>}
          <RetryMeeting id={meeting.id} />
        </div>
      )}
    </section>
  );
}

export function MeetingHeaderControls({ id }: { id: string }) {
  const selection = useContext(MeetingSelection);
  const { send } = AppActor.useActorRef();
  const session = selection?.sessions.get(id);
  if (!session) return null;
  const { phase, connectionStats } = session;
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label="Minimize meeting"
        title="Minimize meeting"
        onClick={() => send({ type: "go", direction: "back" })}
      >
        <Minimize2 aria-hidden="true" />
      </Button>
      <LeaveMeeting id={id} compact />
      <span role="status" className="text-muted-foreground ms-2 text-xs font-normal">
        {meetingStatus(phase)}
      </span>
      {phase === "joined" && <MeetingConnectionInfo stats={connectionStats} />}
    </>
  );
}

function MeetingConnectionInfo({ stats }: { stats?: ConnectionStats }) {
  const metrics = [
    { label: "Quality", value: stats?.quality, unit: "%" },
    { label: "Round-trip time", value: stats?.latencyMs, unit: " ms" },
    { label: "Packet loss", value: stats?.packetLossPercent, unit: "%" },
    { label: "Download", value: stats?.downloadKbps, unit: " kbps" },
    { label: "Upload", value: stats?.uploadKbps, unit: " kbps" },
  ];
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Connection info"
          className="ms-2"
        >
          <Signal aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Connection info" align="start" className="w-60 p-3 text-xs">
        <h2 className="font-semibold">Connection info</h2>
        {metrics.some(({ value }) => value !== undefined) ? (
          <dl className="mt-2 grid grid-cols-[1fr_auto] gap-y-1 tabular-nums">
            {metrics.map(({ label, value, unit }) =>
              value === undefined ? null : (
                <div key={label} className="contents">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-right">{number.format(value) + unit}</dd>
                </div>
              ),
            )}
          </dl>
        ) : (
          <p className="text-muted-foreground mt-2">Waiting for connection measurements…</p>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function MeetingSurfaces({ visibleId }: { visibleId?: string }) {
  const selection = useContext(MeetingSelection);
  return Array.from(selection?.sessions ?? [], ([id, session]) => (
    <MeetingSurface key={id} visible={id === visibleId} session={session} />
  ));
}

function MeetingSurface({ visible, session }: { visible: boolean; session: MeetingSession }) {
  const selection = useContext(MeetingSelection);
  if (!selection) return null;
  const { attempt, frameUrl, error, meeting } = session;
  return (
    <section
      aria-label="Meeting"
      inert={!visible}
      className={cn(
        "bg-background relative flex min-h-0 flex-1 flex-col border-t",
        !visible && "pointer-events-none invisible absolute inset-0",
      )}
    >
      {frameUrl ? (
        <div className="min-h-0 flex-1">
          <MeetingFrame
            key={attempt}
            src={frameUrl}
            attempt={attempt}
            onEvent={(event) => selection.receive(meeting.id, attempt, event)}
          />
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 p-4 text-center text-sm">
          <p role={error ? "alert" : "status"}>{error ?? "Connecting to MeetZone…"}</p>
          {error && (
            <div className="flex flex-wrap gap-2">
              <RetryMeeting id={meeting.id} />
              <Button asChild variant="outline" size="sm">
                <a href={meeting.href} target="_blank" rel="noreferrer">
                  Open in browser <ArrowUpRight aria-hidden="true" />
                </a>
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

function LeaveMeeting({ id, compact = false }: { id: string; compact?: boolean }) {
  const selection = useContext(MeetingSelection);
  if (!selection) return null;
  return (
    <Button
      type="button"
      variant="ghost"
      size={compact ? "icon-sm" : "icon"}
      className={cn("text-destructive", !compact && "size-11")}
      aria-label="Leave meeting"
      title="Leave meeting"
      onClick={() => selection.leave(id)}
    >
      <PhoneOff aria-hidden="true" />
    </Button>
  );
}

function RetryMeeting({ id }: { id: string }) {
  const selection = useContext(MeetingSelection);
  const session = selection?.sessions.get(id);
  if (!selection || session?.phase !== "failed") return null;
  const { meeting, options } = session;
  return (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      onClick={() => selection.connect(meeting, options)}
    >
      Retry connection
    </Button>
  );
}

function OpenMeetingInBrowser({ href, className }: Pick<Meeting, "href"> & { className?: string }) {
  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      className={cn("text-muted-foreground size-11", className)}
    >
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
  );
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

export function CalendarMeetings() {
  const selection = useContext(MeetingSelection);
  const container = useRef<HTMLDivElement>(null);
  const newest = selection?.pending[0];
  useLayoutEffect(() => {
    if (newest && container.current) container.current.scrollTop = 0;
  }, [newest]);

  if (!selection || (!newest && !selection.sessions.size)) return null;
  return (
    <div
      ref={container}
      role="region"
      aria-label="Meetings"
      className="flex max-h-[50dvh] shrink-0 flex-col gap-2 overflow-y-auto p-2 [&>*]:shrink-0"
    >
      {Array.from(selection.sessions, ([id, session]) => (
        <MeetingSuggestion key={id} session={session} compact />
      ))}
      <PendingMeetings inSidebar />
    </div>
  );
}

export function PendingMeetings({ inSidebar = false }: { inSidebar?: boolean }) {
  const selection = useContext(MeetingSelection);
  const row = useRef<HTMLUListElement>(null);
  const firstMeeting = selection?.pending[0];
  useLayoutEffect(() => {
    if (firstMeeting && row.current) row.current.scrollLeft = 0;
  }, [firstMeeting]);

  if (!selection || !firstMeeting) return null;
  const actionClass = inSidebar ? "size-8" : "text-muted-foreground size-11";
  return (
    <ul
      ref={row}
      aria-label="Pending meetings"
      tabIndex={!inSidebar && selection.pending.length > 1 ? 0 : undefined}
      className={cn(
        "flex gap-2",
        inSidebar ? "flex-col" : "mb-2 max-h-[50dvh] items-start overflow-auto px-5",
      )}
    >
      {selection.pending.map(({ id, href, title, source }) => (
        <li
          key={id}
          className={cn(
            "bg-card flex min-w-0 shrink-0 flex-col overflow-hidden border shadow-xs",
            inSidebar ? "rounded-xl" : "basis-[min(100%,32rem)] rounded-2xl",
          )}
        >
          <div className={cn("flex min-w-0 items-center", inSidebar ? "p-1" : "p-2")}>
            <div className="flex min-w-0 flex-1 items-center gap-2.5 px-2 text-sm">
              <Video aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
              <div className="min-w-0 flex-1">
                {inSidebar ? (
                  <p className="truncate text-xs font-semibold" title={title}>
                    {title ?? source?.preview ?? "Chatzone Meet"}
                  </p>
                ) : (
                  <>
                    <p className="truncate font-semibold">
                      <span className="text-muted-foreground">Prepare to join · </span>
                      {source && <span className="text-muted-foreground">{source.channel} · </span>}
                      {source?.preview ?? title ?? "Chatzone Meet"}
                    </p>
                    {source?.preview && title && (
                      <p className="text-muted-foreground truncate text-xs">{title}</p>
                    )}
                  </>
                )}
              </div>
            </div>
            {!inSidebar && (
              <>
                <OpenMeetingInBrowser href={href} />
                <CopyMeetingLink href={href} className={actionClass} />
              </>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={actionClass}
              aria-label="Dismiss meeting"
              title="Dismiss meeting"
              onClick={() => selection.dismiss(id)}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          <MeetingSetup
            previewActions={
              inSidebar && (
                <div className="bg-background/85 absolute bottom-2 left-2 flex rounded-lg backdrop-blur-sm">
                  <OpenMeetingInBrowser href={href} className="size-8 text-foreground" />
                  <CopyMeetingLink href={href} className="size-8" />
                </div>
              )
            }
            onConnect={(options) => selection.connect({ id, href, title, source }, options)}
          />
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
