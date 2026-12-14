import { AtSign, Bell, CalendarPlus, MessageCircle, MessagesSquare, Settings } from "lucide-react";
import { useEffect, useState } from "react";
import { standardEmoji } from "@shared/emoji";
import { useConversationServices } from "./backend";
import { AppActor } from "./app-machine";
import { Button } from "./components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./components/ui/popover";
import { SidebarTrigger } from "./components/ui/sidebar";
import { MeetingPipToggle } from "./modules/threads/Meeting";
import { noticeId, type Notice } from "@domain/notifications";

export function BottomBar({ sidebar, onSettings }: { sidebar: boolean; onSettings: () => void }) {
  return (
    <footer className="bg-background text-muted-foreground flex h-8 shrink-0 items-center gap-0.5 border-t px-2 select-none">
      <Button
        variant="ghost"
        size="icon-sm"
        className="size-7"
        title="Settings"
        aria-label="Settings"
        onClick={onSettings}
      >
        <Settings />
      </Button>
      <ConnectionStatus />
      <div className="flex-1" />
      <MeetingPipToggle />
      <Notifications />
      {sidebar && (
        <>
          <span className="bg-border mx-1 h-4 w-px" />
          <SidebarTrigger title="Toggle sidebar" />
        </>
      )}
    </footer>
  );
}

function ConnectionStatus() {
  const server = AppActor.useSelector((s) => s.context.settings.server);
  const status = AppActor.useSelector((s) => {
    if (s.matches({ opening: "offline" })) return "Offline";
    if (!s.matches("ready")) return "Connecting";
    if (!s.context.me) return "Disconnected";
    return s.context.online ? "Connected" : "Reconnecting";
  });
  return (
    <span
      role="status"
      title={server || "Mattermost"}
      className="ml-1 flex items-center gap-1.5 border-l pl-3 text-xs"
    >
      <span
        className={`size-1.5 rounded-full ${status === "Connected" ? "bg-emerald-500" : status === "Disconnected" ? "bg-current" : "bg-amber-500"}`}
      />
      {status}
    </span>
  );
}

const icons = {
  mention: AtSign,
  direct: MessageCircle,
  reply: MessagesSquare,
  meeting: CalendarPlus,
};
const date = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
function heading(item: Notice) {
  switch (item.kind) {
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

function NotificationEmoji({ name }: { name: string }) {
  const { emojiImage } = useConversationServices();
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let active = true;
    void emojiImage(name).then(
      (image) => {
        if (active) setSrc(image);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [emojiImage, name]);
  const label = `:${name}:`;
  return src ? (
    <img className="inline h-[1.25em] align-text-bottom" src={src} alt={label} title={label} />
  ) : (
    label
  );
}

function notificationText(text: string) {
  const parts = [];
  let start = 0;
  for (const match of text.matchAll(/:([\w+-]+):/g)) {
    const name = match[1]!;
    parts.push(
      text.slice(start, match.index),
      standardEmoji(name) ?? <NotificationEmoji key={match.index} name={name} />,
    );
    start = match.index + match[0].length;
  }
  return [...parts, text.slice(start)];
}

function Notifications() {
  const { send } = AppActor.useActorRef();
  const items = AppActor.useSelector((s) => s.context.notices);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!items.length) return;
    const timer = setInterval(() => send({ type: "expireNotifications" }), 60_000);
    return () => clearInterval(timer);
  }, [items.length, send]);
  const unread = AppActor.useSelector((s) => s.context.notificationsUnread) && !open;
  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) send({ type: "notificationsSeen" });
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="relative size-7"
          title="Notifications"
          aria-label={unread ? "Notifications, new activity" : "Notifications"}
        >
          <Bell />
          {unread && (
            <span className="ring-background absolute top-1 right-1 size-1.5 rounded-full bg-blue-500 ring-2" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        aria-label="Notifications"
        className="w-[min(24rem,95vw)] overflow-hidden rounded-xl p-0"
      >
        <div className="flex h-11 items-center justify-between border-b px-4">
          <h2 className="text-sm font-semibold">Notifications</h2>
          {items.length > 0 && (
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
                      setOpen(false);
                      send({ type: "notificationsSeen" });
                      if (item.kind === "meeting")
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
                        {item.kind === "meeting"
                          ? item.event.title + " · " + date.format(item.event.start)
                          : notificationText(item.text)}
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
