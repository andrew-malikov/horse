import {
  AtSign,
  Bell,
  BellOff,
  CalendarPlus,
  Mail,
  MessageCircle,
  MessagesSquare,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MarkdownPreview } from "./modules/messages/Markdown";
import { useTextEmojis } from "./modules/messages/useTextEmojis";
import { AppActor } from "./app-machine";
import { Button } from "./components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./components/ui/popover";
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
  const openingMessage = useRef(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!items.length) return;
    const timer = setInterval(() => send({ type: "expireNotifications" }), 60_000);
    return () => clearInterval(timer);
  }, [items.length, send]);
  const unread = AppActor.useSelector((s) => s.context.notificationsUnread) && !open && !muted;
  const bellLabel = muted ? "Notifications, muted" : "Notifications";
  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        openingMessage.current = false;
        setOpen(value);
        if (!value) send({ type: "notificationsSeen" });
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="electrobun-webkit-app-region-no-drag text-muted-foreground relative ml-auto size-7"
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
        className="w-[min(24rem,95vw)] overflow-hidden rounded-xl p-0"
      >
        <NotificationControls muted={muted} canClear={items.length > 0} />
        {!items.length && (
          <p className="text-muted-foreground px-4 py-8 text-center text-sm">
            No notifications yet
          </p>
        )}
        <ol className="max-h-[min(65vh,28rem)] divide-y overflow-y-auto">
          {open &&
            items.map((item) => {
              const Icon = icons[item.kind];
              return (
                <li key={noticeId(item)}>
                  <button
                    type="button"
                    className="hover:bg-accent focus-visible:bg-accent flex w-full gap-3 px-4 py-3 text-left text-sm outline-none"
                    onClick={() => {
                      openingMessage.current = "postId" in item;
                      setOpen(false);
                      send({ type: "notificationsSeen" });
                      if (item.kind === "mail") send({ type: "openMail", mailId: item.id });
                      else if (item.kind === "meeting")
                        send({
                          type: "openCalendar",
                          appointment: { id: item.event.id, start: item.event.start },
                        });
                      else
                        send({
                          type: "openSearchResult",
                          result: { kind: "message", id: item.postId },
                        });
                    }}
                  >
                    <Icon className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{heading(item)}</span>
                      <span className="text-muted-foreground line-clamp-2 wrap-anywhere">
                        {item.kind === "mail" ? (
                          item.subject
                        ) : item.kind === "meeting" ? (
                          item.event.title + " · " + date.format(item.event.start)
                        ) : (
                          <NotificationText text={item.text} />
                        )}
                      </span>
                      <time className="text-muted-foreground mt-1 block text-xs">
                        {date.format(item.at)}
                      </time>
                    </span>
                  </button>
                </li>
              );
            })}
        </ol>
      </PopoverContent>
    </Popover>
  );
}

function NotificationControls({ muted, canClear }: { muted: boolean; canClear: boolean }) {
  const { send } = AppActor.useActorRef();
  const sounds = AppActor.useSelector((s) => s.context.settings.sounds);
  const audible = sounds && !muted;
  const soundLabel = audible ? "Mute notification sounds" : "Unmute notification sounds";
  const muteLabel = muted ? "Unmute all notifications" : "Mute all notifications";
  return (
    <div className="flex h-11 items-center gap-1 border-b px-4">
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
          className="text-muted-foreground"
          onClick={() => send({ type: "clearNotifications" })}
        >
          Clear all
        </Button>
      )}
    </div>
  );
}
