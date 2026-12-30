import "./meeting-tile.css";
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
  Search,
  MessageSquare,
  MicOff,
  MonitorUp,
  MonitorOff,
  VolumeX,
  Smile,
  UserRound,
  Users,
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
import type { Profile } from "@domain/thread";
import type { MeetingRoom } from "@domain/meeting";
import { reactions, type ConferenceCall, type Track } from "../../../jitsi/conference";
import { useConversationServices } from "@view/backend";
import { useSidebar } from "@view/components/ui/sidebar";
import { Input } from "@view/components/ui/input";
import { Slider } from "@view/components/ui/slider";
import { Button } from "@view/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { cn } from "@view/lib/tw";
import { MeetingDevices } from "./MeetingSetup";
import { inputControls, useDeviceSelection } from "./meeting-media";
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
  RoomPicker,
  ShareScreenDialog,
  MeetingChat,
  Elapsed,
} from "./MeetingPanels";
import { remoteParticipant, useCall } from "./meeting-call";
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
  resize?: (track: Track, el: HTMLVideoElement) => void;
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
      onResize={(e) => resize?.(track, e.currentTarget)}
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

const callButton =
  "hover:bg-[#ffffff20] hover:text-white dark:hover:bg-[#ffffff20] data-[state=open]:bg-[#ffffff20]";
const mutedButton =
  "bg-[#ff50661f] text-[#ff7582] hover:bg-[#ff506633] hover:text-[#ff7582] dark:hover:bg-[#ff506633]";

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
      variant={panel ? "workspace" : "ghost"}
      className={
        panel
          ? "w-auto gap-1.5 px-2 text-[13px] aria-pressed:bg-foreground/8"
          : cn(callButton, "aria-pressed:bg-[#288cff38] aria-pressed:text-[#80c4ff]")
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
      className="tile-control absolute right-2 bottom-2 rounded-full bg-black/50 text-white hover:bg-black/75 hover:text-white"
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
  const state = useSyncExternalStore(activity.subscribe, activity.snapshot);
  const { audioMuted, videoMuted, audioDisabled, videoDisabled, volume } = state;
  const { selected, select } = devices;
  return (
    <>
      {inputControls(state).map(({ device, label, muted, disabled, Icon }) => (
        <Button
          key={device}
          size="icon-sm"
          variant="ghost"
          className={muted ? mutedButton : callButton}
          disabled={disabled}
          title={label}
          aria-label={label}
          onClick={() => activity.toggleMedia(device)}
        >
          <Icon />
        </Button>
      ))}
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn(callButton, "w-5! @max-[570px]:h-10.5!")}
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
          <Button
            variant="ghost"
            size="icon-sm"
            className={callButton}
            aria-label="React"
            title="React"
          >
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

function meetingPeople(call: ConferenceCall, session: MeetingSession, me: Profile | null) {
  const local = {
    id: null,
    name: "You",
    username: me?.username,
    avatar: me?.avatar,
    display: me?.name || "You",
    stats: session.connectionStats,
  };
  const guests = Array.from(session.participants, ([id, name]) => ({
    ...remoteParticipant(call, id, name),
    display: name,
    stats: call.remoteStats.get(id),
  }));
  return [local, ...guests].map((person) => {
    const tracks = call.tracks(person.id);
    const audio = tracks.filter((t) => !t.isVideoTrack());
    return Object.assign(person, {
      tracks,
      audio,
      raised: call.hand(person.id),
      camera: tracks.find(
        (t) => t.isVideoTrack() && t.getVideoType() !== "desktop" && !t.isMuted(),
      ),
      muted: !audio.some((t) => !t.isMuted()),
      screen: tracks.find((t) => t.getVideoType() === "desktop" && !t.isMuted()),
    });
  });
}

type Person = ReturnType<typeof meetingPeople>[number];

function stageLayout(
  people: Person[],
  active: string | null | undefined,
  pin: string | null | undefined,
  speaker: boolean,
  focus: boolean,
) {
  const shared = people.find((person) => person.screen);
  const priority = (p: Person) =>
    p.id === active ? 0 : p.raised ? 1 : !p.muted ? 2 : p.camera ? 3 : 4;
  const ordered = focus ? people.toSorted((a, b) => priority(a) - priority(b)) : people;
  const focused =
    people.find((p) => p.id === pin) ??
    (speaker || focus
      ? (people.find((p) => p.id === active) ?? ordered.find((p) => p.id !== null) ?? people[0])
      : undefined);
  const stage = shared ?? (focus || people.length > 1 ? focused : undefined);
  const grid = shared ? ordered : ordered.filter((p) => p !== stage);
  return { stage, grid, shared, alone: people.length === 1 && !shared };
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
        className="aspect-square h-auto w-1/5 max-w-28 bg-black/30 text-xl text-white [&_span]:text-white!"
      />
    </span>
  );
}

