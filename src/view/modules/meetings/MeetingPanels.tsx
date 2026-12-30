import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  MessageSquare,
  MonitorUp,
  Video,
  Signal,
  Check,
  Link2,
  Plus,
  UserPlus,
  DoorOpen,
  ChevronDown,
} from "lucide-react";
import type { MeetingRoom } from "@domain/meeting";
import type { MentionUser, Upload } from "@domain/thread";
import type { ConferenceCall } from "../../../jitsi/conference";
import { AppActor } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "@view/components/ui/dialog";
import { Button } from "@view/components/ui/button";
import type { ConnectionStats } from "./meeting-session";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { Input } from "@view/components/ui/input";
import { Avatar } from "../messages/Avatar";
import { Composer } from "../composer/Composer";
import type { MeetingMessage } from "./meeting-call";
import { continues } from "../messages/format";
import { MessageItem } from "../messages/MessageItem";

export function ShareScreenDialog({
  open,
  onOpenChange,
  meeting,
  room,
  people,
  onChoose,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meeting: string;
  room: string;
  people: { id: string | null; name: string; avatar?: string }[];
  onChoose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="command-dialog w-[404px] max-w-[calc(100%-1.25rem)] max-h-[calc(100dvh-1.25rem)] grid-cols-1 gap-3 overflow-y-auto rounded-2xl border-0 bg-card p-2 shadow-2xl">
        <DialogTitle className="flex h-10.5 items-center gap-2.5 rounded-lg bg-foreground/6 px-3 text-sm">
          <MonitorUp className="text-muted-foreground size-4" />
          Share your screen
        </DialogTitle>
        <dl className="grid grid-cols-[4.75rem_minmax(0,1fr)] items-center gap-x-2 gap-y-3 px-3 pt-1 text-sm font-medium max-[360px]:grid-cols-[4rem_minmax(0,1fr)]">
          <dt className="text-muted-foreground text-xs">Meeting</dt>
          <dd className="flex items-center gap-2">
            <Video className="text-muted-foreground size-4 shrink-0" />
            <span className="wrap-anywhere">{meeting}</span>
          </dd>
          <dt className="text-muted-foreground text-xs">Audience</dt>
          <dd className="flex items-center gap-2">
            <DoorOpen className="text-muted-foreground size-4 shrink-0" />
            <span className="wrap-anywhere">{room}</span>
            <span className="text-muted-foreground shrink-0 text-xs">
              · {people.length === 1 ? "Just you" : people.length + " people"}
            </span>
            <span className="ml-auto flex shrink-0 -space-x-1.5 max-[400px]:hidden">
              {people.slice(1, 4).map((person) => (
                <Avatar
                  key={person.id}
                  name={person.name}
                  src={person.avatar}
                  className="bg-card ring-card size-5.5 rounded-full text-[9px] ring-2"
                />
              ))}
            </span>
          </dd>
        </dl>
        <DialogDescription className="px-3 text-[13px] leading-5 text-pretty">
          Choose what to share in the next step. Nothing is shared until you confirm.
        </DialogDescription>
        <div className="flex flex-wrap justify-end gap-1.5 p-1 *:rounded-lg *:text-[13px] *:focus-visible:ring-workspace-focus">
          <DialogClose asChild>
            <Button variant="workspace">Cancel</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button onClick={onChoose}>
              Choose screen <ArrowRight />
            </Button>
          </DialogClose>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function MeetingLink({ href, compact = false }: { href: string; compact?: boolean }) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 2000);
    return () => clearTimeout(timer);
  }, [feedback]);
  return (
    <Button
      variant={compact ? "ghost" : "default"}
      size={compact ? "icon-sm" : "default"}
      className="relative"
      title="Copy meeting link"
      aria-label="Copy meeting link"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(href);
          setFeedback("Copied");
        } catch {
          setFeedback("Copy failed");
        }
      }}
    >
      {feedback === "Copied" ? <Check /> : <Link2 />}
      {!compact && (feedback || "Copy meeting link")}
      {compact && feedback && (
        <span
          aria-live="polite"
          className="bg-popover text-popover-foreground absolute bottom-full z-20 rounded-lg p-2 text-xs shadow"
        >
          {feedback}
        </span>
      )}
    </Button>
  );
}

