export type RoutingEvent = RoutingResult & {
  id: string;
  threadId: string;
  title: string;
  at: number;
};

export type RoutingResult =
  | { status: "rule" | "moved"; space: string }
  | { status: "queued" | "running" | "changed" | "none" | "unconfigured" | "failed" | "invalid" };

export const routingHistoryLimit = 1000;

export function inProgress(event: RoutingEvent) {
  return event.status === "queued" || event.status === "running";
}

export function routingHistory(history: RoutingEvent[], event: RoutingEvent) {
  const entries = history.filter((entry) => entry.id !== event.id);
  if (event.status === "running") return [event, ...entries];
  const active = entries.filter(inProgress);
  const completed = entries.slice(active.length);
  if (event.status === "queued") return [...active, event, ...completed];
  return [...active, event, ...completed.slice(0, routingHistoryLimit - 1)];
}

// Catch-up can publish routes before the account finishes loading.
export function restoreRoutingHistory(saved: RoutingEvent[], live: RoutingEvent[]) {
  const seen = new Set(live.map((entry) => entry.id));
  const remaining = routingHistoryLimit - live.filter((entry) => !inProgress(entry)).length;
  return [...live, ...saved.filter((entry) => !seen.has(entry.id)).slice(0, remaining)];
}
