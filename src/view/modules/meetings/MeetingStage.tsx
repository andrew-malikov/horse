import { createPortal } from "react-dom";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  CircleDot,
  Ellipsis,
  Hand,
  LayoutGrid,
  Focus,
  Pin,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  MonitorOff,
  VolumeX,
  Smile,
  UserRound,
  Users,
  Video,
  VideoOff,
  X,
  AudioLines,
  FileText,
  UserPlus,
  Check,
  ChevronRight,
  ChevronDown,
  Volume2,
} from "lucide-react";
import type { MeetingRoom } from "@domain/meeting";
import { reactions, type ConferenceCall, type Track } from "../../../jitsi/conference";
import { useConversationServices } from "@view/backend";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@view/components/ui/dialog";
import { Input } from "@view/components/ui/input";
import { Slider } from "@view/components/ui/slider";
import { Button } from "@view/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { cn } from "@view/lib/tw";
import { MeetingDevices } from "./MeetingSetup";
import { useDeviceSelection } from "./meeting-media";
import { AppActor } from "@view/app-machine";
import { QuickLook } from "../messages/QuickLook";
import { Avatar } from "../messages/Avatar";
import { hue } from "../messages/format";
import { MeetingGallery } from "./MeetingGallery";
import {
  MeetingConnectionInfo,
  MeetingLink,
  Invitations,
  BreakoutRooms,
  MeetingChat,
  Elapsed,
} from "./MeetingPanels";
import { useCall } from "./meeting-call";
import { usePipSource } from "./MeetingPip";
import type { MeetingSession, MeetingEvent } from "./meeting-session";

