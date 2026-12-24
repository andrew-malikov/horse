import type { Status } from "@domain/thread";
import type { Client4 } from "@mattermost/client";
import { log } from "../log";

function isStatus(value: string | undefined): value is Status {
  return value === "online" || value === "away" || value === "dnd" || value === "offline";
}

export function userPresence(
  client: Pick<Client4, "getStatusesByIds">,
  publish: (statuses: Record<string, Status>) => void,
) {
  let tracked = new Set<string>();
  const statuses = new Map<string, Status>();
  let closed = false;

  function update(user: string | undefined, status: string | undefined) {
    if (!user || !isStatus(status)) return;
    // A socket event wins over a snapshot already in flight, even if the value is unchanged.
    pending.delete(user);
    if (!tracked.has(user) || statuses.get(user) === status) return;
    statuses.set(user, status);
    publish(Object.fromEntries(statuses));
  }

  const pending = new Map<string, symbol>();
  async function refresh(users = tracked) {
    if (closed) return;
    const ids = [...users].filter((id) => !pending.has(id));
    if (!ids.length) return;
    const request = Symbol();
    for (const id of ids) pending.set(id, request);
    const batches = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) =>
      ids.slice(i * 100, (i + 1) * 100),
    );
    await Promise.all(
      batches.map(async (batch) => {
        try {
          const rows = await client.getStatusesByIds(batch);
          if (closed) return;
          const byUser = new Map(rows.map((row) => [row.user_id, row.status]));
          for (const user of batch) {
            const status = byUser.get(user) ?? "offline";
            if (tracked.has(user) && pending.get(user) === request && isStatus(status))
              statuses.set(user, status);
          }
        } catch (error) {
          log.debug("mattermost", "refresh user statuses", { error });
        } finally {
          for (const user of batch) if (pending.get(user) === request) pending.delete(user);
        }
      }),
    );
    if (!closed) publish(Object.fromEntries(statuses));
  }

  const timer = setInterval(refresh, 60_000);
  return {
    track(next: Set<string>) {
      if (closed) return;
      const added = new Set([...next].filter((id) => !tracked.has(id)));
      tracked = next;
      const size = statuses.size;
      for (const id of statuses.keys()) if (!tracked.has(id)) statuses.delete(id);
      if (size !== statuses.size) publish(Object.fromEntries(statuses));
      void refresh(added);
    },
    update,
    refresh,
    close() {
      closed = true;
      clearInterval(timer);
      tracked.clear();
    },
  };
}
