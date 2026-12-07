import type { Profile, Status } from "@domain/thread";
import { useState } from "react";
import { Circle, CircleCheck, CircleMinus, Clock, LogOut, X } from "lucide-react";

import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import { cn } from "@view/lib/tw";
import { Avatar } from "@view/modules/threads/Avatar";
import { formatUntil } from "@view/modules/threads/format";
import { MarkdownPreview } from "@view/modules/threads/Markdown";

const hour = 3_600_000;
/** How long Do Not Disturb lasts, from now; undefined until changed. */
const dndFor: [string, (now: number) => number | undefined][] = [
  ["Don't clear", () => undefined],
  ["30 mins", (now) => now + hour / 2],
  ["1 hour", (now) => now + hour],
  ["2 hours", (now) => now + 2 * hour],
  ["Tomorrow", (now) => new Date(now).setHours(24 + 9, 0, 0, 0)],
];

/** The connected user's picture; opens their status and log out. */
export function ProfileMenu() {
  const me = AppActor.useSelector((s) => s.context.me);
  const { send } = AppActor.useActorRef();
  const [open, setOpen] = useState(false);
  if (!me) return null;

  const status = (props: { status: Status; dndUntil?: number }) =>
    send({ type: "status", ...props });
  const statusItem = (value: Status, label: string, Icon: typeof Circle) => (
    <DropdownMenuCheckboxItem
      checked={me.status === value}
      onCheckedChange={() => status({ status: value })}
    >
      <Icon />
      {label}
    </DropdownMenuCheckboxItem>
  );

  // Reopening fetches the status anew: it changes on the server too.
  return (
    <DropdownMenu
      onOpenChange={(next) => {
        setOpen(next);
        if (next) send({ type: "profile" });
      }}
    >
      {/* Dims the conversation, the nearest positioned ancestor, while the menu is open. */}
      {open && <div className="absolute inset-0 z-10 bg-black/50" />}
      {/* Open, the trigger becomes a tab of the menu in its fill and border; the menu shows the avatar. */}
      <DropdownMenuTrigger
        aria-label="Profile"
        className="focus-visible:ring-ring/50 relative z-20 data-[state=open]:bg-popover data-[state=open]:border-border flex size-8 items-center justify-center rounded-md border border-transparent outline-none data-[state=open]:border-b-0 not-data-[state=open]:hover:bg-accent/50 focus-visible:ring-[3px] data-[state=open]:rounded-b-none data-[state=open]:*:invisible"
      >
        <StatusAvatar me={me} className="size-6 text-[10px]" dot="size-2 ring-background" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={0} className="w-64 rounded-tr-none">
        {/* Who I am reads as a card; the groups below are set apart by space and a heading, not lines. */}
        <div className="bg-muted/50 rounded-sm">
          <div className="flex items-center gap-3 p-2">
            <StatusAvatar me={me} className="size-10 text-sm" dot="size-3 ring-popover" />
            <div className="min-w-0 text-sm">
              <p className="truncate font-semibold">{me.name}</p>
              <p className="text-muted-foreground truncate">@{me.username}</p>
            </div>
          </div>
          {me.customStatus && (
            <div className="px-2 pb-2 text-sm">
              <div className="flex items-center gap-2">
                {me.customStatus.emoji && (
                  <span className="leading-none">
                    <MarkdownPreview text={`:${me.customStatus.emoji}:`} />
                  </span>
                )}
                <p className="min-w-0 flex-1 truncate">{me.customStatus.text}</p>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Clear status"
                  onClick={() => send({ type: "clearCustomStatus" })}
                >
                  <X />
                </Button>
              </div>
              {me.customStatus.until && (
                <p className="text-muted-foreground flex items-center gap-1 text-xs">
                  <Clock className="size-3" />
                  Until {formatUntil(me.customStatus.until)}
                </p>
              )}
            </div>
          )}
        </div>
        <DropdownMenuGroup className="mt-1">
          <DropdownMenuLabel>Status</DropdownMenuLabel>
          {statusItem("online", "Online", CircleCheck)}
          {statusItem("away", "Away", Clock)}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <CircleMinus />
              <div>
                Do Not Disturb
                {me.status === "dnd" && me.dndUntil && (
                  <p className="text-muted-foreground text-xs">Until {formatUntil(me.dndUntil)}</p>
                )}
              </div>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {dndFor.map(([label, until]) => (
                <DropdownMenuItem
                  key={label}
                  onSelect={() => status({ status: "dnd", dndUntil: until(Date.now()) })}
                >
                  {label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {statusItem("offline", "Offline", Circle)}
        </DropdownMenuGroup>
        <DropdownMenuItem className="mt-2" onSelect={() => send({ type: "logout" })}>
          <LogOut />
          Log Out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const statusColor: Record<Status, string> = {
  online: "bg-green-600",
  away: "bg-amber-500",
  dnd: "bg-red-600",
  offline: "bg-popover border-2 border-muted-foreground",
};

/** My picture with my status as a dot on its corner; the menu names the status for screen readers. */
function StatusAvatar({ me, className, dot }: { me: Profile; className: string; dot: string }) {
  return (
    <span className="relative">
      <Avatar name={me.name} src={me.avatar} className={className} />
      <span
        className={cn(
          "absolute -right-0.5 -bottom-0.5 rounded-full ring-2",
          statusColor[me.status],
          dot,
        )}
      />
    </span>
  );
}