export function Invitations({ href, onStage = false }: { href: string; onStage?: boolean }) {
  const [open, setOpen] = useState(false);
  const trigger = (
    <Button
      variant="ghost"
      size="icon"
      className={onStage ? "w-10" : undefined}
      title="Invite participants"
      aria-label="Invite participants"
      aria-expanded={open}
      onClick={onStage ? undefined : () => setOpen(!open)}
    >
      <UserPlus />
    </Button>
  );
  if (onStage)
    return (
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>{trigger}</PopoverTrigger>
        <PopoverContent
          aria-label="Invite participants"
          collisionPadding={12}
          className="max-h-(--radix-popover-content-available-height) overflow-auto rounded-xl p-3"
        >
          <p className="mb-2 text-sm font-semibold">Invite participants</p>
          <InvitationForm href={href} />
        </PopoverContent>
      </Popover>
    );
  return (
    <>
      {trigger}
      {open && (
        <div className="col-span-full grid gap-2">
          <MeetingLink href={href} />
          <InvitationForm href={href} />
        </div>
      )}
    </>
  );
}

function InvitationForm({ href }: { href: string }) {
  const { users, meetingAction } = useConversationServices();
  const me = AppActor.useSelector((s) => s.context.me?.username);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MentionUser[]>([]);
  const [pending, setPending] = useState("");
  const [sent, setSent] = useState<string[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!query.trim()) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void users(query.trim(), "").then(
        (list) => {
          if (!cancelled) setResults(list.filter((u) => u.username !== me && u.id).slice(0, 6));
        },
        () => {
          if (!cancelled) setError("Couldn’t search for people.");
        },
      );
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, users, me]);
  return (
    <div className="grid gap-2">
      <Input
        aria-label="Find people to invite"
        placeholder="Search by name or username"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setResults([]);
          setError("");
        }}
      />
      <p className="text-muted-foreground text-xs">Send the meeting link by direct message.</p>
      {results.map((user) => (
        <div key={user.username} className="flex items-center gap-2 text-sm">
          <Avatar name={user.name} src={user.avatar} className="size-7" />
          <span className="min-w-0 flex-1 truncate">
            {user.name}
            <span className="text-muted-foreground block truncate text-xs">@{user.username}</span>
          </span>
          <Button
            size="sm"
            variant="secondary"
            disabled={!!pending || sent.includes(user.username)}
            onClick={async () => {
              setPending(user.username);
              setError("");
              try {
                await meetingAction({ type: "invite", href, userId: user.id! });
                setSent((prev) => [...prev, user.username]);
              } catch {
                setError("Couldn’t send the invitation.");
              } finally {
                setPending("");
              }
            }}
          >
            {sent.includes(user.username)
              ? "Sent"
              : pending === user.username
                ? "Sending…"
                : "Invite"}
          </Button>
        </div>
      ))}
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  );
}

export function RoomPicker({ call, count }: { call: ConferenceCall; count: number }) {
  if (!call.rooms.length && !call.canCreateRoom) return null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="workspace"
          size="sm"
          aria-label={"Rooms · " + call.currentRoom.name}
          title={"Rooms · " + call.currentRoom.name}
          className="min-w-8 max-w-40 shrink gap-1.5 text-[13px] data-[state=open]:workspace-active max-[700px]:px-2 max-[420px]:w-6 max-[420px]:min-w-6 max-[420px]:px-0!"
        >
          <DoorOpen />
          <span className="truncate max-[700px]:hidden">{call.currentRoom.name}</span>
          <ChevronDown className="size-3 max-[700px]:hidden" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        aria-label="Rooms"
        align="start"
        collisionPadding={8}
        className="flex max-h-(--radix-popover-content-available-height) w-72 flex-col gap-1 overflow-auto rounded-2xl border-0 p-2 shadow-xl dark:ring-1 dark:ring-white/10 *:shrink-0"
      >
        <div className="text-muted-foreground px-3 py-1 text-xs font-medium">Rooms</div>
        <div className="bg-foreground/6 flex items-center gap-2 rounded-lg px-2.5 py-2 text-[13px] font-medium">
          <DoorOpen className="size-4 text-muted-foreground" />
          <span className="flex-1 truncate">
            {call.currentRoom.name} ({count})
          </span>
          <Check aria-label="Current room" className="size-4" />
        </div>
        <BreakoutRooms call={call} />
      </PopoverContent>
    </Popover>
  );
}

export function BreakoutRooms({ call }: { call: ConferenceCall }) {
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      {call.rooms.map((room) => (
        <div
          key={room.jid}
          className="hover:bg-foreground/5 flex items-center gap-2 rounded-lg pl-2.5 pr-1 py-0.5 text-[13px] font-medium"
        >
          <DoorOpen className="size-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 truncate">
            {room.name} ({room.count})
          </span>
          <Button
            size="sm"
            variant="workspace"
            className="text-xs"
            aria-label={"Join " + room.name}
            onClick={() =>
              void call.switchRoom(room.jid).catch(() => setError("Couldn’t switch rooms."))
            }
          >
            Join
          </Button>
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
      {call.canCreateRoom &&
        (creating ? (
          <form
            className="bg-muted flex flex-col gap-3 rounded-xl p-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!name.trim()) return;
              try {
                setError("");
                call.createRoom(name.trim());
                setName("");
                setCreating(false);
              } catch {
                setError("Couldn’t create room.");
              }
            }}
          >
            <Input
              autoFocus
              aria-label="Room name"
              placeholder="Room name"
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" type="button" onClick={() => setCreating(false)}>
                Cancel
              </Button>
              <Button disabled={!name.trim()}>Create</Button>
            </div>
          </form>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="w-full justify-start text-[13px]"
            onClick={() => setCreating(true)}
          >
            <Plus />
            Create room
          </Button>
        ))}
    </>
  );
}

