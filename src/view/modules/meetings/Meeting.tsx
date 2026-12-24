import {
  ArrowUpRight,
  Ellipsis,
  ChevronRight,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  VideoOff,
  AudioLines,
  Volume2,
  VolumeX,
  Minimize2,
  PhoneOff,
  PictureInPicture2,
  Pin,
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
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { preference, remember } from "@view/preferences";
import type { Meeting } from "@domain/meeting";
import { AppActor } from "@view/app-machine";
import { type Backend, useConversationServices } from "@view/backend";
import { CopyButton } from "../messages/CopyButton";
import { Button } from "@view/components/ui/button";
import { MeetingLink as CopyMeetingLink, MeetingConnectionInfo } from "./MeetingPanels";
import { cn } from "@view/lib/tw";

import { pipPreference } from "./MeetingPip";
import { MeetingStage } from "./MeetingStage";
import {
  meetingStatus,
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
  sidebar: HTMLDivElement | null;
  setSidebar: (node: HTMLDivElement | null) => void;
  pipEnabled: boolean;
  setPipEnabled: (enabled: boolean) => void;
  pending: readonly PendingMeeting[];
  prepare: (meeting: Meeting, source?: MeetingSourceInfo) => void;
  dismiss: (id: string) => void;
};
const MeetingSelection = createContext<MeetingSelection | null>(null);

export function MeetingProvider({
  children,
  meetingRoom,
}: Pick<Backend, "meetingRoom"> & { children: ReactNode }) {
  const [sidebar, setSidebar] = useState<HTMLDivElement | null>(null);
  const [pending, setPending] = useState<PendingMeeting[]>([]);
  const [pipEnabled, setPipEnabled] = useState(() => preference(pipPreference) !== "false");
  useEffect(() => {
    const syncPip = (event: StorageEvent) => {
      if (event.key === pipPreference) setPipEnabled(event.newValue !== "false");
    };
    window.addEventListener("storage", syncPip);
    return () => window.removeEventListener("storage", syncPip);
  }, []);
  const session = useMeetingSessions(meetingRoom);
  const { send } = AppActor.useActorRef();
  const dismiss = (id: string) => setPending((items) => items.filter((item) => item.id !== id));
  const selection: MeetingSelection = {
    ...session,
    sidebar,
    setSidebar,
    pipEnabled,
    setPipEnabled(enabled) {
      setPipEnabled(enabled);
      remember(pipPreference, String(enabled));
    },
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

export function MeetSidebar({ children }: { children: ReactNode }) {
  const selection = useContext(MeetingSelection);
  const visibleId = AppActor.useSelector((s) =>
    s.context.page?.kind === "meeting" ? s.context.page.id : undefined,
  );
  const id = visibleId ?? selection?.pinnedId;
  const meeting = id ? selection?.sessions.get(id)?.meeting : undefined;
  const { send } = AppActor.useActorRef();
  useLayoutEffect(() => {
    if (meeting && !visibleId)
      send({ type: "openMeeting", id: meeting.id, name: meetingName(meeting) });
  }, [meeting, visibleId, send]);

  if (meeting)
    return (
      <>
        <div
          ref={selection?.setSidebar}
          role="region"
          aria-label="Meeting controls"
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        />
        <CalendarMeetings exclude={meeting.id} />
      </>
    );
  return (
    <>
      <CalendarMeetings />
      {children}
    </>
  );
}

export function MeetingPipToggle() {
  const selection = useContext(MeetingSelection);
  if (!selection) return null;
  const { pipEnabled, setPipEnabled } = selection;
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className="size-7 aria-pressed:text-blue-600 dark:aria-pressed:text-blue-400 aria-[pressed=false]:text-muted-foreground"
      aria-label="Picture-in-picture"
      aria-pressed={pipEnabled}
      title={pipEnabled ? "Disable picture-in-picture" : "Enable picture-in-picture"}
      onClick={() => setPipEnabled(!pipEnabled)}
    >
      <PictureInPicture2 />
    </Button>
  );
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

function MeetingControls({ activity }: Pick<MeetingSession, "activity">) {
  const { volume, levels, audioMuted, videoMuted, audioDisabled, videoDisabled } =
    useSyncExternalStore(activity.subscribe, activity.snapshot);
  const track = useRef<HTMLSpanElement>(null);
  const [bars, setBars] = useState(levels.length);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setBars(Math.max(levels.length, Math.round(entry.contentRect.width / 4)));
    });
    observer.observe(track.current!);
    return () => observer.disconnect();
  }, [levels.length]);
  const sound = volume ? "Mute meeting sound" : "Restore meeting sound";
  const mic = audioMuted ? "Unmute microphone" : "Mute microphone";
  const camera = videoMuted ? "Turn on camera" : "Turn off camera";
  return (
    <div className="text-muted-foreground flex min-w-0 items-center gap-1 px-1">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        title={mic}
        aria-label={mic}
        disabled={audioDisabled}
        onClick={() => activity.toggleMedia("audio")}
      >
        {audioMuted ? <MicOff /> : <Mic className="text-emerald-500" />}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        title={camera}
        aria-label={camera}
        disabled={videoDisabled}
        onClick={() => activity.toggleMedia("video")}
      >
        {videoMuted ? <VideoOff /> : <Video className="text-emerald-500" />}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        title={sound}
        aria-label={sound}
        onClick={() => activity.toggleVolume()}
      >
        {volume ? <Volume2 /> : <VolumeX />}
      </Button>
      <span
        ref={track}
        title={`Meeting volume · ${volume}%`}
        className="relative me-2 flex h-8 max-w-36 min-w-0 flex-1 items-center gap-px rounded-sm focus-within:ring-2 focus-within:ring-ring"
      >
        {Array.from({ length: bars }, (_, i) => {
          // Interpolate the same audio history at roughly 3px per bar plus a 1px gap.
          const position = (i * (levels.length - 1)) / (bars - 1);
          const left = Math.floor(position);
          const start = levels[left]!;
          const level = start + ((levels[left + 1] ?? start) - start) * (position - left);
          return (
            <span
              // oxlint-disable-next-line react/no-array-index-key -- Each bar is a fixed position in the waveform.
              key={i}
              className={cn(
                "flex-1 rounded-full transition-[height] duration-100",
                (i * 100) / bars < volume ? "bg-foreground/80" : "bg-muted-foreground/30",
              )}
              style={{ height: 3 + level * 21 }}
            />
          );
        })}
        <span
          className="bg-foreground absolute h-4 w-0.5 -translate-x-1/2 rounded-full"
          style={{ left: volume + "%" }}
        />
        <input
          type="range"
          min="0"
          max="100"
          aria-label="Meeting volume"
          aria-valuetext={volume + "%"}
          value={volume}
          onChange={(e) => activity.setVolume(e.currentTarget.valueAsNumber)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
        />
      </span>
    </div>
  );
}

