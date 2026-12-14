import { Settings } from "lucide-react";
import { AppActor } from "./app-machine";
import { Button } from "./components/ui/button";
import { SidebarTrigger } from "./components/ui/sidebar";
import { MeetingPipToggle } from "./modules/threads/Meeting";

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
      <TypingStatus />
      <div className="flex-1" />
      <MeetingPipToggle />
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

function TypingStatus() {
  const names = AppActor.useSelector(({ context: { page, typing } }) =>
    page?.kind === "channel" || page?.kind === "thread" ? typing[page.id] : undefined,
  );
  if (!names?.length) return null;
  const who = names.length > 2 ? "Several people" : names.join(" and ");
  return (
    <span role="status" className="ml-3 truncate border-l pl-3 text-xs">
      {who} {names.length === 1 ? "is" : "are"} typing…
    </span>
  );
}
