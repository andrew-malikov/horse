const cdn = "https://st.ozone.ru";
const releasePath = /^\/s3\/chatzone-webapp-bucket\/release-[\w-]+\//;
const entryName = /meet-app\.[\w-]+\.js/;
type Load = (url: string, options: RequestInit) => Promise<Response>;

export const meetingChatPrefix = "/chatzone-chat/";

export const meetingDisplayCapture = `<script>{
  const media = navigator.mediaDevices;
  if (media?.getDisplayMedia) {
    const capture = media.getDisplayMedia.bind(media);
    media.getDisplayMedia = (options = {}) => {
      const video = options.video;
      if (!video || typeof video !== "object") return capture({ ...options, audio: false });
      // Jitsi asks for 99999×99999 to let the browser choose the resolution.
      // CEF treats those ideals as an upscale and can produce a 16383×16383 track.
      const width = video.width === 99999 ? { max: 1920 } : video.width;
      const height = video.height === 99999 ? { max: 1080 } : video.height;
      // CEF selects the display without a picker for opting into system audio.
      return capture({ ...options, audio: false, video: { ...video, width, height } });
    };
  }
}</script>`;

const meetingEventBridge = `
    const hash = new URLSearchParams(location.hash.slice(1));
    const option = name => JSON.parse(hash.get(name) ?? "null");
    const scope = "jitsi_meet_external_api_" + option("jitsi_meet_external_api_id");
    const notify = (name, data = {}) => parent.postMessage(JSON.stringify({
      postis: true,
      scope,
      method: "message",
      params: { type: "event", data: { name, ...data } },
    }), "*");`;

const connectionStatsReporter = `stats => {
  if (!stats) return;
  notify("connection-stats", {
    quality: stats.connectionQuality,
    latencyMs: stats.transport?.[0]?.rtt ?? stats.jvbRTT,
    packetLossPercent: stats.packetLoss?.total,
    downloadKbps: stats.bitrate?.download,
    uploadKbps: stats.bitrate?.upload,
  });
}`;

export const legacyMeetingConnectionStats = `<script>{
  ${meetingEventBridge}
  const reportConnectionStats = ${connectionStatsReporter};
  document.addEventListener("DOMContentLoaded", () => {
    const api = window.APP?.API;
    const joined = api?.notifyConferenceJoined;
    if (typeof joined !== "function") return;
    const observed = new WeakSet();
    // The legacy iframe API does not forward its local Jitsi stats event.
    api.notifyConferenceJoined = function (...args) {
      const room = window.APP.conference?._room;
      if (typeof room?.on === "function" && !observed.has(room)) {
        room.on("cq.local_stats_updated", reportConnectionStats);
        observed.add(room);
      }
      return joined.apply(this, args);
    };
  }, { once: true });
}</script>`;

