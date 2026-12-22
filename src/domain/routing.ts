export type RoutingEvent = RoutingResult & {
  id: number;
  threadId: string;
  title: string;
  at: number;
};

export type RoutingResult =
  | { status: "rule" | "moved"; space: string }
  | { status: "queued" | "running" | "changed" | "none" | "unconfigured" | "failed" | "invalid" };

function inProgress(event: RoutingEvent) {
  return event.status === "queued" || event.status === "running";
}

export function routingHistory(history: RoutingEvent[], event: RoutingEvent) {
  const entries = history.filter((entry) => entry.id !== event.id);
  if (event.status === "running") return [event, ...entries];
  if (event.status === "queued")
    return [...entries.filter(inProgress), event, ...entries.filter((entry) => !inProgress(entry))];
  return [
    ...entries.filter(inProgress),
    event,
    ...entries.filter((entry) => !inProgress(entry)).slice(0, 49),
  ];
}
