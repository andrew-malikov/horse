import { useState } from "react";
import { History, ListFilter, Sparkles, TriangleAlert } from "lucide-react";
import type { RoutingEvent } from "@domain/routing";
import { AppActor } from "@view/app-machine";
import { Button } from "@view/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@view/components/ui/popover";
import { formatAge, formatTime } from "../messages/format";

const pageSize = 50;

const labels = {
  queued: "Waiting to route",
  running: "Routing…",
  changed: "Skipped · Thread or settings changed",
  none: "Stayed in Guest · No match",
  unconfigured: "Stayed in Guest · No eligible spaces or classifier",
  failed: "Routing failed",
  invalid: "Stayed in Guest · Invalid AI response",
};

function failed(route: RoutingEvent) {
  return route.status === "failed" || route.status === "invalid";
}

export function RoutingActivity({
  routes,
  disabled,
}: {
  routes: RoutingEvent[];
  disabled: boolean;
}) {
  const send = AppActor.useActorRef().send;
  const spaces = AppActor.useSelector((s) => s.context.spaces);
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const unread = AppActor.useSelector((s) => s.context.routingErrorUnread);
  function change(next: boolean) {
    setOpen(next);
    if (!next) setLimit(pageSize);
    if (unread) send({ type: "routingSeen" });
  }
  return (
    <Popover open={open && !disabled} onOpenChange={change}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="relative"
          disabled={disabled}
          aria-label="Routing activity"
          title="Routing activity"
        >
          <History />
          <span className="space-action-label">Routing activity</span>
          {!open && unread && (
            <span className="absolute right-1 top-1 size-1.5 rounded-full bg-amber-500" />
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Routing activity" className="w-80 p-1">
        <h3 className="px-2 py-1.5 text-sm font-medium">Routing activity</h3>
        {!routes.length && (
          <p className="px-2 pb-2 text-xs text-muted-foreground">No routing activity yet.</p>
        )}
        <div
          className="max-h-80 overflow-y-auto"
          onScroll={({ currentTarget: list }) => {
            if (limit < routes.length && list.scrollHeight - list.scrollTop < 2 * list.clientHeight)
              setLimit(limit + pageSize);
          }}
        >
          {routes.slice(0, open ? limit : 0).map((route) => {
            const Icon = failed(route)
              ? TriangleAlert
              : route.status === "rule"
                ? ListFilter
                : Sparkles;
            const destination =
              "space" in route
                ? (spaces.find((s) => s.id === route.space)?.name ?? "Deleted space")
                : undefined;
            return (
              <button
                key={route.id}
                className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent focus-visible:bg-accent"
                onClick={() => {
                  change(false);
                  send({ type: "select", threadId: route.threadId, name: route.title });
                }}
              >
                <Icon
                  className={`mt-1 size-3.5 shrink-0 ${failed(route) ? "text-amber-500" : "text-muted-foreground"}`}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{route.title}</span>
                  <span className="block text-xs text-muted-foreground">
                    {"space" in route
                      ? `Guest → ${destination} · ${route.status === "rule" ? "Channel rule" : "AI"}`
                      : labels[route.status]}
                  </span>
                </span>
                <time className="text-xs text-muted-foreground" title={formatTime(route.at)}>
                  {formatAge(route.at)}
                </time>
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}