export function chatZoneMeetingPage(html: string, entry: URL, origin: string, key: string) {
  const importMap = {
    imports: {
      [entry.href]: `/chatzone-meet${entry.pathname}?view=${key}`,
    },
  };
  // Keep the room JWT in the iframe. Only the same-origin API relay receives it.
  const boot = `{
    const query = new URLSearchParams(location.search);
    const token = query.get("jwt");
    const upstream = ${JSON.stringify(origin)};
    const view = ${JSON.stringify(key)};
    const chatBase = location.origin + ${JSON.stringify(meetingChatPrefix + key)};
    ${meetingEventBridge}
    const deviceOptions = [
      ["audioInput", "audioinput", "selectedAudioInputDeviceId"],
      ["audioOutput", "audiooutput", "selectedAudioOutputDeviceId"],
      ["videoInput", "videoinput", "selectedVideoDeviceId"],
    ];
    const settingsPrefix = "chatzone-meet/settings/";
    const mediaSettings = new Map([
      [settingsPrefix + "micEnabled", JSON.stringify(option("config.startWithAudioMuted") === false)],
      [settingsPrefix + "cameraEnabled", JSON.stringify(option("config.startWithVideoMuted") === false)],
      ...deviceOptions.map(([, , setting]) => [settingsPrefix + setting, null]),
    ]);
    // The embedded client reads media settings from localStorage. Keep those keys
    // in this iframe so joining a second room does not change the first room's inputs.
    const storage = window.localStorage;
    const { getItem, setItem, removeItem } = Storage.prototype;
    Storage.prototype.getItem = function(key) {
      if (this === storage && mediaSettings.has(key)) return mediaSettings.get(key);
      return getItem.call(this, key);
    };
    Storage.prototype.setItem = function(key, value) {
      if (this === storage && mediaSettings.has(key)) mediaSettings.set(key, String(value));
      else setItem.call(this, key, value);
    };
    Storage.prototype.removeItem = function(key) {
      if (this === storage && mediaSettings.has(key)) mediaSettings.set(key, null);
      else removeItem.call(this, key);
    };
    window.horseChatzoneMeet = {
      notify,
      shareOrigin: upstream,
      websocket: upstream.replace(/^https:/, "wss:") + "/meetzone/xmpp-websocket",
      chatBase,
      chatSocketBase: chatBase.replace(/^http/, "ws"),
      async selectDevices() {
        const devices = await navigator.mediaDevices?.enumerateDevices().catch(() => []);
        for (const [optionKey, kind, setting] of deviceOptions) {
          const label = option("devices." + optionKey);
          const selected = devices?.find(device => device.kind === kind && device.label === label);
          mediaSettings.set(settingsPrefix + setting, JSON.stringify(selected?.deviceId ?? null));
        }
      },
    };

    const originalFetch = window.fetch;
    window.fetch = function(input, init) {
      const request = new Request(input, init);
      const url = new URL(request.url);
      const relay = /^\\/api\\/v[45]\\//.test(url.pathname) ||
        ["/etcd-json", "/static/rnnoise.wasm"].includes(url.pathname);
      if (url.origin !== location.origin || !relay) {
        return originalFetch.call(window, request);
      }
      const headers = new Headers(request.headers);
      headers.set("X-Horse-Meeting", view);
      headers.set("X-Horse-Meeting-Server", upstream);
      headers.set("Authorization", "Bearer " + token);
      return originalFetch.call(window, new Request(request, { headers }));
    };
  }`;
  // The detached call has no messaging app to receive push notifications.
  return html
    .replace(/<script\b[^>]*\bsrc="\/static\/push-boot\.js[^"]*"[^>]*><\/script>/i, "")
    .replace(
      /<head(?:\s[^>]*)?>/i,
      (head) =>
        `${head}<script type="importmap">${JSON.stringify(importMap)}</script><script>${boot}</script>`,
    );
}