function MeetingSummary({
  session,
  speaker,
  expanded,
  onToggle,
}: {
  session: MeetingSession;
  speaker: string | null | undefined;
  expanded: boolean | undefined;
  onToggle: () => void;
}) {
  const { meeting, phase, participants } = session;
  const speaking = speaker === null ? "You" : speaker && participants.get(speaker);
  return (
    <Button
      type="button"
      variant="ghost"
      className="@container h-auto min-h-11 min-w-0 flex-1 justify-start gap-2.5 px-2 py-1.5 text-left hover:bg-transparent focus-visible:ring-inset disabled:opacity-100 dark:hover:bg-transparent"
      disabled={expanded === undefined}
      aria-expanded={expanded}
      onClick={onToggle}
    >
      {phase === "joined" && speaking ? (
        <AudioLines className="text-emerald-500" aria-hidden="true" />
      ) : (
        <Video aria-hidden="true" className="text-muted-foreground" />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 @min-[16rem]:flex-row @min-[16rem]:items-center @min-[16rem]:gap-2">
        <span className="truncate text-xs">
          <span className="font-semibold">{meetingName(meeting)}</span>
          {meeting.source?.preview && (
            <span className="text-muted-foreground"> · {meeting.source.preview}</span>
          )}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs">
          {phase === "joined" && speaking && (
            <span
              className="truncate font-semibold text-emerald-600 dark:text-emerald-400"
              title={speaking + " speaking"}
            >
              {speaking} speaking
            </span>
          )}
          <span role="status" className="text-muted-foreground truncate text-xs">
            {meetingStatus(phase)}
            {phase === "joined" &&
              ` · ${participants.size + 1} ${participants.size ? "participants" : "participant"}`}
          </span>
        </span>
      </span>
    </Button>
  );
}

function visibleParticipants(
  participants: MeetingSession["participants"],
  speaker: string | null | undefined,
) {
  const visible: string[] = [];
  for (const id of participants.keys()) {
    visible.push(id);
    if (visible.length === 4) break;
  }
  if (speaker && participants.has(speaker) && !visible.includes(speaker))
    visible[visible.length - 1] = speaker;
  return visible;
}

function MeetingSuggestion({
  session,
  compact = false,
}: {
  session: MeetingSession;
  compact?: boolean;
}) {
  const { send } = AppActor.useActorRef();
  const selection = useContext(MeetingSelection);
  const { expanded } = session;
  const { meeting, phase, participants, error, activity } = session;
  const { speaker, unread } = useSyncExternalStore(activity.subscribe, activity.snapshot);
  const visible = visibleParticipants(participants, speaker);
  const hidden = participants.size - visible.length;
  const chatLabel = unread ? `Meeting chat · ${unread} unread` : "Meeting chat";
  const name = meetingName(meeting);
  const pinned = selection?.pinnedId === meeting.id;
  const hasDetails = phase === "joined" || phase === "failed";
  return (
    <section
      aria-label="Current meeting"
      className={
        compact
          ? "bg-card overflow-hidden rounded-xl border"
          : "bg-muted/40 @container border-b first:rounded-t-[inherit]"
      }
    >
      <div
        className={cn(
          "hover:bg-muted has-focus-visible:bg-muted flex flex-wrap items-center rounded-t-[inherit]",
          compact ? "px-1" : "gap-1 px-2",
        )}
      >
        <MeetingSummary
          session={session}
          speaker={speaker}
          expanded={hasDetails ? expanded : undefined}
          onToggle={() => selection?.toggleDetails(session)}
        />
        {phase === "joined" && (
          <>
            <div
              className={cn(
                "order-last w-full pb-1",
                !compact && "@xl:order-none @xl:w-64 @xl:pb-0",
              )}
            >
              <MeetingControls activity={activity} />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className={cn(
                "relative",
                compact ? "size-8" : "size-11",
                unread ? "text-primary bg-primary/10" : "text-muted-foreground",
              )}
              aria-label={chatLabel}
              title={chatLabel}
              onClick={() => {
                send({ type: "openMeeting", id: meeting.id, name });
                activity.openChat();
              }}
            >
              <MessageSquare aria-hidden="true" />
              {unread > 0 && (
                <span className="bg-primary text-primary-foreground absolute top-0 right-0 min-w-4 rounded-full px-1 text-[10px] leading-4">
                  {unread > 99 ? "99+" : unread}
                </span>
              )}
            </Button>
          </>
        )}
        {phase === "joined" && selection && selection.sessions.size > 1 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              compact ? "size-8" : "size-11",
              pinned ? "text-primary" : "text-muted-foreground",
            )}
            aria-label="Pin meeting"
            aria-pressed={pinned}
            title={pinned ? "Pinned in picture-in-picture" : "Pin meeting in picture-in-picture"}
            disabled={pinned}
            onClick={() => selection.pin(meeting.id)}
          >
            <Pin className={pinned ? "fill-current" : undefined} />
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("text-muted-foreground", compact ? "size-8" : "size-11")}
          aria-label="Open meeting"
          title="Open meeting"
          onClick={() => {
            send({ type: "openMeeting", id: meeting.id, name });
          }}
        >
          <Maximize2 aria-hidden="true" />
        </Button>
        <LeaveMeeting id={meeting.id} compact={compact} />
      </div>
      {hasDetails && expanded && (
        <div className="max-h-36 space-y-2 overflow-y-auto px-4 pt-2 pb-3 text-xs">
          {phase === "joined" && (
            <ul aria-label="Participants" className="flex gap-1.5 overflow-hidden">
              <li
                className={cn(
                  "bg-background shrink-0 rounded-md border px-2 py-1",
                  speaker === null && "border-emerald-500",
                )}
              >
                You
              </li>
              {visible.map((id) => (
                <li
                  key={id}
                  className={cn(
                    "bg-background max-w-full truncate rounded-md border px-2 py-1",
                    speaker === id && "border-emerald-500",
                  )}
                >
                  {participants.get(id)}
                </li>
              ))}
              {hidden > 0 && (
                <li
                  className="text-muted-foreground shrink-0 px-1 py-1"
                  aria-label={`${hidden} more participants`}
                >
                  +{hidden}
                </li>
              )}
            </ul>
          )}
          {error && <p role="alert">{error}</p>}
          <RetryMeeting id={meeting.id} />
        </div>
      )}
    </section>
  );
}

