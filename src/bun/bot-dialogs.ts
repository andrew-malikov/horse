import type { OpenDialogRequest } from "@mattermost/types/integrations";
import type { BotDialog } from "@domain/bot";

// The websocket and HTTP response can arrive in either order. Only open dialogs
// triggered in this session, including when the same account has other clients.
export function botDialogs(open: (request: BotDialog) => void) {
  const pending = new Map<string, { channelId?: string; request?: OpenDialogRequest }>();
  function match(id: string, part: { channelId?: string; request?: OpenDialogRequest }) {
    if (!id) return;
    const pair = { ...pending.get(id), ...part };
    if (pair.channelId && pair.request) {
      pending.delete(id);
      open({ ...pair.request, channelId: pair.channelId });
    } else {
      pending.set(id, pair);
      setTimeout(() => {
        if (pending.get(id) === pair) pending.delete(id);
      }, 30_000).unref();
    }
  }
  return {
    triggered: (id: string, channelId: string) => match(id, { channelId }),
    received(data: Record<string, string>) {
      const request: OpenDialogRequest = JSON.parse(data.dialog!);
      match(request.trigger_id, {
        request: { ...request, ...(data.post_id && { post_id: data.post_id }) },
      });
    },
  };
}