export async function chatZoneMeetingEntry(html: string, load: Load): Promise<URL | undefined> {
  const root = URL.parse(html.match(/<script\b[^>]*\bsrc="([^"]+\/root\.[\w-]+\.js)"/)?.[1] ?? "");
  if (!root || root.origin !== cdn || !releasePath.test(root.pathname)) return;
  const response = await load(root.href, {
    headers: { Range: "bytes=0-65535" },
    redirect: "error",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return;
  const name = (await response.text()).match(entryName)?.[0];
  if (name) return new URL(name, root);
}

export async function serveChatZoneMeetingModule(url: URL, load: Load): Promise<Response> {
  const file = url.pathname.slice("/chatzone-meet".length);
  if (!releasePath.test(file) || !/^meet-app\.[\w-]+\.js$/.test(file.split("/").at(-1) ?? ""))
    return new Response(null, { status: 404 });
  const source = new URL(file, cdn);
  const response = await load(source.href, {
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) return new Response(null, { status: 502 });
  const module = connectChatZoneMeetingModule(await response.text(), source);
  return new Response(module, {
    status: module ? 200 : 502,
    headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export function connectChatZoneMeetingModule(source: string, url: URL): string | undefined {
  const transport = "websocket:void 0,bosh:void 0,meetingRoomClientUrl:void 0";
  const lobby = /skipLobby:[\w$]+,roomName:[\w$.]+,token:/;
  const shareLink = /\$\{[\w$]+\.value\}(\/meet\/\$\{[\w$]+\.value\})/;
  if (
    !source.includes(transport) ||
    !lobby.test(source) ||
    !shareLink.test(source) ||
    !source.includes("class MeetzoneSdk") ||
    !source.includes("const MeetzoneEventEmitter=")
  )
    return;
  const module = source
    .replace(
      transport,
      transport.replace("websocket:void 0", "websocket:window.horseChatzoneMeet.websocket"),
    )
    .replace(lobby, (props) => props.replace(/skipLobby:[\w$]+/, "skipLobby:true"))
    .replace(shareLink, "${window.horseChatzoneMeet.shareOrigin}$1")
    // The chat SDK uses Axios, media URLs and a separate WebSocket.
    .replace(
      "SERVER_URL:`${PROTOCOL}://${location.host}`",
      "SERVER_URL:window.horseChatzoneMeet.chatBase",
    )
    .replace(
      "SOCKET_URL:`${WS_PROTOCOL}://${location.host}`",
      "SOCKET_URL:window.horseChatzoneMeet.chatSocketBase",
    )
    .replace(
      /(\bfrom\s*|\bimport\s*(?:\(\s*)?)(["'])(\.\/[^"']+)\2/g,
      (_, keyword, quote, path) => `${keyword}${quote}${new URL(path, url).href}${quote}`,
    );
  // These are Chatzone's room lifecycle hooks. Report the same events as the legacy iframe.
  return `${module}
    {
      const { notify, selectDevices } = window.horseChatzoneMeet;
      const setup = MeetzoneSdk.prototype.setupConferenceTracks;
      const join = MeetzoneSdk.prototype.join;
      const leave = MeetzoneSdk.prototype.leave;
      const updateConnectionStats = MeetzoneSdk.prototype.handleParticipantConnectionStatsLocal;
      MeetzoneSdk.prototype.setupConferenceTracks = async function (...args) {
        await selectDevices();
        return setup.apply(this, args);
      };
      MeetzoneSdk.prototype.join = async function (...args) {
        notify("ready");
        try {
          const result = await join.apply(this, args);
          notify("video-conference-joined");
          return result;
        } catch (error) {
          notify("error-occurred", {error: {isFatal: true, type: "CONNECTION"}});
          throw error;
        }
      };
      MeetzoneSdk.prototype.leave = async function (...args) {
        try {
          return await leave.apply(this, args);
        } finally {
          notify("video-conference-left");
        }
      };
      if (updateConnectionStats) {
        const reportConnectionStats = ${connectionStatsReporter};
        MeetzoneSdk.prototype.handleParticipantConnectionStatsLocal = function (stats) {
          updateConnectionStats.call(this, stats);
          reportConnectionStats(stats);
        };
      }
      if (typeof JitsiClient !== "undefined") {
        const sendReaction = JitsiClient.prototype.sendEndpointReactionMessage;
        JitsiClient.prototype.sendEndpointReactionMessage = function (reaction) {
          try {
            return sendReaction.call(this, reaction);
          } catch (error) {
            if (error?.message !== "No opened channel" &&
                error?.message !== "BridgeChannel has not been initialized yet") {
              console.warn("Could not send meeting reaction", error);
              return;
            }
          }
          // Let the SDK display the local reaction while the bridge opens.
          const room = this.room;
          if (!room) return;
          const opened = CONFERENCE_EVENTS.DATA_CHANNEL_OPENED;
          const cleanup = () => {
            clearTimeout(timeout);
            room.removeEventListener(opened, retry);
          };
          const retry = () => {
            cleanup();
            if (this.room !== room) return;
            try {
              sendReaction.call(this, reaction);
            } catch (error) {
              console.warn("Could not send meeting reaction", error);
            }
          };
          const timeout = setTimeout(cleanup, 5_000);
          room.addEventListener(opened, retry);
        };
      }
      MeetzoneEventEmitter.addListener(SdkEvents.ParticipantJoined, participant => {
        if (participant.type === "person" && !participant.isLocal) notify("participant-joined", {
          id: participant.id, displayName: participant.profile?.name ?? participant.displayName,
        });
      });
      MeetzoneEventEmitter.addListener(SdkEvents.ParticipantLeft, id => notify("participant-left", {id}));
    }`;
}
