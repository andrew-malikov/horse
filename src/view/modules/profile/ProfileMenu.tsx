import type { Status } from "@domain/thread";
import { useRef, useState } from "react";
import { ChevronDown, LogIn, LogOut, MessageCirclePlus, Pencil } from "lucide-react";
import { AppActor } from "@view/app-machine";
import { Popover, PopoverContent, PopoverTrigger, popoverCard } from "@view/components/ui/popover";
import { Button } from "@view/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@view/components/ui/dropdown-menu";
import type { SignIn } from "@view/modules/settings/useSignIn";
import { StatusAvatar, StatusDot } from "@view/modules/messages/Avatar";
import { formatUntil } from "@view/modules/messages/format";
import { CustomStatusEmoji } from "@view/modules/messages/Markdown";

import { accountKey, availabilityLabels } from "@view/preferences";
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
  const server = AppActor.useSelector((s) => s.context.settings.server);
  const [choosingDnd, setChoosingDnd] = useState(false);
  const editAfterMenu = useRef(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const me = AppActor.useSelector((s) => s.context.me);
  const { send } = AppActor.useActorRef();
  if (!me) return null;

  const statusLabel = me.customStatus ? "Edit custom status" : "Set custom status";
  function editStatus(open: boolean) {
    setStatusOpen(open);
    if (open) send({ type: "profile" });
  }
  const status = (props: { status: Status; dndUntil?: number }) =>
    send({ type: "status", ...props });
  const statusItem = (value: Status) => (
    <DropdownMenuCheckboxItem
      className="h-8 rounded-md gap-3 data-[state=checked]:bg-foreground/6"
      checked={me.status === value}
      onCheckedChange={() => status({ status: value })}
    >
      <StatusDot status={value} className="mx-1 size-2" />
      {availabilityLabels[value]}
    </DropdownMenuCheckboxItem>
  );

  // Reopening fetches the status anew: it changes on the server too.
  return (
    <div className="flex items-center">
      <Popover open={statusOpen} onOpenChange={editStatus}>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="bg-foreground/6 text-muted-foreground hover:text-foreground data-[state=open]:workspace-active focus-visible:ring-workspace-focus -mr-1 h-6.5 w-9 rounded-l-full rounded-r-sm pr-1 text-base focus-visible:ring-2"
            aria-label={statusLabel}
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
        {statusOpen && (
          <PopoverContent
            align="end"
            alignOffset={-28}
            sideOffset={8}
            aria-label="Custom status"
            collisionPadding={8}
            className={`${popoverCard} max-h-(--radix-popover-content-available-height) w-[22.875rem] overflow-y-auto overscroll-contain`}
          >
            <CustomStatusForm
              account={accountKey(server, me)}
              status={me.status}
              current={me.customStatus}
              onClose={() => setStatusOpen(false)}
            />
          </PopoverContent>
        )}
      </Popover>
      <DropdownMenu
        modal={false}
        onOpenChange={(next) => {
          if (next) {
            setChoosingDnd(false);
            send({ type: "profile" });
          }
        }}
      >
        <DropdownMenuTrigger
          aria-label="Profile"
          className="focus-visible:ring-workspace-focus data-[state=open]:workspace-active relative flex size-8 items-center justify-center rounded-md outline-none focus-visible:ring-2"
        >
          <StatusAvatar user={me} className="size-6 text-[10px]" dot="size-2 ring-background" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          collisionPadding={8}
          sideOffset={5}
          onCloseAutoFocus={(event) => {
            if (editAfterMenu.current) {
              editAfterMenu.current = false;
              event.preventDefault();
              editStatus(true);
            }
          }}
          className={`${popoverCard} max-h-(--radix-dropdown-menu-content-available-height) w-64 overflow-y-auto data-[state=closed]:animate-none!`}
        >
          <div className="bg-foreground/4 flex items-center gap-2.5 rounded-lg p-2.5">
            <StatusAvatar user={me} className="size-9 text-xs" dot="size-2 ring-popover" />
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
          <DropdownMenuItem
            className="mt-1 gap-3 rounded-md"
            onSelect={() => {
              editAfterMenu.current = true;
            }}
          >
            <span className="grid size-4 place-items-center">
              {me.customStatus?.emoji ? (
                <CustomStatusEmoji {...me.customStatus} />
              ) : (
                <MessageCirclePlus />
              )}
            </span>
            {statusLabel}
            <Pencil className="ml-auto size-3.5" />
          </DropdownMenuItem>
          <DropdownMenuGroup className="mt-1">
            <DropdownMenuLabel>Availability</DropdownMenuLabel>
            {statusItem("online")}
            {statusItem("away")}
            <DropdownMenuItem
              className="gap-3 rounded-md aria-expanded:bg-foreground/6"
              aria-expanded={choosingDnd}
              onSelect={(event) => {
                event.preventDefault();
                setChoosingDnd(!choosingDnd);
              }}
            >
              <StatusDot status="dnd" className="mx-1 size-2" />
              <div>
                Do Not Disturb
                {me.status === "dnd" && (
                  <p className="text-muted-foreground text-xs">
                    {me.dndUntil ? "Until " + formatUntil(me.dndUntil) : "Until changed"}
                  </p>
                )}
              </div>
              <ChevronDown className={choosingDnd ? "ml-auto rotate-180" : "ml-auto"} />
            </DropdownMenuItem>
            {choosingDnd && (
              <DropdownMenuGroup
                aria-label="Do Not Disturb duration"
                className="bg-foreground/4 my-1 rounded-lg p-1"
              >
                {dndFor.map(([label, until]) => (
                  <DropdownMenuItem
                    className="rounded-md pl-8 text-[13px]"
                    key={label}
                    onSelect={() => status({ status: "dnd", dndUntil: until(Date.now()) })}
                  >
                    {label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            )}
            {statusItem("offline")}
          </DropdownMenuGroup>
          <DropdownMenuItem
            className="text-muted-foreground mt-2 rounded-md"
            onSelect={() => send({ type: "logout" })}
          >
            <LogOut />
            Log Out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
