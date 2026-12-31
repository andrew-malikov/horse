import type { openStore } from "../storage/store";
import { log } from "../log";

type Account = ReturnType<ReturnType<typeof openStore>["account"]>;

export function threadMutes(
  store: Account,
  userId: string,
  teamFor: (channelId: string) => Promise<string>,
  request: (path: string, options: RequestInit) => Promise<Response>,
  closed: () => boolean,
) {
  // Serialize changes so a quick reopen cannot overtake an in-flight mute.
  let running = false;
  let again = false;
  return async function sync() {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        for (const { id, settled, state, channelId } of store.pendingMutes()) {
          if (closed()) return;
          const mute = Boolean(settled);
          if (store.thread(id)?.settled !== mute) continue;
          try {
            if (mute || state === "muted") {
              // oxlint-disable-next-line no-await-in-loop -- pace bulk settlement requests
              const team = await teamFor(channelId);
              if (closed()) return;
              // oxlint-disable-next-line no-await-in-loop -- pace bulk settlement requests
              const response = await request(
                `/api/v5/users/${userId}/teams/${team}/threads/${id}/change-mute`,
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ is_muted: mute }),
                  signal: AbortSignal.timeout(15000),
                },
              );
              if (!response.ok) throw new Error(`HTTP ${response.status}`);
            }
            store.recordMute(id, mute);
          } catch (error) {
            log.error("mattermost", "sync thread mute", { id, error });
          }
        }
      } while (again);
    } finally {
      running = false;
    }
  };
}
