import { WebSocketClient } from "@mattermost/client";
import { log } from "../log";

type LiveUpdates = {
  connect: (url: string) => WebSocket;
  refreshSession: () => void;
  sync: (catchUp: boolean) => Promise<void>;
  onResume: () => void;
  onConnection?: (online: boolean) => void;
  onConnected: () => void;
  onChannelsChanged: () => void;
  onEvent: (event: string, data: Record<string, string>, channelId?: string) => Promise<void>;
};

export function liveUpdates(url: string, token: string, updates: LiveUpdates) {
  let closed = false;
  let syncing = false;
  let transport: WebSocket | undefined;
  const socket = new WebSocketClient({
    clientPingInterval: 15_000,
    maxWebSocketRetryTime: 15_000,
    newWebSocketFn: (socketUrl) => (transport = updates.connect(socketUrl)),
  });
  let connectionId = "";
  let channelRefresh: ReturnType<typeof setTimeout> | undefined;
  let unreadRefresh: ReturnType<typeof setTimeout> | undefined;
  let refreshPending = false;
  let catchUpPending = false;
  const queueSync = (catchUp = false, delay = 150) => {
    refreshPending = true;
    catchUpPending ||= catchUp;
    if (closed || syncing || unreadRefresh !== undefined) return;
    unreadRefresh = setTimeout(async () => {
      unreadRefresh = undefined;
      const recover = catchUpPending;
      refreshPending = catchUpPending = false;
      let retryDelay = 150;
      syncing = true;
      try {
        await updates.sync(recover);
      } catch (error) {
        log.error("mattermost", "sync threads", { error });
        refreshPending = true;
        catchUpPending ||= recover;
        retryDelay = 3000;
      }
      syncing = false;
      if (refreshPending) queueSync(false, retryDelay);
    }, delay);
  };
  // A mention may arrive as both a post and a thread update.
  const channelsChanged = () => {
    if (closed || channelRefresh !== undefined) return;
    channelRefresh = setTimeout(() => {
      channelRefresh = undefined;
      updates.onChannelsChanged();
    }, 150);
  };
  let online = false;
  let reconnecting = false;
  const resume = () => {
    if (closed) return;
    updates.onResume();
    channelsChanged();
    queueSync(true);
  };
  const connected = () => {
    if (closed) return;
    online = true;
    updates.onConnection?.(online);
    reconnecting = false;
    updates.onConnected();
    resume();
  };
  // Registering this listener also enables connection id tracking and sequence resets in the SDK.
  socket.addMissedMessageListener(connected);
  socket.addReconnectListener(() => {
    reconnecting = true;
    // A successful resume can replay events without a hello. A pong confirms authentication.
    socket.ping((response) => {
      if (reconnecting && response.status === "OK") connected();
    });
  });
  socket.addCloseListener(() => {
    if (closed) return;
    online = false;
    updates.onConnection?.(online);
    // REST can refresh a gateway cookie. A rejected WebSocket upgrade cannot.
    updates.refreshSession();
  });
  // The library's event enum is a const enum, which this build can't import; match on the wire names.
  socket.addMessageListener(async (message) => {
    if (closed) return;
    const { event, data, broadcast } = message as {
      broadcast?: { channel_id?: string };
      event: string;
      data: Record<string, string>;
    };
    log.debug("mattermost", event);
    try {
      if (event === "hello") {
        const first = connectionId === "";
        connectionId = data.connection_id ?? "";
        // Also cover the gap between the initial REST reads and the first socket connection.
        if (first || reconnecting) connected();
      } else {
        await updates.onEvent(event, data, broadcast?.channel_id);
      }
    } catch (error) {
      log.error("mattermost", event, { error });
    }
  });
  socket.initialize(`${url.replace(/^http/, "ws")}/api/v4/websocket`, token);

  return {
    get online() {
      return online;
    },
    get connectionId() {
      return connectionId;
    },
    resume,
    queueSync,
    channelsChanged,
    close() {
      closed = true;
      clearTimeout(channelRefresh);
      clearTimeout(unreadRefresh);
      socket.close();
      if (transport) {
        transport.onclose = null;
        transport.onmessage = null;
      }
      // The SDK closes only sockets that finished opening.
      if (transport?.readyState === WebSocket.CONNECTING) transport.close();
    },
  };
}