function Media({
  track,
  volume = 1,
  output,
  resize,
  videos,
  participant,
}: {
  videos?: Map<string | null, HTMLVideoElement>;
  participant?: string | null;
  resize?: (el: HTMLVideoElement) => void;
  track: Track;
  volume?: number;
  output?: string;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const video = track.isVideoTrack();
  useEffect(() => {
    const element = ref.current!;
    void Promise.resolve(track.attach(element)).catch(() => {});
    return () => {
      track.detach(element);
    };
  }, [track]);
  useEffect(() => {
    if (!videos || participant === undefined) return;
    videos.set(participant, ref.current!);
    return () => {
      videos.delete(participant);
    };
  }, [videos, participant]);
  useEffect(() => {
    const element = ref.current!;
    element.volume = volume;
    if (!video && (output || element.sinkId))
      void element.setSinkId?.(output ?? "").catch(() => {});
  }, [volume, output, video]);
  return (
    <video
      onResize={(e) => resize?.(e.currentTarget)}
      autoPlay
      playsInline
      muted={video}
      ref={ref}
      className={cn(
        video ? "absolute inset-0 size-full object-contain" : "hidden",
        video && track.isLocal() && track.getVideoType() !== "desktop" && "-scale-x-100",
      )}
    />
  );
}

function Control({
  panel = false,
  label,
  children,
  active,
  click,
}: {
  panel?: boolean;
  label: string;
  children: ReactNode;
  active?: boolean;
  click: () => void;
}) {
  return (
    <Button
      size="icon-sm"
      variant="ghost"
      className={
        panel
          ? "h-5 w-auto min-w-9 rounded px-2.5 text-muted-foreground aria-pressed:bg-sidebar aria-pressed:text-sidebar-foreground"
          : "relative aria-pressed:bg-blue-500/15 aria-pressed:text-blue-600 dark:aria-pressed:text-blue-400"
      }
      title={label}
      aria-label={label}
      aria-pressed={active}
      onClick={click}
    >
      {children}
    </Button>
  );
}

function ParticipantVolume({
  name,
  value,
  onChange,
}: {
  name: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const label = "Adjust volume for " + name;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button size="icon-xs" variant="ghost" aria-label={label} title={label}>
          {value ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-48 items-center gap-2 px-3 py-2">
        <Slider
          aria-label={name + " volume"}
          value={[value]}
          onValueChange={([next]) => onChange(next!)}
        />
        <span className="text-muted-foreground w-10 shrink-0 text-right text-xs tabular-nums">
          {value}%
        </span>
      </PopoverContent>
    </Popover>
  );
}

function ParticipantMute({
  name,
  muted,
  toggle,
}: {
  name: string;
  muted: boolean;
  toggle: () => void;
}) {
  const label = (muted ? "Unmute " : "Mute ") + name + " for me";
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="absolute right-2 bottom-2 rounded-full bg-black/50 text-white hover:bg-black/75 hover:text-white"
      aria-label={label}
      title={label}
      onClick={toggle}
    >
      {muted ? <VolumeX /> : <Volume2 />}
    </Button>
  );
}

function GuestRequests({
  requests,
  call,
  meeting,
}: {
  requests: HTMLDivElement | null;
  call: ConferenceCall;
  meeting: MeetingSession["meeting"];
}) {
  if (!requests || !call.lobby.size) return null;
  return createPortal(
    Array.from(call.lobby, ([id, name]) => (
      <div key={id} className="bg-popover text-popover-foreground rounded-xl border p-3 text-sm">
        <p role="status" className="wrap-anywhere">
          <strong dir="auto">{name}</strong> wants to join {meeting.title || meeting.id}
        </p>
        <div className="mt-2 flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => call.answerGuest(id, false)}>
            Deny
          </Button>
          <Button size="sm" onClick={() => call.answerGuest(id, true)}>
            Admit
          </Button>
        </div>
      </div>
    )),
    requests,
  );
}

function CallControls({
  call,
  activity,
  devices,
}: {
  call: ConferenceCall;
  activity: MeetingSession["activity"];
  devices: ReturnType<typeof useDeviceSelection>;
}) {
  const { audioMuted, videoMuted, audioDisabled, videoDisabled, volume } = useSyncExternalStore(
    activity.subscribe,
    activity.snapshot,
  );
  const { selected, select } = devices;
  return (
    <>
      {" "}
      <Button
        size="icon-sm"
        variant="ghost"
        className={audioMuted ? "bg-rose-500/10 text-rose-500" : undefined}
        disabled={audioDisabled}
        title={audioMuted ? "Unmute microphone" : "Mute microphone"}
        aria-label={audioMuted ? "Unmute microphone" : "Mute microphone"}
        onClick={() => activity.toggleMedia("audio")}
      >
        {audioMuted ? <MicOff /> : <Mic />}
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        className={videoMuted ? "bg-rose-500/10 text-rose-500" : undefined}
        disabled={videoDisabled}
        title={videoMuted ? "Turn on camera" : "Turn off camera"}
        aria-label={videoMuted ? "Turn on camera" : "Turn off camera"}
        onClick={() => activity.toggleMedia("video")}
      >
        {videoMuted ? <VideoOff /> : <Video />}
      </Button>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="w-5"
            title="Meeting devices"
            aria-label="Meeting devices"
          >
            <ChevronDown />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-64 rounded-2xl p-1.5 shadow-lg">
          <MeetingDevices
            className="gap-1 [--device-height:2.25rem] [&>div]:gap-1"
            selected={selected}
            microphone={{
              active: !audioMuted,
              available: !audioDisabled,
              toggle: () => activity.toggleMedia("audio"),
            }}
            camera={{
              active: !videoMuted,
              available: !videoDisabled,
              toggle: () => activity.toggleMedia("video"),
            }}
            speaker={{
              active: Boolean(volume),
              available: true,
              toggle: () => activity.toggleVolume(),
            }}
            onSelect={(key, id) => {
              select(key, id);
              if (key !== "audioOutput")
                void call.selectDevice(key === "audioInput" ? "audio" : "video", id);
            }}
          />
        </PopoverContent>
      </Popover>
      <Control
        label={call.sharing ? "Stop sharing" : "Share screen"}
        click={() => void call.toggle("desktop")}
        active={call.sharing}
      >
        {call.sharing ? <MonitorOff /> : <MonitorUp />}
      </Control>
      <Control
        label={call.raised ? "Lower hand" : "Raise hand"}
        active={call.raised}
        click={() => call.toggleHand()}
      >
        <Hand />
      </Control>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="React" title="React">
            <Smile />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="flex w-auto gap-1 p-1">
          {Object.entries(reactions).map(([key, icon]) => (
            <Button
              key={key}
              aria-label={key}
              size="icon-sm"
              variant="ghost"
              className="text-xl"
              onClick={() => call.react(key as keyof typeof reactions)}
            >
              {icon}
            </Button>
          ))}
        </PopoverContent>
      </Popover>
    </>
  );
}

function meetingLayout(
  call: ConferenceCall,
  participants: MeetingSession["participants"],
  active: string | null | undefined,
  pin: string | null | undefined,
  speaker: boolean,
  focus: boolean,
) {
  const people = [
    { id: null, name: "You" },
    ...Array.from(participants, ([id, name]) => ({ id, name })),
  ].map((p) => {
    const tracks = call.tracks(p.id);
    return {
      id: p.id,
      name: p.name,
      tracks,
      raised: call.hand(p.id),
      camera: tracks.find(
        (t) => t.isVideoTrack() && t.getVideoType() !== "desktop" && !t.isMuted(),
      ),
      muted: !tracks.some((t) => !t.isVideoTrack() && !t.isMuted()),
      screen: tracks.find((t) => t.getVideoType() === "desktop" && !t.isMuted()),
    };
  });
  const shared = people.find((person) => person.screen);
  const priority = (p: (typeof people)[number]) =>
    p.id === active ? 0 : p.raised ? 1 : !p.muted ? 2 : p.camera ? 3 : 4;
  const ordered = focus ? people.toSorted((a, b) => priority(a) - priority(b)) : people;
  const focused =
    people.find((p) => p.id === pin) ??
    (speaker || focus
      ? (people.find((p) => p.id === active) ?? ordered.find((p) => p.id !== null) ?? people[0])
      : undefined);
  const stage = shared ?? (focus || people.length > 1 ? focused : undefined);
  const grid = shared ? ordered : ordered.filter((p) => p !== stage);
  return { people, stage, grid, shared, alone: people.length === 1 && !shared };
}

function MeetingAvatar({ name, src }: { name: string; src?: string }) {
  const [tint, setTint] = useState<string>();
  const color = tint ?? `oklch(0.55 0.1 ${hue(name)})`;
  return (
    <span
      className="absolute inset-0 grid place-items-center"
      style={{
        background: `radial-gradient(ellipse at center, color-mix(in oklab, ${color} 85%, white), color-mix(in oklab, ${color} 50%, black))`,
      }}
    >
      <Avatar
        name={name}
        src={src}
        onLoad={(image) => {
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 1;
          const context = canvas.getContext("2d");
          if (!context) return;
          try {
            context.imageSmoothingQuality = "high";
            context.drawImage(image, 0, 0, 1, 1);
            const [r, g, b, alpha] = context.getImageData(0, 0, 1, 1).data;
            if (alpha) setTint(`rgb(${r} ${g} ${b})`);
          } catch {
            // Cross-origin images can be displayed but may block pixel reads.
          }
        }}
        className="aspect-square h-auto w-1/5 max-w-28 rounded-full bg-black/30 text-xl text-white [&_span]:text-white!"
      />
    </span>
  );
}

function ParticipantList({
  call,
  people,
  href,
  search,
  setSearch,
  silenced,
  gains,
  onVolume,
}: {
  call: ConferenceCall;
  people: ReturnType<typeof meetingLayout>["people"];
  href: string;
  search: string;
  setSearch: (value: string) => void;
  silenced: Record<string, boolean>;
  gains: Record<string, number>;
  onVolume: (id: string, value: number) => void;
}) {
  const me = AppActor.useSelector((s) => s.context.me);
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto px-2 pb-2">
      <div className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto] gap-2">
        <Input
          aria-label="Search participants"
          placeholder="Search participants"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="bg-muted shrink-0 rounded-lg focus-visible:ring-inset"
        />
        <Invitations href={href} />
      </div>
      <details
        key={call.currentRoom.jid + Boolean(search.trim())}
        open
        className="group/room bg-sidebar-accent/40 rounded-xl px-1 pb-1"
      >
        <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2 py-2.5 text-sm font-semibold">
          <ChevronRight className="text-muted-foreground size-4 shrink-0 transition-transform group-open/room:rotate-90" />
          <span className="truncate">
            {call.currentRoom.name} ({people.length})
          </span>
        </summary>
        {people
          .filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
          .map((p) => (
            <div key={p.id ?? "me"} className="flex items-center gap-2 rounded-md p-2 text-sm">
              <ParticipantAvatar
                name={p.name}
                handle={p.id === null ? me?.username : call.usernames.get(p.id)}
                src={p.id === null ? me?.avatar : call.avatars.get(p.id)}
              />
              <span title={p.name} className="flex-1 truncate">
                {p.name}
              </span>
              {p.id && (
                <ParticipantVolume
                  name={p.name}
                  value={silenced[p.id] ? 0 : Math.round((gains[p.id] ?? 1) * 100)}
                  onChange={(value) => onVolume(p.id!, value)}
                />
              )}
              {!p.camera && <VideoOff className="size-4" />}
              {p.raised && <Hand className="size-4 text-amber-500" />}
              {p.muted && <MicOff className="size-4" />}
            </div>
          ))}
      </details>
      <BreakoutRooms call={call} />
    </div>
  );
}

