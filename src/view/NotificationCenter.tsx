import { AtSign, Bell, CalendarPlus, Mail, MessageCircle, MessagesSquare } from "lucide-react";
import { useEffect, useState } from "react";
import { MarkdownPreview } from "./modules/messages/Markdown";
import { emojiNames, standardEmoji } from "@shared/emoji";
import { useConversationServices } from "./backend";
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
  const { emojiImage } = useConversationServices();
  const [emojis, setEmojis] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    for (const name of emojiNames(text)) {
      if (standardEmoji(name)) continue;
      void emojiImage(name).then(
        (src) => {
          if (active && src) setEmojis((current) => ({ ...current, [name]: src }));
        },
        () => {},
      );
    }
    return () => {
      active = false;
    };
  }, [emojiImage, text]);
  return <MarkdownPreview text={text} emojis={emojis} />;
}

export function Notifications() {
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
          className="electrobun-webkit-app-region-no-drag text-muted-foreground relative ml-auto size-7"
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
        side="bottom"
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
