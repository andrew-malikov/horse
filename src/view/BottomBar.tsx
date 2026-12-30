import { Popover, PopoverContent, PopoverTrigger, popoverCard } from "./components/ui/popover";
import { Settings } from "lucide-react";
import { AppActor, connectionError } from "./app-machine";
import { Button } from "./components/ui/button";
import { MeetingPipToggle } from "./modules/meetings/Meeting";

export function BottomBar({
  children,
  onSettings,
}: {
  children?: React.ReactNode;
  onSettings: () => void;
}) {
  return (
    <footer className="text-muted-foreground flex h-8 shrink-0 items-center gap-0.5 px-2 select-none">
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
      {children}
      <MeetingPipToggle />
    </footer>
  );
}

function ConnectionStatus() {
  const error = AppActor.useSelector((s) => connectionError(s.context.error));
  const server = AppActor.useSelector((s) => s.context.settings.server);
  const status = AppActor.useSelector((s) => {
    if (s.matches({ opening: "offline" })) return "Offline";
    if (!s.matches("ready")) return "Connecting";
    if (!s.context.me) return "Disconnected";
    return s.context.online ? "Connected" : "Reconnecting";
  });
  const label = error && status === "Connected" ? "Connection issue" : status;
  const color = error
    ? "bg-amber-500"
    : status === "Connected"
      ? "bg-emerald-500"
      : status === "Disconnected"
        ? "bg-current"
        : "bg-amber-500";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          className="hover:text-foreground focus-visible:ring-workspace-focus rounded-md outline-none focus-visible:ring-2"
        >
          <span
            role="status"
            title={server || "Mattermost"}
            className="ml-1 flex items-center gap-1.5 pl-2 text-xs"
          >
            <span className={`size-1.5 rounded-full ${color}`} />
            {label}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        collisionPadding={8}
        className={`${popoverCard} w-fit min-w-48 p-4`}
      >
        <div className="max-w-64 font-semibold wrap-anywhere">{server || "Mattermost"}</div>
        <p className="text-muted-foreground mt-1 flex max-w-64 items-center gap-2 text-xs wrap-anywhere">
          <span className={`size-1.5 shrink-0 rounded-full ${color}`} />
          {error || status}
        </p>
      </PopoverContent>
    </Popover>
  );
}
