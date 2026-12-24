import type { Client4 } from "@mattermost/client";
import type { ScheduleChange, ScheduledList, ScheduledMessage } from "@domain/scheduled";
import type { Reply } from "@domain/thread";

// ChatZone uses its own scheduler, independent of Mattermost scheduled posts.
export function chatZoneSchedules(request: (path: string, init: RequestInit) => Promise<Response>) {
  return {
    async canSchedule() {
      const response = await request("/api/v5/features/access/me/check", { method: "GET" });
      if (!response.ok) return false;
      const config = (await response.json()) as { featureToIsAvailable?: Record<string, boolean> };
      return !config.featureToIsAvailable?.disable_schedule;
    },
    async create(
      post: { channel_id: string; root_id: string; message: string; file_ids: string[] },
      at: number,
      priority?: Reply["priority"],
    ) {
      const response = await request("/api/v5/scheduled", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelId: post.channel_id,
          rootId: post.root_id || undefined,
          message: post.message,
          scheduleTime: { at: new Date(at).toISOString() },
          attachedFilesIds: post.file_ids,
          priority: { kind: priority },
          properties: { hidePreview: false },
        }),
      });
      if (!response.ok)
        throw new Error(`ChatZone rejected the scheduled message (${response.status}).`);
      if (response.status !== 204 && !(await response.json().catch(() => null)))
        throw new Error("Scheduling not confirmed. Check ChatZone before retrying.");
    },
  };
}

export function schedules(
  client: Client4,
  teams: ReadonlyMap<string, string>,
  userId: string,
  connection: () => string,
  describe: (id: string) => Promise<{ channel: string; teamId: string }>,
) {
  async function load(team: string, direct: boolean) {
    const { data } = await client.getScheduledPosts(team, direct);
    // Client4 returns text for application/json with a charset.
    const posts: typeof data = typeof data === "string" ? JSON.parse(data) : data;
    if (
      !posts ||
      typeof posts !== "object" ||
      Array.isArray(posts) ||
      !Object.values(posts).every(Array.isArray)
    )
      throw new Error("Invalid scheduled messages response.");
    return Object.values(posts)
      .flat()
      .filter((post) => post && post.user_id === userId && (!post.processed_at || post.error_code));
  }
  return {
    async canSchedule(): Promise<boolean> {
      const config = await client.getClientConfig().catch(() => undefined);
      if (config?.ScheduledPosts === "true") return true;
      if (config?.ScheduledPosts === "false") return false;

      const team = teams.keys().next().value;
      if (!team) return false;
      try {
        await load(team, false);
        return true;
      } catch {
        return false;
      }
    },
    async scheduled(): Promise<ScheduledList> {
      const ids = [...teams.keys()];
      const lists = await Promise.allSettled(ids.map((id, i) => load(id, i === 0)));
      if (!lists.some((r) => r.status === "fulfilled"))
        throw new Error("Scheduled messages are unavailable on this server.");
      const items = new Map<string, Promise<ScheduledMessage>>();
      for (const [index, list] of lists.entries()) {
        if (list.status === "rejected") continue;
        const teamId = ids[index]!;
        for (const post of list.value) {
          if (items.has(post.id)) continue;
          items.set(
            post.id,
            (async () => {
              const name = await describe(post.channel_id).catch(() => ({
                channel: post.channel_id,
                teamId: "",
              }));
              const team = teams.get(name.teamId);
              return {
                id: post.id,
                teamId,
                channelId: post.channel_id,
                channel: team ? name.channel + " · " + team : name.channel,
                rootId: post.root_id,
                text: post.message,
                at: post.scheduled_at,
                version: post.update_at,
                files: post.file_ids?.length ?? 0,
                error: post.error_code,
              };
            })(),
          );
        }
      }
      return {
        items: (await Promise.all(items.values())).sort((a, b) => a.at - b.at),
        incomplete: lists.some((r) => r.status === "rejected"),
      };
    },
    async changeSchedule(change: ScheduleChange) {
      if (!teams.has(change.teamId)) throw new Error("Team unavailable.");
      const post = (await load(change.teamId, true)).find((p) => p.id === change.id);
      if (!post) throw new Error("This message was already sent or removed.");
      if (post.update_at !== change.version)
        throw new Error("This message changed. Reload before editing.");
      if (change.action === "cancel") {
        await client.deleteScheduledPost(userId, post.id, connection());
        return;
      }
      if (!Number.isSafeInteger(change.at) || change.at <= Date.now())
        throw new Error("Choose a future time.");
      if (!change.text.trim() && !post.file_ids?.length) throw new Error("Enter a message.");
      const { data } = await client.updateScheduledPost(
        {
          ...post,
          message: change.text,
          scheduled_at: change.at,
          processed_at: 0,
          error_code: undefined,
        },
        connection(),
      );
      if (data?.id !== post.id) throw new Error("Update not confirmed. Refresh Scheduled.");
    },
  };
}