function useParticipantAudio() {
  const [gains, setGains] = useState<Record<string, number>>({});
  const [silenced, setSilenced] = useState<Record<string, boolean>>({});
  return {
    silenced,
    gain: (id: string) => (silenced[id] ? 0 : (gains[id] ?? 1)),
    toggle(id: string) {
      setSilenced((current) => ({ ...current, [id]: !current[id] }));
    },
    setVolume(id: string, value: number) {
      setSilenced((current) => ({ ...current, [id]: value === 0 }));
      if (value) setGains((current) => ({ ...current, [id]: value / 100 }));
    },
  };
}

function ParticipantList({
  call,
  people,
  href,
  search,
  setSearch,
  audio,
}: {
  call: ConferenceCall;
  people: Person[];
  href: string;
  search: string;
  setSearch: (value: string) => void;
  audio: ReturnType<typeof useParticipantAudio>;
}) {
  return (
    <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-1 gap-2 overflow-auto px-2 pb-2 @min-[36rem]/panels:grid-cols-[1.25fr_1fr] @min-[36rem]/panels:gap-x-4">
      <div className="col-span-full grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <label className="relative">
          <Search className="text-muted-foreground pointer-events-none absolute left-2.5 top-2.5 size-4" />
          <Input
            aria-label="Search participants"
            placeholder="Search participants"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-lg border-0 bg-foreground/6 pl-9 text-[13px] shadow-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-workspace-focus md:text-[13px] dark:bg-foreground/6"
          />
        </label>
        <Invitations href={href} />
      </div>
      <details
        key={call.currentRoom.jid + Boolean(search.trim())}
        open
        className="group/room min-w-0"
      >
        <summary className="flex cursor-pointer list-none items-center gap-1.5 px-2 py-1.5 text-xs font-medium text-muted-foreground">
          <ChevronRight className="text-muted-foreground size-4 shrink-0 transition-transform group-open/room:rotate-90" />
          <span className="truncate">
            {call.currentRoom.name} ({people.length})
          </span>
        </summary>
        {people
          .filter((p) => p.name.toLowerCase().includes(search.trim().toLowerCase()))
          .map((p) => (
            <div
              key={p.id ?? "me"}
              className="flex min-h-9 items-center gap-2 rounded-lg px-2 text-[13px] font-medium hover:bg-foreground/5 [&_svg]:text-muted-foreground"
            >
              <ParticipantAvatar name={p.name} handle={p.username} src={p.avatar} />
              <span title={p.name} className="flex-1 truncate">
                {p.name}
              </span>
              {p.id && (
                <ParticipantVolume
                  name={p.name}
                  value={Math.round(audio.gain(p.id) * 100)}
                  onChange={(value) => audio.setVolume(p.id!, value)}
                />
              )}
              {!p.camera && <VideoOff className="size-4" />}
              {p.raised && <Hand className="size-4 text-amber-500!" />}
              {p.muted && <MicOff className="size-4" />}
            </div>
          ))}
      </details>
      {(call.rooms.length > 0 || call.canCreateRoom) && (
        <div className="min-w-0">
          <h3 className="text-muted-foreground px-2 py-1.5 text-xs font-medium">Breakout rooms</h3>
          <BreakoutRooms call={call} />
        </div>
      )}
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
    <div className="absolute left-1/2 -translate-x-1/2 top-4 flex gap-2 rounded-md bg-black/75 px-2 py-1 text-xs text-white">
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
        <Button
          size="icon-sm"
          variant="ghost"
          className={callButton}
          aria-label="Meeting options"
          title="Meeting options"
        >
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
  const avatar = <Avatar name={name} src={src} className="size-6 text-[10px]" />;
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

function ParticipantTile({
  person,
  screen,
  active,
  pinned,
  onPin,
  audio,
  children,
}: {
  person: Person;
  screen: boolean;
  active: boolean;
  pinned?: boolean;
  onPin: () => void;
  audio: ReturnType<typeof useParticipantAudio>;
  children: ReactNode;
}) {
  const { id, name, raised, muted } = person;
  return (
    <div className={cn("relative size-full", !screen && "meeting-tile")}>
      <button
        type="button"
        aria-pressed={pinned}
        title={screen ? "Shared screen" : name}
        onClick={onPin}
        className={cn(
          "relative grid size-full place-items-center overflow-hidden rounded-2xl",
          active &&
            !screen &&
            "after:absolute after:inset-0 after:rounded-[inherit] after:inset-ring-2 after:inset-ring-blue-400",
          (screen || person.camera) && "bg-black",
        )}
      >
        {children}
        <span className="tile-name absolute bottom-2 left-2 flex max-w-[calc(100%-3.5rem)] items-center gap-1 rounded-full bg-black/50 px-2 py-1 text-xs text-white">
          {pinned && <Pin className="size-3.5" />}
          {raised && <Hand className="size-3.5 text-amber-300" />}
          {muted && !screen && <MicOff className="size-3.5" />}
          <span className="truncate">
            {name}
            {screen ? " · Screen" : ""}
          </span>
        </span>
      </button>
      {!screen && (
        <>
          <MeetingConnectionInfo participant={name} stats={person.stats} />
          {id && (
            <ParticipantMute
              name={name}
              muted={!!audio.silenced[id]}
              toggle={() => audio.toggle(id)}
            />
          )}
        </>
      )}
    </div>
  );
}

function WaitingRoom({
  call,
  person,
  href,
  setError,
}: {
  call: ConferenceCall;
  person: Person;
  href: string;
  setError: (error: string) => void;
}) {
  const main = call.rooms.find((candidate) => candidate.main);
  return (
    <div
      data-waiting
      className="relative flex flex-1 flex-col items-center justify-center gap-4 pb-8 text-white [container-type:size] @max-[460px]:pb-16
              bg-[radial-gradient(ellipse_at_83%_14%,#6086a94d,transparent_58%),radial-gradient(ellipse_at_5%_80%,#3a547766,transparent_62%),radial-gradient(ellipse_at_50%_40%,#47668a_0%,#243b58_55%,#111e31_100%)]"
    >
      <span className="absolute top-3 left-3 flex items-center gap-1.5 rounded-lg bg-black/25 px-2.5 py-1.5 text-xs font-medium">
        {person.raised && <Hand className="size-3.5 text-amber-300" />}
        {person.muted && <MicOff className="size-3.5" />}
        You
      </span>
      <Avatar
        name={person.display}
        src={person.avatar}
        accent
        className="aspect-square h-auto w-[clamp(44px,20cqmin,106px)] text-[clamp(16px,7cqmin,36px)] shadow-[0_8px_28px_-6px_#07162750,0_0_0_1px_#ffffff16] [&_span]:bg-white/10 [&_span]:text-white"
      />
      <p className="max-w-[90%] truncate text-center text-[17px] font-semibold tracking-tight">
        {main ? "You’re alone in " + call.currentRoom.name : "Invite someone to join you"}
      </p>
      {main ? (
        <Button
          className="bg-white text-slate-900 hover:bg-white/90"
          onClick={() =>
            void call.switchRoom(main.jid).catch(() => setError("Couldn’t switch rooms."))
          }
        >
          Return to Main
        </Button>
      ) : (
        <div className="flex items-center rounded-[10px] bg-[#f7f8fb] text-[#192332] shadow-[0_1px_2px_#07162724,0_4px_16px_#07162712] [&>button]:bg-transparent [&>button]:text-[13px] [&>button]:text-inherit [&>button:hover]:bg-[#19233212]">
          <MeetingLink href={href} />
          <span className="h-4 border-l border-[#19233230]" />
          <Invitations href={href} onStage />
        </div>
      )}
    </div>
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
  header,
  footer,
}: {
  onLeave: () => void;
  session: MeetingSession;
  room: MeetingRoom;
  requests: HTMLDivElement | null;
  pip?: MeetingSession;
  onEvent: (event: MeetingEvent) => void;
  header: HTMLDivElement | null;
  footer: HTMLDivElement | null;
  sidebar: HTMLDivElement | null;
}) {
  const state = useCall(session, room, !!sidebar, onEvent);
  const { call, error, setError, panel, setPanel, reaction, messages, send } = state;
  const { activity, options } = session;
  const { volume, dominantSpeaker, lastSpeaker, unread } = useSyncExternalStore(
    activity.subscribe,
    activity.snapshot,
  );
  const devices = useDeviceSelection(options.devices);
  const [ratios, setRatios] = useState(() => new Map<Track, number>());
  const audio = useParticipantAudio();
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
  const { toggleSidebar } = useSidebar();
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
  const people = meetingPeople(call, session, me);
  const { stage, grid, shared, alone } = stageLayout(people, active, pin, speaker, focus);
  const local = people[0]!;
  const waiting = alone && !local.camera && !focus;
  const selectPanel = (next: typeof panel) => {
    if (focus) setPin(undefined);
    setPanel(focus && next === "focus" ? "chat" : next);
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
  const resize = (video: Track, el: HTMLVideoElement) => {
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
  };
  const tile = (person: Person, screen?: Track) => {
    const { id, camera, display, avatar } = person;
    const video = screen ?? camera;
    const pinned = shared ? undefined : pin === id;
    return {
      key: screen ? "screen" : (id ?? "local"),
      ratio: video && ratios.get(video),
      content: (
        <ParticipantTile
          person={person}
          screen={!!screen}
          active={active === id}
          pinned={pinned}
          onPin={() => {
            if (pinned === undefined) return;
            setPin(pinned ? undefined : id);
            if (!focus) setSpeaker(false);
          }}
          audio={audio}
        >
          {video ? (
            <Media
              track={video}
              videos={screen ? screens : cameras}
              participant={id}
              resize={resize}
            />
          ) : (
            <MeetingAvatar key={avatar} name={display} src={avatar} />
          )}
        </ParticipantTile>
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
          if (focus) setPanel("chat");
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
      {header &&
        createPortal(
          <>
            <Elapsed since={call.joinedAt} />
            <RoomPicker call={call} count={people.length} />
          </>,
          header,
        )}
      <GuestRequests requests={requests} call={call} meeting={session.meeting} />
      <ShareScreenDialog
        open={confirmShare}
        onOpenChange={setConfirmShare}
        meeting={session.meeting.title || "This meeting"}
        room={call.currentRoom.name}
        people={people}
        onChoose={() => {
          if (!call.sharing) void call.toggle("desktop");
        }}
      />
      {people.flatMap(({ id, audio: tracks }) =>
        id
          ? tracks.map((track) => (
              <Media
                key={id + track.getId()}
                track={track}
                volume={(volume / 100) * audio.gain(id)}
                output={devices.selected.audioOutput}
              />
            ))
          : [],
      )}
      <div className="relative flex min-h-0 flex-1">
        {waiting ? (
          <WaitingRoom call={call} person={local} href={href} setError={setError} />
        ) : (
          <div className="flex min-w-0 flex-1 flex-col gap-2 p-2 pb-21 @max-[460px]:pb-26">
            {stage && <MeetingGallery items={[tile(stage, shared?.screen)]} />}
            {!focus && !!grid.length && (
              <MeetingGallery strip={!!stage} items={grid.map((p) => tile(p))} />
            )}
          </div>
        )}
        {reaction && (
          <div
            role="status"
            className="bg-popover absolute bottom-24 left-1/2 -translate-x-1/2 rounded-full px-4 py-2 text-sm shadow-lg motion-safe:animate-feedback"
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
            <div
              role="group"
              aria-label="Meeting panels"
              className="flex h-11 shrink-0 items-center gap-1 px-2"
            >
              <Control
                panel
                label="Meeting chat"
                active={panel === "chat"}
                click={() => selectPanel("chat")}
              >
                <MessageSquare />
                Chat
                {unread > 0 && (
                  <span className="grid h-4 min-w-4 place-items-center rounded-full bg-sidebar-foreground text-sidebar px-1 text-[10px]">
                    {unread}
                  </span>
                )}
              </Control>
              <Control
                panel
                label="Participants"
                active={panel === "people"}
                click={() => selectPanel("people")}
              >
                <Users /> People
                <span className="bg-foreground/10 rounded-md px-1.5 text-[11px] tabular-nums">
                  {people.length}
                </span>
              </Control>
              <Control panel label="Focus mode" active={focus} click={() => selectPanel("focus")}>
                <Focus />
              </Control>
              <Button
                variant="workspace"
                size="icon-sm"
                className="ml-auto"
                aria-label="Close meeting panels"
                onClick={toggleSidebar}
              >
                <X />
              </Button>
            </div>
            {!footer && <div className="flex flex-wrap justify-center gap-1 py-1">{actions}</div>}
            {focus ? (
              <aside
                aria-label="Participant videos"
                className="grid min-h-0 flex-1 content-start gap-2 overflow-y-auto px-2 pb-2 @min-[27rem]/panels:grid-cols-2 @min-[40rem]/panels:grid-cols-3"
              >
                {alone && (
                  <div className="text-muted-foreground col-span-full flex flex-col items-center justify-center gap-3 text-center text-sm">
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
            ) : (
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
                    audio={audio}
                  />
                ) : (
                  <MeetingChat
                    messages={messages}
                    usernames={call.usernames}
                    avatars={call.avatars}
                    chat={room.chat}
                    id={state.chatId}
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