type RecordingProps = {
  call: ConferenceCall;
  busy: boolean;
  action: (fn: () => Promise<void>) => Promise<void>;
};
function RecordingStatus({ call, busy, action }: RecordingProps) {
  if (!call.recording && !call.summary) return null;
  return (
    <div className="absolute left-4 top-4 flex gap-2 rounded-md bg-black/75 px-2 py-1 text-xs text-white">
      {call.recording && (
        <button
          className="flex items-center gap-1.5"
          disabled={busy}
          aria-label="Stop recording"
          title="Stop recording"
          onClick={() => void action(() => call.record())}
        >
          <span className="size-2 rounded-sm bg-red-500" />
          Recording
        </button>
      )}
      {call.summary && (
        <button
          disabled={busy}
          aria-label="Stop summary"
          title="Stop summary"
          onClick={() => void action(() => call.summarize())}
        >
          Transcribing
        </button>
      )}
    </div>
  );
}

function MeetingOptions({
  call,
  menu,
  setMenu,
  speaker,
  switchView,
  busy,
  action,
  moderator,
  settings,
}: RecordingProps & {
  menu: boolean;
  setMenu: (open: boolean) => void;
  speaker: boolean;
  switchView: () => void;
  moderator: boolean;
  settings: Pick<ReturnType<typeof useCall>, "guestsUntil" | "guests" | "sounds" | "setSounds">;
}) {
  const { guestsUntil, guests, sounds, setSounds } = settings;
  return (
    <Popover open={menu} onOpenChange={setMenu}>
      <PopoverTrigger asChild>
        <Button size="icon-sm" variant="ghost" aria-label="Meeting options" title="Meeting options">
          <Ellipsis />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="flex w-56 flex-col items-stretch p-1 [&_button]:justify-start">
        <Button variant="ghost" onClick={switchView}>
          {speaker ? <LayoutGrid /> : <UserRound />}
          {speaker ? "Grid view" : "Speaker view"}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void action(() => call.record())}>
          <CircleDot />
          {call.recording ? "Stop recording" : "Record meeting"}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => void action(() => call.summarize())}>
          <FileText />
          {call.summary ? "Stop summary" : "Meeting summary"}
        </Button>
        {moderator && (
          <Button
            variant="ghost"
            disabled={busy || !!guestsUntil}
            onClick={() => void action(guests)}
          >
            <UserPlus />
            {guestsUntil ? "Guests allowed" : "Allow guests"}
          </Button>
        )}
        <Button variant="ghost" aria-pressed={sounds} onClick={() => setSounds(!sounds)}>
          <AudioLines />
          Reaction sounds{sounds && <Check className="ml-auto" />}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

