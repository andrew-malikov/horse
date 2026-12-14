import type { Status } from "@domain/thread";
import { useState } from "react";
import {
  Circle,
  CircleCheck,
  CircleMinus,
  Clock,
  LogIn,
  LogOut,
  MessageCirclePlus,
} from "lucide-react";

import { AppActor } from "@view/app-machine";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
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
import type { SignIn } from "@view/modules/settings/useSignIn";
import { StatusAvatar } from "@view/modules/threads/Avatar";
import { formatUntil } from "@view/modules/threads/format";
import { CustomStatusEmoji } from "@view/modules/threads/Markdown";

import { accountKey } from "@view/preferences";
import { CustomStatusForm } from "./CustomStatusForm";

const hour = 3_600_000;
/** How long Do Not Disturb lasts, from now; undefined until changed. */
const dndFor: [string, (now: number) => number | undefined][] = [
  ["Don't clear", () => undefined],
  ["30 mins", (now) => now + hour / 2],
  ["1 hour", (now) => now + hour],
  ["2 hours", (now) => now + 2 * hour],
  ["Tomorrow", (now) => new Date(now).setHours(24 + 9, 0, 0, 0)],
];

/** The connected user's picture; opens status and account actions. */
export function ProfileMenu({ signIn }: { signIn: SignIn }) {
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
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) send({ type: "profile" });
      }}
    >
      {/* Dims the conversation, the nearest positioned ancestor, while the menu is open. */}
      {open && <div className="absolute inset-0 z-10 bg-black/50" />}
      <DropdownMenuTrigger
        aria-label="Profile"
        className="focus-visible:ring-ring/50 relative z-20 flex size-8 items-center justify-center rounded-md outline-none focus-visible:ring-[3px]"
      >
        <StatusAvatar user={me} className="size-6 text-[10px]" dot="size-2 ring-background" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        {/* Who I am reads as a card; the groups below are set apart by space and a heading, not lines. */}
        <div className="bg-muted/50 rounded-sm">
          <div className="flex items-center gap-2 p-2 text-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{me.name}</p>
              <p className="text-muted-foreground truncate">@{me.username}</p>
            </div>
            <DropdownMenuItem
              asChild
              disabled={!!signIn.progress}
              onSelect={() => void signIn.start()}
            >
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Log In"
                title={signIn.progress ?? "Log In"}
              >
                <LogIn />
              </Button>
            </DropdownMenuItem>
          </div>
          {me.customStatus && (
            <div className="px-2 pb-2 text-sm">
              <div className="flex items-center gap-2">
                {me.customStatus.emoji && (
                  <span className="leading-none">
                    <CustomStatusEmoji {...me.customStatus} />
                  </span>
                )}
                <p className="min-w-0 flex-1 truncate">{me.customStatus.text}</p>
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

export function CustomStatusButton() {
  const server = AppActor.useSelector((s) => s.context.settings.server);
  const me = AppActor.useSelector((s) => s.context.me);
  const { send } = AppActor.useActorRef();
  const [statusOpen, setStatusOpen] = useState(false);
  if (!me) return null;

  const account = accountKey(server, me);
  const label = me.customStatus ? "Edit custom status" : "Set custom status";
  return (
    <Popover
      open={statusOpen}
      onOpenChange={(next) => {
        setStatusOpen(next);
        if (next) send({ type: "profile" });
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="bg-muted text-muted-foreground hover:text-foreground data-[state=open]:text-foreground -mr-3 h-6 w-10 translate-x-1.5 rounded-l-full rounded-r-none pr-2 transition-transform duration-200 ease-out group-hover/profile:translate-x-0 group-focus-within/profile:translate-x-0 data-[state=open]:translate-x-0 motion-reduce:transition-none"
          aria-label={label}
          title={statusOpen ? undefined : me.customStatus?.text || undefined}
        >
          {me.customStatus ? (
            <CustomStatusEmoji
              {...me.customStatus}
              emoji={me.customStatus.emoji || "speech_balloon"}
            />
          ) : (
            <MessageCirclePlus className="size-3.5" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        alignOffset={-20}
        sideOffset={8}
        aria-label="Custom status"
        className="w-72 rounded-xl p-2"
      >
        <CustomStatusForm
          key={account}
          account={account}
          current={me.customStatus}
          onClose={() => setStatusOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
