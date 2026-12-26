import { Popover, PopoverContent, PopoverTrigger } from "./components/ui/popover";
import { Settings } from "lucide-react";
import { AppActor, connectionError } from "./app-machine";
import { Button } from "./components/ui/button";
import { SidebarTrigger } from "./components/ui/sidebar";
import { MeetingPipToggle } from "./modules/meetings/Meeting";

export function BottomBar({
  sidebar,
  children,
  onSettings,
}: {
  sidebar: "left" | "right" | null;
  children?: React.ReactNode;
  onSettings: () => void;
}) {
  return (
    <footer className="bg-background text-muted-foreground flex h-8 shrink-0 items-center gap-0.5 border-t px-2 select-none">
      {sidebar === "left" && <SidebarTrigger side="left" title="Toggle sidebar" />}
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
      {sidebar === "right" && (
        <>
          <span className="bg-border mx-1 h-4 w-px" />
          <SidebarTrigger side="right" title="Toggle sidebar" />
        </>
      )}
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
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="hover:text-foreground">
          <span
            role="status"
            title={server || "Mattermost"}
            className="ml-1 flex items-center gap-1.5 border-l pl-3 text-xs"
          >
            <span
              className={`size-1.5 rounded-full ${error ? "bg-amber-500" : status === "Connected" ? "bg-emerald-500" : status === "Disconnected" ? "bg-current" : "bg-amber-500"}`}
            />
            {error && status === "Connected" ? "Connection issue" : status}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="space-y-1 text-sm">
        <div>{server || "Mattermost"}</div>
        <p className="text-muted-foreground wrap-anywhere">{error || status}</p>
      </PopoverContent>
    </Popover>
  );
}