function ParticipantAvatar({ name, handle, src }: { name: string; handle?: string; src?: string }) {
  const avatar = <Avatar name={name} src={src} className="size-5 rounded-full text-xs" />;
  return handle ? (
    <QuickLook handle={handle}>
      <button type="button" aria-label={`Show user card for ${name}`}>
        {avatar}
      </button>
    </QuickLook>
  ) : (
    avatar
  );
}
export function MeetingStage({
  onLeave,
  requests,
  session,
  room,
  pip,
  onEvent,
  sidebar,
  footer,
}: {
  onLeave: () => void;
  session: MeetingSession;
  room: MeetingRoom;
  requests: HTMLDivElement | null;
  pip?: MeetingSession;
  onEvent: (event: MeetingEvent) => void;
  footer: HTMLDivElement | null;
  sidebar: HTMLDivElement | null;
}) {
  const state = useCall(session, room, !!sidebar, onEvent);
  const {
    call,
    error,
    setError,
    panel,
    setPanel,

    reaction,
    messages,
    send,
  } = state;
  const { activity, participants, options } = session;
  const { volume, dominantSpeaker, lastSpeaker, unread } = useSyncExternalStore(
    activity.subscribe,
    activity.snapshot,
  );
  const devices = useDeviceSelection(options.devices);
  const [ratios, setRatios] = useState(() => new Map<Track, number>());
  const [gains, setGains] = useState<Record<string, number>>({});
  const [silenced, setSilenced] = useState<Record<string, boolean>>({});
  const [speaker, setSpeaker] = useState(false);
  const [pin, setPin] = useState<string | null>();
  const [search, setSearch] = useState("");
  const me = AppActor.useSelector((s) => s.context.me);
  const href = session.meeting.href;
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [cameras] = useState(() => new Map<string | null, HTMLVideoElement>());
  const [screens] = useState(() => new Map<string | null, HTMLVideoElement>());
  const { activateWindow } = useConversationServices();
  const [confirmShare, setConfirmShare] = useState(false);
  const requestShare = useCallback(() => {
    setConfirmShare(true);
    activateWindow?.();
  }, [activateWindow]);
  usePipSource(pip, call, cameras, screens, requestShare, messages.at(-1), reaction, onLeave);
  if (!call?.joined)
    return (
      <div
        role="status"
        className="grid size-full place-items-center text-sm text-muted-foreground"
      >
        Connecting to MeetZone…
      </div>
    );
  const focus = panel === "focus";
  const active = dominantSpeaker === undefined ? lastSpeaker : dominantSpeaker;
  const { people, stage, grid, shared, alone } = meetingLayout(
    call,
    participants,
    active,
    pin,
    speaker,
    focus,
  );
  const selectPanel = (next: NonNullable<typeof panel>) => {
    if (focus) setPin(undefined);
    setPanel(panel === next ? undefined : next);
  };

  const action = async (fn: () => Promise<void>) => {
    setMenu(false);
    setBusy(true);
    try {
      await fn();
    } catch {
      setError("ChatZone could not complete this action. Check your meeting permissions.");
    } finally {
      setBusy(false);
    }
  };
  const tile = (person: (typeof people)[number], screen?: Track) => {
    const { id, name, camera, raised, muted } = person;
    const video = screen ?? camera;
    const display = id === null ? me?.name || name : name;
    const avatar = id === null ? me?.avatar : call.avatars.get(id);
    return {
      key: screen ? "screen" : (id ?? "local"),
      ratio: video && ratios.get(video),
      content: (
        <div className="relative size-full">
          <button
            type="button"
            aria-pressed={shared ? undefined : pin === id}
            title={screen ? "Shared screen" : name}
            onClick={() => {
              if (!shared) {
                setPin(pin === id ? undefined : id);
                if (!focus) setSpeaker(false);
              }
            }}
            className={cn(
              "relative grid size-full place-items-center overflow-hidden rounded-2xl",
              active === id &&
                !screen &&
                "after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring-2 after:inset-ring-blue-400",
              video && "bg-black",
            )}
          >
            {video ? (
              <Media
                track={video}
                videos={screen ? screens : cameras}
                participant={id}
                resize={(el) => {
                  if (!el.videoWidth || !el.videoHeight) return;
                  const ratio = el.videoWidth / el.videoHeight;
                  setRatios((current) => {
                    if (current.get(video) === ratio) return current;
                    const next = new Map<Track, number>();
                    for (const peer of people)
                      for (const track of peer.tracks)
                        if (current.has(track)) next.set(track, current.get(track)!);
                    return next.set(video, ratio);
                  });
                }}
              />
            ) : (
              <MeetingAvatar key={avatar} name={display} src={avatar} />
            )}
            <span className="absolute bottom-2 left-2 flex max-w-[calc(100%-3.5rem)] items-center gap-1 rounded-full bg-black/50 px-2 py-1 text-xs text-white">
              {!shared && pin === id && <Pin className="size-3.5" />}
              {raised && <Hand className="size-3.5 text-amber-300" />}
              {muted && !screen && <MicOff className="size-3.5" />}
              <span className="truncate">
                {name}
                {screen ? " · Screen" : ""}
              </span>
            </span>
          </button>
          {!screen && (
            <MeetingConnectionInfo
              participant={name}
              stats={id === null ? session.connectionStats : call.remoteStats.get(id)}
            />
          )}
          {id && !screen && (
            <ParticipantMute
              name={name}
              muted={!!silenced[id]}
              toggle={() => setSilenced((current) => ({ ...current, [id]: !current[id] }))}
            />
          )}
        </div>
      ),
    };
  };
  const actions = (
    <>
      <CallControls call={call} activity={activity} devices={devices} />
      <MeetingOptions
        call={call}
        menu={menu}
        setMenu={setMenu}
        speaker={speaker || focus}
        switchView={() => {
          if (focus) setPanel(undefined);
          setSpeaker(!speaker && !focus);
          setPin(undefined);
          setMenu(false);
        }}
        busy={busy}
        action={action}
        moderator={room.moderator}
        settings={state}
      />
    </>
  );
  return (
    <div
      aria-label="Meeting video"
      role="group"
      className="@container relative flex size-full min-h-0 flex-col"
    >
      <GuestRequests requests={requests} call={call} meeting={session.meeting} />
      {confirmShare && (
        <Dialog open onOpenChange={setConfirmShare}>
          <DialogContent className="sm:max-w-sm">
            <DialogTitle>Share your screen</DialogTitle>
            <DialogDescription>
              Choose what to share with {session.meeting.title || "this meeting"} from the main
              window.
            </DialogDescription>
            <Button
              onClick={() => {
                setConfirmShare(false);
                if (!call.sharing) void call.toggle("desktop");
              }}
            >
              <MonitorUp />
              Choose screen
            </Button>
          </DialogContent>
        </Dialog>
      )}
      {people.flatMap(({ id, tracks }) =>
        id
          ? tracks
              .filter((t) => !t.isVideoTrack())
              .map((track) => (
                <Media
                  key={id + track.getId()}
                  track={track}
                  volume={silenced[id] ? 0 : (volume / 100) * (gains[id] ?? 1)}
                  output={devices.selected.audioOutput}
                />
              ))
          : [],
      )}
      <div className="relative flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col gap-2 p-2">
          {stage && <MeetingGallery items={[tile(stage, shared?.screen)]} />}
          {!focus && !!grid.length && (
            <MeetingGallery
              strip={!!stage}
              items={[
                ...grid.map((p) => tile(p)),
                ...(alone
                  ? [
                      {
                        key: "welcome",
                        content: (
                          <div className="@container bg-muted/60 flex size-full flex-col items-center justify-center gap-3 overflow-auto rounded-2xl p-2">
                            <div className="hidden size-16 place-items-center rounded-full bg-blue-500/10 text-blue-600 @sm:grid dark:text-blue-400">
                              <UserPlus className="size-8" />
                            </div>
                            <p className="text-center text-sm font-semibold @sm:text-base">
                              Invite someone to join you
                            </p>
                            <MeetingLink href={href} />
                          </div>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </div>
        {reaction && (
          <div
            role="status"
            className="bg-popover absolute bottom-4 left-4 rounded-full border px-4 py-2 text-sm shadow"
          >
            {reaction}
          </div>
        )}
        <RecordingStatus call={call} busy={busy} action={action} />
      </div>
      {error && (
        <div
          role="alert"
          className="bg-popover absolute bottom-20 left-1/2 z-20 flex max-w-[90%] -translate-x-1/2 items-center gap-2 rounded-xl py-2 pr-2 pl-4 text-sm shadow-lg"
        >
          {error}
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Dismiss error"
            onClick={() => setError("")}
          >
            <X />
          </Button>
        </div>
      )}
      {footer && createPortal(actions, footer)}
      {sidebar &&
        createPortal(
          <>
            <div className="flex shrink-0 items-center justify-between gap-3 px-2 pt-1 pb-3">
              <div
                role="group"
                aria-label="Meeting panels"
                className="bg-sidebar-accent flex items-center rounded-md p-0.5"
              >
                <Control panel label="Focus mode" active={focus} click={() => selectPanel("focus")}>
                  <Focus />
                </Control>
                <Control
                  panel
                  label="Participants"
                  active={panel === "people"}
                  click={() => selectPanel("people")}
                >
                  <Users />
                  <span className="bg-muted-foreground text-background grid h-4 min-w-4 place-items-center rounded-full px-1 text-[10px]">
                    {people.length}
                  </span>
                </Control>
                <Control
                  panel
                  label="Meeting chat"
                  active={panel === "chat"}
                  click={() => selectPanel("chat")}
                >
                  <MessageSquare />
                  {unread > 0 && (
                    <span className="grid h-4 min-w-4 place-items-center rounded-full bg-sidebar-foreground text-sidebar px-1 text-[10px]">
                      {unread}
                    </span>
                  )}
                </Control>
              </div>
              <Elapsed since={call.joinedAt} />
            </div>
            {!footer && <div className="flex flex-wrap justify-center gap-1 py-1">{actions}</div>}
            {focus && (
              <aside
                aria-label="Participant videos"
                className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2"
              >
                {alone && (
                  <div className="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-3 text-center text-sm">
                    <UserPlus aria-hidden="true" className="size-8" strokeWidth={1.5} />
                    <p>You’re the only one here</p>
                    <MeetingLink href={href} />
                  </div>
                )}
                {grid.map((person) => {
                  const card = tile(person);
                  return (
                    <div
                      key={card.key}
                      className={cn(
                        "w-full shrink-0",
                        person.camera || person.id === active || person.raised || !person.muted
                          ? "aspect-video"
                          : "aspect-[5/2]",
                      )}
                    >
                      {card.content}
                    </div>
                  );
                })}
              </aside>
            )}
            {panel && panel !== "focus" && (
              <aside
                aria-label={panel === "chat" ? room.chat?.name || "Meeting chat" : "Participants"}
                className="flex min-h-0 flex-1 flex-col overflow-hidden"
              >
                {panel === "people" ? (
                  <ParticipantList
                    call={call}
                    people={people}
                    href={href}
                    search={search}
                    setSearch={setSearch}
                    silenced={silenced}
                    gains={gains}
                    onVolume={(id, value) => {
                      setSilenced((current) => ({ ...current, [id]: value === 0 }));
                      if (value) setGains((current) => ({ ...current, [id]: value / 100 }));
                    }}
                  />
                ) : (
                  <MeetingChat
                    messages={messages}
                    usernames={call.usernames}
                    avatars={call.avatars}
                    chat={room.chat}
                    id={session.meeting.id}
                    send={send}
                    onError={setError}
                  />
                )}
              </aside>
            )}
          </>,
          sidebar,
        )}
    </div>
  );
}