function MeetingWindowControls({ id }: Pick<Meeting, "id">) {
  const { send } = AppActor.useActorRef();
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
      <LeaveMeeting id={id} />
    </>
  );
}

export function MeetingHeaderStatus({ id }: { id: string }) {
  const session = useContext(MeetingSelection)?.sessions.get(id);
  if (!session) return null;
  const { phase, connectionStats } = session;
  return (
    <>
      <span role="status" className="text-muted-foreground ms-2 text-xs font-normal">
        {meetingStatus(phase)}
      </span>
      {phase === "joined" && <MeetingConnectionInfo stats={connectionStats} />}
    </>
  );
}

export function MeetingSurfaces({ visibleId }: { visibleId?: string }) {
  const selection = useContext(MeetingSelection);
  const pin = selection?.pin;
  const visiblePhase = visibleId ? selection?.sessions.get(visibleId)?.phase : undefined;
  useLayoutEffect(() => {
    if (visibleId && visiblePhase && visiblePhase !== "failed") pin?.(visibleId);
  }, [visibleId, visiblePhase, pin]);
  const { meetingPip } = useConversationServices();
  const pinned = selection?.pinnedId ? selection.sessions.get(selection.pinnedId) : undefined;
  const active = selection?.pipEnabled === true && pinned?.phase === "joined";
  const [floating, setFloating] = useState(false);
  useEffect(() => {
    if (!active) return;
    const detach = meetingPip?.(setFloating);
    return () => {
      detach?.();
      setFloating(false);
    };
  }, [active, meetingPip]);
  const [requests, setRequests] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div
        ref={setRequests}
        className="fixed right-4 bottom-4 z-50 flex max-h-[75vh] w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-auto rounded-xl shadow-lg empty:hidden"
      />
      {Array.from(selection?.sessions ?? [], ([id, session]) => (
        <MeetingSurface
          requests={requests}
          key={id}
          sidebar={id === (visibleId ?? selection?.pinnedId) ? (selection?.sidebar ?? null) : null}
          visible={id === visibleId}
          pip={floating && active && pinned === session}
          session={session}
        />
      ))}
    </>
  );
}

