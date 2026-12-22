import type { Status } from "@domain/thread";
import type { Client4 } from "@mattermost/client";
import { log } from "../log";

function isStatus(value: string | undefined): value is Status {
  return value === "online" || value === "away" || value === "dnd" || value === "offline";
}

export function directPresence(
  client: Pick<Client4, "getStatusesByIds">,
  publish: (statuses: Record<string, Status>) => void,
) {
  let contacts = new Map<string, string>();
  const statuses = new Map<string, Status>();
  let pending: Set<string> | undefined;
  let closed = false;

  function update(user: string | undefined, status: string | undefined) {
    if (!user || !isStatus(status)) return;
    // A socket event wins over a snapshot already in flight, even if the value is unchanged.
    pending?.delete(user);
    const channel = contacts.get(user);
    if (!channel || statuses.get(channel) === status) return;
    statuses.set(channel, status);
    publish(Object.fromEntries(statuses));
  }

  async function refresh() {
    if (closed || pending || !contacts.size) return;
    const ids = [...contacts.keys()];
    pending = new Set(ids);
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
            const channel = contacts.get(user);
            const status = byUser.get(user) ?? "offline";
            if (channel && pending?.has(user) && isStatus(status)) statuses.set(channel, status);
          }
        } catch (error) {
          log.debug("mattermost", "refresh direct message statuses", { error });
        }
      }),
    );
    pending = undefined;
    if (!closed) publish(Object.fromEntries(statuses));
  }

  const timer = setInterval(refresh, 60_000);
  return {
    track(next: Map<string, string>) {
      if (closed) return;
      const added = [...next.keys()].some((user) => !contacts.has(user));
      contacts = next;
      const channels = new Set(next.values());
      for (const id of statuses.keys()) if (!channels.has(id)) statuses.delete(id);
      if (added) void refresh();
    },
    update,
    refresh,
    close() {
      closed = true;
      clearInterval(timer);
      contacts.clear();
    },
  };
}
