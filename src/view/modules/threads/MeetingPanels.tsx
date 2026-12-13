import { useCallback, useEffect, useRef, useState } from "react";
import { Signal, Check, Link2, Plus, UserPlus } from "lucide-react";
import type { MeetingMessage, MeetingRoom } from "@domain/meeting";
import type { MentionUser, Upload } from "@domain/thread";
import type { ConferenceCall } from "../../../jitsi/conference";
import { AppActor } from "@view/app-machine";
import { useConversationServices } from "@view/backend";
import { Button } from "@view/components/ui/button";
import type { ConnectionStats } from "./meeting-session";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { Input } from "@view/components/ui/input";
import { Avatar } from "./Avatar";
import { Composer } from "./Composer";
import { Markdown } from "./Markdown";
import { DownloadButton } from "./MessageActions";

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
          className="bg-popover text-popover-foreground absolute top-full z-20 rounded-lg p-2 text-xs shadow"
        >
          {feedback}
        </span>
      )}
    </Button>
  );
}

export function Invitations({ href }: { href: string }) {
  const { users, meetingAction } = useConversationServices();
  const me = AppActor.useSelector((s) => s.context.me?.username);
  const [open, setOpen] = useState(false);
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
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        <UserPlus />
        Invite participants
      </Button>
      {open && (
        <>
          <MeetingLink href={href} />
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
              <Avatar name={user.name} src={user.avatar} className="size-7 rounded-full" />
              <span className="min-w-0 flex-1 truncate">
                {user.name}
                <span className="text-muted-foreground block truncate text-xs">
                  @{user.username}
                </span>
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
        </>
      )}
    </div>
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
          className="bg-muted flex items-center gap-2 rounded-xl p-2 pl-3 text-sm"
        >
          <span className="min-w-0 flex-1 truncate">
            {room.name} ({room.count})
          </span>
          <Button
            size="sm"
            variant="outline"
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
          <Button variant="ghost" className="mt-auto" onClick={() => setCreating(true)}>
            <Plus />
            Create room
          </Button>
        ))}
    </>
  );
}

export function MeetingChat({
  messages,
  chat,
  id,
  send,
  onError,
}: {
  messages: MeetingMessage[];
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
  const last = messages.at(-1)?.id;
  useEffect(() => {
    const el = history.current;
    if (last && el && following.current) el.scrollTop = el.scrollHeight;
  }, [last]);
  return (
    <>
      <div
        ref={history}
        onScroll={(e) => {
          const el = e.currentTarget;
          following.current = el.scrollHeight - el.clientHeight - el.scrollTop < 48;
        }}
        className="min-h-0 flex-1 overflow-auto px-4 text-sm"
      >
        <div className="flex flex-col gap-4 py-4">
          {!messages.length && <p className="text-muted-foreground">No messages yet</p>}
          {messages.map((m, i) => {
            const date = new Date(m.at);
            const prev = messages[i - 1];
            return (
              <div key={m.id}>
                {(!prev || new Date(prev.at).toDateString() !== date.toDateString()) && (
                  <div className="text-muted-foreground mb-4 text-center text-xs">
                    {date.toLocaleDateString(undefined, { month: "long", day: "numeric" })}
                  </div>
                )}
                <div className="flex gap-2.5">
                  <Avatar
                    name={m.name}
                    src={m.avatar}
                    className="size-7 shrink-0 rounded-full text-xs"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-baseline gap-x-2">
                      <strong className="wrap-anywhere">{m.name}</strong>
                      <time className="text-muted-foreground text-xs">
                        {date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                      </time>
                    </div>
                    <Markdown text={m.text} channelId={chat?.channel} />
                    {m.files?.map((file) => (
                      <DownloadButton key={file.id} file={file} />
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="p-3 [&_[data-slot=reply-composer]]:m-0 [&_[data-slot=reply-composer]]:bg-muted [&_[contenteditable]]:max-h-32">
        <Composer
          id={"meeting:" + id + ":" + destination}
          label="Meeting message"
          placeholder={chat?.thread ? "Reply to this thread…" : "Message…"}
          destination="Meeting chat"
          disabled={sending}
          users={findUsers}
          allowFiles={!!chat}
          canSchedule={false}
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
    <span className="text-muted-foreground text-xs tabular-nums">
      {[Math.floor(secs / 3600), Math.floor(secs / 60) % 60, secs % 60]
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
              ? "absolute right-2 top-2 rounded-full bg-black/50 text-white hover:bg-black/75 hover:text-white"
              : "ms-2"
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