function MeetingSurface({
  requests,
  sidebar,
  visible,
  pip,
  session,
}: {
  sidebar: HTMLDivElement | null;
  requests: HTMLDivElement | null;
  visible: boolean;
  pip: boolean;
  session: MeetingSession;
}) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const selection = useContext(MeetingSelection);
  if (!selection) return null;
  const { attempt, room, error, meeting } = session;
  return (
    <section
      aria-label="Meeting"
      inert={!visible}
      className={cn(
        "bg-background @container relative flex min-h-0 flex-1 flex-col",
        !visible && "pointer-events-none invisible absolute inset-0",
      )}
    >
      {room ? (
        <div className="min-h-0 flex-1">
          <MeetingStage
            onLeave={() => selection.leave(meeting.id)}
            requests={requests}
            key={attempt}
            pip={pip ? session : undefined}
            session={session}
            room={room}
            footer={visible ? footer : null}
            sidebar={sidebar}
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
      {visible && (
        <footer
          role="group"
          aria-label="Call actions"
          className="grid shrink-0 grid-cols-2 items-center gap-2 px-3 py-2 @min-[36rem]:grid-cols-[1fr_auto_1fr] [&_button]:size-11 [&_svg]:size-5!"
        >
          <div className="flex gap-1">
            <OpenMeetingInBrowser href={meeting.href} />
            <CopyMeetingLink compact href={meeting.href} />
          </div>
          <div
            ref={setFooter}
            className="flex flex-wrap items-center justify-center gap-1 @max-[36rem]:col-span-2 @max-[36rem]:row-start-1 @max-[36rem]:empty:hidden"
          />
          <div className="flex justify-end gap-1">
            <MeetingWindowControls id={meeting.id} />
          </div>
        </footer>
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

export function MeetingLink({
  meeting,
  label,
  compact,
  inline,
}: {
  meeting: Meeting;
  label?: ReactNode;
  compact?: boolean;
  inline?: boolean;
}) {
  const selection = useContext(MeetingSelection);
  const source = useContext(MeetingOrigin);
  const { href, title } = meeting;
  return (
    <span
      className={
        compact
          ? "inline-flex"
          : cn(
              "bg-card inline-flex max-w-full items-center border",
              inline ? "h-lh rounded-md align-top" : "rounded-lg align-middle",
            )
      }
    >
      <Button
        asChild
        variant="ghost"
        size={compact ? "icon" : inline ? "xs" : "default"}
        className={cn(
          !compact && "min-w-0 shrink justify-start rounded-e-none",
          inline && "h-full",
        )}
      >
        <a
          aria-label={compact ? "Join meeting" : undefined}
          title={compact ? "Join meeting" : undefined}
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
          {!compact && (
            <>
              <span className="truncate">{label ?? title ?? "Chatzone Meet"}</span>
              <ChevronRight aria-hidden="true" className="text-muted-foreground size-3.5" />
            </>
          )}
        </a>
      </Button>
      <CopyButton
        label="Copy meeting link"
        value={href}
        size={inline ? "icon-xs" : "icon"}
        className={cn(
          compact ? "text-muted-foreground" : "rounded-s-none border-s",
          inline && "h-full",
        )}
      />
    </span>
  );
}

const heightKey = "horse.calendar.meetingsHeight";

export function CalendarMeetings({
  exclude,
  resizable = false,
}: {
  exclude?: string;
  resizable?: boolean;
}) {
  const [height, setHeight] = useState(() => Number(preference(heightKey)) || undefined);
  const drag = useRef({ y: 0, height: 0 });
  const selection = useContext(MeetingSelection);
  const container = useRef<HTMLDivElement>(null);
  const newest = selection?.pending[0];
  useLayoutEffect(() => {
    if (newest && container.current) container.current.scrollTop = 0;
  }, [newest]);

  if (!selection) return null;
  const sessions = Array.from(selection.sessions).filter(([id]) => id !== exclude);
  if (!newest && !sessions.length) return null;
  function resize(value: number, save: boolean) {
    const panel = container.current!;
    const limit = Math.min(panel.scrollHeight, panel.parentElement!.clientHeight * 0.75);
    const next = Math.min(limit, Math.max(112, Math.round(value)));
    setHeight(next);
    if (save) remember(heightKey, String(next));
  }

  return (
    <>
      {resizable && (
        <div
          role="separator"
          aria-label="Resize pending meetings"
          title="Drag to resize · Double-click to reset"
          aria-orientation="horizontal"
          tabIndex={0}
          className="text-muted-foreground hover:text-foreground focus-visible:text-foreground flex h-5 shrink-0 cursor-row-resize touch-none items-center justify-center gap-2 px-3 select-none before:h-px before:flex-1 before:bg-gradient-to-r before:from-transparent before:to-sidebar-border after:h-px after:flex-1 after:bg-gradient-to-l after:from-transparent after:to-sidebar-border"
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            drag.current = { y: event.clientY, height: container.current!.clientHeight };
          }}
          onPointerMove={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId))
              resize(drag.current.height + drag.current.y - event.clientY, false);
          }}
          onPointerUp={(event) => {
            if (
              event.currentTarget.hasPointerCapture(event.pointerId) &&
              event.clientY !== drag.current.y
            )
              resize(drag.current.height + drag.current.y - event.clientY, true);
          }}
          onKeyDown={(event) => {
            if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
            event.preventDefault();
            resize(container.current!.clientHeight + (event.key === "ArrowUp" ? 24 : -24), true);
          }}
          onDoubleClick={() => {
            setHeight(undefined);
            remember(heightKey, null);
          }}
        >
          <Ellipsis aria-hidden="true" className="size-5" />
        </div>
      )}
      <div
        ref={container}
        role="region"
        aria-label="Meetings"
        style={
          resizable
            ? { maxHeight: height ? `min(75%, max(112px, ${height}px))` : "min(75%, 50dvh)" }
            : undefined
        }
        className="scroll-fade flex max-h-[50dvh] shrink-0 flex-col gap-2 overflow-y-auto p-2 [&>*]:shrink-0"
      >
        {sessions.map(([id, session]) => (
          <MeetingSuggestion key={id} session={session} compact />
        ))}
        <PendingMeetings inSidebar />
      </div>
    </>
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
  const cards = (
    <ul
      ref={row}
      aria-label="Pending meetings"
      tabIndex={!inSidebar && selection.pending.length > 1 ? 0 : undefined}
      className={cn(
        "flex gap-2",
        inSidebar
          ? "flex-col"
          : "scroll-fade-x pointer-events-none absolute inset-x-0 bottom-0 max-h-[50dvh] items-end-safe overflow-auto px-5",
      )}
    >
      {selection.pending.map((meeting) => (
        <PendingCard
          key={meeting.id}
          meeting={meeting}
          selection={selection}
          inSidebar={inSidebar}
        />
      ))}
    </ul>
  );
  // Reserve only the header so opening setup doesn't resize the reversed message scroller.
  return inSidebar ? (
    cards
  ) : (
    <div className="relative mb-2 h-[calc(2.5rem+2px)] shrink-0">{cards}</div>
  );
}

function PendingCard({
  meeting,
  selection,
  inSidebar,
}: {
  meeting: PendingMeeting;
  selection: MeetingSelection;
  inSidebar: boolean;
}) {
  const { id, href, title, source } = meeting;
  const [expanded, setExpanded] = useState(false);
  return (
    <li
      className={cn(
        "bg-card flex min-w-0 shrink-0 flex-col overflow-hidden rounded-xl border shadow-xs",
        !inSidebar && "pointer-events-auto basis-[min(100%,16rem)]",
      )}
    >
      <div className="flex min-w-0 items-center p-1">
        {inSidebar ? (
          <div className="flex min-w-0 flex-1 items-center gap-2.5 px-2 text-sm">
            <Video aria-hidden="true" className="text-muted-foreground size-4 shrink-0" />
            <p className="truncate text-xs font-semibold" title={title}>
              {title ?? source?.preview ?? "Chatzone Meet"}
            </p>
          </div>
        ) : (
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
            className="hover:bg-accent flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left"
          >
            <ChevronRight
              aria-hidden
              className={cn("text-muted-foreground size-4 shrink-0", expanded && "rotate-90")}
            />
            <span className="min-w-0 flex-1 text-xs">
              <span className="block truncate font-semibold">
                <span className="text-muted-foreground">Prepare to join · </span>
                {source && <span className="text-muted-foreground">{source.channel} · </span>}
                {source?.preview ?? title ?? "Chatzone Meet"}
              </span>
              {source?.preview && title && (
                <span className="text-muted-foreground block truncate">{title}</span>
              )}
            </span>
          </button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8 text-muted-foreground"
          aria-label="Dismiss meeting"
          title="Dismiss meeting"
          onClick={() => selection.dismiss(id)}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      {(inSidebar || expanded) && (
        <MeetingSetup
          inSidebar={inSidebar}
          previewActions={
            <div className="bg-background/85 absolute bottom-2 left-2 flex rounded-lg backdrop-blur-sm">
              <OpenMeetingInBrowser href={href} className="size-8 text-foreground" />
              <CopyButton label="Copy meeting link" value={href} className="size-8" />
            </div>
          }
          onConnect={(options) => selection.connect(meeting, options)}
        />
      )}
    </li>
  );
}
