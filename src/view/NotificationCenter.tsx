import {
  AtSign,
  Bell,
  BellOff,
  CalendarPlus,
  Inbox,
  Mail,
  MessageCircle,
  MessagesSquare,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { isToday, isYesterday } from "date-fns";
import { useEffect, useRef, useState } from "react";
import { MarkdownPreview } from "./modules/messages/Markdown";
import { useTextEmojis } from "./modules/messages/useTextEmojis";
import { AppActor } from "./app-machine";
import { Button } from "./components/ui/button";
import { Popover, PopoverContent, PopoverTrigger, popoverCard } from "./components/ui/popover";
import { noticeId, type Notice } from "@domain/notifications";

const icons = {
  mention: AtSign,
  direct: MessageCircle,
  reply: MessagesSquare,
  meeting: CalendarPlus,
  mail: Mail,
};
const date = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
const day = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const time = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

function notificationDay({ at }: Notice) {
  if (isToday(at)) return "Today";
  if (isYesterday(at)) return "Yesterday";
  return day.format(at);
}

function heading(item: Notice) {
  switch (item.kind) {
    case "mail":
      return item.sender + " sent an email";
    case "meeting":
      return "Meeting scheduled";
    case "mention":
      return item.sender + " mentioned you";
    case "direct":
      return item.sender + " sent a message";
    case "reply":
      return item.sender + " replied in a thread";
  }
}

function NotificationText({ text }: { text: string }) {
  const emojis = useTextEmojis(text);
  return <MarkdownPreview text={text} emojis={emojis} />;
}

export function Notifications() {
  const { send } = AppActor.useActorRef();
  const items = AppActor.useSelector((s) => s.context.notices);
  const muted = AppActor.useSelector((s) => s.context.settings.notificationsMuted);
  const [cleared, setCleared] = useState<readonly Notice[]>([]);
  const openingMessage = useRef(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!items.length) return;
    const timer = setInterval(() => send({ type: "expireNotifications" }), 60_000);
    return () => clearInterval(timer);
  }, [items.length, send]);
  const unread = AppActor.useSelector((s) => s.context.notificationsUnread) && !open && !muted;
  const bellLabel = muted ? "Notifications, muted" : "Notifications";

  function close() {
    setOpen(false);
    setCleared([]);
    send({ type: "notificationsSeen" });
  }

  function follow(item: Notice) {
    openingMessage.current = "postId" in item;
    close();
    if (item.kind === "mail") send({ type: "openMail", mailId: item.id });
    else if (item.kind === "meeting")
      send({
        type: "openCalendar",
        appointment: { id: item.event.id, start: item.event.start },
      });
    else send({ type: "openSearchResult", result: { kind: "message", id: item.postId } });
  }

  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        openingMessage.current = false;
        if (value) setOpen(true);
        else close();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="electrobun-webkit-app-region-no-drag text-muted-foreground relative ml-auto size-7 data-[state=open]:workspace-active focus-visible:ring-workspace-focus focus-visible:ring-2"
          title={bellLabel}
          aria-label={unread ? "Notifications, new activity" : bellLabel}
        >
          {muted ? <BellOff /> : <Bell />}
          {unread && (
            <span className="ring-background absolute top-1 right-1 size-1.5 rounded-full bg-blue-500 ring-2" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        onCloseAutoFocus={(event) => {
          if (openingMessage.current) event.preventDefault();
        }}
        side="bottom"
        align="end"
        aria-label="Notifications"
        sideOffset={7}
        collisionPadding={8}
        className={`${popoverCard} @container flex max-h-(--radix-popover-content-available-height) w-[25.625rem] flex-col`}
      >
        <NotificationControls
          muted={muted}
          canClear={items.length > 0}
          onClear={() => {
            setCleared(items);
            send({ type: "clearNotifications" });
          }}
        />
        {!items.length && (
          <div className="flex flex-col items-center gap-2 py-9">
            <Inbox className="text-muted-foreground size-6" />
            <p role="status" className="text-sm font-medium">
              No notifications yet
            </p>
            {cleared.length > 0 && (
              <Button
                autoFocus
                variant="ghost"
                size="sm"
                className="text-muted-foreground text-xs"
                onClick={() => {
                  send({ type: "restoreNotifications", notices: cleared });
                  setCleared([]);
                }}
              >
                <RotateCcw /> Undo clear
              </Button>
            )}
          </div>
        )}
        {open && (
          <div className="max-h-100 overflow-y-auto overscroll-contain">
            {Array.from(Map.groupBy(items, notificationDay), ([label, group]) => (
              <section
                key={label}
                className="grid grid-cols-1 @min-[23rem]:grid-cols-[4.75rem_minmax(0,1fr)]"
              >
                <h3 className="text-muted-foreground px-2.5 pt-2.5 text-xs font-medium">{label}</h3>
                <ol>
                  {group.map((item) => (
                    <li key={noticeId(item)}>
                      <NotificationRow item={item} onOpen={() => follow(item)} />
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function NotificationRow({ item, onOpen }: { item: Notice; onOpen: () => void }) {
  const Icon = icons[item.kind];
  return (
    <button
      type="button"
      className="hover:bg-foreground/6 focus-visible:bg-foreground/6 dark:hover:workspace-active dark:focus-visible:workspace-active focus-visible:ring-workspace-focus grid w-full grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-0.5 rounded-md p-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
      onClick={onOpen}
    >
      <Icon className="text-muted-foreground size-4" />
      <span className="truncate text-sm font-medium">{heading(item)}</span>
      <span className="text-muted-foreground col-span-2 col-start-2 row-start-2 line-clamp-2 wrap-anywhere">
        {item.kind === "mail" ? (
          item.subject
        ) : item.kind === "meeting" ? (
          item.event.title + " · " + date.format(item.event.start)
        ) : (
          <NotificationText text={item.text} />
        )}
      </span>
      <time
        className="text-muted-foreground col-start-3 row-start-1 text-xs tabular-nums"
        title={date.format(item.at)}
      >
        {time.format(item.at)}
      </time>
    </button>
  );
}

function NotificationControls({
  muted,
  canClear,
  onClear,
}: {
  muted: boolean;
  canClear: boolean;
  onClear: () => void;
}) {
  const { send } = AppActor.useActorRef();
  const sounds = AppActor.useSelector((s) => s.context.settings.sounds);
  const audible = sounds && !muted;
  const soundLabel = audible ? "Mute notification sounds" : "Unmute notification sounds";
  const muteLabel = muted ? "Unmute all notifications" : "Mute all notifications";
  return (
    <div className="mb-1 flex h-9 shrink-0 items-center gap-0.5 pr-1 pl-2.5">
      <h2 className="mr-auto text-sm font-semibold">Notifications</h2>
      <Button
        size="icon-sm"
        variant="ghost"
        className="text-muted-foreground"
        title={soundLabel}
        aria-label={soundLabel}
        disabled={muted}
        onClick={() => send({ type: "preferences", preferences: { sounds: !sounds } })}
      >
        {audible ? <Volume2 /> : <VolumeX />}
      </Button>
      <Button
        size="icon-sm"
        variant="ghost"
        className="text-muted-foreground"
        title={muteLabel}
        aria-label={muteLabel}
        onClick={() => send({ type: "preferences", preferences: { notificationsMuted: !muted } })}
      >
        {muted ? <BellOff /> : <Bell />}
      </Button>
      {canClear && (
        <Button
          size="xs"
          variant="ghost"
          className="text-muted-foreground hover:text-destructive h-8"
          onClick={onClear}
        >
          Clear all
        </Button>
      )}
    </div>
  );
}