export function MeetingChat({
  messages,
  usernames,
  avatars,
  chat,
  id,
  send,
  onError,
}: {
  messages: MeetingMessage[];
  usernames: ReadonlyMap<string, string>;
  avatars: ReadonlyMap<string, string>;
  chat: MeetingRoom["chat"];
  id: string;
  send: (text: string, files: Upload[]) => Promise<void>;
  onError: (message: string) => void;
}) {
  const { users } = useConversationServices();
  const destination = chat?.thread ?? chat?.channel ?? id;
  const findUsers = useCallback((term: string) => users(term, destination), [users, destination]);
  const [sending, setSending] = useState(false);
  const history = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const last = messages.at(-1);
  useEffect(() => {
    const el = history.current;
    if (last?.id && el && following.current) el.scrollTop = el.scrollHeight;
  }, [last]);
  return (
    <>
      <div
        ref={history}
        onScroll={(e) => {
          const el = e.currentTarget;
          following.current = el.scrollHeight - el.clientHeight - el.scrollTop < 48;
        }}
        className="min-h-0 flex-1 overflow-auto px-4 py-2 text-sm"
      >
        {!messages.length && (
          <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-3">
            <div aria-hidden className="relative h-9 w-10 opacity-80">
              <MessageSquare
                className="absolute top-0 right-0 size-7 -scale-x-100 opacity-45"
                strokeWidth={1.5}
              />
              <MessageSquare
                className="fill-card absolute bottom-0 left-0 size-7"
                strokeWidth={1.5}
              />
            </div>
            <p>No messages yet</p>
          </div>
        )}
        <ol className="flex flex-col pb-3 empty:hidden">
          {messages.map((message, i) => {
            const previous = messages[i - 1];
            const grouped =
              previous?.participantId === message.participantId &&
              previous?.username === message.username &&
              continues(previous, message);
            return (
              <MessageItem
                key={message.id}
                message={
                  message.participantId && !message.username
                    ? {
                        ...message,
                        username: usernames.get(message.participantId) ?? "",
                        avatar: message.avatar ?? avatars.get(message.participantId),
                      }
                    : message
                }
                grouped={grouped}
                className={grouped ? "mt-0.5" : "mt-3.5 first:mt-0"}
              />
            );
          })}
        </ol>
      </div>
      <div className="p-3 [&_[data-slot=reply-composer]]:m-0 [&_[contenteditable]]:max-h-32">
        <Composer
          id={"meeting:" + id + ":" + destination}
          typingId={destination}
          label="Meeting message"
          formattingAbove
          placeholder={chat?.thread ? "Reply to this thread…" : "Message…"}
          destination="Meeting chat"
          disabled={sending}
          users={findUsers}
          allowFiles={!!chat}
          onSend={(text, files, _, clear) => {
            setSending(true);
            void send(text.trim(), files)
              .then(
                () => {
                  following.current = true;
                  clear();
                },
                () => onError("Message could not be sent."),
              )
              .finally(() => setSending(false));
            return true;
          }}
        />
      </div>
    </>
  );
}

export function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const secs = Math.floor((now - since) / 1000);
  return (
    <span className="text-muted-foreground shrink-0 text-xs tabular-nums max-[530px]:hidden">
      {[...(secs >= 3600 ? [Math.floor(secs / 3600)] : []), Math.floor(secs / 60) % 60, secs % 60]
        .map((n) => String(n).padStart(2, "0"))
        .join(":")}
    </span>
  );
}

export function MeetingConnectionInfo({
  stats,
  participant,
}: {
  stats?: ConnectionStats;
  participant?: string;
}) {
  const title = participant ? participant + " connection details" : "Connection info";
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
          aria-label={title}
          className={
            participant
              ? "tile-control tile-signal absolute right-2 top-2 rounded-full bg-black/50 text-white hover:bg-black/75 hover:text-white"
              : "ms-1 text-muted-foreground max-[420px]:ms-0 max-[420px]:w-6"
          }
        >
          <Signal aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent aria-label={title} align="start" className="w-60 p-3 text-xs">
        <h2 className="font-semibold">{title}</h2>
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
